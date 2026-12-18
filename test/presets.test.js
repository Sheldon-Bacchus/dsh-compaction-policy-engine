import assert from 'node:assert/strict';
import test from 'node:test';
import { Context } from '@deepseek-ai/cordis';
import { POLICY_ENGINE, PRESET_PLUGIN, STOCK_ENGINE, apply, name, takeOverPlugins, takeOverPresets } from '../lib/presets.js';

/** The shape of dsh-web-app 0.2.2 `presets/standard.patch.yml`, trimmed to the compaction group. */
function standardPreset() {
	return [
		{ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'You are {{model}}.' } },
		{
			id: 'compaction',
			name: 'cordis:group',
			group: true,
			isolate: { compaction: true, toolResultPruner: true },
			config: [
				{ id: 'compaction-basic', name: STOCK_ENGINE },
				{ id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
				{ id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 8192 } },
			],
		},
		{ id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash', disabled: { __jsExpr: 'process.platform === "win32"' } },
	];
}

const compactionGroup = (plugins) => plugins.find((row) => row.id === 'compaction');

test('the stock engine inside an isolated compaction group becomes the policy engine row', () => {
	const plugins = standardPreset();
	const result = takeOverPlugins(plugins);
	assert.equal(result.untouched, false, 'the list must change');
	assert.deepEqual(result.replaced, ['compaction-basic']);
	const group = compactionGroup(result.plugins);
	assert.deepEqual(group.config[0], { id: 'compaction-control', name: POLICY_ENGINE });
	assert.equal(group.config[1], compactionGroup(plugins).config[1], 'siblings are passed through by reference');
	assert.equal(group.config[2], compactionGroup(plugins).config[2], 'the pruner stays in the group');
	assert.equal(group.isolate.toolResultPruner, true, 'the other isolation is kept');
	assert.equal(result.plugins[0], plugins[0], 'rows outside the group are untouched');
	assert.deepEqual(result.plugins[2].disabled, { __jsExpr: 'process.platform === "win32"' }, '!!js nodes survive as plain objects');
	assert.equal(plugins[1].config[0].name, STOCK_ENGINE, 'the input is not mutated');
});

test('a preset that already runs this engine is left alone', () => {
	const plugins = standardPreset();
	compactionGroup(plugins).config[0] = { id: 'compaction-control', name: POLICY_ENGINE };
	const result = takeOverPlugins(plugins);
	assert.equal(result.untouched, true);
	assert.deepEqual(result.ours, ['compaction-control']);
	assert.equal(result.plugins, plugins);
});

test('a preset without an isolated compaction group has nothing to take over', () => {
	const plugins = [{ id: 'persona', name: '@deepseek-ai/dsh-persona' }];
	const result = takeOverPlugins(plugins);
	assert.equal(result.untouched, true);
	assert.deepEqual(result.replaced, []);
	assert.deepEqual(result.ours, []);
	assert.equal(takeOverPlugins(undefined).untouched, true, 'a preset with no plugins list is not an error');
});

test('a stock engine that is not isolated is left alone — that is a custom composition, not the built-in shape', () => {
	const plugins = [{ id: 'compaction', name: 'cordis:group', group: true, config: [{ id: 'compaction-basic', name: STOCK_ENGINE }] }];
	assert.equal(takeOverPlugins(plugins).untouched, true);
});

test("a stock engine that carried a config is reported — those keys do not carry over", () => {
	const plugins = standardPreset();
	compactionGroup(plugins).config[0] = { id: 'compaction-basic', name: STOCK_ENGINE, config: { auto: true, retainRatio: 0.2 } };
	const result = takeOverPlugins(plugins);
	assert.deepEqual(result.stockConfig, [{ group: 'compaction', id: 'compaction-basic', keys: ['auto', 'retainRatio'] }]);
	assert.deepEqual(compactionGroup(result.plugins).config[0], { id: 'compaction-control', name: POLICY_ENGINE }, 'no stock keys leak into the engine row');
});

test('explicitly disabled, externally scheduled and ambiguous compaction groups remain intact', () => {
	for (const change of [{ disabled: true }, { config: { auto: false } }, { disabled: { __jsExpr: 'flag' } }]) {
		const plugins = standardPreset();
		Object.assign(compactionGroup(plugins).config[0], change);
		assert.equal(takeOverPlugins(plugins).plugins, plugins);
	}
	const mixed = standardPreset();
	compactionGroup(mixed).config.push({ name: POLICY_ENGINE });
	assert.equal(takeOverPlugins(mixed).plugins, mixed);
});

test('bili guard prevents both loader takeover and patch-context reapplication', async () => {
	const ctx = new Context();
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	const [entry] = [...loader.entries()];
	entry.options.inject = ['biliBasicCompactionPolicy'];
	ctx.provide('loader', loader);
	apply(ctx);
	const root = ctx[Symbol.for('cordis.root')] ?? ctx.root ?? ctx;
	for (const mounted of [false, true]) {
		if (mounted) {
			delete entry.options.inject;
			ctx.provide('biliBasicCompactionPolicy', { owner: 'billion-context' });
		}
		const report = await ctx.get('compactionControlPresets').reapply();
		assert.equal(report.presets[0].status, 'external-policy');
		await root.waterfall('loader/patch-context', entry, () => {});
		assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, STOCK_ENGINE);
		assert.equal(loader.updates.length, 0);
	}
});

test('external scheduling ownership survives initial takeover and patch-context resync', async () => {
	const plugins = standardPreset();
	compactionGroup(plugins).config[0].config = { externalScheduler: true, retainRatio: 0.4 };
	const loader = fakeLoader({ 'preset-standard': plugins });
	const ctx = new Context();
	ctx.provide('loader', loader);
	apply(ctx);
	await ctx.get('compactionControlPresets').reapply();
	const [entry] = [...loader.entries()];
	assert.deepEqual(compactionGroup(entry.options.config.plugins).config[0].config, { preset: 'standard', externalScheduler: true });
	entry.options.config.plugins = standardPreset();
	compactionGroup(entry.options.config.plugins).config[0].config = { externalScheduler: false };
	const root = ctx[Symbol.for('cordis.root')] ?? ctx.root ?? ctx;
	await root.waterfall('loader/patch-context', entry, () => {});
	assert.deepEqual(compactionGroup(entry.options.config.plugins).config[0].config, { preset: 'standard', externalScheduler: false });
});

test('guard changes are checked again on takeover and every resync', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	const [entry] = [...loader.entries()];
	let mounted = true;
	const services = { loader };
	const listeners = {};
	const cleanups = [];
	const ctx = {
		provide(key, value) { services[key] = value; },
		get(key) { return key === 'biliBasicCompactionPolicy' ? (mounted ? {} : undefined) : services[key]; },
		effect(fn) { cleanups.push(fn()); },
		on(event, fn) { listeners[event] = fn; return () => delete listeners[event]; },
		emit() {},
	};
	apply(ctx);
	const state = services.compactionControlPresets;
	assert.equal((await state.reapply()).presets[0].status, 'external-policy');
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, STOCK_ENGINE);
	mounted = false;
	assert.equal((await state.reapply()).presets[0].status, 'taken-over');
	entry.options.config.plugins = standardPreset();
	entry.options.inject = { biliBasicCompactionPolicy: true };
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, STOCK_ENGINE);
	delete entry.options.inject;
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, POLICY_ENGINE);
	mounted = true;
	entry.options.config.plugins = standardPreset();
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, STOCK_ENGINE);
	assert.equal(state.reapplied, 1);
	cleanups.forEach((cleanup) => cleanup());
});

test('takeover configuration overrides host scheduling ownership on initial takeover and resync', async () => {
	for (const override of [undefined, false]) {
		const loader = fakeLoader({ 'preset-standard': standardPreset() });
		const services = { loader, compaction: { externalScheduler: true } };
		const listeners = {};
		const cleanups = [];
		const ctx = {
			provide(key, value) { services[key] = value; }, get(key) { return services[key]; },
			effect(fn) { cleanups.push(fn()); },
			on(event, fn) { listeners[event] = fn; return () => delete listeners[event]; }, emit() {},
		};
		apply(ctx, override === undefined ? {} : { externalScheduler: override });
		await services.compactionControlPresets.reapply();
		const [entry] = [...loader.entries()];
		const expected = override ?? true;
		assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, expected);
		services.compaction.externalScheduler = false;
		entry.options.config.plugins = standardPreset();
		compactionGroup(entry.options.config.plugins).config[0].config = { externalScheduler: true };
		listeners['loader/patch-context'](entry, () => {});
		assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, override === false ? false : true, 'explicit takeover wins; an unproven live false does not override stock');
		cleanups.forEach((cleanup) => cleanup());
	}
});

test('host default false preserves stock true, while explicit host false wins, on takeover and resync', async () => {
	for (const explicitHost of [false, true]) {
		const plugins = standardPreset();
		compactionGroup(plugins).config[0].config = { externalScheduler: true };
		const loader = fakeLoader({ 'preset-standard': plugins });
		const entries = [...loader.entries()];
		const host = { options: { id: 'host', name: POLICY_ENGINE, config: explicitHost ? { externalScheduler: false } : {} } };
		loader.entries = function* () { yield host; yield* entries; };
		const services = { loader, compaction: { externalScheduler: false } };
		const listeners = {};
		const cleanups = [];
		const ctx = { provide(key, value) { services[key] = value; }, get(key) { return services[key]; },
			effect(fn) { cleanups.push(fn()); }, on(event, fn) { listeners[event] = fn; return () => {}; }, emit() {} };
		apply(ctx);
		await services.compactionControlPresets.reapply();
		const entry = entries[0];
		assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, !explicitHost);
		entry.options.config.plugins = standardPreset();
		compactionGroup(entry.options.config.plugins).config[0].config = { externalScheduler: true };
		listeners['loader/patch-context'](entry, () => {});
		assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, !explicitHost);
		cleanups.forEach((cleanup) => cleanup());
	}
});

test('unmounted host engine row supplies scheduling ownership', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	const entries = [...loader.entries()];
	const include = { options: { id: 'include', name: 'cordis:include' } };
	const parentOf = (entry) => ({ ctx: { fiber: { entry } } });
	const host = { options: { id: 'custom-host', name: POLICY_ENGINE, config: { externalScheduler: true } }, parent: parentOf(include) };
	const nestedPreset = { options: { name: PRESET_PLUGIN }, parent: parentOf(include) };
	const nested = { options: { id: 'nested', name: POLICY_ENGINE, config: { externalScheduler: false } }, parent: parentOf(nestedPreset) };
	const isolated = { options: { name: 'cordis:group', isolate: { compaction: true } }, parent: parentOf(include) };
	const nestedIsolated = { options: { id: 'isolated', name: POLICY_ENGINE, config: { externalScheduler: false } }, parent: parentOf(isolated) };
	let ambiguous = false;
	const secondHost = { options: { id: 'other-host', name: POLICY_ENGINE, config: { externalScheduler: false } }, parent: parentOf(include) };
	loader.entries = function* () { yield nested; yield nestedIsolated; yield host; if (ambiguous) yield secondHost; yield* entries; };
	const services = { loader };
	const listeners = {};
	const cleanups = [];
	const ctx = { provide(key, value) { services[key] = value; }, get(key) { return services[key]; },
		effect(fn) { cleanups.push(fn()); }, on(event, fn) { listeners[event] = fn; return () => {}; }, emit() {} };
	apply(ctx);
	await services.compactionControlPresets.reapply();
	const entry = entries[0];
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, true);
	host.options.config.externalScheduler = false;
	entry.options.config.plugins = standardPreset();
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, false);
	ambiguous = true;
	entry.options.config.plugins = standardPreset();
	listeners['loader/patch-context'](entry, () => {});
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].config.externalScheduler, true, 'ambiguous hosts fail closed against duplicate automatic scheduling');
	cleanups.forEach((cleanup) => cleanup());
});

function fakeLoader(presets) {
	const updates = [];
	const store = {};
	for (const [id, plugins] of Object.entries(presets)) {
		const entry = {
			options: { id, name: PRESET_PLUGIN, config: { id: id.replace(/^preset-/, ''), plugins } },
			async update(options) {
				updates.push({ id, options });
				Object.assign(this.options.config, options.config);
			},
		};
		store[id] = entry;
	}
	// The real loader keeps the composition behind a `cordis:include` row: the
	// top-level store holds one entry, and everything else is reachable only
	// through `entries()`, which walks nested subtrees.
	const nested = { ...store, unrelated: { options: { id: 'unrelated', name: '@deepseek-ai/dsh-tool-bash' }, async update() { throw new Error('must not touch unrelated rows'); } } };
	return {
		store: { 'cordis:include': { options: { id: 'cordis:include', name: 'cordis:include' } } },
		updates,
		async await() {},
		*entries() { yield* Object.values(nested); },
	};
}

test('takeOverPresets rewrites only the presets that need it, once', async () => {
	const already = standardPreset();
	compactionGroup(already).config[0] = { id: 'compaction-control', name: POLICY_ENGINE };
	const loader = fakeLoader({ 'preset-standard': standardPreset(), 'preset-minimal': [{ id: 'persona', name: '@deepseek-ai/dsh-persona' }], 'preset-custom': already });
	const lines = [];
	const report = await takeOverPresets(loader, { log: (line) => lines.push(line), settleMs: 50 });
	assert.deepEqual(report.takenOver, ['standard'], 'the registry preset id, not the loader row id');
	assert.deepEqual(report.presets, [
		{ id: 'preset-standard', status: 'taken-over' },
		{ id: 'preset-minimal', status: 'no-compaction-group' },
		{ id: 'preset-custom', status: 'already-ours' },
	]);
	assert.equal(loader.updates.length, 1, 'one entry update, nothing else');
	assert.equal(loader.updates[0].id, 'preset-standard');
	assert.equal(compactionGroup(loader.updates[0].options.config.plugins).config[0].name, POLICY_ENGINE);
	assert.deepEqual(compactionGroup(loader.updates[0].options.config.plugins).config[0].config, { preset: 'standard' }, 'the realm engine is told which preset it serves');
	assert.ok(lines.includes('presets: preset-standard taken-over (compaction-basic → compaction-control)'), lines.join('\n'));
	// Second start of the same composition: nothing left to do, no further updates.
	const again = await takeOverPresets(loader, { log: () => {}, settleMs: 50 });
	assert.equal(loader.updates.length, 1, 'idempotent: the rewritten preset is already ours');
	assert.deepEqual(again.presets.map((row) => row.status), ['already-ours', 'no-compaction-group', 'already-ours']);
});

test('without the preset plugin anywhere (headless) there is nothing to do and nothing is touched', async () => {
	const loader = fakeLoader({});
	const lines = [];
	const report = await takeOverPresets(loader, { log: (line) => lines.push(line), settleMs: 50 });
	assert.equal(report.status, 'no-presets');
	assert.deepEqual(lines, ['presets: no agent presets in this composition (headless?); nothing to take over'], 'a no-op is stated once, not left to guess');
	assert.deepEqual(report.presets, []);
});

test('a host tree that never settles does not keep the presets on the stock engine', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	loader.await = () => new Promise(() => {});
	const lines = [];
	const report = await takeOverPresets(loader, { log: (line) => lines.push(line), settleMs: 20 });
	assert.deepEqual(report.takenOver, ['standard'], 'the registry preset id, not the loader row id');
	assert.ok(lines.some((line) => /did not settle/.test(line)), lines.join('\n'));
});

test('the row publishes its outcome and applies the takeover once mounted', async () => {
	const ctx = new Context();
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	ctx.provide('loader', loader);
	apply(ctx);
	for (let attempt = 0; attempt < 50; ctx.get(name) === undefined && attempt++) await new Promise((resolve) => setTimeout(resolve, 5));
	let state = ctx.get('compactionControlPresets');
	for (let attempt = 0; attempt < 50 && state?.status === 'pending'; attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	assert.equal(state.status, 'done');
	assert.deepEqual(state.takenOver, ['standard']);
	assert.equal(loader.updates.length, 1);
});

test('without a loader the row says so instead of throwing', async () => {
	const ctx = new Context();
	apply(ctx);
	await new Promise((resolve) => setTimeout(resolve, 20));
	const state = ctx.get('compactionControlPresets');
	assert.equal(state.status, 'no-loader');
});

test('a composition re-sync cannot put a preset back on the stock engine: the swap is re-made inside the loader hook', async () => {
	// 2026-12-01, real host: dismissing the welcome notice persisted a setting,
	// the include row re-applied bundles + patch file, and every `preset-*` entry
	// was handed its stock options again — the next `/compact` in a new standard
	// session ran the stock engine (65536-token summary, no policy).
	const ctx = new Context();
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	ctx.provide('loader', loader);
	apply(ctx);
	await new Promise((resolve) => setTimeout(resolve, 20));
	// What the include row does on re-sync: the stock options, again.
	const entry = [...loader.entries()].find((row) => row.options.id === 'preset-standard');
	entry.options.config = { id: 'standard', plugins: standardPreset() };
	const root = ctx?.[Symbol.for('cordis.root')] ?? ctx?.root ?? ctx;
	let next = 0;
	const result = await root.waterfall('loader/patch-context', entry, () => {
		next += 1;
		return 'restarted';
	});
	assert.equal(result, 'restarted', 'the loader still runs its own update');
	assert.equal(next, 1);
	assert.equal(compactionGroup(entry.options.config.plugins).config[0].name, POLICY_ENGINE, '★ but on the policy engine, not the stock one');
	assert.deepEqual(entry.options.config.plugins[0], standardPreset()[0], 'the rest of the preset is whatever the re-sync carried');
	assert.equal(ctx.get('compactionControlPresets').reapplied, 1);
	// A row that is not a preset, or a preset already ours, passes through untouched.
	const other = { options: { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash', config: { a: 1 } } };
	await root.waterfall('loader/patch-context', other, () => {});
	assert.deepEqual(other.options.config, { a: 1 });
	await root.waterfall('loader/patch-context', entry, () => {});
	assert.equal(ctx.get('compactionControlPresets').reapplied, 1, 'already ours: nothing to re-apply');
	assert.equal(typeof ctx.get('compactionControlPresets').reapply, 'function');
});

test('reapply() re-runs the takeover on demand and stays idempotent', async () => {
	const ctx = new Context();
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	ctx.provide('loader', loader);
	apply(ctx);
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.equal(loader.updates.length, 1, 'first pass');
	await ctx.get('compactionControlPresets').reapply();
	assert.equal(loader.updates.length, 1, 'nothing left to do');
	// The re-sync put the stock row back behind the loader's back.
	const entry = Object.fromEntries([...loader.entries()].map((e) => [e.options.id, e]))['preset-standard'];
	entry.options.config.plugins = standardPreset();
	const report = await ctx.get('compactionControlPresets').reapply();
	assert.deepEqual(report.takenOver, ['standard'], 'the registry preset id, not the loader row id');
	assert.equal(loader.updates.length, 2, '★ taken over again');
});

test('disposal cancels a pending settle, reapply, publication and timer', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	let release;
	let started;
	const waiting = new Promise((resolve) => { started = resolve; });
	loader.await = () => { started(); return new Promise((resolve) => { release = resolve; }); };
	const cleanups = [];
	const events = [];
	const services = { loader };
	const ctx = {
		provide(key, value) { services[key] = value; },
		get(key) { return services[key]; },
		effect(fn) { cleanups.push(fn()); },
		on() { return () => {}; },
		emit(...args) { events.push(args); },
	};
	apply(ctx);
	await waiting;
	const state = services.compactionControlPresets;
	const pending = state.reapply();
	cleanups.forEach((cleanup) => cleanup());
	assert.equal(await pending, undefined);
	release();
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(await state.reapply(), undefined);
	assert.equal(loader.updates.length, 0);
	assert.equal(state.status, 'pending');
	assert.deepEqual(events, []);
});

test('real Cordis fiber disposal cancels an outstanding loader settle', async () => {
	const ctx = new Context();
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	let release;
	let started;
	const waiting = new Promise((resolve) => { started = resolve; });
	loader.await = () => { started(); return new Promise((resolve) => { release = resolve; }); };
	ctx.provide('loader', loader);
	const fiber = ctx.plugin({ name: 'presets-test', apply });
	await fiber.await();
	await waiting;
	const state = ctx.get('compactionControlPresets');
	await fiber.dispose();
	release();
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(loader.updates.length, 0);
	assert.equal(state.status, 'pending');
	assert.equal(await state.reapply(), undefined);
});

test('disposal during an update prevents subsequent updates and publication', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset(), 'preset-minimal': standardPreset() });
	const first = [...loader.entries()][0];
	let release;
	let started;
	const waiting = new Promise((resolve) => { started = resolve; });
	first.update = () => { started(); return new Promise((resolve) => { release = resolve; }); };
	const controller = new AbortController();
	const lines = [];
	const pending = takeOverPresets(loader, { signal: controller.signal, log: (line) => lines.push(line) });
	await waiting;
	controller.abort();
	release();
	const report = await pending;
	assert.equal(report.status, 'aborted');
	assert.equal(loader.updates.length, 0);
	assert.deepEqual(lines, []);
});

test('concurrent reapply calls share one takeover', async () => {
	const loader = fakeLoader({ 'preset-standard': standardPreset() });
	let release;
	let calls = 0;
	loader.await = () => { calls++; return new Promise((resolve) => { release = resolve; }); };
	const services = { loader };
	const cleanups = [];
	const ctx = { provide(key, value) { services[key] = value; }, get(key) { return services[key]; }, effect(fn) { cleanups.push(fn()); }, on() { return () => {}; }, emit() {} };
	apply(ctx);
	const state = services.compactionControlPresets;
	const first = state.reapply();
	const second = state.reapply();
	assert.equal(calls, 1);
	release();
	await Promise.all([first, second]);
	assert.equal(loader.updates.length, 1);
	cleanups.forEach((cleanup) => cleanup());
});
