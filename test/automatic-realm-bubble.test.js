import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { CompactionControlEngine } from '../lib/index.js';
import { PRESETS_SERVICE } from '../lib/settings.js';

const target = { provider: 'p', model: 'm' };
const signal = new AbortController().signal;

function setup(t) {
  const ctx = new Context();
  const home = mkdtempSync(join(tmpdir(), 'cc-bubble-'));
  ctx.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
  ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
  const engines = [];
  const mount = (scope) => {
    const engine = new CompactionControlEngine(scope, {});
    engines.push(engine);
    return engine;
  };
  t.after(() => {
    for (const engine of engines) { engine._settingsFileWatcher?.(); engine._patchFileWatcher?.(); }
    rmSync(home, { recursive: true, force: true });
  });
  return { ctx, mount };
}

const agentFor = (ctx) => ({ ctx, options: {}, session: { requestHeader: () => ({ config: target }), surface: { replaceGeneration: 0 } } });
// Newer hosts require the selected route; matching the current route tests ordinary pressure.
const step = (ctx, agent) => ctx.waterfall('agent/pre-step', { agent, signal, modelSelection: target }, () => 'next');

test('one real waterfall reaches host and isolated policy realm, but only realm schedules', async (t) => {
  const { ctx, mount } = setup(t);
  const host = mount(ctx);
  const scope = ctx.isolate('compaction');
  const realm = mount(scope);
  const calls = [];
  host.compactIfNeeded = async () => { calls.push('host'); return null; };
  realm.compactIfNeeded = async () => { calls.push('realm'); return null; };
  assert.equal(await step(scope, agentFor(scope)), 'next');
  assert.deepEqual(calls, ['realm']);
});

test('a real automatic event detects a stock realm and requests one takeover without cross-realm scheduling', async (t) => {
  const { ctx, mount } = setup(t);
  const host = mount(ctx);
  const scope = ctx.isolate('compaction');
  scope.provide('compaction', { compactIfNeeded() {}, compactNow() {} });
  let heals = 0;
  ctx.provide(PRESETS_SERVICE, { reapply: async () => { heals++; } });
  let calls = 0;
  host.compactIfNeeded = async () => { calls++; return null; };
  const agent = agentFor(scope);
  assert.equal(await step(scope, agent), 'next');
  assert.equal(await step(scope, agent), 'next');
  assert.equal(heals, 1);
  assert.equal(calls, 0);
});
