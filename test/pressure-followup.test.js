import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { CompactionControlEngine, POLICY_SERVICE } from '../lib/index.js';

function fixture(t, live = () => ({ auto: true })) {
  const ctx = new Context();
  const home = mkdtempSync(join(tmpdir(), 'policy-followup-'));
  ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
  ctx.provide('profileContext', { home, patchPath: join(home, 'none.yml') });
  ctx.provide(POLICY_SERVICE, { current: live });
  const events = [];
  const on = ctx.on.bind(ctx);
  ctx.on = (event, ...args) => { events.push(event); return on(event, ...args); };
  const engine = new CompactionControlEngine(ctx, {});
  t.after(() => { engine._settingsFileWatcher?.(); engine._patchFileWatcher?.(); rmSync(home, { recursive: true, force: true }); });
  const old = { config: { provider: 'p', model: 'old' } };
  const agent = { ctx, options: {}, session: { requestHeader: () => old, surface: { replaceGeneration: 0 } } };
  return { ctx, engine, agent, old, events };
}

test('strict switch rejects a policy change while window lookup is pending', async t => {
  let doc = { auto: true };
  const { ctx, engine, agent, events } = fixture(t, () => doc);
  let release; engine.contextWindowOf = () => new Promise(r => { release = r; });
  const signal = new AbortController().signal;
  const selected = { provider: 'p', model: 'new' };
  const pending = events.includes('agent/request')
    ? ctx.waterfall('agent/request', { agent, signal }, () => selected)
    : ctx.waterfall('agent/pre-step', { agent, signal, modelSelection: selected }, () => 'next');
  await new Promise(r => setImmediate(r));
  assert.equal(typeof release, 'function', 'switch listener must reach model lookup');
  doc = { auto: false }; engine.reloadPolicy(); release(200000);
  await assert.rejects(pending, { code: 'MODEL_SWITCH_COMPACTION_FAILED' });
});

test('strict switch refuses stale policy after durable progress', async t => {
  let doc = { auto: true };
  const { engine, agent } = fixture(t, () => doc);
  engine.contextWindowOf = async () => 200000;
  let release; let started;
  const ready = new Promise(r => { started = r; });
  let committed = false;
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async () => {
    started(); await new Promise(r => { release = r; }); committed = true; return null;
  });
  const pending = engine.compactPressure(agent, { config: { provider: 'p', model: 'new' } }, new AbortController().signal, true, true);
  await ready; doc = { auto: false }; release();
  await assert.rejects(pending, /policy changed during model switch/);
  assert.equal(committed, true, 'already completed work is not rolled back');
});

test('target header is used for all measurements in pressure and overflow receivers', async t => {
  const { ctx, engine, agent } = fixture(t);
  const seen = []; const proposed = { config: { provider: 'p', model: 'new' } };
  ctx.provide('tokenMeter', { measure: (_session, header) => { seen.push(header); return { nodes: [], totalTokens: 0 }; } });
  engine.contextWindowOf = async () => 200000;
  t.mock.method(BasicCompactionEngine.prototype, 'compactPressure', async function (a) { this.ctx.tokenMeter.measure(a.session); this.ctx.tokenMeter.measure(a.session, a.session.requestHeader()); return null; });
  t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async function (a) { this.ctx.tokenMeter.measure(a.session); this.ctx.tokenMeter.measure(a.session, a.session.requestHeader()); return null; });
  await engine.compactPressure(agent, proposed, new AbortController().signal, false);
  await engine.compactIfNeeded(agent, 'context-overflow', new AbortController().signal, proposed);
  assert.deepEqual(seen, [proposed, proposed, proposed, proposed]);
});

test('explicit cancellation during lookup has no parent side effects', async t => {
  const { engine, agent } = fixture(t); let release; let calls = 0;
  engine.contextWindowOf = () => new Promise(r => { release = r; });
  t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async () => { calls++; return null; });
  const c = new AbortController(); const pending = engine.compactIfNeeded(agent, 'context-overflow', c.signal);
  c.abort(); release(200000); await assert.rejects(pending, { name: 'AbortError' }); assert.equal(calls, 0);
});

test('a child realm bili gate suppresses bubbled automatic work', async t => {
  const { engine, agent } = fixture(t);
  agent.ctx = { get: name => name === 'biliBasicCompactionPolicy' ? {} : undefined };
  assert.equal(engine.automaticPolicy(agent, { provider: 'p', model: 'new' }), undefined);
});

test('manual ratio retention reserves adapter default rather than summary limit', async t => {
  const { ctx, engine, agent } = fixture(t, () => ({ default: { retain: 0.1, maxTokens: 1234 } }));
  ctx.provide('llm', { resolveModelInfo: async () => ({ defaultMaxTokens: 20000 }) });
  engine.contextWindowOf = async () => 200000; let retained;
  engine.compactNowWithRetention = async (_a, _s, _id, n) => { retained = n; return null; };
  await engine.compactNow(agent, new AbortController().signal); assert.equal(retained, 18000);
});

test('auto getter remains live after a priced call', async t => {
  let doc = { auto: true }; const { engine, agent } = fixture(t, () => doc);
  engine.contextWindowOf = async () => 200000;
  t.mock.method(BasicCompactionEngine.prototype, 'compactIfNeeded', async () => null);
  await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal);
  doc = { auto: false }; assert.equal(engine.config.auto, false);
  doc = { auto: true }; assert.equal(engine.config.auto, true);
});
