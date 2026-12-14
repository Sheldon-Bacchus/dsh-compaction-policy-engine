import assert from 'node:assert/strict';
import test from 'node:test';
import { Context } from '@deepseek-ai/cordis';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompactionControlEngine } from '../lib/index.js';
import { PRESETS_SERVICE } from '../lib/settings.js';

const W = Symbol.for('cosmokit.volatile.write');
function cell(initial) {
	let current = initial;
	return { get: () => current, [W]: (value) => { current = value; } };
}

/** An engine on an otherwise empty plane, with no profile files to read. */
function mountEngine() {
	const ctx = new Context();
	ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
	const home = mkdtempSync(join(tmpdir(), 'cc-realm-'));
	ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
	return { ctx, engine: new CompactionControlEngine(ctx, {}) };
}

const signal = new AbortController().signal;

test('a host-plane engine stands down when the agent\'s realm runs its own policy engine', async () => {
	const host = mountEngine();
	const realm = mountEngine();
	let measured = 0;
	host.engine.contextWindowOf = () => { measured += 1; return Promise.resolve(1000); };
	const agent = { ctx: realm.ctx };
	// `ctx.get` returns cordis's traceable proxy around the service, not the instance.
	assert.notEqual(realm.ctx.get('compaction'), realm.engine, 'the realm resolves through a proxy');
	assert.equal(realm.ctx.get('compaction').constructor[Symbol.for('compactionControl.policyEngine')], true, 'the proxy still exposes the brand');
	assert.equal(host.engine.deferredToRealm(agent), true);
	assert.equal(await host.engine.compactIfNeeded(agent, 'pressure', signal), null, 'no decision: the realm engine acts');
	assert.equal(await host.engine.compactPressure(agent, { config: { provider: 'p', model: 'm' } }, signal, true), null, 'model-switch pricing stands down too');
	assert.equal(measured, 0, 'standing down costs no measurement');
	// The realm's own engine is not deferred to itself.
	assert.equal(realm.engine.deferredToRealm(agent), false);
});

test('a realm on the stock engine, the host plane itself, or an agent without a context keeps the host engine in charge', async () => {
	const host = mountEngine();
	let measured = 0;
	host.engine.contextWindowOf = () => { measured += 1; return Promise.resolve(1000); };
	// Stock engine in the realm: an unbranded `compaction` service.
	const stock = new Context();
	stock.provide('compaction', { compactNow() {}, compactIfNeeded() { return null; } });
	assert.equal(host.engine.deferredToRealm({ ctx: stock }), false);
	assert.equal(host.engine.deferredToRealm({ ctx: host.ctx }), false, 'this engine is the realm\'s engine');
	assert.equal(host.engine.deferredToRealm({ ctx: undefined }), false);
	assert.equal(host.engine.deferredToRealm({ ctx: { get() { throw new Error('inactive'); } } }), false, 'an unreachable realm is not a deferral');
	// Enough of an agent for the gate to reach its first measurement.
	const agent = { ctx: stock, options: {}, session: { requestHeader: () => undefined } };
	await host.engine.compactIfNeeded(agent, 'pressure', signal).catch(() => {});
	assert.equal(measured, 1, 'the stock realm is served by the host engine, as before the takeover');
});

test('the brand survives a second copy of the package (constructor-level Symbol.for)', () => {
	const host = mountEngine();
	const foreign = { constructor: { [Symbol.for('compactionControl.policyEngine')]: true }, instanceToken: Symbol('other') };
	assert.equal(host.engine.deferredToRealm({ ctx: { get: (name) => (name === 'compaction' ? foreign : undefined) } }), true);
	const plain = { constructor: {}, instanceToken: host.engine.instanceToken };
	assert.equal(host.engine.deferredToRealm({ ctx: { get: (name) => (name === 'compaction' ? plain : undefined) } }), false);
});

test('the runtime report names the presets the takeover row rewrote', () => {
	const { ctx, engine } = mountEngine();
	const runtime = cell(undefined);
	ctx.provide('compactionControlPolicy', { current: () => ({ default: { threshold: 0.42 } }), runtimeRef: runtime });
	ctx.provide(PRESETS_SERVICE, { status: 'done', presets: [{ id: 'preset-standard', status: 'taken-over' }], takenOver: ['standard'] });
	engine.reloadPolicy();
	assert.deepEqual(runtime.get().presets, ['standard']);
	// The takeover row finishes after the engine is up: its report must reach the
	// runtime cell without a session step happening first.
	const state = ctx.get(PRESETS_SERVICE);
	state.takenOver = ['standard', 'minimal'];
	const root = ctx?.[Symbol.for('cordis.root')] ?? ctx?.root ?? ctx;
	root.emit('compaction-control/presets', state);
	assert.deepEqual(runtime.get().presets, ['standard', 'minimal'], '★ re-published on the takeover event');
});

test('a preset realm found on the stock engine triggers one re-apply of the takeover', async () => {
	// The takeover row hooks the loader's re-sync, so this is the safety net for
	// a loader that changes under it: the host engine meets the realm on every
	// pre-step and is the only place that can notice.
	const host = mountEngine();
	let measured = 0;
	host.engine.contextWindowOf = () => { measured += 1; return Promise.resolve(1000); };
	const stock = new Context();
	stock.provide('compaction', { compactNow() {}, compactIfNeeded() { return null; } });
	let reapplied = 0;
	host.ctx.provide(PRESETS_SERVICE, { reapply: () => { reapplied += 1; return Promise.resolve({}); } });
	const agent = { ctx: stock, options: {}, session: { requestHeader: () => undefined } };
	await host.engine.compactIfNeeded(agent, 'pressure', signal).catch(() => {});
	await host.engine.compactIfNeeded(agent, 'pressure', signal).catch(() => {});
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(reapplied, 1, 'once per realm, not once per step');
	assert.equal(measured, 2, 'the host engine keeps serving the session meanwhile');
	// Without the takeover row installed there is nothing to re-apply.
	const bare = mountEngine();
	bare.engine.contextWindowOf = () => Promise.resolve(1000);
	await bare.engine.compactIfNeeded(agent, 'pressure', signal).catch(() => {});
	assert.equal(bare.ctx.get(PRESETS_SERVICE), undefined);
});
