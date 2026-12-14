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
	compactionGroup(plugins).config[0] = { id: 'compaction-basic', name: STOCK_ENGINE, config: { auto: false, retainRatio: 0.2 } };
	const result = takeOverPlugins(plugins);
	assert.deepEqual(result.stockConfig, [{ group: 'compaction', id: 'compaction-basic', keys: ['auto', 'retainRatio'] }]);
	assert.deepEqual(compactionGroup(result.plugins).config[0], { id: 'compaction-control', name: POLICY_ENGINE }, 'no stock keys leak into the engine row');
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
