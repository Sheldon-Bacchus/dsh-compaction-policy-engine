import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { CompactionControlEngine, POLICY_SERVICE } from '../lib/index.js';

const oldRoute = { provider: 'old', model: 'm' };
const newRoute = { provider: 'new', model: 'm' };
const liveSignal = () => new AbortController().signal;

function setup(t, options = {}) {
  const ctx = new Context();
  const home = mkdtempSync(join(tmpdir(), 'real-host-followup-'));
  ctx.sessionProjections = { register: async () => ({ stateOf: () => undefined }) };
  ctx.provide('profileContext', { name: 'test', home, patchPath: join(home, 'cordis.patch.yml') });
  if (options.live) ctx.provide(POLICY_SERVICE, { current: options.live });
  const seen = [];
  ctx.provide('tokenMeter', { measure(session, header) { seen.push(header); return options.measure ? options.measure(session, header) : { totalTokens: options.tokens ?? 0, nodes: [] }; }, estimateMessage: () => 10 });
  ctx.provide('llm', { resolveModelInfo: options.resolve ?? (async () => ({ context: { contextWindow: 200000 } })) });
  const events = [];
  const on = ctx.on.bind(ctx);
  ctx.on = (event, ...args) => { events.push(event); return on(event, ...args); };
  const engine = new CompactionControlEngine(ctx, { default: { threshold: 0.5, retain: 0.1 } });
  assert.ok(engine instanceof BasicCompactionEngine);
  t.after(() => { engine._settingsFileWatcher?.(); engine._patchFileWatcher?.(); rmSync(home, { recursive: true, force: true }); });
  const header = { config: oldRoute, marker: 'original' };
  const session = { seq: 0, surface: { nodes: [], replaceGeneration: 0 }, requestHeader: () => header };
  const agent = { ctx, session, options: {} };
  const change = (signal = liveSignal()) => events.includes('agent/request')
    ? ctx.waterfall('agent/request', { agent, signal }, () => newRoute)
    : ctx.waterfall('agent/pre-step', { agent, signal, modelSelection: newRoute }, () => newRoute);
  return { ctx, engine, agent, header, seen, change };
}

test('real parent prices proposed header and rejects an unsafe strict switch', async (t) => {
  const { change, header, seen } = setup(t, { tokens: 150000 });
  await assert.rejects(change(), (error) => error.code === 'MODEL_SWITCH_COMPACTION_FAILED' && /no safe compaction range/.test(error.message));
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].config, newRoute);
  assert.equal(seen[0].marker, 'original');
  assert.equal(header.config, oldRoute, 'old durable header is not mutated');
});

test('real parent permits below-threshold switch and measures proposed envelope', async (t) => {
  const { change, seen, header } = setup(t);
  assert.equal(await change(), newRoute);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].config, newRoute);
  assert.equal(seen[0].marker, header.marker);
});

test('automatic switch rechecks changed policy while parent is resolving model', async (t) => {
  let doc = { auto: true, default: { threshold: 0.5, retain: 0.1 } };
  let release, entered;
  const started = new Promise((resolve) => { entered = resolve; });
  let calls = 0;
  const resolve = async () => { if (++calls === 1) return { context: { contextWindow: 200000 } }; entered(); return new Promise((r) => { release = r; }); };
  const { change, engine } = setup(t, { tokens: 150000, live: () => doc, resolve });
  const pending = change();
  await started;
  doc = { auto: false, default: { threshold: 0.5, retain: 0.1 } };
  engine.reloadPolicy();
  release({ context: { contextWindow: 200000 } });
  await assert.rejects(pending, (error) => error.code === 'MODEL_SWITCH_COMPACTION_FAILED' && /policy changed/.test(error.message));
  assert.equal(calls, 2);
});

test('abort during parent model lookup propagates cancellation rather than switch error', async (t) => {
  let release, entered;
  const started = new Promise((resolve) => { entered = resolve; });
  let calls = 0;
  const resolve = async () => { if (++calls === 1) return { context: { contextWindow: 200000 } }; entered(); return new Promise((r) => { release = r; }); };
  const { change } = setup(t, { tokens: 150000, resolve });
  const controller = new AbortController();
  const pending = change(controller.signal);
  await started;
  const reason = new Error('cancelled by caller');
  controller.abort(reason);
  release({ context: { contextWindow: 200000 } });
  await assert.rejects(pending, (error) => error === reason);
});

test('child-realm gate blocks bubbled host scheduler even without child engine', async (t) => {
  const { ctx, seen } = setup(t);
  const child = ctx.isolate('biliBasicCompactionPolicy');
  const agent = { ctx: child, options: {}, session: { seq: 0, surface: { nodes: [], replaceGeneration: 0 }, requestHeader: () => ({ config: oldRoute }) } };
  await child.waterfall('agent/pre-step', { agent, signal: liveSignal(), modelSelection: oldRoute }, () => 'next');
  assert.equal(seen.length, 1, 'without a gate the child event reaches the host scheduler');
  seen.length = 0;
  child.provide('biliBasicCompactionPolicy', { owner: 'gate' });
  await child.waterfall('agent/pre-step', { agent, signal: liveSignal(), modelSelection: oldRoute }, () => 'next');
  assert.equal(seen.length, 0, 'gate in the agent realm suppresses host engine measurement');
});
test('real switch commits a nonempty parent transaction and prices every measurement on the new header', async (t) => {
  const measure = (session) => ({
    totalTokens: session.surface.replaceGeneration ? 1000 : 150000,
    nodes: session.surface.nodes.map((seq) => ({ seq, tokens: 50000, heuristicTokens: 50000 })),
  });
  const { agent, engine, header, seen, change } = setup(t, { measure });
  const log = [
    { seq: 0, type: 'user/message', data: {} },
    { seq: 1, type: 'user/message', data: {} },
    { seq: 2, type: 'user/message', data: {} },
    { seq: 3, type: 'turn/start', data: { turn: 'turn-1' } },
  ];
  const session = {
    get seq() { return log.length; },
    surface: { nodes: [0, 1, 2], replaceGeneration: 0 },
    requestHeader: () => header,
    eventAt: (seq) => log[seq],
    deriveEventMessage: (event) => ({ role: 'user', content: [{ type: 'text', text: `message ${event.seq}` }] }),
    append(type, data, options) {
      const event = { seq: log.length, type, data };
      log.push(event);
      if (options?.surfaceOp?.op === 'replace') {
        const { startSeq, endSeq } = options.surfaceOp;
        const first = this.surface.nodes.indexOf(startSeq), last = this.surface.nodes.indexOf(endSeq);
        this.surface.nodes.splice(first, last - first + 1, event.seq);
        this.surface.replaceGeneration++;
      }
      return event;
    },
  };
  agent.session = session;
  engine.summarize = async () => ({ summary: [{ type: 'text', text: 'short' }], provider: 'summary', model: 'm' });
  assert.equal(await change(), newRoute);
  assert.deepEqual(log.slice(4).map((event) => event.type), ['compaction/start', 'compaction/summary', 'user/message', 'compaction/end']);
  assert.ok(log[5].data.shadowedSeqs.length > 0, 'a nonempty span was committed');
  assert.ok(seen.length >= 3, 'initial, transaction, and post-commit measurements executed');
  assert.ok(seen.every((measured) => measured?.config?.provider === newRoute.provider && measured?.config?.model === newRoute.model), 'every measurement uses the proposed model');
  assert.equal(header.config, oldRoute);
});
