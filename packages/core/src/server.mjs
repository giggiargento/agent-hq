// Local HTTP API + SSE + static app for one workspace, serving two instances: "real" and "sandbox".
// Binds to 127.0.0.1 only; mutating calls need the local token (injected into the served app).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Knowledge } from './knowledge.mjs';
import { resolveMode, setManualMode, clearManualMode, normalizeSchedule } from './modes.mjs';
import { seedSandbox } from './seed.mjs';
import { listTickets } from './tickets.mjs';
import { syncLinearTickets, loadTicketDetail, setTicketState, TICKET_STATES } from './linear-sync.mjs';
import { translatePlain, untranslated } from './plain.mjs';
import { openLink } from './open-link.mjs';
import { WORK_INTENT, sendWork, workThread, workIndex, reviewWork, documentIndex } from './work.mjs';
import { slackConfig, setSlackChannel, sendDailyToSlack } from './slack.mjs';
import { deskState, saveNote, deleteNote, addReminder, updateReminder, deleteReminder, setPomodoro, deskTick } from './desk.mjs';
import { nextScout, createScoutTask, createInitiative, setInitiativeStatus } from './initiatives.mjs';
import { notificationFor, pushNotification, listNotifications, markRead, windowsToast } from './notify.mjs';
import { worktreeSpec, worktreeInfo, readPreview, mergeWorktree, removeWorktree } from './worktree.mjs';
import { generateDailyReport, readReports, dailyDue, dayOf } from './daily-report.mjs';
import { planUsage, PLAN_WEEKLY_STOP } from './budget.mjs';
import { syncPrs, nextPrToPropose, proposeReplies } from './github-prs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const LEGACY = resolve(here, '../../dashboard/index.html');
const APP_DIST = resolve(here, '../../../apps/hq/dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const CONFIG_KEYS = [/^model\.(agent|intent)\.[\w.-]+$/, /^budget\.(workspace|agent\.[\w-]+)\.(runs|costUsd)$/, /^level\.[\w.*-]+$/, /^agent\.[\w-]+\.enabled$/, /^agent\.[\w-]+\.skill\.[\w:.-]+\.enabled$/, /^sensor\.[\w-]+\.enabled$/, /^runtime\.maxParallelRuns$/];
const REPLAY_TYPES = new Set(['agent.state', 'task.created', 'task.updated', 'decision.created', 'decision.resolved', 'run.started', 'run.finished', 'event.emitted', 'entity.recorded']);

/**
 * @param {{ real: import('./core.mjs').Core, sandbox: import('./core.mjs').Core }} cores
 */
export function startServer(cores, { port, onShutdown } = {}) {
  const real = cores.real;
  const tokenFile = join(real.ws.runtime.dataDir, 'api-token');
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('hex'));
  const token = readFileSync(tokenFile, 'utf8').trim();
  const busy = { real: null, sandbox: null };
  const clients = new Set();
  let appCanNotify = false; // the app window reports whether it may show Windows notifications itself
  let replay = null; // { timer, startedAt, total, sent, speed }

  const mode = () => resolveMode({ ws: real.W, store: real.store });
  const defaultInstance = () => (mode().mode === 'sandbox' ? 'sandbox' : 'real');
  const pick = (url, body) => {
    const name = (body && body.instance) || url.searchParams.get('instance') || defaultInstance();
    return { name, core: name === 'sandbox' ? cores.sandbox : real };
  };
  const knowledgeOf = (core) => new Knowledge({ root: core.ws.root, entities: core.ws.entities, base: core.ws.knowledgeRoot });
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { ok({}); } }); });
  const background = (inst, label, fn) => {
    if (busy[inst]) return { started: false, busy: busy[inst] };
    busy[inst] = label;
    fn().catch((e) => real.log(`[${label}] ${e.message}`)).finally(() => { busy[inst] = null; if (inst === 'real' && /^work:/.test(label)) setTimeout(() => autoHousekeeping(), 1500); });
    return { started: true };
  };
  /** Worktree specs of every agent that works on a branch, for a thread. */
  const specsFor = (ref) => real.ws.agents.filter((a) => a.worktree).map((a) => worktreeSpec(real.ws, a, ref)).filter(Boolean);
  const worktreeOf = (ref) => { for (const s of specsFor(ref)) { const i = worktreeInfo(s); if (i) return i; } return null; };
  const workTasksBusy = (ref) => real.store.listTasks({ limit: 300 }).some((t) => t.intent === WORK_INTENT && t.input?.ref === ref && ['queued', 'running'].includes(t.status));
  /** Mutations that start work must match the current mode. */
  const workGate = (instName) => {
    const m = mode();
    if (m.mode === 'rest') return 'Rest Mode: no se inician ejecuciones. Cambiá de modo para enviar o encolar.';
    if (instName === 'sandbox' && m.mode !== 'sandbox') return 'El sandbox solo acepta trabajo en Sandbox Mode.';
    if (instName === 'real' && m.mode !== 'working') return 'Los datos reales solo aceptan trabajo en Working Mode.';
    return null;
  };

  function agentDetail(core, id) {
    const snap = core.snapshot();
    const agent = snap.agents.find((a) => a.id === id);
    if (!agent) return null;
    const spec = core.agent(id);
    const tasks = core.store.listTasks({ agentId: id, limit: 100 });
    const chat = tasks.filter((t) => t.intent === 'user_message').reverse()
      .map((t) => ({ id: t.id, message: t.input?.message, status: t.status, reply: t.output?.summary || null, error: t.error, createdAt: t.createdAt, finishedAt: t.finishedAt }));
    const k = knowledgeOf(core);
    let results = [];
    try { results = k.query({ limit: 500 }).filter((e) => e._updatedBy === id).slice(0, 50); } catch {}
    return {
      agent: { ...agent, instructions: spec.instructions, responsibilities: spec.responsibilities || [], limits: spec.limits || [], doneCriteria: spec.doneCriteria || [],
        skillsDetail: (spec.skills || []).map((s) => ({ ...s, enabled: core.store.getOverride(`agent.${id}.skill.${s.name}.enabled`) !== false })) },
      tasks: tasks.filter((t) => t.intent !== 'user_message'),
      decisions: core.store.listDecisions({ limit: 500 }).filter((d) => d.agentId === id),
      chat, results,
      runs: core.store.q('SELECT * FROM runs WHERE agent_id = ? ORDER BY started_at DESC LIMIT 20', id),
    };
  }

  function startReplay(speed = 4) {
    stopReplay();
    const evs = real.store.q('SELECT * FROM events ORDER BY seq').filter((e) => REPLAY_TYPES.has(e.type))
      .map((e) => ({ seq: e.seq, type: e.type, ts: e.ts, agentId: e.agent_id, taskId: e.task_id, payload: e.payload ? JSON.parse(e.payload) : null }));
    if (!evs.length) return { started: false, reason: 'no hay eventos grabados para reproducir' };
    replay = { startedAt: new Date().toISOString(), total: evs.length, sent: 0, speed, timer: null };
    broadcast({ type: 'replay.started', instance: 'replay', payload: { total: evs.length } });
    let i = 0;
    const step = () => {
      if (!replay) return;
      const e = evs[i++];
      broadcast({ ...e, instance: 'replay', replay: true });
      replay.sent = i;
      if (i >= evs.length) { broadcast({ type: 'replay.finished', instance: 'replay', payload: {} }); replay = null; return; }
      const gap = Math.min(2500, Math.max(150, Date.parse(evs[i].ts) - Date.parse(e.ts))) / speed;
      replay.timer = setTimeout(step, gap);
    };
    step();
    return { started: true, total: evs.length };
  }
  function stopReplay() { if (replay) { clearTimeout(replay.timer); replay = null; broadcast({ type: 'replay.stopped', instance: 'replay', payload: {} }); } }
  function broadcast(e) { const s = `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`; for (const c of clients) c.write(s); }

  // Poll both stores for new events and fan them out over SSE.
  const cursors = { real: real.store.recentEvents(1)[0]?.seq || 0, sandbox: cores.sandbox.store.recentEvents(1)[0]?.seq || 0 };
  let lastMode = mode().mode;
  setInterval(() => {
    for (const [name, core] of Object.entries(cores)) {
      for (const e of core.store.eventsSince(cursors[name], 300)) {
        cursors[name] = e.seq; broadcast({ ...e, instance: name });
        if (name !== 'real') continue;
        if (e.type === 'notification') { if (!clients.size || !appCanNotify) windowsToast(e.payload?.title, e.payload?.body); continue; } // app closed or without permission: Windows toast from the engine
        try { const n = notificationFor(real, e); if (n) pushNotification(real.store, n); } catch (err) { real.log('[notify] ' + err.message); }
      }
    }
    const m = mode().mode;
    if (m !== lastMode) { // schedule boundary crossed
      real.store.emit('system.mode_changed', { payload: { from: lastMode, to: m, source: 'schedule' } });
      lastMode = m;
    }
    for (const c of clients) c.write(': ping\n\n');
    if (++deskBeat % 5 === 0) { try { deskTick(real.store); } catch (e) { real.log('[desk] ' + e.message); } } // reminders and pomodoro end
  }, 1000);
  let deskBeat = 0;

  // Auto-housekeeping so Giggi never has to press buttons: in Working Mode, refresh Linear tickets
  // every 3 h (each sync also brings the idioma Giggi line) and translate new decisions/tasks.
  // Read-only, honors kill switch and Rest; skips while the real instance is busy.
  const AUTO_SYNC_MS = 3 * 3600_000;
  let prsAt = 0, prsBusy = false;
  const refreshPrs = async () => { if (prsBusy) return; prsBusy = true; try { const r = await syncPrs(real); real.store.setFlag('github.prsError', null); real.log('[prs] ' + JSON.stringify(r)); } catch (e) { real.store.setFlag('github.prsError', { at: new Date().toISOString(), error: e.message }); real.log('[prs] ' + e.message); } finally { prsAt = Date.now(); prsBusy = false; } };
  async function autoHousekeeping() {
    try {
      // PRs with unanswered CodeRabbit comments: plain gh read, no LLM, every 30 min (any mode but Rest).
      if (mode().mode !== 'rest' && Date.now() - prsAt > 30 * 60_000) refreshPrs();
      if (mode().mode !== 'working' || real.isStopped() || busy.real) return;
      const last = Date.parse(real.store.getFlag('linear.lastSync')?.at || 0) || 0;
      const tried = Date.parse(real.store.getFlag('linear.lastAttempt')?.at || 0) || 0;
      if (Date.now() - last > AUTO_SYNC_MS && Date.now() - tried > 30 * 60_000) { // failed syncs retry after 30 min, not every tick
        real.store.setFlag('linear.lastAttempt', { at: new Date().toISOString() });
        return background('real', 'linear-sync', async () => { const r = await syncLinearTickets(real, knowledgeOf(real)); real.log('[auto linear-sync] ' + JSON.stringify(r)); });
      }
      if (real.W.runtime.applyEnabled && real.store.listDecisions({ status: 'approved', limit: 20 }).some((d) => d.proposedAction && ['pending', 'pending_manual'].includes(d.applyStatus)))
        return background('real', 'apply', async () => { const r = await real.applyApproved(); real.log('[auto apply] ' + JSON.stringify(r)); });
      if (dailyDue(real)) { // daily report once per weekday, first thing in the morning
        real.store.setFlag('daily.lastAttempt', { date: dayOf() });
        return background('real', 'daily-report', async () => { const r = await generateDailyReport(real); real.log('[daily] ' + JSON.stringify(r)); if (r?.ok !== false && !r?.error) pushNotification(real.store, { kind: 'daily', title: 'Tu daily está listo', body: 'Abrilo en la pestaña Daily para copiarlo.' }); });
      }
      const queuedWork = real.store.listTasks({ status: 'queued', limit: 50 }).find((t) => t.intent === WORK_INTENT); // work Giggi assigned but that hasn't run yet
      if (queuedWork) return background('real', 'work:' + queuedWork.agentId, () => real.runQueue({ manual: true, agentId: queuedWork.agentId, maxRuns: 1 }));
      const scout = nextScout(real); // once per weekday one agent proposes new initiatives for the board
      if (scout) { createScoutTask(real, scout); return background('real', 'initiatives', () => real.runQueue({ manual: true, agentId: scout, maxRuns: 1 })); }
      const pr = nextPrToPropose(real); // Frontend drafts replies to the CodeRabbit comments, one PR per tick
      if (pr) return background('real', 'rabbit-replies', async () => { const r = await proposeReplies(real, pr); real.log('[rabbit] ' + JSON.stringify(r)); });
      const u = untranslated(real);
      if (u.decisions.length || u.tasks.length) background('real', 'plain-translate', async () => { const r = await translatePlain(real); real.log('[auto plain] ' + JSON.stringify(r)); });
    } catch (e) { real.log('[auto] ' + e.message); }
  }
  setTimeout(autoHousekeeping, 20_000);
  setInterval(autoHousekeeping, 5 * 60_000);

  function serveStatic(res, p) {
    if (!existsSync(APP_DIST)) {
      const html = readFileSync(LEGACY, 'utf8').replace('__AGENTCORE_TOKEN__', token);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html);
    }
    let file = normalize(join(APP_DIST, decodeURIComponent(p)));
    if (!file.startsWith(APP_DIST + sep) && file !== APP_DIST) { res.writeHead(403); return res.end(); }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(APP_DIST, 'index.html');
    let body = readFileSync(file);
    if (file.endsWith('index.html')) body = body.toString('utf8').replace('__AGENTCORE_TOKEN__', token);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': file.endsWith('index.html') ? 'no-store' : 'max-age=3600' });
    res.end(body);
  }

  const server = createServer(async (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    if (!['127.0.0.1', 'localhost'].includes(host)) return json(res, 403, { error: 'forbidden host' });
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    try {
      if (req.method === 'GET' && p === '/legacy') {
        const html = readFileSync(LEGACY, 'utf8').replace('__AGENTCORE_TOKEN__', token);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html);
      }
      // Prototype previews of an agent branch: /proto/<slug>/<page>.html (read-only, from the worktree folder).
      const pm = req.method === 'GET' && p.match(/^\/proto\/([a-z0-9-]+)\/([\w.-]+\.html)$/);
      if (pm) {
        const spec = [...specsFor('ticket:' + pm[1]), ...specsFor('initiative:' + pm[1])].find((x) => x.slug === pm[1] && worktreeInfo(x)?.exists);
        const buf = spec && readPreview(spec, pm[2]);
        if (!buf) return json(res, 404, { error: 'no existe esa vista previa' });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(buf);
      }
      if (req.method === 'GET' && !p.startsWith('/api/')) return serveStatic(res, p);

      // ---------- reads
      if (req.method === 'GET' && p === '/api/mode') return json(res, 200, { ...mode(), replay: replay && { sent: replay.sent, total: replay.total, speed: replay.speed } });
      if (req.method === 'GET' && p === '/api/state') {
        const { name, core } = pick(url);
        return json(res, 200, { ...core.snapshot(), instance: name, mode: mode(), busy: busy[name], replay: replay && { sent: replay.sent, total: replay.total } });
      }
      if (req.method === 'GET' && p === '/api/usage/plan') {
        const since = new Date(Date.now() - 7 * 86400_000).toISOString();
        const week = real.store.one('SELECT COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS costUsd, COALESCE(SUM(input_tokens + output_tokens + cache_read_tokens + cache_creation_tokens),0) AS tokens FROM runs WHERE started_at >= ?', since);
        return json(res, 200, { plan: planUsage(real.store), stopAt: PLAN_WEEKLY_STOP, week });
      }
      if (req.method === 'GET' && p === '/api/work') { const ref = url.searchParams.get('ref'); return json(res, 200, ref ? { ...workThread(real, ref), worktree: worktreeOf(ref) } : { threads: workIndex(real) }); }
      if (req.method === 'GET' && p === '/api/desk') return json(res, 200, deskState(real.store));
      if (req.method === 'GET' && p === '/api/notifications') { const all = listNotifications(real.store); return json(res, 200, { items: all, unread: all.filter((n) => !n.read).length }); }
      if (req.method === 'GET' && p === '/api/docs') return json(res, 200, { docs: documentIndex(real) });
      if (req.method === 'GET' && p === '/api/daily') return json(res, 200, { entries: readReports(real.ws.root), generating: busy.real === 'daily-report', last: real.store.getFlag('daily.last') || null, slack: slackConfig(real.store) });
      if (req.method === 'GET' && p === '/api/prs') return json(res, 200, { ...(real.store.getFlag('github.prs') || { prs: [], pending: 0, at: null }), error: real.store.getFlag('github.prsError') || null, proposed: real.store.getFlag('github.proposed') || {}, syncing: prsBusy || busy.real === 'rabbit-replies' });
      if (req.method === 'GET' && p === '/api/plain') return json(res, 200, real.store.getFlag('plain.items') || {});
      if (req.method === 'GET' && p === '/api/presentation') return json(res, 200, real.ws.presentation || {});
      if (req.method === 'GET' && p === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(': connected\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (req.method === 'GET' && p === '/api/events/recent') {
        const { name, core } = pick(url);
        return json(res, 200, core.store.recentEvents(Number(url.searchParams.get('limit') || 100)).map((e) => ({ ...e, instance: name })));
      }
      let m;
      if (req.method === 'GET' && (m = p.match(/^\/api\/agents\/([\w-]+)$/))) {
        const d = agentDetail(pick(url).core, m[1]);
        return d ? json(res, 200, d) : json(res, 404, { error: 'not found' });
      }
      if (req.method === 'GET' && (m = p.match(/^\/api\/tasks\/([\w-]+)$/))) {
        const { core } = pick(url);
        const task = core.store.getTask(m[1]);
        if (!task) return json(res, 404, { error: 'not found' });
        return json(res, 200, { task, runs: core.store.q('SELECT * FROM runs WHERE task_id = ? ORDER BY started_at', m[1]), decisions: core.store.listDecisions({ limit: 500 }).filter((d) => d.taskId === m[1]), children: core.store.q('SELECT id, agent_id, intent, status FROM tasks WHERE parent_task_id = ?', m[1]) });
      }
      if (req.method === 'GET' && p === '/api/entities') {
        const { core } = pick(url);
        const k = knowledgeOf(core);
        return json(res, 200, { types: Object.keys(k.types), items: k.query({ type: url.searchParams.get('type') || undefined, text: url.searchParams.get('q') || undefined, limit: 500 }) });
      }
      if (req.method === 'GET' && p === '/api/tickets') {
        const { core } = pick(url);
        return json(res, 200, { ...listTickets(knowledgeOf(core), { cycle: url.searchParams.get('cycle') || undefined, assignee: url.searchParams.get('assignee') || undefined }), lastSync: core.store.getFlag('linear.lastSync') || null, syncing: busy.real === 'linear-sync' });
      }
      if (req.method === 'GET' && p === '/api/entity') {
        const { core } = pick(url);
        return json(res, 200, knowledgeOf(core).get(url.searchParams.get('type'), url.searchParams.get('id')));
      }
      if (req.method === 'GET' && p === '/api/knowledge') {
        const { core } = pick(url);
        const k = knowledgeOf(core);
        const folders = ['digests', 'research/prep', 'research/evidence', 'design-system/audits'];
        return json(res, 200, folders.map((f) => ({ folder: f, docs: k.listDocuments(f) })));
      }
      if (req.method === 'GET' && p === '/api/knowledge/doc') return json(res, 200, { content: knowledgeOf(pick(url).core).readDocument(url.searchParams.get('path') || '') });

      // ---------- mutations
      if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
      if (req.headers['x-agentcore-token'] !== token) return json(res, 401, { error: 'missing or invalid token' });
      const body = await readBody(req);
      const { name: inst, core } = pick(url, body);

      if (p === '/api/mode') {
        if (body.mode === 'schedule') { const c = clearManualMode({ ws: real.W, store: real.store }); lastMode = c.mode; return json(res, 200, c); }
        const r = setManualMode({ ws: real.W, store: real.store, mode: body.mode, duration: body.duration, until: body.until, autonomy: body.autonomy, reason: body.reason });
        lastMode = r.mode; // the manual change already emitted system.mode_changed
        if (r.mode === 'sandbox') seedSandbox(cores.sandbox);
        return json(res, 200, r);
      }
      if (p === '/api/schedule') {
        const s = normalizeSchedule(body.schedule || {});
        real.store.setOverride('schedule', s);
        const after = mode();
        if (after.mode !== lastMode) { real.store.emit('system.mode_changed', { payload: { from: lastMode, to: after.mode, source: 'schedule' } }); lastMode = after.mode; }
        return json(res, 200, after);
      }
      if ((m = p.match(/^\/api\/decisions\/([\w-]+)\/resolve$/))) {
        if (!['approved', 'rejected', 'edited'].includes(body.status)) return json(res, 400, { error: 'status must be approved|rejected|edited' });
        const d = core.resolveDecision(m[1], body);
        // Apply what Giggi just approved right away (one isolated run, only that tool). Not in Rest / kill switch.
        if (inst === 'real' && body.status === 'approved' && d.proposedAction && real.W.runtime.applyEnabled && mode().mode !== 'rest' && !real.isStopped())
          background('real', 'apply', async () => { const r = await real.applyApproved(); real.log('[apply] ' + JSON.stringify(r)); if (r.length) refreshPrs(); });
        return json(res, 200, d);
      }
      if ((m = p.match(/^\/api\/agents\/([\w-]+)\/message$/))) {
        const g = workGate(inst); if (g) return json(res, 409, { error: g });
        const r = core.message(m[1], String(body.text || '').slice(0, 4000));
        if (body.run !== false) background(inst, `chat:${m[1]}`, () => core.runQueue({ manual: true, agentId: m[1], maxRuns: 1 }));
        return json(res, 200, r);
      }
      if ((m = p.match(/^\/api\/agents\/([\w-]+)\/tasks$/))) {
        const g = workGate(inst); if (g) return json(res, 409, { error: g });
        return json(res, 200, core.createManualTask({ agentId: m[1], intent: body.intent, input: body.input, model: body.model }));
      }
      if (p === '/api/config') {
        if (!CONFIG_KEYS.some((re) => re.test(body.key))) return json(res, 400, { error: `key not editable: ${body.key}` });
        if (body.key.startsWith('model.') && body.value && /fable/i.test(body.value)) return json(res, 400, { error: 'fable requiere autorización explícita' });
        if (body.key.startsWith('level.') && body.value && !['A2', 'A3'].includes(body.value)) return json(res, 400, { error: 'solo A2/A3 desde la app' });
        core.store.setOverride(body.key, body.value);
        return json(res, 200, { ok: true });
      }
      if (p === '/api/cycle') { const g = workGate(inst); if (g) return json(res, 409, { error: g }); return json(res, 202, background(inst, 'cycle', () => core.tick({ sensors: body.sensors !== false, force: !!body.force, manual: true, maxRuns: body.maxRuns ?? Infinity }))); }
      if (p === '/api/queue/run') { const g = workGate(inst); if (g) return json(res, 409, { error: g }); return json(res, 202, background(inst, 'queue', () => core.runQueue({ manual: true, maxRuns: body.maxRuns ?? Infinity, agentId: body.agentId }))); }
      if ((m = p.match(/^\/api\/sensors\/([\w-]+)\/run$/))) { const g = workGate('real'); if (g) return json(res, 409, { error: g }); return json(res, 202, background('real', `sensor:${m[1]}`, async () => { await real.runSensors({ ids: [m[1]], force: true }); real.processTriggers(); })); }
      // Read-only Linear sync via the Claude connector (1 Haiku run). Allowed in any mode except Rest; honors kill switch and budget.
      if (p === '/api/tickets/sync') { if (mode().mode === 'rest') return json(res, 409, { error: 'Rest Mode: no se inician ejecuciones.' }); if (real.isStopped()) return json(res, 409, { error: 'Freno de emergencia activo.' }); return json(res, 202, background('real', 'linear-sync', async () => { const r = await syncLinearTickets(real, knowledgeOf(real)); real.log('[linear-sync] ' + JSON.stringify(r)); })); }
      if (p === '/api/daily/generate') {
        if (mode().mode === 'rest') return json(res, 409, { error: 'Rest Mode: no se inician ejecuciones.' });
        if (real.isStopped()) return json(res, 409, { error: 'Freno de emergencia activo.' });
        return json(res, 202, background('real', 'daily-report', async () => { const r = await generateDailyReport(real); real.log('[daily] ' + JSON.stringify(r)); if (r?.ok !== false && !r?.error) pushNotification(real.store, { kind: 'daily', title: 'Tu daily está listo', body: 'Abrilo en la pestaña Daily para copiarlo.' }); }));
      }
      // Work threads (assign a ticket/decision to an agent, review, ping-pong). Real data only, Working Mode.
      if (p === '/api/work') {
        const g = workGate('real'); if (g) return json(res, 409, { error: g });
        try { const t = sendWork(real, body); background('real', 'work:' + t.agentId, () => real.runQueue({ manual: true, agentId: t.agentId, maxRuns: 1 })); return json(res, 200, { task: t }); }
        catch (e) { return json(res, 400, { error: e.message }); }
      }
      if ((m = p.match(/^\/api\/tickets\/([A-Za-z][A-Za-z0-9]*-\d+)\/state$/))) { // Giggi changes the state in Linear (her own action from the app)
        if (mode().mode === 'rest') return json(res, 409, { error: 'Rest Mode: no se inician ejecuciones.' });
        try { return json(res, 200, await setTicketState(real, knowledgeOf(real), m[1].toUpperCase(), body.state)); } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/work/merge' || p === '/api/work/discard') {
        const ref = String(body.ref || '');
        const spec = specsFor(ref).find((x) => worktreeInfo(x));
        if (!spec) return json(res, 404, { error: 'este hilo no tiene rama de prototipo' });
        if (workTasksBusy(ref)) return json(res, 409, { error: 'hay un agente trabajando en este hilo: esperá que termine' });
        try {
          const r = p.endsWith('merge') ? mergeWorktree(spec) : removeWorktree(spec);
          real.store.emit(p.endsWith('merge') ? 'worktree.merged' : 'worktree.discarded', { agentId: spec.agentId, payload: { ref, branch: spec.branch, by: 'human', ...r } });
          return json(res, 200, r);
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/work/review') { try { return json(res, 200, reviewWork(real, body.ref, body)); } catch (e) { return json(res, 400, { error: e.message }); } }
      if (p === '/api/initiatives') { try { return json(res, 200, createInitiative(real, body)); } catch (e) { return json(res, 400, { error: e.message }); } }
      if (p === '/api/initiatives/scout') {
        const g = workGate('real'); if (g) return json(res, 409, { error: g });
        const who = body.agentId || nextScout(real, { force: true });
        if (!who) return json(res, 409, { error: 'no hay agentes activos para buscar iniciativas' });
        createScoutTask(real, who);
        return json(res, 202, { agentId: who, ...background('real', 'initiatives', () => real.runQueue({ manual: true, agentId: who, maxRuns: 1 })) });
      }
      { const m = p.match(/^\/api\/initiatives\/([\w-]+)\/status$/); if (m) { try { return json(res, 200, setInitiativeStatus(real, m[1], body.status)); } catch (e) { return json(res, 400, { error: e.message }); } } }
      if (p.startsWith('/api/desk/')) {
        try {
          const st = real.store;
          const r = p === '/api/desk/note' ? saveNote(st, body)
            : p === '/api/desk/note/delete' ? deleteNote(st, body.id)
            : p === '/api/desk/reminder' ? addReminder(st, body)
            : p === '/api/desk/reminder/update' ? updateReminder(st, body.id, { ...(body.done != null ? { done: !!body.done } : {}), ...(body.at ? { at: new Date(Date.parse(body.at)).toISOString(), fired: false } : {}) })
            : p === '/api/desk/reminder/delete' ? deleteReminder(st, body.id)
            : p === '/api/desk/pomodoro' ? setPomodoro(st, body)
            : undefined;
          if (r === undefined) return json(res, 404, { error: 'not found' });
          st.emit('desk.changed', { payload: { what: p.split('/')[3] } });
          return json(res, 200, r ?? { ok: true });
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/daily/slack-channel') { try { return json(res, 200, setSlackChannel(real.store, body.channel)); } catch (e) { return json(res, 400, { error: e.message }); } }
      if (p === '/api/daily/slack') { try { return json(res, 200, await sendDailyToSlack(real, { date: String(body.date || '') })); } catch (e) { return json(res, 400, { error: e.message }); } }
      if (p === '/api/notifications/permission') { appCanNotify = body.granted === true; return json(res, 200, { ok: true }); }
      if (p === '/api/notifications/read') return json(res, 200, markRead(real.store, body.id || null));
      if (p === '/api/docs/delete') {
        try {
          const ok = knowledgeOf(real).deleteDocument(String(body.path || ''));
          if (ok) real.store.emit('document.deleted', { payload: { path: body.path, by: 'human' } });
          return json(res, 200, { deleted: ok });
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/open') { try { return json(res, 200, openLink(body.url)); } catch (e) { return json(res, 400, { error: e.message }); } }
      if (p === '/api/prs/sync') { refreshPrs(); return json(res, 202, { started: true }); }
      if (p === '/api/plain/translate') {
        if (mode().mode === 'rest') return json(res, 409, { error: 'Rest Mode: no se inician ejecuciones.' });
        if (real.isStopped()) return json(res, 409, { error: 'Freno de emergencia activo.' });
        if (busy.real) return json(res, 409, { error: `Instancia ocupada (${busy.real}). Probá en un momento.` });
        return json(res, 202, background('real', 'plain-translate', async () => { const r = await translatePlain(real); real.log('[plain] ' + JSON.stringify(r)); }));
      }
      if ((m = p.match(/^\/api\/tickets\/([A-Za-z][A-Za-z0-9]*-\d+)\/detail$/))) {
        const key = m[1].toUpperCase();
        if (mode().mode === 'rest') return json(res, 409, { error: 'Rest Mode: no se inician ejecuciones.' });
        if (real.isStopped()) return json(res, 409, { error: 'Freno de emergencia activo.' });
        if (busy.real) return json(res, 409, { error: `Instancia ocupada (${busy.real}). Probá en un momento.` });
        return json(res, 202, background('real', `ticket-detail:${key}`, async () => { const r = await loadTicketDetail(real, knowledgeOf(real), key); real.log('[ticket-detail] ' + JSON.stringify(r)); }));
      }
      if (p === '/api/stop') { for (const c of Object.values(cores)) c.setStopped(!!body.on); return json(res, 200, { stopped: real.isStopped() }); }
      if (p === '/api/stop-now') { let n = 0; for (const c of Object.values(cores)) n += c.stopNow(); stopReplay(); return json(res, 200, { stopped: true, interrupted: n }); }
      if (p === '/api/resume') { for (const c of Object.values(cores)) { c.store.setFlag('paused', false); c.store.setFlag('pausedUntil', null); c.store.setFlag('pausedReason', null); c.store.emit('system.resumed', { payload: { by: 'human' } }); } return json(res, 200, { ok: true }); }
      if ((m = p.match(/^\/api\/tasks\/([\w-]+)\/cancel$/))) {
        const t = core.store.getTask(m[1]);
        if (!t || !['queued', 'paused_budget', 'blocked', 'interrupted'].includes(t.status)) return json(res, 400, { error: 'solo se cancelan tareas en cola, pausadas, bloqueadas o interrumpidas' });
        return json(res, 200, core.store.updateTask(m[1], { status: 'cancelled', finishedAt: new Date().toISOString() }));
      }
      if (p === '/api/replay') return json(res, 200, startReplay(Number(body.speed) || 4));
      if (p === '/api/replay/stop') { stopReplay(); return json(res, 200, { ok: true }); }
      if (p === '/api/sandbox/reseed') { cores.sandbox.store.setFlag('seeded', null); return json(res, 200, seedSandbox(cores.sandbox)); }
      if (p === '/api/shutdown') {
        json(res, 200, { ok: true, running: [...Object.values(cores)].reduce((n, c) => n + c.running.size, 0) });
        setTimeout(() => onShutdown ? onShutdown() : process.exit(0), 300);
        return;
      }
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      return json(res, 500, { error: e.message });
    }
  });
  const listenPort = port || real.W.runtime.port || 4317;
  server.listen(listenPort, '127.0.0.1');
  return { server, port: listenPort, token };
}
