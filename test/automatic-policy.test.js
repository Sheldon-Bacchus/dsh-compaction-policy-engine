import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Context } from '@deepseek-ai/cordis';
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { CompactionControlEngine, POLICY_SERVICE, plainConfig } from '../lib/index.js';

const signal = new AbortController().signal;
const target = { provider: 'AntiGravity', model: 'M' };
const other = { provider: 'other', model: 'M' };
const routes = { auto: false, providers: { antigravity: { auto: true, threshold: 0.6 } } };

function mount(t, config = {}, live) {
	const ctx = new Context();
	ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
	const home = mkdtempSync(join(tmpdir(), 'cc-auto-'));
	ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
	if (live) ctx.provide(POLICY_SERVICE, { current: live });
	const events = [];
	const on = ctx.on.bind(ctx);
	ctx.on = (event, ...args) => { events.push(event); return on(event, ...args); };
	const engine = new CompactionControlEngine(ctx, config);
	engine.contextWindowOf = async () => 200_000;
	t.after(() => {
		engine._settingsFileWatcher?.();
		engine._patchFileWatcher?.();
		rmSync(home, { recursive: true, force: true });
	});
	const agent = (config) => ({ ctx, options: {}, session: { requestHeader: () => ({ config }), surface: { replaceGeneration: 0 } } });
	const step = (agent, modelSelection = agent.session.requestHeader().config, cancel = signal) =>
		ctx.waterfall('agent/pre-step', { agent, signal: cancel, modelSelection }, () => 'next');
	const overflow = (agent, cancel = signal) => ctx.waterfall('agent/request-error', {
		agent, signal: cancel, failure: { code: 'CONTEXT_WINDOW_EXCEEDED' },
	}, () => 'next');
	return { ctx, engine, events, agent, step, overflow };
}

test('external scheduling is immutable across overlays; explicit pressure, force and switch stay callable', async (t) => {
	let document = routes;
	const row = plainConfig(CompactionControlEngine.Config({ externalScheduler: true, auto: false }));
	const { ctx, engine, events, agent, step, overflow } = mount(t, row, () => document);
	const a = agent(other);
	assert.deepEqual(events.filter((name) => ['agent/pre-step', 'agent/request-error', 'agent/request'].includes(name)), []);
	document = { auto: true, providers: { antigravity: { auto: true, threshold: 0.6 } } };
	assert.equal(engine.reloadPolicy(), true);
	assert.equal(ctx.compaction.config.auto, false);
	assert.equal(await step(a, target), 'next');
	assert.equal(await overflow(a), 'next');
	const calls = [];
	t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async function (_, trigger) { calls.push(trigger); return null; });
	t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function (_, header, passed, strict) {
		assert.equal(passed, signal);
		calls.push([header.config.provider, this.config.thresholdRatio, strict]);
		return null;
	});
	await Promise.all([ctx.compaction.compactIfNeeded(a, 'pressure', signal), ctx.compaction.compactIfNeeded(a, 'context-overflow', signal)]);
	await ctx.compaction.compactPressure(a, { config: target }, signal, false);
	assert.deepEqual(calls, ['pressure', 'context-overflow', ['AntiGravity', 0.6, false]]);
	assert.equal(ctx.compaction.config.auto, false);
});

test('one set of listeners follows live route overrides and isolates concurrent agents', async (t) => {
	let document = { auto: false };
	const { engine, events, agent, step } = mount(t, {}, () => document);
	const calls = [];
	engine.compactIfNeeded = async (a) => { calls.push(a.session.requestHeader().config); return null; };
	assert.equal(await step(agent(target)), 'next');
	document = routes;
	await Promise.all([step(agent(other)), step(agent(target)), step(agent(target), target, AbortSignal.abort())]);
	assert.equal(engine.config.auto, true, 'reserve the realm for the policy owner, not the last route');
	document = { ...routes, models: [{ provider: 'ANTIGRAVITY', model: 'M', auto: false }] };
	await step(agent(target));
	document = { auto: false };
	await step(agent(target));
	assert.equal(engine.config.auto, false);
	assert.deepEqual(calls, [target]);
	assert.equal(events.filter((event) => event === 'agent/pre-step').length, 1);
});

test('model switches use proposed policy on both DSH request and pre-step versions', async (t) => {
	const { ctx, agent, step, events } = mount(t, routes);
	const calls = [];
	t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function (_, header, passed, strict) {
		calls.push([header.config.provider, this.config.thresholdRatio, strict]);
		return null;
	});
	const change = (a, config) => events.includes('agent/request')
		? ctx.waterfall('agent/request', { agent: a, signal }, () => config) : step(a, config);
	await Promise.all([change(agent(other), target), change(agent(target), other)]);
	assert.deepEqual(calls, [['AntiGravity', 0.6, true]]);
});

test('switch pressure and summarization resolve the same proposed target', async (t) => {
 const { engine, agent } = mount(t, { providers: { antigravity: { summarizationModel: 'summary/new' }, other: { summarizationModel: 'summary/old' } } });
 engine.resolveEffort = async () => undefined;
 engine.thinkingControlOf = async () => undefined;
 engine.logThinkingControl = () => {};
 let used;
 t.mock.method(BasicCompactionEngine.prototype, 'summarize', async function () { used = this.config.summarizationModel; });
 t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function (a) { return this.summarize({}, a, signal); });
 await engine.compactPressure(agent(other), { config: target }, signal, false);
 assert.equal(used, 'new');
});

test('overflow honors per-route limits, durable progress, cancellation and idle reset', async (t) => {
	const { ctx, engine, agent, overflow } = mount(t, { ...routes, default: { maxOverflowRetries: 0 },
		providers: { antigravity: { auto: true, maxOverflowRetries: 2 } } });
	const a = agent(target);
	let calls = 0;
	engine.compactIfNeeded = async (current, trigger) => {
		assert.equal(trigger, 'context-overflow');
		if (++calls > 1) current.session.surface.replaceGeneration++;
		return null;
	};
	assert.equal(await overflow(agent(other)), 'next');
	assert.equal(await overflow(a, AbortSignal.abort()), 'next');
	assert.equal(await overflow(a), 'next');
	assert.deepEqual(await overflow(a), { kind: 'retry' });
	assert.deepEqual(await overflow(a), { kind: 'retry' });
	assert.equal(await overflow(a), 'next');
	ctx.emit('agent/status', { agent: a, status: 'idle' });
	assert.deepEqual(await overflow(a), { kind: 'retry' });
	assert.equal(calls, 4);
});

test('automatic callbacks leave other engines and the billion-context gate alone', async (t) => {
	const { ctx, engine, agent, step } = mount(t);
	const a = agent(target);
	let calls = 0;
	engine.compactIfNeeded = async () => { calls++; return null; };
	await step({ ...a, ctx: { get: () => ({ config: { auto: false } }) } });
 ctx.provide('biliBasicCompactionPolicy', { owner: 'billion-context' });
 engine.syncOwnership();
 assert.equal(engine.config.auto, false);
	await step(a);
	assert.equal(calls, 0);
});

test('automatic work rechecks policy and route after asynchronous window lookup', async (t) => {
	let document = routes;
	const { engine, agent, step } = mount(t, {}, () => document);
	let release;
	engine.contextWindowOf = () => new Promise((resolve) => { release = resolve; });
	let calls = 0;
	t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async () => { calls++; return null; });
	const a = agent(target);
	const pending = step(a);
	await Promise.resolve();
	document = { auto: false };
	engine.reloadPolicy();
	release(200000);
	await pending;
	assert.equal(calls, 0);
});

test('automatic switch rechecks ownership after asynchronous window lookup', async (t) => {
	const { ctx, engine, agent, step, events } = mount(t, routes);
	let release;
	engine.contextWindowOf = () => new Promise((resolve) => { release = resolve; });
	let calls = 0;
	t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => { calls++; return null; });
	const a = agent(other);
	const pending = events.includes('agent/request')
		? ctx.waterfall('agent/request', { agent: a, signal }, () => target) : step(a, target);
	await Promise.resolve();
	ctx.provide('biliBasicCompactionPolicy', { owner: 'billion-context' });
	release(200000);
	await assert.rejects(pending, { code: 'MODEL_SWITCH_COMPACTION_FAILED' });
	assert.equal(calls, 0);
});

test('automatic pressure rechecks policy after parent model lookup', async (t) => {
	let document = routes;
	const { ctx, engine, agent, step } = mount(t, {}, () => document);
	let release;
	ctx.provide('llm', { resolveModelInfo: () => new Promise((resolve) => { release = resolve; }) });
	let proceeded = 0;
	t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async function () {
		await this.ctx.llm.resolveModelInfo();
		proceeded++;
		return null;
	});
	const pending = step(agent(target));
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(typeof release, 'function');
	document = { auto: false };
	engine.reloadPolicy();
	release({});
	await pending;
	assert.equal(proceeded, 0);
});

test('concurrent proposed headers keep policy, meter and pressure scoped to each call', async (t) => {
	const { ctx, engine, agent } = mount(t, { providers: { antigravity: { threshold: 0.6 }, other: { threshold: 0.9 } } });
	const measurements = [];
	const meter = { measure: (session, header) => { measurements.push([session, header]); return {}; } };
	ctx.provide('tokenMeter', meter);
	const a = agent(other);
	const b = agent(target);
	const headerA = { config: target, marker: 'A' };
	const headerB = { config: other, marker: 'B' };
	const explicit = { marker: 'explicit' };
	const seen = [];
	let entered = 0;
	let release;
	const gate = new Promise((resolve) => { release = resolve; });
	t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function (_agent, header) {
		seen.push([header.marker, this.config.thresholdRatio]);
	});
	t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async function (current) {
		if (++entered === 2) release();
		await gate;
		this.ctx.tokenMeter.measure(current.session);
		this.ctx.tokenMeter.measure(current.session, explicit);
		this.ctx.tokenMeter.measure({}, undefined);
		await this.compactPressure(current, { marker: 'parent' }, signal, true);
		return null;
	});
	await Promise.all([engine.compactIfNeeded(a, 'context-overflow', signal, headerA), engine.compactIfNeeded(b, 'context-overflow', signal, headerB)]);
	assert.deepEqual(seen.sort(), [['A', 0.6], ['B', 0.9]]);
	assert.equal(measurements.find(([session]) => session === a.session)[1], headerA);
	assert.equal(measurements.find(([session]) => session === b.session)[1], headerB);
	assert.equal(measurements.filter(([, header]) => header === explicit).length, 0);
	assert.equal(measurements.filter(([, header]) => header === undefined).length, 2);
	assert.equal(ctx.tokenMeter, meter, 'the shared meter is unchanged');
});

test('bubbled automatic callbacks have exactly one realm scheduler owner', async (t) => {
	const host = mount(t, routes);
	const realm = mount(t, routes);
	const a = realm.agent(target);
	const calls = [];
	host.engine.compactIfNeeded = async () => { calls.push('host'); return null; };
	realm.engine.compactIfNeeded = async () => { calls.push('realm'); return null; };
	await Promise.all([host.step(a), realm.step(a)]);
	assert.deepEqual(calls, ['realm']);
});
