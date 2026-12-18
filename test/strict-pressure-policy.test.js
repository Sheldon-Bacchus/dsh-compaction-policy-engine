import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { CompactionControlEngine, POLICY_SERVICE } from '../lib/index.js';

function fixture(t) {
  let doc = { auto: false, default: { retain: 0.1 } };
  const ctx = new Context();
  const home = mkdtempSync(join(tmpdir(), 'strict-policy-'));
  ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
  ctx.provide('profileContext', { home, patchPath: join(home, 'none.yml') });
  ctx.provide(POLICY_SERVICE, { current: () => doc });
  ctx.provide('llm', { resolveModelInfo: async () => ({}) });
  const engine = new CompactionControlEngine(ctx, {});
  t.after(() => { engine._settingsFileWatcher?.(); engine._patchFileWatcher?.(); rmSync(home, { recursive: true, force: true }); });
  const header = { config: { provider: 'p', model: 'new' } };
  const agent = { ctx, options: {}, session: { requestHeader: () => header, surface: { replaceGeneration: 0 } } };
  return { ctx, engine, agent, header, change: () => { doc = { auto: false, default: { retain: 0.2 } }; } };
}

test('explicit strict pressure rejects a live policy change during window lookup', async t => {
  const { engine, agent, header, change } = fixture(t);
  let release; let calls = 0;
  engine.contextWindowOf = () => new Promise(r => { release = r; });
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => { calls++; });
  const pending = engine.compactPressure(agent, header, new AbortController().signal, true);
  change(); release(200000);
  await assert.rejects(pending, /policy changed during model switch/);
  assert.equal(calls, 0);
});

test('companion removal refreshes ownership and rejects an in-flight strict switch', async t => {
  const { engine, agent, header } = fixture(t);
  assert.equal(engine.config.auto, false);
  assert.equal(engine.policyFor(header.config).retainRatio, 0.1);
  let release; let calls = 0;
  engine.contextWindowOf = () => new Promise(r => { release = r; });
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => { calls++; });
  const pending = engine.compactPressure(agent, header, new AbortController().signal, true);
  t.mock.method(engine, 'livePolicy', () => undefined);
  release(200000);
  await assert.rejects(pending, /policy changed during model switch/);
  assert.equal(calls, 0);
  assert.equal(engine.config.auto, true);
  assert.notEqual(engine.policyFor(header.config).retainRatio, 0.1);
});

test('reading config.auto refreshes a removed companion without a routed lookup', t => {
  const { engine, header } = fixture(t);
  assert.equal(engine.config.auto, false);
  t.mock.method(engine, 'livePolicy', () => undefined);
  assert.equal(engine.config.auto, true);
  assert.notEqual(engine.policyFor(header.config).retainRatio, 0.1);
});

test('explicit strict pressure checks parent model resolution before returning info', async t => {
  const { ctx, engine, agent, header, change } = fixture(t);
  engine.contextWindowOf = async () => 200000;
  let release, started; const ready = new Promise(r => { started = r; });
  ctx.llm.resolveModelInfo = () => { started(); return new Promise(r => { release = r; }); };
  let resumed = false;
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function () {
    await this.ctx.llm.resolveModelInfo('p', 'new'); resumed = true;
  });
  const pending = engine.compactPressure(agent, header, new AbortController().signal, true);
  await ready; change(); release({});
  await assert.rejects(pending, /policy changed during model switch/);
  assert.equal(resumed, false);
});

test('explicit strict pressure rejects changes after parent transaction finishes', async t => {
  const { engine, agent, header, change } = fixture(t);
  engine.contextWindowOf = async () => 200000;
  let release, started; const ready = new Promise(r => { started = r; });
  let committed = false;
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => {
    started(); await new Promise(r => { release = r; }); committed = true; return null;
  });
  const pending = engine.compactPressure(agent, header, new AbortController().signal, true);
  await ready; change(); release();
  await assert.rejects(pending, /policy changed during model switch/);
  assert.equal(committed, true);
});

test('explicit strict pressure works when automatic policy is disabled and unchanged', async t => {
  const { engine, agent, header } = fixture(t);
  engine.contextWindowOf = async () => 200000;
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => 'ok');
  assert.equal(await engine.compactPressure(agent, header, new AbortController().signal, true), 'ok');
});
