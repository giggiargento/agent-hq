// Sensors detect real changes and emit only the diff. Deterministic types (command, http, cron) cost 0 tokens;
// llm sensors run a small read-only Haiku query and still emit only new/changed items.
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { hash, now } from './store.mjs';
import { isDue } from './cron.mjs';
import { pathById } from './runner.mjs';
import { findClaude } from '../../runtime-claude-code/src/find-claude.mjs';
import { runClaude, toRunRecord } from '../../runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../../runtime-claude-code/src/settings.mjs';
import { checkBudget, handleLimitError } from './budget.mjs';

const typeOf = (s) => s.type || (s.kind === 'cron' ? 'cron' : s.kind === 'llm' ? 'llm' : s.command ? 'command' : s.url ? 'http' : 'unknown');

function itemsFromCommand(ws, s) {
  const cwd = (s.cwd && pathById(ws, s.cwd)) || ws.root;
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  delete env.ANTHROPIC_API_KEY;
  const out = execSync(s.command, { cwd, env, encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => ({ id: hash(l), summary: l.slice(0, 200) }));
}

async function itemsFromHttp(s) {
  const res = await fetch(s.url, { headers: { 'user-agent': 'agent-core-sensor' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { return [{ id: 'body', summary: `body ${hash(text)}`, h: hash(text) }]; }
  let node = data;
  for (const k of (s.itemsPath || '').split('.').filter(Boolean)) node = node?.[k];
  if (Array.isArray(node)) return node.map((x, i) => ({ id: String(x.id ?? i), summary: x.title || x.name || x.id || String(i), h: hash(x) }));
  if (node && typeof node === 'object') return Object.entries(node).map(([k, v]) => ({ id: k, summary: v?.title ? `${v.title}${v.name ? ' / ' + v.name : ''}` : k, h: hash(v) }));
  return [{ id: 'value', summary: String(node).slice(0, 200), h: hash(node) }];
}

export async function itemsFromLlm(ws, store, s) {
  const budget = checkBudget({ ws: ws.workspace, agent: null, store });
  if (!budget.ok) throw new Error(`budget: ${budget.reason}`);
  const claude = findClaude(ws.runtime.claudeBin);
  const runDir = join(ws.runtime.dataDir, 'runs');
  const settingsPath = writeRunSettings({ outDir: runDir, name: `sensor-${s.id}`, deny: ws.policy?.guard?.permissionsDeny || [] });
  const model = s.model || ws.workspace.runtime.sensorModel || 'haiku';
  const runId = store.startRun({ taskId: null, agentId: `sensor:${s.id}`, kind: 'sensor', model });
  const prompt = [
    'Sos un sensor de solo lectura. No modifiques nada.',
    s.prompt.trim(),
    `Fecha y hora actual: ${new Date().toString()}.`,
    'Respondé ÚNICAMENTE con JSON válido, sin texto extra ni bloques de código, con la forma:',
    '{"items":[{"id":"<id estable de la fuente>","summary":"<una línea>","data":{<campos útiles>}}]}',
    'Si no hay nada, respondé {"items":[]}.',
  ].join('\n');
  const r = await runClaude({
    bin: claude.path, claudeConfigDir: ws.runtime.claudeConfigDir, cwd: ws.root, model, maxTurns: s.maxTurns || 8, settingsPath,
    allowedTools: [...(s.tools || []), 'ToolSearch'], permissionMode: 'dontAsk', prompt, timeoutMs: 300_000,
    extraEnv: { AGENTCORE_WORKSPACE: ws.root, AGENTCORE_DATA_DIR: ws.runtime.dataDir, AGENTCORE_AGENT_ID: `sensor:${s.id}` },
  });
  const rec = toRunRecord(r);
  rec.cacheCreationTokens = r.result?.usage?.cache_creation_input_tokens;
  if (r.result) handleLimitError({ ws: ws.workspace, store, result: r.result });
  store.finishRun(runId, rec);
  if (rec.exit !== 'success') throw new Error(`llm sensor failed: ${rec.error || rec.exit}`);
  const txt = String(r.result.result || '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  const start = txt.indexOf('{');
  const parsed = JSON.parse(txt.slice(start, txt.lastIndexOf('}') + 1));
  return (parsed.items || []).map((x) => ({ id: String(x.id), summary: String(x.summary || '').slice(0, 300), data: x.data || null, h: hash(x.data ?? x.summary) }));
}

/**
 * Runs one sensor if due (or forced). Returns { ran, diff?, error? }.
 * Baseline: on first run, command/http sensors only store a snapshot (no event) unless sensor.baseline === false;
 * llm sensors emit their first results unless sensor.baseline === true.
 */
export async function runSensor({ ws, store, sensor: s, force = false, log = () => {} }) {
  if (s.enabled === false) return { ran: false, reason: 'disabled' };
  const st = store.getSensor(s.id);
  const type = typeOf(s);
  if (!force && !isDue(s.schedule, st?.last_run_at)) {
    if (!st?.last_run_at && type === 'cron') store.saveSensor(s.id, { lastRunAt: now() }); // baseline for cron
    return { ran: false, reason: 'not_due' };
  }
  try {
    if (type === 'cron') {
      store.saveSensor(s.id, { lastRunAt: now(), lastDiffAt: now(), lastError: null });
      const diff = { sensorId: s.id, emits: s.emits, added: [{ id: new Date().toISOString().slice(0, 16), summary: `cron ${s.schedule}` }], changed: [], removed: [] };
      store.emit('sensor.diff', { payload: diff });
      log(`[sensor ${s.id}] cron fired`);
      return { ran: true, diff };
    }
    const items = type === 'command' ? itemsFromCommand(ws, s) : type === 'http' ? await itemsFromHttp(s) : type === 'llm' ? await itemsFromLlm(ws, store, s) : null;
    if (!items) throw new Error(`unknown sensor type for ${s.id}`);
    const prev = st?.snapshot ? JSON.parse(st.snapshot) : null;
    const snap = Object.fromEntries(items.map((i) => [i.id, i.h || i.id]));
    const baselineDefault = type !== 'llm';
    const isBaseline = !prev && (s.baseline ?? baselineDefault);
    const added = prev ? items.filter((i) => !(i.id in prev)) : isBaseline ? [] : items;
    const changed = prev ? items.filter((i) => i.id in prev && prev[i.id] !== snap[i.id]) : [];
    const removed = prev ? Object.keys(prev).filter((k) => !(k in snap)) : [];
    const hasDiff = added.length + changed.length + removed.length > 0;
    store.saveSensor(s.id, { snapshot: snap, lastRunAt: now(), lastDiffAt: hasDiff ? now() : undefined, lastError: null, items: items.slice(0, 1000).map(({ id, summary, data }) => ({ id, summary, data: data ?? undefined })) });
    store.emit('sensor.checked', { payload: { sensorId: s.id, items: items.length, added: added.length, changed: changed.length, removed: removed.length, baseline: isBaseline } });
    log(`[sensor ${s.id}] ${items.length} items · +${added.length} ~${changed.length} -${removed.length}${isBaseline ? ' (baseline)' : ''}`);
    if (!hasDiff) return { ran: true, diff: null };
    const diff = { sensorId: s.id, emits: s.emits, added: added.slice(0, 50), changed: changed.slice(0, 50), removed: removed.slice(0, 50) };
    store.emit('sensor.diff', { payload: diff });
    return { ran: true, diff };
  } catch (e) {
    store.saveSensor(s.id, { lastRunAt: now(), lastError: e.message.slice(0, 500) });
    log(`[sensor ${s.id}] error: ${e.message}`);
    return { ran: true, error: e.message };
  }
}
