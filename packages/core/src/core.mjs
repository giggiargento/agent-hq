// agent-core service for one workspace: triggers → tasks → scheduler → runner, plus derived agent state and the Applier.
import { existsSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadWorkspace } from './workspace.mjs';
import { Store, hash, now } from './store.mjs';
import { runSensor } from './sensors.mjs';
import { executeTask } from './runner.mjs';
import { isDue } from './cron.mjs';
import { checkBudget, isActiveHours, limits } from './budget.mjs';
import { resolveModel } from './models.mjs';
import { resolveLevel } from './policy.mjs';
import { REPLY_TOOL, postReply } from './github-prs.mjs';
import { findClaude } from '../../runtime-claude-code/src/find-claude.mjs';
import { runClaude, toRunRecord } from '../../runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../../runtime-claude-code/src/settings.mjs';

const RUNNING_STATES = new Set(['working', 'thinking', 'collaborating']);

export class Core {
  /**
   * @param {string} root workspace root
   * @param {object} o
   * @param {'real'|'sandbox'} [o.instance] sandbox = isolated store, knowledge and budgets under <dataDir>/sandbox
   * @param {() => {mode:string, autonomy:string|null}} [o.modeProvider] effective operating mode (shared by both instances)
   */
  constructor(root, { log = (m) => console.log(m), instance = 'real', modeProvider = null } = {}) {
    this.root = root;
    this.log = log;
    this.instance = instance;
    this.modeProvider = modeProvider;
    this.reload();
    this.running = new Map(); // taskId -> promise
    this.loopTimer = null;
  }

  reload() {
    const ws = loadWorkspace(this.root);
    if (this.instance === 'sandbox') {
      const dataDir = join(ws.runtime.dataDir, 'sandbox');
      const sb = ws.workspace.sandbox || {};
      this.ws = {
        ...ws, sandbox: true, knowledgeRoot: join(dataDir, 'knowledge'),
        runtime: { ...ws.runtime, dataDir },
        workspace: { ...ws.workspace, sensors: [], budgets: { dailyRuns: 10, dailyCostUsd: 2, ...(sb.budgets || {}) }, runtime: { ...ws.workspace.runtime, applyEnabled: false } },
      };
    } else this.ws = ws;
    if (this.ws.errors.length) throw new Error(`workspace invalid:\n${this.ws.errors.join('\n')}`);
    this.store ??= new Store(this.ws.runtime.dataDir);
  }

  get W() { return this.ws.workspace; }
  agent(id) { return this.ws.agents.find((a) => a.id === id); }
  isEnabled(agent) {
    const ov = this.store.getOverride(`agent.${agent.id}.enabled`);
    return ov === undefined ? agent.enabled !== false : ov === true;
  }
  stopFile() { return join(this.ws.runtime.dataDir, 'STOP'); }
  isStopped() { return existsSync(this.stopFile()); }
  setStopped(on) {
    if (on) writeFileSync(this.stopFile(), new Date().toISOString());
    else if (existsSync(this.stopFile())) rmSync(this.stopFile());
    if (!on) for (const t of this.store.listTasks({ status: 'interrupted', limit: 500 })) this.store.updateTask(t.id, { status: 'queued' });
    this.store.emit(on ? 'system.paused' : 'system.resumed', { payload: { reason: on ? 'kill switch' : 'kill switch released' } });
  }
  /** "Detener ya": kill switch + abort running Claude processes. Their tasks become "interrupted" and are requeued on resume. */
  stopNow() {
    this.setStopped(true);
    for (const r of this.running.values()) r.controller?.abort();
    return this.running.size;
  }
  /** Whether runs may start now. Manual = started by a human from the app/CLI. */
  canRun({ manual }) {
    const m = this.modeProvider?.();
    if (!m) return { ok: true };
    if (this.instance === 'sandbox') return m.mode === 'sandbox' && manual ? { ok: true } : { ok: false, reason: m.mode === 'sandbox' ? 'en Sandbox solo se ejecuta a pedido' : 'modo ' + m.mode + ': el sandbox no ejecuta' };
    if (m.mode !== 'working') return { ok: false, reason: 'modo ' + m.mode + ': no se inician ejecuciones de trabajo' };
    if (!manual && m.autonomy !== 'auto') return { ok: false, reason: 'Working bajo demanda: solo ejecuciones manuales' };
    return { ok: true };
  }
  get isSandbox() { return this.instance === 'sandbox'; }
  mode() { return this.store.getOverride('runtime.mode') || this.W.runtime.mode || 'controlled'; }

  // ---------------- triggers
  /** Converts new events into tasks for subscribed agents. Idempotent via a cursor + dedupe keys. */
  processTriggers() {
    let cursor = this.store.getFlag('triggerCursor') || 0;
    const events = this.store.eventsSince(cursor, 500);
    let created = 0;
    for (const e of events) {
      cursor = e.seq;
      const keys = [];
      let input = null, srcTask = e.taskId ? this.store.getTask(e.taskId) : null;
      if (e.type === 'sensor.diff') {
        keys.push(`sensor:${e.payload.sensorId}`);
        input = { sensor: e.payload.sensorId, added: e.payload.added, changed: e.payload.changed, removed: e.payload.removed };
      } else if (e.type === 'event.emitted') {
        keys.push(`event:${e.payload.name}`);
        input = { event: e.payload.name, from: e.agentId, data: e.payload.data };
      } else if (e.type === 'decision.resolved') {
        // Routine approvals (a reply to a CodeRabbit comment) don't need the orchestrator to replan: it burned its runs on them.
        if (e.payload.actionClass === 'github.reply_review') continue;
        keys.push('decision:resolved', `decision:${e.payload.status}`);
        if (e.payload.actionClass) keys.push(`decision:${e.payload.actionClass}`);
        input = { decision: this.store.getDecision(e.payload.id) };
      } else continue;
      for (const agent of this.ws.agents) {
        if (!this.isEnabled(agent)) continue;
        for (const t of agent.triggers || []) {
          if (!keys.includes(t.on)) continue;
          if (e.type === 'event.emitted' && e.agentId === agent.id && e.payload.name !== 'task.failed') continue; // no self-loops
          const depth = srcTask ? srcTask.depth + 1 : 0;
          if (depth > (this.W.runtime.maxDelegationDepth ?? 2)) { this.log(`[trigger] skip ${agent.id}/${t.intent}: depth ${depth}`); continue; }
          const ids = input?.added || input?.changed ? [...(input.added || []), ...(input.changed || [])].map((x) => `${x.id}:${x.h || ''}`) : input;
          const r = this.store.createTask({
            agentId: agent.id, intent: t.intent, priority: t.priority ?? 50, depth, parentTaskId: srcTask?.id ?? null,
            createdBy: 'trigger', trigger: t.on, model: t.model ?? null, cwd: t.cwd ?? null, input,
            dedupeKey: `${agent.id}:${t.intent}:${hash(ids)}`, cooldownMinutes: this.W.runtime.dedupeCooldownMinutes ?? 60,
          });
          if (r.created) { created++; this.log(`[trigger] ${t.on} → ${agent.id}/${t.intent} (${r.task.id})`); }
        }
      }
    }
    this.store.setFlag('triggerCursor', cursor);
    return created;
  }

  /** Agent-level cron triggers (e.g. cron:0 10 * * 1). */
  agentCrons({ force = false } = {}) {
    let created = 0;
    for (const agent of this.ws.agents) {
      if (!this.isEnabled(agent)) continue;
      for (const t of (agent.triggers || []).filter((x) => x.on.startsWith('cron:'))) {
        const key = `agentcron:${agent.id}:${t.on}`;
        const last = this.store.getFlag(key);
        if (!last) { this.store.setFlag(key, now()); if (!force) continue; }
        if (!force && !isDue(t.on.slice(5), last)) continue;
        this.store.setFlag(key, now());
        const r = this.store.createTask({ agentId: agent.id, intent: t.intent, priority: t.priority ?? 40, createdBy: 'cron', trigger: t.on, model: t.model ?? null, cwd: t.cwd ?? null, input: { at: now() }, dedupeKey: `${agent.id}:${t.intent}:${now().slice(0, 13)}` });
        if (r.created) created++;
      }
    }
    return created;
  }

  // ---------------- sensors
  async runSensors({ ids, force = false } = {}) {
    const out = [];
    for (const s of this.W.sensors || []) {
      if (ids && !ids.includes(s.id)) continue;
      if (this.store.getOverride(`sensor.${s.id}.enabled`) === false) continue;
      out.push({ id: s.id, ...(await runSensor({ ws: this.ws, store: this.store, sensor: s, force, log: this.log })) });
    }
    return out;
  }

  // ---------------- queue
  /** Runs runnable tasks respecting maxParallelRuns, budgets and the kill switch. */
  async runQueue({ maxRuns = Infinity, agentId, manual = false } = {}) {
    if (this.isStopped()) { this.log('[queue] kill switch active'); return []; }
    const gate = this.canRun({ manual });
    if (!gate.ok) { this.log('[queue] ' + gate.reason); return []; }
    if (!manual && !isActiveHours(this.W)) { this.log('[queue] outside active hours'); return []; }
    const maxParallel = this.store.getOverride('runtime.maxParallelRuns') ?? this.W.runtime.maxParallelRuns ?? 2;
    const results = [];
    let started = 0;
    const pending = new Set();
    const candidates = this.store.runnableTasks().filter((t) => !agentId || t.agentId === agentId);
    for (const task of candidates) {
      if (started >= maxRuns) break;
      const agent = this.agent(task.agentId);
      if (!agent || !this.isEnabled(agent)) continue;
      if (this.running.has(task.id)) continue;
      const busyAgent = [...this.running.values()].some((r) => r.agentId === task.agentId);
      if (busyAgent) continue; // one task per agent at a time
      while (pending.size >= maxParallel) await Promise.race(pending);
      if (this.isStopped()) break;
      const b = checkBudget({ ws: this.W, agent, store: this.store });
      if (!b.ok) {
        if (task.status !== 'paused_budget') { this.store.updateTask(task.id, { status: 'paused_budget', error: b.reason }); this.store.emit('budget.exceeded', { agentId: agent.id, taskId: task.id, payload: { reason: b.reason } }); }
        continue;
      }
      started++;
      const controller = new AbortController();
      const p = executeTask({ ws: this.ws, store: this.store, task, log: this.log, signal: controller.signal })
        .then((r) => { results.push({ taskId: task.id, ...r }); })
        .catch((e) => { this.log(`[run] ${task.id} crashed: ${e.message}`); this.store.updateTask(task.id, { status: 'failed', error: e.message, finishedAt: now() }); this.store.setLive(agent.id, 'error', e.message, task.id); })
        .finally(() => { pending.delete(p); this.running.delete(task.id); });
      this.running.set(task.id, { agentId: task.agentId, promise: p, controller });
      pending.add(p);
    }
    await Promise.all(pending);
    return results;
  }

  /** One full cycle: sensors → triggers → queue. In controlled mode this is only called manually. */
  async tick({ sensors = true, force = false, runQueue = true, manual = false, maxRuns } = {}) {
    if (this.isStopped()) { this.log('[tick] kill switch active'); return { stopped: true }; }
    const gate = this.canRun({ manual });
    if (!gate.ok) { this.log('[tick] ' + gate.reason); return { blocked: gate.reason }; }
    const s = sensors && !this.isSandbox ? await this.runSensors({ force }) : [];
    const crons = this.agentCrons({ force: false });
    const created = this.processTriggers();
    const runs = runQueue ? await this.runQueue({ manual, maxRuns }) : [];
    await this.applyApproved();
    return { sensors: s.filter((x) => x.ran), crons, created, runs };
  }

  startLoop(intervalMs = 60_000) {
    const loop = async () => {
      try {
        const m = this.modeProvider?.();
        const auto = m ? m.mode === 'working' && m.autonomy === 'auto' : this.mode() === 'continuous';
        if (auto && !this.isSandbox) await this.tick();
      } catch (e) { this.log('[loop] ' + e.message); }
      this.loopTimer = setTimeout(loop, intervalMs);
    };
    this.loopTimer = setTimeout(loop, 1000);
  }
  stopLoop() { clearTimeout(this.loopTimer); }

  // ---------------- manual entry points
  createManualTask({ agentId, intent, input, priority = 70, model }) {
    const agent = this.agent(agentId);
    if (!agent) throw new Error(`unknown agent ${agentId}`);
    const t = (agent.triggers || []).find((x) => x.intent === intent);
    return this.store.createTask({ agentId, intent, input: input ?? null, priority, createdBy: 'human', trigger: 'manual', model: model ?? t?.model ?? null, cwd: t?.cwd ?? null, dedupeKey: `${agentId}:${intent}:manual:${hash(input ?? {})}` });
  }
  message(agentId, text) {
    return this.store.createTask({ agentId, intent: 'user_message', input: { message: text }, priority: 80, createdBy: 'human', trigger: 'chat', dedupeKey: `${agentId}:user_message:${hash(text)}:${now()}` });
  }

  // ---------------- decisions & Applier
  resolveDecision(id, { status, note, editedArgs, choice }) {
    const d = this.store.resolveDecision(id, { status, note, editedArgs, choice });
    if (d.proposedAction && status === 'approved') this.store.setApplyStatus(id, this.W.runtime.applyEnabled ? 'pending' : 'pending_manual');
    return d;
  }

  /** Applies approved proposals in an isolated run that may only call that one tool (disabled unless runtime.applyEnabled). */
  async applyApproved() {
    if (!this.W.runtime.applyEnabled || this.isStopped()) return [];
    const out = [];
    for (const d of this.store.listDecisions({ status: 'approved', limit: 20 }).filter((x) => x.proposedAction && ['pending', 'pending_manual'].includes(x.applyStatus))) {
      const agent = this.agent(d.agentId);
      const lv = resolveLevel({ policy: this.ws.policy, agent, actionClass: d.actionClass, store: this.store });
      if (lv.level === 'A4' && d.resolution?.by !== 'human') { this.store.setApplyStatus(d.id, 'refused_A4'); continue; }
      if (d.proposedAction.tool === REPLY_TOOL) { // GitHub reply to a CodeRabbit thread: posted directly with gh, no LLM run
        try { await postReply(d.resolution?.editedArgs || d.proposedAction.args, d.resolution?.note); this.store.setApplyStatus(d.id, 'applied'); out.push({ id: d.id, ok: true }); }
        catch (e) { this.log(`[apply] ${d.id}: ${e.message}`); this.store.setApplyStatus(d.id, 'apply_failed'); out.push({ id: d.id, ok: false }); }
        continue;
      }
      const args = { ...(d.resolution?.editedArgs || d.proposedAction.args) };
      // Giggi's approval note travels with what gets written (e.g. appended to the ticket description).
      const note = String(d.resolution?.note || '').trim();
      if (note) { const f = ['description', 'body'].find((k) => typeof args[k] === 'string') || 'description'; args[f] = `${args[f] ? args[f] + '\n\n' : ''}## Nota de Giggi (al aprobar)\n${note}`; }
      const claude = findClaude(this.ws.runtime.claudeBin);
      const settingsPath = writeRunSettings({ outDir: join(this.ws.runtime.dataDir, 'runs'), name: `apply-${d.id}`, deny: [] });
      const runId = this.store.startRun({ taskId: d.taskId, agentId: `applier:${d.agentId}`, kind: 'applier', model: 'haiku' });
      const r = await runClaude({
        bin: claude.path, claudeConfigDir: this.ws.runtime.claudeConfigDir, cwd: this.ws.root, model: 'haiku', maxTurns: 4, settingsPath,
        allowedTools: [d.proposedAction.tool, 'ToolSearch'], permissionMode: 'dontAsk', timeoutMs: 180_000,
        extraEnv: { AGENTCORE_WORKSPACE: this.ws.root, AGENTCORE_DATA_DIR: this.ws.runtime.dataDir, AGENTCORE_AGENT_ID: `applier:${d.agentId}`, AGENTCORE_APPLY_TOOL: d.proposedAction.tool },
        prompt: `Ejecutá exactamente una llamada a la herramienta ${d.proposedAction.tool} con estos argumentos JSON, sin modificarlos ni agregar otros:\n${JSON.stringify(args)}\nDespués respondé solo "APPLIED" o "FAILED: <motivo>".`,
      });
      const rec = toRunRecord(r);
      this.store.finishRun(runId, rec);
      const ok = rec.exit === 'success' && /APPLIED/.test(r.result?.result || '');
      this.store.setApplyStatus(d.id, ok ? 'applied' : 'apply_failed');
      out.push({ id: d.id, ok });
    }
    return out;
  }

  // ---------------- read models
  agentState(agent) {
    const live = this.store.getLive(agent.id);
    const running = this.store.listTasks({ status: 'running', agentId: agent.id, limit: 1 })[0];
    if (running && live && RUNNING_STATES.has(live.state)) return { state: live.state, detail: live.detail, taskId: running.id };
    if (running) return { state: 'working', detail: null, taskId: running.id };
    const openDecisions = this.store.listDecisions({ status: 'open', limit: 200 }).filter((d) => d.agentId === agent.id).length;
    if (openDecisions) return { state: 'needs_approval', detail: `${openDecisions} decisión(es) abiertas`, count: openDecisions };
    if (this.store.waitingOnDeps(agent.id)) return { state: 'waiting', detail: 'esperando a otra tarea' };
    const age = live ? Date.now() - Date.parse(live.updated_at) : Infinity;
    if (live?.state === 'error' && age < 30 * 60_000) return { state: 'error', detail: live.detail };
    if (live?.state === 'completed' && age < 3 * 60_000) return { state: 'completed', detail: live.detail };
    return { state: 'idle', detail: null };
  }

  snapshot() {
    const W = this.W;
    const agents = this.ws.agents.map((a) => {
      const m = resolveModel({ ws: W, agent: a, task: null, store: this.store });
      const l = limits({ ws: W, agent: a, store: this.store });
      return {
        id: a.id, name: a.name, enabled: this.isEnabled(a), phase: a.phase, objective: a.objective,
        model: m.model, modelSource: m.source, ...this.agentState(a),
        usage: this.store.usage({ agentId: a.id }), budget: { runs: l.agentRuns, costUsd: l.agentCost },
        skills: (a.skills || []).map((s) => s.name), connectors: a.connectors || [], tools: a.tools?.allow || [],
        actions: (a.actions || []).map((x) => ({ class: x.class, ...resolveLevel({ policy: this.ws.policy, agent: a, actionClass: x.class, store: this.store }) })),
        triggers: (a.triggers || []).map((t) => ({ on: t.on, intent: t.intent, model: t.model || null })),
        canDelegateTo: a.canDelegateTo || [],
      };
    });
    const l = limits({ ws: W, agent: null, store: this.store });
    return {
      workspace: { id: W.id, name: W.name, mode: this.mode(), instance: this.instance, sandbox: this.isSandbox, applyEnabled: !!W.runtime.applyEnabled, stopped: this.isStopped(),
        paused: this.store.getFlag('paused') === true || (this.store.getFlag('pausedUntil') && Date.parse(this.store.getFlag('pausedUntil')) > Date.now()),
        pausedReason: this.store.getFlag('pausedReason') || null, activeHours: isActiveHours(W), maxParallelRuns: this.store.getOverride('runtime.maxParallelRuns') ?? W.runtime.maxParallelRuns ?? 2 },
      models: { default: W.models?.default || W.runtime.defaultModel, byIntent: W.models?.byIntent || {}, escalation: W.models?.escalation || {}, forbidden: W.models?.forbidden ?? ['fable'] },
      budget: { runs: l.workspaceRuns, costUsd: l.workspaceCost },
      usage: { today: this.store.usage(), byAgent: this.store.usageByAgent(), history: this.store.usageHistory() },
      agents,
      tasks: this.store.listTasks({ limit: 60 }),
      decisions: this.store.listDecisions({ limit: 200 }),
      runs: this.store.listRuns(40),
      plain: this.store.getFlag('plain.items') || {},
      sensors: (W.sensors || []).map((s) => { const st = this.store.getSensor(s.id); return { id: s.id, kind: s.kind, type: s.type, schedule: s.schedule, enabled: s.enabled !== false && this.store.getOverride(`sensor.${s.id}.enabled`) !== false, lastRunAt: st?.last_run_at, lastDiffAt: st?.last_diff_at, lastError: st?.last_error }; }),
      overrides: this.store.listOverrides(),
    };
  }
}
