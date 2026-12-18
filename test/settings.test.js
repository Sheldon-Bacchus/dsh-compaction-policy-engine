/**
 * Tests for the settings seam: how the user's document reaches the engine.
 *
 * 2026-11-30, Win11 desktop: the engine ran on the 0.8 baseline for days while the
 * card read 42%. Two of its three config channels were dead — `installSection`
 * (the `settings` service API this module used to call) exists nowhere in
 * dsh 0.2.2, and `settings.yaml` is absent on profiles that ship the importer —
 * and the file poll that remained derived its own path and missed on Windows.
 * The old tests here passed because the harness faked a provider with that API.
 *
 * The seam is now a cordis service over the companion row's own config. The
 * loader resolves that config to volatile cells and updates them in place, so
 * the service is a live view of what the user saved: no file, no poll, no path.
 * These tests pin that contract against a real `Context`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Context } from '@deepseek-ai/cordis';

import { POLICY_SERVICE, plainConfig, runtimeSchema } from '../lib/settings.js';
import { CompactionControlEngine, CompactionControlSettings } from '../lib/index.js';

const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write');

test('live schema distinguishes missing arrays from explicit empty arrays', () => {
 for (const schema of [CompactionControlEngine.Config, CompactionControlSettings.Config]) {
  const missing = plainConfig(schema({ default: { threshold: 0.6 } }));
  assert.equal(missing.models, undefined);
  assert.equal(missing.default.summarizationFallback, undefined);
  const explicit = plainConfig(schema({ models: [], default: { summarizationFallback: [] } }));
  assert.deepEqual(explicit.models, []);
  assert.deepEqual(explicit.default.summarizationFallback, []);
 }
});

test('invalid provider merge keeps the last valid policy', async () => {
 const document = { value: { default: { threshold: 0.5 } } };
 const engine = await engineWith(document);
 try {
  document.value = { providers: { Gateway: {}, gateway: {} } };
  assert.equal(engine.reloadPolicy(), false);
  assert.equal(engine.controlConfig.default.threshold, 0.5);
 } finally { dispose(engine); }
});

test('engine own volatile policy updates without companion and rejects invalid updates', () => {
 const setting = cell({ threshold: 0.5 });
 const ctx = new Context();
 ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
 const home = mkdtempSync(join(tmpdir(), 'cc-own-live-'));
 ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
 const engine = new CompactionControlEngine(ctx, { default: setting });
 try {
  const target = { provider: 'p', model: 'm' };
  assert.equal(engine.policyFor(target).thresholdRatio, 0.5);
  setting[VOLATILE_WRITE]({ threshold: 0.6 });
  assert.equal(engine.policyFor(target).thresholdRatio, 0.6);
  setting[VOLATILE_WRITE]({ threshold: 2 });
  assert.equal(engine.policyFor(target).thresholdRatio, 0.6);
 } finally { dispose(engine); }
});

/** A volatile cell as cosmokit creates it: a getter the loader keeps updating. */
function cell(initial) {
	let current = initial;
	return {
		get: () => current,
		[VOLATILE_WRITE]: (value) => {
			current = value;
		},
	};
}

/** Construct the companion with `config` and resolve the service it provided. */
function companionWith(config) {
	const ctx = new Context();
	const companion = new CompactionControlSettings(ctx, config);
	return { ctx, companion, service: ctx.get(POLICY_SERVICE) };
}

test('plainConfig unwraps a volatile cell wherever it sits', () => {
	assert.deepEqual(plainConfig({ default: cell({ threshold: 0.42 }), models: [cell({ provider: 'a' })] }), {
		default: { threshold: 0.42 },
		models: [{ provider: 'a' }],
	});
	assert.equal(plainConfig('auto'), 'auto');
});

test('the companion hands out a live view of its own row', () => {
	// The service must be the row's config, not a snapshot: a card save updates
	// the loader's cells in place, and the engine has to see the new value
	// through the very object it was handed at boot.
	const config = { default: cell({ threshold: 0.42, retain: 0.08 }) };
	const { service } = companionWith(config);
	assert.equal(service.current().default.threshold, 0.42);
	config.default[VOLATILE_WRITE]({ threshold: 0.3, retain: 0.08 });
	assert.equal(service.current().default.threshold, 0.3, 'a cell write must be visible with no reload');
});

test('the companion publishes the engine runtime cell when its row declares one', () => {
	const runtime = cell(undefined);
	const { service } = companionWith({ default: cell({ threshold: 0.8 }), runtime });
	assert.equal(service.runtimeRef, runtime, 'the engine writes the policy it applies into this cell');
});

test('a plain config (no cells) yields a plain view and no runtime cell', () => {
	const { service } = companionWith({ default: { threshold: 0.8 } });
	assert.equal(service.runtimeRef, undefined);
	assert.equal(service.current().default.threshold, 0.8);
});

test('the host-plane companion provides the policy without claiming compaction', () => {
	// The companion exists so the browser bundle has an enabled host-plane loader
	// entry to hang from. If this class ever starts claiming the `compaction`
	// seam, a host-plane engine would run beside the preset one on the same
	// bubbling `agent/pre-step` — the "compaction fires far too early" bug.
	const { companion } = companionWith({ default: { threshold: 0.8 } });
	assert.equal(companion.name, undefined, '不能占用服务名');
	assert.equal(companion.currentPolicy().default.threshold, 0.8);
});

test('the companion rejects a malformed document at construction', () => {
	// A bad document fails where it was written, naming the field, rather than
	// surfacing at the first compaction.
	assert.throws(() => companionWith({ default: { threshold: 1.5 } }));
});

/**
 * An engine whose companion row is already mounted.
 *
 * The service is read with `ctx.get` on demand (an `inject` whose dependency
 * never arrives keeps the fiber pending and the host stops calling the engine),
 * so the constructor already sees it here.
 */
async function engineWith(document) {
	const ctx = new Context();
	ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
	// An empty profile home: the file fallback must find nothing, or the machine
	// running the tests (this one has a real `web` profile) decides the outcome.
	const home = mkdtempSync(join(tmpdir(), 'cc-live-home-'));
	ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
	ctx.provide(POLICY_SERVICE, {
		current: () => document.value,
		runtimeRef: document.runtimeRef,
	});
	const engine = new CompactionControlEngine(ctx, {});
	assert.ok(engine.livePolicy() !== undefined, 'the engine must see the live policy');
	return engine;
}

test('an engine without a companion row stays usable and keeps its composition', () => {
	// The e2e "unstated threshold" scenario: no companion row anywhere. The engine
	// must still be called by the host and report the unstated threshold — an
	// `inject` that never resolves used to leave it pending and silent.
	const home = mkdtempSync(join(tmpdir(), 'cc-live-home-'));
	const ctx = new Context();
	ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
	ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
	const engine = new CompactionControlEngine(ctx, {});
	try {
		assert.equal(engine.livePolicy(), undefined);
		assert.equal(engine._fileOrigin, 'composition');
		assert.equal(engine.policyFor({ provider: 'fallback', model: 'auto' }, 1_000_000).thresholdRatio, 0.8);
	} finally {
		dispose(engine);
	}
});

function dispose(engine) {
	engine?._patchFileWatcher?.();
	engine?._settingsFileWatcher?.();
}

test('the engine runs on the companion document, not the composition baseline', async () => {
	// The Win11 session: the card said 42%, the engine said 0.8. With the
	// companion mounted, the engine's first resolved policy must be the user's.
	const engine = await engineWith({ value: { default: { threshold: 0.42, retain: 0.08 } } });
	try {
		assert.equal(engine.controlConfig.default.threshold, 0.42);
		assert.equal(engine.controlConfig.default.retain, 0.08);
		assert.equal(engine._fileOrigin, 'companion');
		assert.equal(engine.policyFor({ provider: 'fallback', model: 'auto' }, 1_000_000).thresholdRatio, 0.42);
	} finally {
		dispose(engine);
	}
});

test('a partial document keeps the layers the composition declared', async () => {
	// The card's `mutate` is path-addressed: saving `default.threshold` sends
	// one field. The rest of the composition (`retain` above all) must survive;
	// replacing the document silently dropped it.
	const engine = await engineWith({ value: { default: { threshold: 0.5 } } });
	try {
		assert.equal(engine.controlConfig.default.threshold, 0.5);
		// 0.16 is the engine baseline the unstated field falls through to; the
		// resolved policy is where that shows, not the raw document.
		const policy = engine.policyFor({ provider: 'fallback', model: 'auto' }, 1_000_000);
		assert.equal(policy.thresholdRatio, 0.5);
		assert.equal(policy.retainRatio, 0.16, '★ 未覆盖的 retain 必须落到组合默认值，而不是消失');
	} finally {
		dispose(engine);
	}
});

test('a card save reaches the running engine without a restart', async () => {
	const document = { value: { default: { threshold: 0.42, retain: 0.08 } } };
	const engine = await engineWith(document);
	const target = { provider: 'fallback', model: 'auto' };
	try {
		assert.equal(engine.policyFor(target, 1_000_000).thresholdRatio, 0.42);
		// The loader updated the cells; the document the service reads is new.
		document.value = { default: { threshold: 0.3, retain: 0.08 } };
		assert.equal(engine.policyFor(target, 1_000_000).thresholdRatio, 0.3, '★ 热更新：不重启也要看到新值');
		assert.equal(engine._fileOrigin, 'companion');
	} finally {
		dispose(engine);
	}
});

test('the engine reports the policy it actually applies', async () => {
	// The card and the badge show what the engine resolved, so "configured but
	// not delivered" is a visible state instead of a session that quietly grows.
	const runtime = cell(undefined);
	// Passed as the same object throughout: the service reads `document.value`
	// live, and a spread copy would freeze the value the test goes on to change.
	const document = { value: { default: { threshold: 0.42, retain: 0.08 } }, runtimeRef: runtime };
	const engine = await engineWith(document);
	const target = { provider: 'fallback', model: 'auto' };
	try {
		const reported = runtime.get();
		assert.equal(reported.threshold, 0.42);
		assert.equal(reported.retain, 0.08);
		assert.equal(reported.source, 'companion');
		assert.equal(typeof reported.updatedAt, 'number');
		// A later save is reported with the policy it produces.
		document.value = { default: { threshold: 0.3, retain: 0.08 } };
		engine.policyFor(target, 1_000_000);
		assert.equal(runtime.get().threshold, 0.3);
	} finally {
		dispose(engine);
	}
});

test('the automatic-compaction switch is a root field, not a per-route one', async () => {
	// The card writes the checkbox to `['auto']` while every other row writes
	// into `['default', …]`. The engine only ever reads the root value.
	const engine = await engineWith({ value: { auto: false } });
	try {
		assert.equal(engine.controlConfig.auto, false, '关掉自动压缩必须能从文档根部读到');
	} finally {
		dispose(engine);
	}
});

test('an invalid live document is refused and the previous policy kept', async () => {
	const document = { value: { default: { threshold: 0.42, retain: 0.08 } } };
	const engine = await engineWith(document);
	try {
		document.value = { default: { threshold: 2 } };
		assert.equal(engine.policyFor({ provider: 'fallback', model: 'auto' }, 1_000_000).thresholdRatio, 0.42, '坏文档不得放行');
		assert.equal(engine.controlConfig.default.threshold, 0.42);
	} finally {
		dispose(engine);
	}
});

test('identifiers and the runtime schema', () => {
	assert.match(POLICY_SERVICE, /^[a-z][A-Za-z0-9]*$/);
	// The runtime cell crosses the wire to the settings plane and cosmokit
	// freezes what it holds: flat, JSON-only, every field optional.
	const resolved = runtimeSchema({ threshold: 0.42, retain: 0.08, auto: true, source: 'companion', fiber: 'x', updatedAt: 1 });
	assert.equal(resolved.threshold, 0.42);
	assert.equal(resolved.source, 'companion');
	assert.doesNotThrow(() => runtimeSchema({}));
});

test('reloadPolicy preserves settings.yaml across subsequent reloads and lets newer livePolicy or patch edits win', async () => {
	const document = { value: { default: { threshold: 0.5, retain: 0.1 } } };
	const engine = await engineWith(document);
	try {
		// Simulate settings.yaml carrying a provider override alongside a patch entry.
		engine._fileSection = { providers: { 'provider-s': { threshold: 0.35, retain: 0.05 } } };
		engine._fileSectionOrigin = 'settings.yaml';
		engine._patchEntry = { default: { threshold: 0.42, retain: 0.08 } };
		engine._patchEpoch = ++engine._policyEpoch;
		engine.reloadPolicy();
		assert.equal(engine.controlConfig.default.threshold, 0.42, 'a newer patch edit overrides an untouched livePolicy');
		assert.equal(engine.controlConfig.providers['provider-s']?.threshold, 0.35, 'settings.yaml layer is applied on first reload');
		assert.equal(engine._fileOrigin, 'cordis.patch.yml');

		// Second reload without changing _fileSectionOrigin must NOT drop settings.yaml.
		engine.reloadPolicy();
		assert.equal(engine.controlConfig.providers['provider-s']?.threshold, 0.35, 'settings.yaml layer survives subsequent reloads');

		// A fresh UI save updates livePolicy and must win over the older _patchEntry.
		document.value = { default: { threshold: 0.6, retain: 0.12 } };
		engine.policyFor({ provider: 'fallback', model: 'auto' }, 1_000_000);
		assert.equal(engine.controlConfig.default.threshold, 0.6, 'fresh livePolicy save is not clobbered by stale _patchEntry');
		assert.equal(engine.controlConfig.providers['provider-s']?.threshold, 0.35, 'settings.yaml layer still preserved after UI save');
		assert.equal(engine._fileOrigin, 'companion');

		// A later direct edit to cordis.patch.yml advances _patchEpoch and overrides again.
		engine._patchEntry = { default: { threshold: 0.45, retain: 0.09 } };
		engine._patchEpoch = ++engine._policyEpoch;
		engine.reloadPolicy();
		assert.equal(engine.controlConfig.default.threshold, 0.45, 'a newer direct patch edit wins over untouched livePolicy');
		assert.equal(engine._fileOrigin, 'cordis.patch.yml');
	} finally {
		dispose(engine);
	}
});

test('host patch scheduler wiring does not poison reload or later companion updates', () => {
	const home = mkdtempSync(join(tmpdir(), 'cc-host-patch-'));
	const patchPath = join(home, 'cordis.patch.yml');
	writeFileSync(patchPath, [
		'- id: compaction-control-host',
		'  config:',
		'    externalScheduler: true',
		'    preset: host',
		'    default:',
		'      threshold: 0.42',
		'      retain: 0.08',
	].join('\n'));
	const document = { value: { default: { threshold: 0.5, retain: 0.1 } } };
	const ctx = new Context();
	ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
	ctx.provide('profileContext', { name: 'test', home, patchPath });
	ctx.provide(POLICY_SERVICE, { current: () => document.value });
	const engine = new CompactionControlEngine(ctx, { externalScheduler: true });
	try {
		assert.equal(engine.externalScheduler, true);
		assert.deepEqual(engine._patchEntry, { default: { threshold: 0.42, retain: 0.08 } });
		assert.equal(engine.reloadPolicy(), true);
		assert.equal(engine.controlConfig.default.threshold, 0.42);
		document.value = { default: { threshold: 0.6, retain: 0.12 } };
		assert.equal(engine.policyFor({ provider: 'p', model: 'm' }, 1000).thresholdRatio, 0.6);
		assert.equal(engine._fileOrigin, 'companion');
		assert.equal(engine.externalScheduler, true);
	} finally {
		dispose(engine);
		rmSync(home, { recursive: true, force: true });
	}
});
