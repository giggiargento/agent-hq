// Persistent store (SQLite, built into Node) for one workspace: tasks, decisions, runs, events,
// memory, sensor snapshots, config overrides and system flags. Shared by the core process and
// the agentcore MCP server processes (WAL mode + busy timeout).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, intent TEXT NOT NULL, dedupe_key TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 50, status TEXT NOT NULL, depth INTEGER NOT NULL DEFAULT 0,
  parent_task_id TEXT, created_by TEXT, trigger TEXT, model TEXT, cwd TEXT,
  input TEXT, output TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS tasks_dedupe ON tasks(dedupe_key);
CREATE TABLE IF NOT EXISTS task_deps (task_id TEXT NOT NULL, depends_on TEXT NOT NULL, PRIMARY KEY(task_id, depends_on));
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY, task_id TEXT, agent_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  context TEXT, options TEXT, proposed_action TEXT, action_class TEXT, level TEXT, fingerprint TEXT,
  status TEXT NOT NULL, resolution TEXT, apply_status TEXT, created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS decisions_status ON decisions(status);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, task_id TEXT, agent_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'agent',
  session_id TEXT, model TEXT, started_at TEXT NOT NULL, ended_at TEXT, turns INTEGER,
  input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_creation_tokens INTEGER,
  cost_usd REAL, permission_denials TEXT, exit TEXT, error TEXT, day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS runs_day ON runs(day);
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, ts TEXT NOT NULL,
  agent_id TEXT, task_id TEXT, payload TEXT
);
CREATE TABLE IF NOT EXISTS memory (
  scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, agent_id TEXT, task_id TEXT, updated_at TEXT NOT NULL,
  PRIMARY KEY(scope, key)
);
CREATE TABLE IF NOT EXISTS sensor_state (
  sensor_id TEXT PRIMARY KEY, snapshot TEXT, last_run_at TEXT, last_diff_at TEXT, last_error TEXT, items TEXT
);
CREATE TABLE IF NOT EXISTS overrides (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS agent_live (agent_id TEXT PRIMARY KEY, state TEXT, detail TEXT, task_id TEXT, updated_at TEXT);
`;

export const now = () => new Date().toISOString();
export const localDay = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const shortId = (p) => `${p}_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
export const hash = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
const j = (v) => (v === undefined ? null : JSON.stringify(v));
const pj = (v) => { if (v == null) return null; try { return JSON.parse(v); } catch { return v; } };

export const OPEN_TASK = ['queued', 'running', 'blocked', 'waiting_human', 'paused_budget', 'interrupted'];

export class Store {
  constructor(dataDir) {
    mkdirSync(dataDir, { recursive: true });
    this.path = join(dataDir, 'core.db');
    this.db = new DatabaseSync(this.path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=OFF;');
    this.db.exec(SCHEMA);
    // migrations
    const cols = this.db.prepare('PRAGMA table_info(sensor_state)').all().map((c) => c.name);
    if (!cols.includes('items')) this.db.exec('ALTER TABLE sensor_state ADD COLUMN items TEXT');
  }
  close() { this.db.close(); }
  // SQLite cannot bind undefined: normalize to NULL (booleans to 0/1).
  static p(a) { return a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)); }
  q(sql, ...a) { return this.db.prepare(sql).all(...Store.p(a)); }
  one(sql, ...a) { return this.db.prepare(sql).get(...Store.p(a)); }
  run(sql, ...a) { return this.db.prepare(sql).run(...Store.p(a)); }

  // ---------- events
  emit(type, { agentId = null, taskId = null, payload = null } = {}) {
    const ts = now();
    const r = this.run('INSERT INTO events(type, ts, agent_id, task_id, payload) VALUES (?,?,?,?,?)', type, ts, agentId, taskId, j(payload));
    return { seq: Number(r.lastInsertRowid), type, ts, agentId, taskId, payload };
  }
  eventsSince(seq, limit = 200) {
    return this.q('SELECT * FROM events WHERE seq > ? ORDER BY seq LIMIT ?', seq, limit)
      .map((e) => ({ seq: e.seq, type: e.type, ts: e.ts, agentId: e.agent_id, taskId: e.task_id, payload: pj(e.payload) }));
  }
  /** Documents agents wrote with write_document (newest first): { path, agentId, taskId, ts }. */
  documentsWritten(limit = 300) {
    return this.q("SELECT * FROM events WHERE type = 'entity.recorded' AND payload LIKE '%\"type\":\"document\"%' ORDER BY seq DESC LIMIT ?", limit)
      .map((e) => ({ path: pj(e.payload)?.path, agentId: e.agent_id, taskId: e.task_id, ts: e.ts })).filter((d) => d.path);
  }
  recentEvents(limit = 100) {
    return this.q('SELECT * FROM events ORDER BY seq DESC LIMIT ?', limit)
      .map((e) => ({ seq: e.seq, type: e.type, ts: e.ts, agentId: e.agent_id, taskId: e.task_id, payload: pj(e.payload) }));
  }

  // ---------- tasks
  findOpenByDedupe(key) {
    return this.one(`SELECT * FROM tasks WHERE dedupe_key = ? AND status IN (${OPEN_TASK.map(() => '?').join(',')})`, key, ...OPEN_TASK);
  }
  lastFinishedByDedupe(key) {
    return this.one("SELECT * FROM tasks WHERE dedupe_key = ? AND status = 'done' ORDER BY finished_at DESC LIMIT 1", key);
  }
  /** @returns {{ task, created: boolean, reason?: string }} */
  createTask({ agentId, intent, dedupeKey, priority = 50, depth = 0, parentTaskId = null, createdBy = 'system', trigger = null, model = null, cwd = null, input = null, dependsOn = [], cooldownMinutes = 0 }) {
    const key = dedupeKey || `${agentId}:${intent}:${hash(input ?? {})}`;
    const open = this.findOpenByDedupe(key);
    if (open) return { task: this.getTask(open.id), created: false, reason: 'duplicate_open' };
    if (cooldownMinutes > 0) {
      const last = this.lastFinishedByDedupe(key);
      if (last && Date.now() - Date.parse(last.finished_at) < cooldownMinutes * 60000) {
        return { task: this.getTask(last.id), created: false, reason: 'cooldown' };
      }
    }
    const id = shortId('t');
    const ts = now();
    this.run(`INSERT INTO tasks(id, agent_id, intent, dedupe_key, priority, status, depth, parent_task_id, created_by, trigger, model, cwd, input, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, agentId, intent, key, priority, 'queued', depth, parentTaskId, createdBy, trigger, model, cwd, j(input), ts, ts);
    for (const d of dependsOn || []) this.run('INSERT OR IGNORE INTO task_deps(task_id, depends_on) VALUES (?,?)', id, d);
    const task = this.getTask(id);
    this.emit('task.created', { agentId, taskId: id, payload: { intent, priority, createdBy, trigger, dependsOn } });
    return { task, created: true };
  }
  getTask(id) {
    const t = this.one('SELECT * FROM tasks WHERE id = ?', id);
    if (!t) return null;
    return {
      id: t.id, agentId: t.agent_id, intent: t.intent, dedupeKey: t.dedupe_key, priority: t.priority, status: t.status,
      depth: t.depth, parentTaskId: t.parent_task_id, createdBy: t.created_by, trigger: t.trigger, model: t.model, cwd: t.cwd,
      input: pj(t.input), output: pj(t.output), error: t.error, attempts: t.attempts,
      createdAt: t.created_at, updatedAt: t.updated_at, startedAt: t.started_at, finishedAt: t.finished_at,
      dependsOn: this.q('SELECT depends_on FROM task_deps WHERE task_id = ?', id).map((r) => r.depends_on),
    };
  }
  listTasks({ status, agentId, limit = 100 } = {}) {
    const w = [], a = [];
    if (status) { const s = [].concat(status); w.push(`status IN (${s.map(() => '?').join(',')})`); a.push(...s); }
    if (agentId) { w.push('agent_id = ?'); a.push(agentId); }
    return this.q(`SELECT id FROM tasks ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY updated_at DESC LIMIT ?`, ...a, limit).map((r) => this.getTask(r.id));
  }
  updateTask(id, fields) {
    const map = { status: 'status', output: 'output', error: 'error', model: 'model', startedAt: 'started_at', finishedAt: 'finished_at', priority: 'priority' };
    const sets = [], a = [];
    for (const [k, v] of Object.entries(fields)) {
      if (k === 'attemptsInc') { sets.push('attempts = attempts + 1'); continue; }
      if (!map[k]) continue;
      sets.push(`${map[k]} = ?`); a.push(k === 'output' ? j(v) : v);
    }
    sets.push('updated_at = ?'); a.push(now());
    this.run(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, ...a, id);
    const t = this.getTask(id);
    this.emit('task.updated', { agentId: t.agentId, taskId: id, payload: { status: t.status } });
    return t;
  }
  /** Queued tasks whose dependencies are all done, by priority then age. */
  runnableTasks() {
    const rows = this.q("SELECT id FROM tasks WHERE status IN ('queued','paused_budget') ORDER BY priority DESC, created_at ASC");
    const out = [];
    for (const r of rows) {
      const pending = this.one(`SELECT COUNT(*) AS n FROM task_deps d JOIN tasks t ON t.id = d.depends_on WHERE d.task_id = ? AND t.status <> 'done'`, r.id).n;
      if (pending === 0) out.push(this.getTask(r.id));
    }
    return out;
  }
  waitingOnDeps(agentId) {
    return this.one(`SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id = ? AND t.status = 'queued'
      AND EXISTS (SELECT 1 FROM task_deps d JOIN tasks u ON u.id = d.depends_on WHERE d.task_id = t.id AND u.status <> 'done')`, agentId).n;
  }
  tasksCreatedByTask(taskId) {
    return this.one('SELECT COUNT(*) AS n FROM tasks WHERE parent_task_id = ?', taskId).n;
  }

  // ---------- decisions
  createDecision({ taskId, agentId, kind = 'approval', title, context, options, proposedAction, actionClass, level }) {
    const fingerprint = proposedAction ? hash({ c: actionClass, t: proposedAction.tool, a: proposedAction.args }) : hash({ agentId, title });
    const existing = this.one("SELECT id FROM decisions WHERE fingerprint = ? AND status = 'open'", fingerprint);
    if (existing) return { decision: this.getDecision(existing.id), created: false };
    const id = shortId('d');
    this.run(`INSERT INTO decisions(id, task_id, agent_id, kind, title, context, options, proposed_action, action_class, level, fingerprint, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, taskId, agentId, kind, title, context ?? null, j(options), j(proposedAction), actionClass ?? null, level ?? null, fingerprint, 'open', now());
    const decision = this.getDecision(id);
    this.emit('decision.created', { agentId, taskId, payload: { id, title, kind, actionClass, level } });
    return { decision, created: true };
  }
  getDecision(id) {
    const d = this.one('SELECT * FROM decisions WHERE id = ?', id);
    if (!d) return null;
    return {
      id: d.id, taskId: d.task_id, agentId: d.agent_id, kind: d.kind, title: d.title, context: d.context,
      options: pj(d.options), proposedAction: pj(d.proposed_action), actionClass: d.action_class, level: d.level,
      status: d.status, resolution: pj(d.resolution), applyStatus: d.apply_status, createdAt: d.created_at, resolvedAt: d.resolved_at,
    };
  }
  listDecisions({ status, limit = 100 } = {}) {
    const rows = status
      ? this.q('SELECT id FROM decisions WHERE status = ? ORDER BY created_at DESC LIMIT ?', status, limit)
      : this.q('SELECT id FROM decisions ORDER BY created_at DESC LIMIT ?', limit);
    return rows.map((r) => this.getDecision(r.id));
  }
  resolveDecision(id, { status, note, editedArgs, choice, by = 'human' }) {
    const d = this.getDecision(id);
    if (!d) throw new Error(`decision ${id} not found`);
    if (d.status !== 'open') throw new Error(`decision ${id} is ${d.status}`);
    const resolution = { note, editedArgs, choice, by };
    this.run('UPDATE decisions SET status = ?, resolution = ?, resolved_at = ? WHERE id = ?', status, j(resolution), now(), id);
    const out = this.getDecision(id);
    this.emit('decision.resolved', { agentId: d.agentId, taskId: d.taskId, payload: { id, status, actionClass: d.actionClass } });
    return out;
  }
  setApplyStatus(id, applyStatus) { this.run('UPDATE decisions SET apply_status = ? WHERE id = ?', applyStatus, id); }
  /** Consecutive approvals without edits for an action class (graduation signal). */
  approvalStreak(actionClass) {
    const rows = this.q("SELECT status FROM decisions WHERE action_class = ? AND status <> 'open' ORDER BY resolved_at DESC LIMIT 50", actionClass);
    let n = 0;
    for (const r of rows) { if (r.status === 'approved') n++; else break; }
    return n;
  }

  // ---------- runs / ledger
  startRun({ taskId, agentId, kind = 'agent', model }) {
    const id = shortId('r');
    this.run('INSERT INTO runs(id, task_id, agent_id, kind, model, started_at, day) VALUES (?,?,?,?,?,?,?)', id, taskId, agentId, kind, model, now(), localDay());
    this.emit('run.started', { agentId, taskId, payload: { runId: id, model, kind } });
    return id;
  }
  finishRun(id, r) {
    this.run(`UPDATE runs SET ended_at=?, session_id=?, model=COALESCE(?, model), turns=?, input_tokens=?, output_tokens=?, cache_read_tokens=?, cache_creation_tokens=?, cost_usd=?, permission_denials=?, exit=?, error=? WHERE id=?`,
      now(), r.sessionId ?? null, r.model ?? null, r.turns ?? null, r.inputTokens ?? null, r.outputTokens ?? null, r.cacheReadTokens ?? null,
      r.cacheCreationTokens ?? null, r.costUsdEstimate ?? null, j(r.permissionDenials || []), r.exit ?? null, r.error ?? null, id);
    const row = this.one('SELECT agent_id, task_id FROM runs WHERE id = ?', id);
    this.emit('run.finished', { agentId: row.agent_id, taskId: row.task_id, payload: { runId: id, exit: r.exit, costUsd: r.costUsdEstimate, turns: r.turns, model: r.model } });
  }
  listRuns(limit = 100) { return this.q('SELECT * FROM runs ORDER BY started_at DESC LIMIT ?', limit).map((r) => ({ ...r, permission_denials: pj(r.permission_denials) })); }
  usage({ day = localDay(), agentId } = {}) {
    const w = agentId ? 'AND agent_id = ?' : '';
    const a = agentId ? [day, agentId] : [day];
    return this.one(`SELECT COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS costUsd, COALESCE(SUM(input_tokens),0) AS inputTokens,
      COALESCE(SUM(output_tokens),0) AS outputTokens, COALESCE(SUM(cache_read_tokens),0) AS cacheReadTokens,
      COALESCE(SUM(cache_creation_tokens),0) AS cacheCreationTokens FROM runs WHERE day = ? ${w}`, ...a);
  }
  usageByAgent(day = localDay()) {
    return this.q(`SELECT agent_id AS agentId, COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS costUsd,
      COALESCE(SUM(output_tokens),0) AS outputTokens FROM runs WHERE day = ? GROUP BY agent_id`, day);
  }
  usageHistory(days = 14) {
    return this.q(`SELECT day, COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS costUsd FROM runs GROUP BY day ORDER BY day DESC LIMIT ?`, days);
  }
  escalationsToday(day = localDay()) {
    return this.one("SELECT COUNT(*) AS n FROM tasks WHERE created_by LIKE 'escalation:%' AND substr(created_at,1,10) = ?", day).n;
  }

  // ---------- memory
  remember(scope, key, value, { agentId, taskId } = {}) {
    this.run('INSERT INTO memory(scope, key, value, agent_id, task_id, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(scope, key) DO UPDATE SET value=excluded.value, agent_id=excluded.agent_id, task_id=excluded.task_id, updated_at=excluded.updated_at',
      scope, key, typeof value === 'string' ? value : JSON.stringify(value), agentId ?? null, taskId ?? null, now());
  }
  recall(scopes, query, limit = 20) {
    const like = `%${query || ''}%`;
    return this.q(`SELECT scope, key, value, agent_id AS agentId, task_id AS taskId, updated_at AS updatedAt FROM memory
      WHERE scope IN (${scopes.map(() => '?').join(',')}) AND (key LIKE ? OR value LIKE ?) ORDER BY updated_at DESC LIMIT ?`, ...scopes, like, like, limit);
  }

  // ---------- sensors
  getSensor(id) { return this.one('SELECT * FROM sensor_state WHERE sensor_id = ?', id) || null; }
  saveSensor(id, { snapshot, lastRunAt, lastDiffAt, lastError, items }) {
    const cur = this.getSensor(id) || {};
    this.run(`INSERT INTO sensor_state(sensor_id, snapshot, last_run_at, last_diff_at, last_error, items) VALUES (?,?,?,?,?,?)
      ON CONFLICT(sensor_id) DO UPDATE SET snapshot=excluded.snapshot, last_run_at=excluded.last_run_at, last_diff_at=excluded.last_diff_at, last_error=excluded.last_error, items=excluded.items`,
      id, snapshot !== undefined ? j(snapshot) : cur.snapshot ?? null, lastRunAt ?? cur.last_run_at ?? null, lastDiffAt ?? cur.last_diff_at ?? null,
      lastError !== undefined ? lastError : cur.last_error ?? null, items !== undefined ? j(items) : cur.items ?? null);
  }

  // ---------- overrides & flags
  getOverride(key) { const r = this.one('SELECT value FROM overrides WHERE key = ?', key); return r ? pj(r.value) : undefined; }
  setOverride(key, value) {
    if (value === null || value === undefined || value === '') this.run('DELETE FROM overrides WHERE key = ?', key);
    else this.run('INSERT INTO overrides(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at', key, j(value), now());
    this.emit('config.changed', { payload: { key, value } });
  }
  listOverrides() { return Object.fromEntries(this.q('SELECT key, value FROM overrides').map((r) => [r.key, pj(r.value)])); }
  getFlag(key) { const r = this.one('SELECT value FROM kv WHERE key = ?', key); return r ? pj(r.value) : undefined; }
  setFlag(key, value) { this.run('INSERT INTO kv(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, j(value)); }

  // ---------- live agent state
  setLive(agentId, state, detail = null, taskId = null) {
    const cur = this.one('SELECT state, detail FROM agent_live WHERE agent_id = ?', agentId);
    this.run(`INSERT INTO agent_live(agent_id, state, detail, task_id, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(agent_id) DO UPDATE SET state=excluded.state, detail=excluded.detail, task_id=excluded.task_id, updated_at=excluded.updated_at`, agentId, state, detail, taskId, now());
    if (!cur || cur.state !== state || cur.detail !== detail) this.emit('agent.state', { agentId, taskId, payload: { state, detail } });
  }
  getLive(agentId) { return this.one('SELECT * FROM agent_live WHERE agent_id = ?', agentId) || null; }
}
