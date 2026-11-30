// Read-only Linear → `ticket` entities, through the Claude Linear connector (one Haiku run per sync).
// Manual only (button in the app). Never writes to Linear. Replace with a token-based TicketSource later (tickets.mjs).
import { unlinkSync, existsSync } from 'node:fs';
import { itemsFromLlm } from './sensors.mjs';

export const LINEAR_SYNC = {
  id: 'linear-tickets',
  model: 'haiku',
  tools: ['mcp__claude_ai_Linear__list_issues', 'mcp__claude_ai_Linear__list_cycles'],
  prompt: [
    'Paso 1: usá mcp__claude_ai_Linear__list_issues con assignee "me" para traer mis issues (máximo 100), excluyendo cancelados',
    'y excluyendo completados hace más de 21 días.',
    'Paso 2: para cada equipo distinto de esos issues, usá mcp__claude_ai_Linear__list_cycles una sola vez para conocer',
    'número, nombre, fecha de inicio y fin de cada ciclo, y completá el ciclo de cada issue con esos datos.',
    'Para cada issue devolvé: id = identificador (ej. DEV-1234), summary = título, data = {',
    '"state": nombre del estado, "priority": número 0-4 de Linear, "assignee": nombre de la persona asignada,',
    '"url": URL del issue, "team": nombre del equipo, "cycleNumber": número o null, "cycleName": nombre o null,',
    '"cycleStartsAt": fecha ISO o null, "cycleEndsAt": fecha ISO o null }.',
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
