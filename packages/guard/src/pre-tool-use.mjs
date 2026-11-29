#!/usr/bin/env node
// Claude Code PreToolUse hook. Domain-agnostic: every rule comes from the workspace policy.
//
// Env (set by the runtime for each run):
//   AGENTCORE_WORKSPACE  workspace root (contains .agentcore/policy.yaml)
//   AGENTCORE_DATA_DIR   workspace data dir (STOP kill switch, logs/)
//   AGENTCORE_AGENT_ID   optional, for the audit log
//   AGENTCORE_TASK_ID    optional, for the audit log
//
// Behavior: fail-closed. If the policy cannot be read, or the kill switch exists, every tool is denied.
// Allowed calls produce no output, so Claude Code's normal permission rules still apply.
import { readFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';

export function evaluate({ toolName, toolInput, policy, killSwitch, applyTool, sandbox }) {
  if (killSwitch) return { decision: 'deny', reason: 'agent-core kill switch (STOP) is active' };
  // Sandbox: isolated from every corporate system; only the agentcore MCP (sandbox store) is reachable.
  if (sandbox) return /^mcp__agentcore__/.test(toolName) || toolName === 'ToolSearch' ? { decision: 'allow' } : { decision: 'deny', reason: 'sandbox: solo herramientas de agent-core sobre datos de prueba' };
  if (!policy) return { decision: 'deny', reason: 'agent-core guard: workspace policy unavailable (fail-closed)' };
  // Applier runs carry the exact approved tool; only that tool (plus ToolSearch to load it) is let through the policy rules.
  if (applyTool) return toolName === applyTool || toolName === 'ToolSearch' ? { decision: 'allow' } : { decision: 'deny', reason: `applier may only call ${applyTool}` };
  const serialized = JSON.stringify(toolInput ?? {});
  for (const rule of policy.guard?.deny || []) {
    let toolRe, patRe;
    try {
      toolRe = new RegExp(rule.tool, 'i');
      patRe = rule.pattern ? new RegExp(rule.pattern, 'i') : null;
    } catch {
      return { decision: 'deny', reason: `agent-core guard: invalid regex in policy rule "${rule.reason}" (fail-closed)` };
    }
    if (toolRe.test(toolName) && (!patRe || patRe.test(serialized))) {
      return { decision: 'deny', reason: `agent-core policy: ${rule.reason}` };
    }
  }
  return { decision: 'allow' };
}

function loadPolicy(root) {
  try {
    if (!root) return null;
    const f = join(root, '.agentcore', 'policy.yaml');
    if (!existsSync(f)) return null;
    return YAML.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

function audit(dataDir, entry) {
  if (!dataDir) return;
  try {
    const dir = join(dataDir, 'logs');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'guard.jsonl'), JSON.stringify(entry) + '\n');
  } catch { /* audit must never break the hook */ }
}

async function main() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let input = {};
  try { input = JSON.parse(raw); } catch { /* treat as empty */ }

  const root = process.env.AGENTCORE_WORKSPACE;
  const dataDir = process.env.AGENTCORE_DATA_DIR;
  const killSwitch = !!dataDir && existsSync(join(dataDir, 'STOP'));
  const policy = loadPolicy(root);
  const { decision, reason } = evaluate({ toolName: input.tool_name || '', toolInput: input.tool_input, policy, killSwitch, applyTool: process.env.AGENTCORE_APPLY_TOOL || null, sandbox: process.env.AGENTCORE_SANDBOX === '1' });

  audit(dataDir, {
    ts: new Date().toISOString(),
    agentId: process.env.AGENTCORE_AGENT_ID,
    taskId: process.env.AGENTCORE_TASK_ID,
    sessionId: input.session_id,
    tool: input.tool_name,
    input: JSON.stringify(input.tool_input ?? {}).slice(0, 300),
    decision,
    reason,
  });

  if (decision === 'deny') {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }));
  }
  process.exit(0);
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('pre-tool-use.mjs')) {
  main();
}
