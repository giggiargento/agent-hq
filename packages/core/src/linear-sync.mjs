// Read-only Linear → `ticket` entities, through the Claude Linear connector (one Haiku run per sync).
// Manual only (button in the app). Never writes to Linear. Replace with a token-based TicketSource later (tickets.mjs).
import { unlinkSync, existsSync } from 'node:fs';
import { itemsFromLlm } from './sensors.mjs';

export const PLAIN_RULES = 'Idioma Giggi: español rioplatense, tuteo con vos, frases cortas. Primero qué es, en palabras de producto (pantalla, botón, usuarios). Sin jerga de código (componentes, props, endpoints, ramas): si es imprescindible, explicala entre paréntesis. Nada de relleno.';

export const LINEAR_SYNC = {
  id: 'linear-tickets',
  model: 'haiku',
  maxTurns: 16,
  tools: ['mcp__claude_ai_Linear__list_issues', 'mcp__claude_ai_Linear__list_cycles'],
  prompt: [
    'Paso 1: usá mcp__claude_ai_Linear__list_issues con assignee "me" para traer mis issues (máximo 100), excluyendo cancelados',
    'y excluyendo completados hace más de 21 días.',
    'Paso 2: para cada equipo distinto de esos issues, usá mcp__claude_ai_Linear__list_cycles una sola vez para conocer',
    'número, nombre, fecha de inicio y fin de cada ciclo, y completá el ciclo de cada issue con esos datos.',
    'Para cada issue devolvé: id = identificador (ej. DEV-1234), summary = título, data = {',
    '"state": nombre del estado, "priority": número 0-4 de Linear, "assignee": nombre de la persona asignada,',
    '"url": URL del issue, "team": nombre del equipo, "cycleNumber": número o null, "cycleName": nombre o null,',
    '"cycleStartsAt": fecha ISO o null, "cycleEndsAt": fecha ISO o null,',
    '"plain": una línea (máx. 140 caracteres) que explica de qué trata el ticket para un Product Designer, en español rioplatense (vos), sin jerga técnica, en palabras de producto ("la pantalla X", "los usuarios que Z"); claves de ticket y nombres de pantallas/personas tal cual }.',
    PLAIN_RULES,
  ].join(' '),
};

const PROV = { agent: 'sync:linear', source: 'linear-connector' };

/** Runs one connector sync for the real core and upserts tickets. Returns { upserted, removed }. */
export async function syncLinearTickets(core, knowledge) {
  if (core.isStopped()) throw new Error('kill switch activo');
  const items = await itemsFromLlm(core.ws, core.store, LINEAR_SYNC);
  const seen = new Set();
  let upserted = 0;
  for (const it of items) {
    const d = it.data || {};
    const key = String(it.id || '').trim();
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) continue;
    const data = { key, title: it.summary || key };
    if (d.state) data.state = String(d.state);
    if (d.assignee) data.assignee = String(d.assignee);
    if (Number.isFinite(Number(d.priority))) data.priority = Number(d.priority);
    if (d.url && /^https:\/\/linear\.app\//.test(d.url)) data.url = d.url;
    if (d.plain) data.plain = String(d.plain).slice(0, 200);
    if (d.team) data.team = String(d.team);
    if (Number.isFinite(Number(d.cycleNumber)) && d.cycleNumber !== null) data.cycleNumber = Number(d.cycleNumber);
    if (d.cycleName) data.cycleName = String(d.cycleName);
    if (d.cycleStartsAt && !Number.isNaN(Date.parse(d.cycleStartsAt))) data.cycleStartsAt = String(d.cycleStartsAt).slice(0, 10);
    if (d.cycleEndsAt && !Number.isNaN(Date.parse(d.cycleEndsAt))) data.cycleEndsAt = String(d.cycleEndsAt).slice(0, 10);
    const id = `tk-${key.toLowerCase()}`;
    try { knowledge.record({ type: 'ticket', id, data, provenance: PROV }); seen.add(id); upserted++; } catch (e) { core.log(`[linear-sync] ${key}: ${e.message}`); }
  }
  // Drop tickets this sync created earlier that no longer come back (done long ago, unassigned, canceled).
  let removed = 0;
  for (const t of knowledge.query({ type: 'ticket', limit: 2000 })) {
    if (t._createdBy?.agent !== PROV.agent || seen.has(t.id)) continue;
    const file = knowledge.safePath(knowledge.types.ticket.folder, `${t.id}.md`);
    if (existsSync(file)) { unlinkSync(file); removed++; }
  }
  core.store.setFlag('linear.lastSync', { at: new Date().toISOString(), upserted, removed });
  return { upserted, removed };
}

const DETAIL_TOOLS = ['mcp__claude_ai_Linear__get_issue', 'mcp__claude_ai_Linear__list_comments'];

/** One read-only Haiku run: description + last 5 comments of one issue, stored as the ticket entity BODY (markdown) + detailAt. */
export async function loadTicketDetail(core, knowledge, key) {
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) throw new Error('clave de ticket inválida');
  if (core.isStopped()) throw new Error('kill switch activo');
  const id = `tk-${key.toLowerCase()}`;
  if (!knowledge.get('ticket', id)) throw new Error(`ticket ${key} no encontrado`);
  const items = await itemsFromLlm(core.ws, core.store, {
    id: 'linear-ticket-detail', model: 'haiku', tools: DETAIL_TOOLS,
    prompt: [
      `Usá mcp__claude_ai_Linear__get_issue para traer el issue ${key} y mcp__claude_ai_Linear__list_comments para sus comentarios (una vez cada uno).`,
      `Devolvé un solo item: id = "${key}", summary = título, data = { "description": descripción del issue en markdown (máximo 4000 caracteres, "" si no tiene),`,
      '"comments": los ÚLTIMOS 5 comentarios, del más viejo al más nuevo, cada uno { "author": nombre, "date": fecha ISO, "text": texto (máximo 600 caracteres) },',
      '"plain": array de 3 a 5 viñetas (strings) que explican el ticket: qué es, por qué importa, en qué estado está, qué se espera de Giggi (Product Designer). ' + PLAIN_RULES + ' }.',
    ].join(' '),
  });
  const it = items.find((x) => String(x.id).toUpperCase() === key) || items[0];
  if (!it) throw new Error('Linear no devolvió el ticket');
  const d = it.data || {};
  const desc = String(d.description || '').slice(0, 4000).trim();
  const comments = (Array.isArray(d.comments) ? d.comments : []).slice(-5);
  const plain = (Array.isArray(d.plain) ? d.plain : String(d.plain || '').split('\n')).map((x) => String(x).replace(/^[-•*\s]+/, '').trim()).filter(Boolean).slice(0, 5);
  const body = [...(plain.length ? ['## En idioma Giggi', '', ...plain.map((x) => `- ${x}`), '', '## Original', ''] : []), desc || '_Sin descripción._', '', '## Comentarios recientes', '',
    ...(comments.length ? comments.map((c) => `**${String(c.author || '?')}** · ${String(c.date || '').slice(0, 10)}\n\n${String(c.text || '').slice(0, 600)}\n`) : ['_Sin comentarios._'])].join('\n');
  const detailAt = new Date().toISOString();
  knowledge.record({ type: 'ticket', id, data: { key, title: knowledge.get('ticket', id).data.title, detailAt }, body, provenance: { ...PROV, agent: 'sync:linear-detail' } });
  return { key, detailAt, comments: comments.length };
}

// ---- Giggi changes a ticket's state from the app: one isolated Haiku run that may only call save_issue (guard-enforced).
import { join } from 'node:path';
import { findClaude } from '../../runtime-claude-code/src/find-claude.mjs';
import { runClaude, toRunRecord } from '../../runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../../runtime-claude-code/src/settings.mjs';

export const TICKET_STATES = ['Backlog', 'Todo', 'In Progress', 'In Review', 'Release', 'Done', 'Canceled'];
const SAVE_ISSUE = 'mcp__claude_ai_Linear__save_issue';

export async function setTicketState(core, knowledge, key, state) {
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) throw new Error('clave de ticket inválida');
  if (!TICKET_STATES.includes(state)) throw new Error('estado inválido');
  if (core.isStopped()) throw new Error('kill switch activo');
  const id = `tk-${key.toLowerCase()}`;
  const tk = knowledge.get('ticket', id);
  if (!tk) throw new Error(`ticket ${key} no encontrado`);
  const ws = core.ws;
  const settingsPath = writeRunSettings({ outDir: join(ws.runtime.dataDir, 'runs'), name: `ticket-state-${key}`, deny: [] });
  const runId = core.store.startRun({ taskId: null, agentId: 'giggi:ticket-state', kind: 'applier', model: 'haiku' });
  const r = await runClaude({
    bin: findClaude(ws.runtime.claudeBin).path, claudeConfigDir: ws.runtime.claudeConfigDir, cwd: ws.root, model: 'haiku', maxTurns: 4, settingsPath,
    allowedTools: [SAVE_ISSUE, 'ToolSearch'], permissionMode: 'dontAsk', timeoutMs: 120_000,
    extraEnv: { AGENTCORE_WORKSPACE: ws.root, AGENTCORE_DATA_DIR: ws.runtime.dataDir, AGENTCORE_AGENT_ID: 'giggi:ticket-state', AGENTCORE_APPLY_TOOL: SAVE_ISSUE },
    prompt: `Ejecutá exactamente una llamada a ${SAVE_ISSUE} con {"id": "${key}", "state": "${state}"} y nada más. Después respondé solo "APPLIED" o "FAILED: <motivo>".`,
  });
  const rec = toRunRecord(r);
  core.store.finishRun(runId, rec);
  const ok = rec.exit === 'success' && /APPLIED/.test(r.result?.result || '');
  if (!ok) throw new Error(`Linear no aplicó el cambio: ${String(r.result?.result || rec.error || rec.exit).slice(0, 200)}`);
  knowledge.record({ type: 'ticket', id, data: { key, title: tk.data.title, state }, provenance: { agent: 'giggi:ticket-state', source: 'app' } });
  core.store.emit('ticket.state_changed', { payload: { key, from: tk.data.state, to: state } });
  return { key, state };
}
