// Token-free tests for the guard: pure evaluation + the real hook process over stdin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate } from '../src/pre-tool-use.mjs';

const HOOK = resolve(dirname(fileURLToPath(import.meta.url)), '../src/pre-tool-use.mjs');
const policy = {
  guard: {
    deny: [
      { tool: '^Bash$', pattern: 'git\\s+push', reason: 'push requires approval' },
      { tool: '^mcp__.*linear.*__save_', reason: 'Linear writes go through propose_action' },
    ],
  },
};

test('denies matching bash command', () => {
  const r = evaluate({ toolName: 'Bash', toolInput: { command: 'git push origin main' }, policy });
  assert.equal(r.decision, 'deny');
});
test('allows unrelated bash command', () => {
  assert.equal(evaluate({ toolName: 'Bash', toolInput: { command: 'git log -5' }, policy }).decision, 'allow');
});
test('denies MCP write tool by name only', () => {
  assert.equal(evaluate({ toolName: 'mcp__claude_ai_Linear__save_issue', toolInput: {}, policy }).decision, 'deny');
});
test('fail-closed without policy', () => {
  assert.equal(evaluate({ toolName: 'Read', toolInput: {}, policy: null }).decision, 'deny');
});
test('kill switch denies everything', () => {
  assert.equal(evaluate({ toolName: 'Read', toolInput: {}, policy, killSwitch: true }).decision, 'deny');
});

test('hook process: deny JSON on stdout + audit line', () => {
  const ws = mkdtempSync(join(tmpdir(), 'acore-ws-'));
  const data = join(ws, 'data');
  mkdirSync(join(ws, '.agentcore'), { recursive: true });
  writeFileSync(join(ws, '.agentcore', 'policy.yaml'),
    'apiVersion: agentcore/v1\ndefaults: { internal: A1, external: A2 }\nguard:\n  deny:\n    - { tool: "^Bash$", pattern: "git\\\\s+push", reason: "push requires approval" }\n');
  const env = { ...process.env, AGENTCORE_WORKSPACE: ws, AGENTCORE_DATA_DIR: data };
  const deny = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push' } }), env, encoding: 'utf8' });
  assert.equal(deny.status, 0);
  assert.equal(JSON.parse(deny.stdout).hookSpecificOutput.permissionDecision, 'deny');
  const allow = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'x' } }), env, encoding: 'utf8' });
  assert.equal(allow.stdout, '');
  const log = readFileSync(join(data, 'logs', 'guard.jsonl'), 'utf8').trim().split('\n');
  assert.equal(log.length, 2);
  writeFileSync(join(data, 'STOP'), '');
  const stopped = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: 'Read', tool_input: {} }), env, encoding: 'utf8' });
  assert.match(JSON.parse(stopped.stdout).hookSpecificOutput.permissionDecisionReason, /kill switch/);
  assert.ok(existsSync(join(data, 'STOP')));
});

test('file writes only inside the worktree the core gave the agent', () => {
  const policy = { guard: { deny: [] } };
  const root = 'E:/Whalemate/Producto/Discovery/agent-worktrees/discovery-engine-dev-1';
  const w = (file_path, writeRoot) => evaluate({ toolName: 'Edit', toolInput: { file_path }, policy, writeRoot }).decision;
  assert.equal(w(`${root}/prototypes/_src/proto/app.js`, root), 'allow');
  assert.equal(w('E:/Whalemate/Producto/Discovery/Discovery Engine/prototypes/x.html', root), 'deny');
  assert.equal(w(`${root}-evil/x.js`, root), 'deny');
  assert.equal(w(`${root}/../../x.js`, root), 'deny');
  assert.equal(w(`${root}/x.js`, null), 'deny');
});
