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

test('baseline and routed parent configs observe hot ownership changes', (t) => {
	let document = { auto: false };
	const { engine } = mount(t, {}, () => document);
	const baseline = engine.baselineParentConfig();
	const routed = engine.buildParentConfig(target, 200_000).config;
	assert.equal(baseline.auto, false);
	assert.equal(routed.auto, false);
	document = routes;
	assert.equal(baseline.auto, true);
	assert.equal(routed.auto, true);
	document = { auto: false };
	assert.equal(baseline.auto, false);
	assert.equal(routed.auto, false);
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

test('real switch pressure prices every measurement against the proposed header', async (t) => {
	const { ctx, engine, agent } = mount(t, routes);
	const a = agent(other);
	const header = { config: target };
	const seen = [];
	let reduced = false;
	a.session.surface.nodes = [1, 2];
	a.session.eventAt = (seq) => ({ seq, type: 'user/message' });
	ctx.provide('llm', { resolveModelInfo: async () => ({ context: { contextWindow: 200000 } }) });
	ctx.provide('tokenMeter', { measure(session, h) {
		seen.push(h);
		return { totalTokens: reduced ? 1 : 180000, nodes: [{ seq: 1, tokens: 90000 }, { seq: 2, tokens: 90000 }] };
	} });
	ctx.provide('toolResultPruner', { pruneSession() {} });
	engine.compactRegion = async function () {
		this.ctx.tokenMeter.measure(a.session); // transaction-internal unqualified measurement
		this.ctx.tokenMeter.measure(a.session, { config: other }); // explicitly stale header
		reduced = true;
		return {};
	};
	await engine.compactPressure(a, header, signal, true);
	assert.ok(seen.length >= 4);
	assert.ok(seen.every((h) => h === header));
});

test('explicit pressure cancellation during parent lookup prevents pruning', async (t) => {
	const { ctx, engine, agent } = mount(t, routes);
	const controller = new AbortController();
	let release, prunes = 0;
	ctx.provide('tokenMeter', { measure: () => ({ totalTokens: 180000, nodes: [] }) });
	ctx.provide('toolResultPruner', { pruneSession: () => prunes++ });
	ctx.provide('llm', { resolveModelInfo: () => new Promise((resolve) => { release = resolve; }) });
	const pending = engine.compactPressure(agent(other), { config: target }, controller.signal, true);
	await new Promise((resolve) => setImmediate(resolve));
	controller.abort();
	release({ context: { contextWindow: 200000 } });
	await assert.rejects(pending, { name: 'AbortError' });
	assert.equal(prunes, 0);
});

test('strict switch rejects stale policy instead of allowing the switch', async (t) => {
	let document = routes;
	const { ctx, engine, agent, step, events } = mount(t, {}, () => document);
	let release, prunes = 0;
	ctx.provide('tokenMeter', { measure: () => ({ totalTokens: 180000, nodes: [] }) });
	ctx.provide('toolResultPruner', { pruneSession: () => prunes++ });
	ctx.provide('llm', { resolveModelInfo: () => new Promise((resolve) => { release = resolve; }) });
	const a = agent(other);
	const pending = events.includes('agent/request')
		? ctx.waterfall('agent/request', { agent: a, signal }, () => target) : step(a, target);
	await new Promise((resolve) => setImmediate(resolve));
	document = { auto: false };
	engine.reloadPolicy();
	release({ context: { contextWindow: 200000 } });
	await assert.rejects(pending, (error) => error.code === 'MODEL_SWITCH_COMPACTION_FAILED');
	assert.equal(prunes, 0);
});

test('strict switch rejects policy changes while the compaction transaction is pending', async (t) => {
	let document = routes;
	const { ctx, engine, agent, step, events } = mount(t, {}, () => document);
	const a = agent(other);
	let release, reduced = false;
	a.session.surface.nodes = [1, 2];
	a.session.eventAt = (seq) => ({ seq, type: 'user/message' });
	ctx.provide('llm', { resolveModelInfo: async () => ({ context: { contextWindow: 200000 } }) });
	ctx.provide('tokenMeter', { measure: () => ({ totalTokens: reduced ? 1 : 180000,
		nodes: [{ seq: 1, tokens: 90000 }, { seq: 2, tokens: 90000 }] }) });
	engine.compactRegion = () => new Promise((resolve) => { release = () => { reduced = true; resolve({}); }; });
	const pending = events.includes('agent/request')
		? ctx.waterfall('agent/request', { agent: a, signal }, () => target) : step(a, target);
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(typeof release, 'function', 'the transaction has started');
	document = { auto: false };
	engine.reloadPolicy();
	release();
	await assert.rejects(pending, (error) => error.code === 'MODEL_SWITCH_COMPACTION_FAILED');
});

test('explicit strict pressure rejects live edits at every async boundary', async (t) => {
	for (const stage of ['window', 'parent', 'transaction']) {
		await t.test(stage, async (t) => {
			let document = routes;
			const { ctx, engine, agent } = mount(t, {}, () => document);
			let release, reached;
			const waiting = new Promise((resolve) => { reached = resolve; });
			const pause = () => new Promise((resolve) => { release = resolve; reached(); });
			if (stage === 'window') engine.contextWindowOf = async () => { await pause(); return 200000; };
			ctx.provide('llm', { resolveModelInfo: async () => { if (stage === 'parent') await pause(); return {}; } });
			t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function () {
				if (stage === 'parent') await this.ctx.llm.resolveModelInfo();
				if (stage === 'transaction') await pause();
				return null;
			});
			const pending = engine.compactPressure(agent(other), { config: target }, signal, true);
			await waiting;
			document = { auto: false, default: { threshold: 0.4 } };
			release();
			await assert.rejects(pending, /policy changed during evaluation/);
		});
	}
});

test('companion removal refreshes cached policy and ownership, and remount reloads', (t) => {
	const { engine } = mount(t, { auto: false, default: { threshold: 0.7 } }, () => routes);
	const live = engine.livePolicy.bind(engine);
	let mounted = true;
	engine.livePolicy = () => mounted ? live() : undefined;
	assert.equal(engine.policyFor(target).auto, true);
	assert.equal(engine.config.auto, true);
	mounted = false;
	assert.equal(engine.config.auto, false);
	assert.equal(engine.policyFor(target).auto, false);
	assert.equal(engine.policyFor(target).thresholdRatio, 0.7);
	mounted = true;
	assert.equal(engine.config.auto, true);
	assert.equal(engine.policyFor(target).auto, true);
});

test('strict pressure rejects companion removal at every async boundary', async (t) => {
	for (const stage of ['window', 'parent', 'transaction']) {
		await t.test(stage, async (t) => {
			const { ctx, engine, agent } = mount(t, { auto: false }, () => routes);
			const live = engine.livePolicy.bind(engine);
			let mounted = true, release, reached;
			engine.livePolicy = () => mounted ? live() : undefined;
			const waiting = new Promise((resolve) => { reached = resolve; });
			const pause = () => new Promise((resolve) => { release = resolve; reached(); });
			if (stage === 'window') engine.contextWindowOf = async () => { await pause(); return 200000; };
			ctx.provide('llm', { resolveModelInfo: async () => { if (stage === 'parent') await pause(); return {}; } });
			t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function () {
				if (stage === 'parent') await this.ctx.llm.resolveModelInfo();
				if (stage === 'transaction') await pause();
				return null;
			});
			const pending = engine.compactPressure(agent(other), { config: target }, signal, true);
			await waiting;
			mounted = false;
			release();
			await assert.rejects(pending, /policy changed during evaluation/);
			assert.equal(engine.config.auto, false);
		});
	}
});

test('aborted explicit overflow does not heal or defer', async (t) => {
	const { engine, agent } = mount(t, routes);
	let healed = false;
	engine.healStockRealm = () => { healed = true; };
	engine.deferredToRealm = () => true;
	await assert.rejects(engine.compactIfNeeded(agent(target), 'context-overflow', AbortSignal.abort()), { name: 'AbortError' });
	assert.equal(healed, false);
});
