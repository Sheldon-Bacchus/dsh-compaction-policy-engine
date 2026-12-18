import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Context } from '@deepseek-ai/cordis';
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { CompactionControlEngine, POLICY_SERVICE } from '../lib/index.js';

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
