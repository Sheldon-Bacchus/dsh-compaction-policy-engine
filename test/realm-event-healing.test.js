import assert from 'node:assert/strict';
import test from 'node:test';
import { Context } from '@deepseek-ai/cordis';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompactionControlEngine } from '../lib/index.js';
import { PRESETS_SERVICE } from '../lib/settings.js';

test('bubbled pre-step heals a stock isolated realm before route ownership filtering', async (t) => {
  const host = new Context();
  host.sessionProjections = { register: () => Promise.resolve({ stateOf: () => undefined }) };
  const home = mkdtempSync(join(tmpdir(), 'cc-realm-event-'));
  host.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
  const engine = new CompactionControlEngine(host, { auto: false });
  t.after(() => {
    engine._settingsFileWatcher?.();
    engine._patchFileWatcher?.();
    rmSync(home, { recursive: true, force: true });
  });
  let reapplied = 0;
  host.provide(PRESETS_SERVICE, { reapply: () => { reapplied++; return Promise.resolve(); } });
  const realm = host.isolate('compaction');
  realm.provide('compaction', { compactNow() {}, compactIfNeeded() {} });
  const agent = { ctx: realm, session: { requestHeader: () => ({ config: { provider: 'p', model: 'm' } }) } };
  const event = { agent, signal: new AbortController().signal, modelSelection: agent.session.requestHeader().config };
  assert.notEqual(realm.get('compaction').instanceToken, engine.instanceToken);
  assert.equal(await realm.waterfall('agent/pre-step', event, () => 'continued'), 'continued');
  assert.equal(await realm.waterfall('agent/pre-step', event, () => 'continued'), 'continued');
  assert.equal(reapplied, 1);
});
