// Executes one task with Claude Code headless and records everything (run ledger, live state, completion).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findClaude } from '../../runtime-claude-code/src/find-claude.mjs';
import { runClaude, toRunRecord } from '../../runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../../runtime-claude-code/src/settings.mjs';
import { expandPath } from './workspace.mjs';
import { systemPrompt, taskPrompt } from './prompt.mjs';
import { resolveModel } from './models.mjs';
import { checkBudget, handleLimitError } from './budget.mjs';
import { now } from './store.mjs';
import { worktreeSpec, ensureWorktree, commitWorktree } from './worktree.mjs';
import { WORK_INTENT } from './work.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const MCP_SERVER = resolve(here, '../../mcp/src/server.mjs');

export function pathById(ws, id) {
  const p = [...(ws.workspace.paths?.read || []), ...(ws.workspace.paths?.write || [])].find((x) => x.id === id);
  return p ? expandPath(p.path, ws.root) : null;
}

/** Exact tool permissions for an agent run. Agents never get Write/Edit; files go through agentcore MCP. */
export function allowedToolsFor(agent) {
  const set = new Set(agent.tools?.allow || ['Read', 'Glob', 'Grep']);
  set.add('mcp__agentcore__*');
  set.add('ToolSearch'); // MCP connector tools are deferred and need ToolSearch to load
  if (agent.skills?.length) set.add('Skill');
  for (const t of ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']) set.delete(t);
  return [...set];
}

function liveFromEvent(ev) {
  if (ev.type !== 'assistant') return null;
  const content = ev.message?.content || [];
  const tool = [...content].reverse().find((c) => c.type === 'tool_use');
  if (tool) {
    if (/agentcore__(create_task|request_decision)$/.test(tool.name)) return ['collaborating', tool.name.replace(/^mcp__agentcore__/, '')];
    if (/agentcore__/.test(tool.name)) return ['working', tool.name.replace(/^mcp__agentcore__/, 'core:')];
    return ['working', tool.name.replace(/^mcp__claude_ai_/, '').replace(/__/, ':')];
  }
  if (content.some((c) => c.type === 'thinking' || c.type === 'text')) return ['thinking', null];
  return null;
}

/**
 * @param {object} o
 * @param {object} o.ws      loaded workspace
 * @param {object} o.store
 * @param {object} o.task
 * @param {boolean} [o.manual]  manual runs ignore active hours but never budgets
 */
export async function executeTask({ ws, store, task, log = () => {}, signal }) {
  const agent = ws.agents.find((a) => a.id === task.agentId);
  if (!agent) { store.updateTask(task.id, { status: 'failed', error: `unknown agent ${task.agentId}`, finishedAt: now() }); return { ok: false }; }

  const budget = checkBudget({ ws: ws.workspace, agent, store });
  if (!budget.ok) {
    if (task.status !== 'paused_budget') {
      store.updateTask(task.id, { status: 'paused_budget', error: budget.reason });
      store.emit('budget.exceeded', { agentId: agent.id, taskId: task.id, payload: { reason: budget.reason } });
    }
    log(`[budget] ${agent.id}/${task.intent}: ${budget.reason}`);
    return { ok: false, paused: true, reason: budget.reason };
  }

  const claude = findClaude(ws.runtime.claudeBin);
  if (!claude) throw new Error('claude executable not found');
  const { model, source: modelSource } = resolveModel({ ws: ws.workspace, agent, task, store });
  const runId = store.startRun({ taskId: task.id, agentId: agent.id, model });
  store.updateTask(task.id, { status: 'running', startedAt: now(), model, attemptsInc: true });
  store.setLive(agent.id, 'thinking', null, task.id);

  // Work turns of an agent with `worktree`: its own branch/folder of the repo, the only place it can write.
  let wt = null;
  if (!ws.sandbox && task.intent === WORK_INTENT && agent.worktree && task.input?.ref) {
    try { wt = ensureWorktree(worktreeSpec(ws, agent, task.input.ref)); }
    catch (e) { log(`[worktree] ${e.message}`); store.updateTask(task.id, { status: 'failed', error: `no pude crear la rama de trabajo: ${String(e.stderr || e.message).slice(0, 200)}`, finishedAt: now() }); return { ok: false }; }
  }
  const team = task.intent === WORK_INTENT ? ws.agents.filter((a) => a.id !== agent.id && (store.getOverride(`agent.${a.id}.enabled`) ?? a.enabled !== false))
    .map((a) => ({ id: a.id, name: a.name, does: String(a.objective || '').trim().split(/\.\s/)[0].slice(0, 160) })) : null;
  const promptTask = task.intent === WORK_INTENT ? { ...task, input: { ...task.input, team, worktree: wt && { dir: wt.dir, branch: wt.branch, build: wt.build, previewDir: wt.previewDir } } } : task;

  const runDir = join(ws.runtime.dataDir, 'runs');
  mkdirSync(runDir, { recursive: true });
  const sandbox = !!ws.sandbox;
  const env = {
    AGENTCORE_WORKSPACE: ws.root, AGENTCORE_DATA_DIR: ws.runtime.dataDir,
    AGENTCORE_AGENT_ID: agent.id, AGENTCORE_TASK_ID: task.id, AGENTCORE_RUN_ID: runId,
    ...(sandbox ? { AGENTCORE_SANDBOX: '1', AGENTCORE_KNOWLEDGE_ROOT: ws.knowledgeRoot } : {}),
    ...(wt ? { AGENTCORE_WRITE_ROOT: wt.dir } : {}),
  };
  const mcpConfigPath = join(runDir, `${runId}.mcp.json`);
  writeFileSync(mcpConfigPath, JSON.stringify({ mcpServers: { agentcore: { type: 'stdio', command: process.execPath, args: [MCP_SERVER], env } } }, null, 2));
  const settingsPath = writeRunSettings({ outDir: runDir, name: runId, deny: [...(ws.policy?.guard?.permissionsDeny || []), ...(agent.tools?.deny || [])] });
  // Sandbox: no corporate repos, no connectors, no shell. Only the agentcore MCP (isolated store + knowledge).
  const cwdId = sandbox ? null : task.cwd || agent.cwd;
  const cwd = sandbox ? join(ws.runtime.dataDir, 'workdir') : wt ? wt.dir : (cwdId && pathById(ws, cwdId)) || ws.root;
  mkdirSync(cwd, { recursive: true });
  const addDirs = sandbox ? [] : (agent.readPaths || []).map((id) => pathById(ws, id)).filter(Boolean).filter((p) => p !== cwd);
  // Big connector results (Linear documents, attachments) are saved under <claude config>/projects/<session>/tool-results/.
  // Claude only lets agents read inside added dirs; the guard still blocks everything there except tool-results/.
  if (!sandbox && ws.runtime.claudeConfigDir) addDirs.push(join(ws.runtime.claudeConfigDir, 'projects'));
  const skillsOff = new Set((agent.skills || []).filter((s) => store.getOverride(`agent.${agent.id}.skill.${s.name}.enabled`) === false).map((s) => s.name));
  const effectiveAgent = { ...agent, skills: (agent.skills || []).filter((s) => !skillsOff.has(s.name)) };

  log(`[run ${runId}] ${agent.id} · ${task.intent} · model=${model} (${modelSource}) · cwd=${cwd}`);
  let lastLive = '';
  const r = await runClaude({
    bin: claude.path, claudeConfigDir: ws.runtime.claudeConfigDir, cwd, model,
    maxTurns: agent.maxTurns || 30, settingsPath, mcpConfigPath, addDirs,
    allowedTools: sandbox ? ['mcp__agentcore__*', 'ToolSearch'] : wt ? [...allowedToolsFor(effectiveAgent), 'Write', 'Edit', 'MultiEdit', ...(wt.build ? [`Bash(${wt.build}:*)`, `Bash(${wt.build})`] : [])] : allowedToolsFor(effectiveAgent), permissionMode: 'dontAsk',
    appendSystemPrompt: (sandbox ? '# SANDBOX\nEstás en un entorno de PRUEBA aislado. Todos los datos son ficticios y están rotulados [PRUEBA]. No tenés acceso a sistemas ni datos reales.\n\n' : '') + systemPrompt({ ws, agent: effectiveAgent }),
    prompt: taskPrompt({ task: promptTask }), extraEnv: env, signal,
    timeoutMs: Math.min(20, Math.max(5, agent.maxTurns || 30)) * 60_000,
    onEvent: (ev) => {
      const l = liveFromEvent(ev);
      if (!l) return;
      const key = l.join('|');
      if (key !== lastLive) { lastLive = key; store.setLive(agent.id, l[0], l[1], task.id); }
    },
  });

  if (wt) {
    try { const h = commitWorktree(wt, `${agent.name}: ${String(task.input?.instruction || task.intent).split('\n')[0].slice(0, 90)}${String(task.input?.instruction || '').length > 90 ? '…' : ''}`); if (h) { store.emit('worktree.committed', { agentId: agent.id, taskId: task.id, payload: { ref: task.input.ref, branch: wt.branch, commit: h } }); log(`[worktree] ${wt.branch} ${h}`); } }
    catch (e) { log(`[worktree] commit: ${e.message}`); }
  }
  const rec = toRunRecord(r);
  rec.cacheCreationTokens = r.result?.usage?.cache_creation_input_tokens;
  if (r.init?.apiKeySource && !/none/i.test(r.init.apiKeySource)) {
    // Never run on a paid API key: stop everything until a human checks the environment.
    store.setFlag('paused', true);
    store.setFlag('pausedReason', `apiKeySource=${r.init.apiKeySource}`);
    store.emit('system.paused', { payload: { reason: `run used apiKeySource=${r.init.apiKeySource}` } });
  }
  if (r.result) handleLimitError({ ws: ws.workspace, store, result: r.result });
  store.finishRun(runId, rec);

  const completion = store.getFlag(`completion:${task.id}`);
  let status, output, error = null;
  if (r.aborted) {
    // Interrupted by the kill switch: keep everything recorded and requeue on resume.
    store.updateTask(task.id, { status: 'interrupted', error: 'interrumpida por "Detener ya"', output: { runId, partial: completion?.summary || null } });
    store.setLive(agent.id, 'waiting', 'interrumpida', task.id);
    log(`[run ${runId}] interrupted`);
    return { ok: false, status: 'interrupted', runId, record: rec };
  }
  if (completion && completion.runId === runId) {
    status = completion.status === 'blocked' ? 'blocked' : completion.status === 'failed' ? 'failed' : 'done';
    output = { summary: completion.summary, outputs: completion.outputs, runId };
  } else if (rec.exit === 'success') {
    status = 'done';
    output = { summary: String(r.result?.result || '').slice(0, 2000), runId, note: 'closed without complete_task' };
  } else {
    status = 'failed';
    error = rec.error || rec.exit || r.stderr.slice(-300);
    output = { runId };
  }
  store.updateTask(task.id, { status, output, error, finishedAt: now() });
  store.setLive(agent.id, status === 'failed' ? 'error' : 'completed', status === 'failed' ? error : output.summary?.slice(0, 120), task.id);
  if (status === 'failed') store.emit('event.emitted', { agentId: agent.id, taskId: task.id, payload: { name: 'task.failed', data: { taskId: task.id, agentId: agent.id, intent: task.intent, error } } });
  log(`[run ${runId}] ${status} · turns=${rec.turns} · USD~${(rec.costUsdEstimate || 0).toFixed(4)} · ${(output.summary || error || '').slice(0, 160)}`);
  return { ok: status !== 'failed', status, runId, record: rec, output, error };
}
