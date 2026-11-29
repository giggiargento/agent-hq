import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scheduledMode, resolveMode, setManualMode, normalizeSchedule, nextScheduleChange } from '../src/modes.mjs';
import { Core } from '../src/core.mjs';
import { seedSandbox } from '../src/seed.mjs';
import { evaluate } from '../../guard/src/pre-tool-use.mjs';

const sched = { timezone: 'America/Argentina/Buenos_Aires', days: { 'mon-fri': { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' }, 'sat-sun': { mode: 'rest' } }, outsideHours: 'rest' };
// 2026-11-30 is a Monday. Buenos Aires = UTC-3.
const at = (iso) => new Date(iso);

test('schedule: weekday hours, outside hours and weekends', () => {
  assert.equal(scheduledMode(sched, at('2026-11-30T13:00:00Z')).mode, 'working'); // 10:00 BA
  assert.equal(scheduledMode(sched, at('2026-11-30T22:00:00Z')).mode, 'rest');    // 19:00 BA
  assert.equal(scheduledMode(sched, at('2026-11-29T15:00:00Z')).mode, 'rest');    // Sunday
  assert.equal(normalizeSchedule(sched).days.wed.mode, 'working');
  const n = nextScheduleChange(sched, at('2026-11-30T13:00:00Z'));
  assert.equal(n.mode, 'rest'); assert.equal(n.at, '2026-11-30T21:30:00.000Z');
});

function ws(authorized) {
  const root = mkdtempSync(join(tmpdir(), 'acore-modes-'));
  mkdirSync(join(root, '.agentcore', 'agents'), { recursive: true });
  writeFileSync(join(root, '.agentcore', 'workspace.yaml'), `apiVersion: agentcore/v1
id: m-ws
name: M
engine: "^0.1.0"
runtime: { claudeConfigDir: ${JSON.stringify(join(root, 'c'))}, dataDir: ${JSON.stringify(join(root, 'd'))} }
authorization: { working: ${authorized}, fallback: rest }
schedule: { timezone: UTC, days: { "mon-sun": { mode: working, from: "00:00", to: "23:59", autonomy: auto } } }
`);
  writeFileSync(join(root, '.agentcore', 'policy.yaml'), 'apiVersion: agentcore/v1\ndefaults: { internal: A1, external: A2 }\n');
  writeFileSync(join(root, '.agentcore', 'agents', 'a.yaml'), 'apiVersion: agentcore/v1\nid: a1\nname: A\nobjective: x\ntriggers: []\n');
  return root;
}

test('working is locked without authorization and degrades to fallback', () => {
  const core = new Core(ws(false), { log: () => {} });
  const m = resolveMode({ ws: core.W, store: core.store });
  assert.equal(m.requested, 'working'); assert.equal(m.mode, 'rest'); assert.ok(m.blockedReason);
  assert.throws(() => setManualMode({ ws: core.W, store: core.store, mode: 'working' }), /autorización/);
});

test('manual sandbox gates real and sandbox instances', async () => {
  const root = ws(true);
  const real = new Core(root, { log: () => {} });
  const modeProvider = () => resolveMode({ ws: real.W, store: real.store });
  real.modeProvider = modeProvider;
  const sb = new Core(root, { instance: 'sandbox', modeProvider, log: () => {} });
  assert.equal(modeProvider().mode, 'working');
  assert.equal(real.canRun({ manual: false }).ok, true);
  setManualMode({ ws: real.W, store: real.store, mode: 'sandbox', duration: 'indefinite' });
  assert.equal(real.canRun({ manual: true }).ok, false, 'no real work in sandbox mode');
  assert.equal(sb.canRun({ manual: false }).ok, false, 'sandbox never runs on its own');
  assert.equal(sb.canRun({ manual: true }).ok, true);
  setManualMode({ ws: real.W, store: real.store, mode: 'rest', duration: 'indefinite' });
  assert.equal(sb.canRun({ manual: true }).ok, false);
  assert.equal(real.canRun({ manual: true }).ok, false);
  // isolation: separate data dir and store
  assert.notEqual(sb.ws.runtime.dataDir, real.ws.runtime.dataDir);
  seedSandbox(sb);
  assert.ok(sb.store.listTasks({}).length > 0);
  assert.equal(real.store.listTasks({}).length, 0, 'seed never touches real data');
  assert.ok(sb.store.listDecisions({}).every((d) => d.title.startsWith('[PRUEBA]')));
});

test('guard in sandbox only allows agentcore tools', () => {
  const policy = { guard: { deny: [] } };
  assert.equal(evaluate({ toolName: 'mcp__agentcore__get_context', toolInput: {}, policy, sandbox: true }).decision, 'allow');
  for (const t of ['mcp__claude_ai_Linear__list_issues', 'Read', 'Bash', 'WebFetch']) assert.equal(evaluate({ toolName: t, toolInput: {}, policy, sandbox: true }).decision, 'deny', t);
});
