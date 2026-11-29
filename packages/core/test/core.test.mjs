// Token-free tests for the core: no Claude process is started.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { Core } from '../src/core.mjs';
import { resolveModel, canEscalate } from '../src/models.mjs';
import { resolveLevel } from '../src/policy.mjs';
import { checkBudget, handleLimitError } from '../src/budget.mjs';
import { isDue, parseCron, cronMatches } from '../src/cron.mjs';
import { makeContext, callTool } from '../../mcp/src/tools.mjs';

const MCP = resolve(dirname(fileURLToPath(import.meta.url)), '../../mcp/src/server.mjs');

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'acore-core-'));
  const dataDir = join(root, '.data');
  mkdirSync(join(root, '.agentcore', 'agents'), { recursive: true });
  writeFileSync(join(root, '.agentcore', 'workspace.yaml'), `apiVersion: agentcore/v1
id: test-ws
name: Test WS
engine: "^0.1.0"
runtime:
  claudeConfigDir: ${JSON.stringify(join(root, '.claude'))}
  dataDir: ${JSON.stringify(dataDir)}
  maxDelegationDepth: 1
  maxTasksPerRun: 2
  dedupeCooldownMinutes: 60
models:
  default: sonnet
  byIntent: { "lead.cheap_intent": haiku }
  escalation: { allowed: [opus], maxPerDay: 1 }
  forbidden: [fable]
budgets: { dailyRuns: 3 }
sensors:
  - { id: changes, kind: deterministic, type: command, schedule: 1h, command: "echo a", emits: x.changed }
`);
  writeFileSync(join(root, '.agentcore', 'policy.yaml'), `apiVersion: agentcore/v1
defaults: { internal: A1, external: A2 }
never: [ "git.merge" ]
actionClasses: { tracker.comment: A2 }
graduation: { suggestAfterApprovals: 2, requireNoEdits: true }
guard: { deny: [] }
`);
  writeFileSync(join(root, '.agentcore', 'entities.yaml'), `apiVersion: agentcore/v1
types:
  hypothesis:
    folder: hypotheses
    fields:
      statement: { type: text, required: true }
      status: { type: enum, values: [untested, supported], required: true }
`);
  writeFileSync(join(root, '.agentcore', 'agents', 'lead.yaml'), `apiVersion: agentcore/v1
id: lead
name: Lead
model: sonnet
objective: Coordinar.
dailyRunBudget: 2
triggers:
  - { on: "sensor:changes", intent: react }
  - { on: "event:thing.happened", intent: follow }
canDelegateTo: [worker]
actions:
  - { class: tracker.comment, level: A2 }
  - { class: git.merge, level: A2 }
`);
  writeFileSync(join(root, '.agentcore', 'agents', 'worker.yaml'), `apiVersion: agentcore/v1
id: worker
name: Worker
model: fable
objective: Hacer.
triggers:
  - { on: "event:thing.happened", intent: work }
`);
  return { root, dataDir };
}

test('dedupe and cooldown', () => {
  const { root } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const a = core.store.createTask({ agentId: 'lead', intent: 'x', dedupeKey: 'k1' });
  const b = core.store.createTask({ agentId: 'lead', intent: 'x', dedupeKey: 'k1' });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(b.reason, 'duplicate_open');
  core.store.updateTask(a.task.id, { status: 'done', finishedAt: new Date().toISOString() });
  const c = core.store.createTask({ agentId: 'lead', intent: 'x', dedupeKey: 'k1', cooldownMinutes: 60 });
  assert.equal(c.created, false); assert.equal(c.reason, 'cooldown');
});

test('model routing: forbidden fable falls back, overrides win, intents route', () => {
  const { root } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const W = core.W;
  assert.equal(resolveModel({ ws: W, agent: core.agent('worker'), task: { intent: 'work' }, store: core.store }).model, 'sonnet');
  assert.equal(resolveModel({ ws: W, agent: core.agent('lead'), task: { intent: 'cheap_intent' }, store: core.store }).model, 'haiku');
  core.store.setOverride('model.agent.lead', 'haiku');
  assert.equal(resolveModel({ ws: W, agent: core.agent('lead'), task: { intent: 'react' }, store: core.store }).model, 'haiku');
  assert.equal(canEscalate({ ws: W, store: core.store, from: 'sonnet', to: 'fable' }).ok, false);
  assert.equal(canEscalate({ ws: W, store: core.store, from: 'sonnet', to: 'opus' }).ok, true);
  assert.equal(canEscalate({ ws: W, store: core.store, from: 'opus', to: 'opus' }).ok, false);
});

test('autonomy levels: never → A4, class → A2, override cannot beat never', () => {
  const { root } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const lead = core.agent('lead');
  assert.equal(resolveLevel({ policy: core.ws.policy, agent: lead, actionClass: 'git.merge', store: core.store }).level, 'A4');
  core.store.setOverride('level.git.merge', 'A3');
  assert.equal(resolveLevel({ policy: core.ws.policy, agent: lead, actionClass: 'git.merge', store: core.store }).level, 'A4');
  assert.equal(resolveLevel({ policy: core.ws.policy, agent: lead, actionClass: 'tracker.comment', store: core.store }).level, 'A2');
  assert.equal(resolveLevel({ policy: core.ws.policy, agent: lead, actionClass: 'other.thing', store: core.store }).allowed, false);
});

test('budgets pause and subscription limits pause the workspace', () => {
  const { root } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const lead = core.agent('lead');
  for (let i = 0; i < 2; i++) { const r = core.store.startRun({ agentId: 'lead', model: 'haiku' }); core.store.finishRun(r, { exit: 'success', costUsdEstimate: 0.01 }); }
  assert.match(checkBudget({ ws: core.W, agent: lead, store: core.store }).reason, /agent lead daily run budget/);
  const r = core.store.startRun({ agentId: 'worker', model: 'haiku' }); core.store.finishRun(r, { exit: 'success' });
  assert.match(checkBudget({ ws: core.W, agent: core.agent('worker'), store: core.store }).reason, /workspace daily run budget/);
  assert.equal(handleLimitError({ ws: core.W, store: core.store, result: { is_error: true, result: 'Claude usage limit reached' } }), true);
  assert.ok(Date.parse(core.store.getFlag('pausedUntil')) > Date.now());
});

test('sensor diff → triggers → tasks; no duplicates on reprocess; idle without diff', async () => {
  const { root } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const first = await core.runSensors({ force: true }); // baseline only
  assert.equal(first[0].diff, null);
  assert.equal(core.processTriggers(), 0);
  core.store.emit('sensor.diff', { payload: { sensorId: 'changes', added: [{ id: 'n1' }], changed: [], removed: [] } });
  assert.equal(core.processTriggers(), 1);
  core.store.setFlag('triggerCursor', 0);
  assert.equal(core.processTriggers(), 0, 'reprocessing the same events must not create duplicates');
  const second = await core.runSensors({ force: true });
  assert.equal(second[0].diff, null, 'unchanged source → no diff → no tokens');
  core.store.emit('event.emitted', { agentId: 'worker', payload: { name: 'thing.happened', data: {} } });
  assert.equal(core.processTriggers(), 1, 'lead reacts; worker does not trigger itself');
});

test('cron schedules', () => {
  const c = parseCron('0 9 * * 1-5');
  assert.equal(cronMatches(c, new Date(2026, 10, 30, 9, 0)), true);  // Monday
  assert.equal(cronMatches(c, new Date(2026, 10, 29, 9, 0)), false); // Sunday
  assert.equal(isDue('0 9 * * 1-5', null), false, 'never-run cron is baseline, not due');
  assert.equal(isDue('0 9 * * 1-5', new Date(2026, 10, 30, 8, 0).toISOString(), new Date(2026, 10, 30, 9, 5)), true);
  assert.equal(isDue('20m', new Date(Date.now() - 5 * 60000).toISOString()), false);
});

test('MCP tools: delegation limits, proposals, entities, completion', async () => {
  const { root, dataDir } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const t = core.createManualTask({ agentId: 'lead', intent: 'react' }).task;
  const env = { AGENTCORE_WORKSPACE: root, AGENTCORE_DATA_DIR: dataDir, AGENTCORE_AGENT_ID: 'lead', AGENTCORE_TASK_ID: t.id, AGENTCORE_RUN_ID: 'r_test' };
  const ctx = makeContext(env);
  const ctxInfo = await callTool(ctx, 'get_context', {});
  assert.deepEqual(ctxInfo.canDelegateTo, ['worker']);
  await assert.rejects(() => callTool(ctx, 'create_task', { agentId: 'nobody', intent: 'x' }), /no podés delegar/);
  const c1 = await callTool(ctx, 'create_task', { agentId: 'worker', intent: 'w1', dedupeKey: 'a' });
  const c1b = await callTool(ctx, 'create_task', { agentId: 'worker', intent: 'w1', dedupeKey: 'a' });
  assert.equal(c1.created, true); assert.equal(c1b.created, false);
  await callTool(ctx, 'create_task', { agentId: 'worker', intent: 'w2', dedupeKey: 'b' });
  await assert.rejects(() => callTool(ctx, 'create_task', { agentId: 'worker', intent: 'w3', dedupeKey: 'c' }), /límite/);
  const p = await callTool(ctx, 'propose_action', { class: 'tracker.comment', tool: 'mcp__x__save_comment', args: { id: 1, body: 'hola' }, title: 'Comentar', rationale: 'porque' });
  assert.equal(p.level, 'A2'); assert.equal(p.outcome, 'queued_for_approval');
  const p2 = await callTool(ctx, 'propose_action', { class: 'tracker.comment', tool: 'mcp__x__save_comment', args: { id: 1, body: 'hola' }, title: 'Comentar', rationale: 'porque' });
  assert.equal(p2.decisionId, p.decisionId, 'same proposal is not duplicated');
  await assert.rejects(() => callTool(ctx, 'propose_action', { class: 'deploy.prod', tool: 'x', args: {}, title: 't', rationale: 'r' }), /no está declarada/);
  await assert.rejects(() => callTool(ctx, 'record_entity', { type: 'hypothesis', data: { statement: 'x', status: 'maybe' } }), /must be one of/);
  const e = await callTool(ctx, 'record_entity', { type: 'hypothesis', data: { statement: 'Los admins no encuentran X', status: 'untested' } });
  assert.ok(existsSync(join(root, e.path)));
  assert.match(readFileSync(join(root, e.path), 'utf8'), /_createdBy:[\s\S]*agentId: lead/);
  assert.equal((await callTool(ctx, 'query_entities', { type: 'hypothesis', where: { status: 'untested' } })).length, 1);
  await assert.rejects(() => callTool(ctx, 'write_document', { folder: '../escape', name: 'x', content: 'y' }), /escapes/);
  await callTool(ctx, 'complete_task', { status: 'done', summary: 'ok' });
  assert.equal(core.store.getFlag(`completion:${t.id}`).summary, 'ok');
  // decision lifecycle + graduation suggestion after 2 approvals
  core.resolveDecision(p.decisionId, { status: 'approved' });
  assert.equal(core.store.getDecision(p.decisionId).applyStatus, 'pending_manual');
  const p3 = await callTool(ctx, 'propose_action', { class: 'tracker.comment', tool: 'mcp__x__save_comment', args: { id: 2 }, title: 'C2', rationale: 'r' });
  core.resolveDecision(p3.decisionId, { status: 'approved' });
  const p4 = await callTool(ctx, 'propose_action', { class: 'tracker.comment', tool: 'mcp__x__save_comment', args: { id: 3 }, title: 'C3', rationale: 'r' });
  assert.deepEqual(p4.graduationSuggestion?.suggest, 'A3');
});

test('MCP stdio server: initialize, tools/list, tools/call', async () => {
  const { root, dataDir } = makeWorkspace();
  const core = new Core(root, { log: () => {} });
  const t = core.createManualTask({ agentId: 'lead', intent: 'react' }).task;
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, AGENTCORE_WORKSPACE: root, AGENTCORE_DATA_DIR: dataDir, AGENTCORE_AGENT_ID: 'lead', AGENTCORE_TASK_ID: t.id, AGENTCORE_RUN_ID: 'r1' } });
  const lines = [];
  let buf = '';
  child.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'remember', arguments: { key: 'k', value: 'v' } } });
  await new Promise((ok) => { const iv = setInterval(() => { if (lines.length >= 3) { clearInterval(iv); ok(); } }, 20); });
  child.kill();
  assert.equal(lines[0].result.serverInfo.name, 'agentcore');
  assert.ok(lines[1].result.tools.some((x) => x.name === 'propose_action'));
  assert.equal(lines[2].result.isError, undefined);
  assert.equal(core.store.recall(['agent:lead'], 'k')[0].value, 'v');
});
