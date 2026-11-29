#!/usr/bin/env node
// acore — agent-core CLI.  Usage: acore --workspace <path> <command> [...]
import { Core } from '../../core/src/core.mjs';
import { startServer } from '../../core/src/server.mjs';
import { loadWorkspace } from '../../core/src/workspace.mjs';
import { resolveMode } from '../../core/src/modes.mjs';
import { seedSandbox } from '../../core/src/seed.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const flag = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };

const wsPath = opt('workspace', process.env.AGENTCORE_WORKSPACE || '.');
const HELP = `acore --workspace <path> <command>

  validate                         Valida manifiestos
  status                           Agentes, cola, decisiones y consumo de hoy
  serve [--port N] [--continuous]  API + dashboard (modo controlado por defecto)
  tick [--force] [--no-sensors] [--max-runs N]   Un ciclo: sensores → disparadores → cola
  sensors [ids...] [--force]       Corre sensores (y procesa disparadores)
  task <agent> <intent> [--input JSON] [--model M] [--run]   Crea tarea manual (y opcionalmente la ejecuta)
  queue [--agent ID] [--max-runs N]                         Ejecuta tareas en cola
  decisions                        Bandeja de decisiones abiertas
  decide <id> approve|reject [--note TXT]
  config <key> <value|null>        Override (model.agent.<id>, budget.workspace.runs, ...)
  stop | start                     Kill switch on/off
  resume                           Quita pausas por presupuesto/límite
  usage                            Consumo de hoy por agente`;

const cmd = argv.shift();
if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); process.exit(0); }

if (cmd === 'validate') {
  const ws = loadWorkspace(wsPath);
  if (ws.errors.length) { console.error(ws.errors.join('\n')); process.exit(1); }
  console.log(`OK ${ws.workspace.id}: ${ws.agents.length} agentes`);
  process.exit(0);
}

const core = new Core(wsPath);
const fmtUsd = (n) => `USD ${(n || 0).toFixed(3)}`;

switch (cmd) {
  case 'status': {
    const s = core.snapshot();
    console.log(`${s.workspace.name} · modo ${s.workspace.mode}${s.workspace.stopped ? ' · STOP' : ''}${s.workspace.paused ? ` · PAUSADO (${s.workspace.pausedReason})` : ''}`);
    console.log(`Hoy: ${s.usage.today.runs} corridas · ${fmtUsd(s.usage.today.costUsd)} (límites: ${s.budget.runs ?? '∞'} corridas · ${s.budget.costUsd != null ? fmtUsd(s.budget.costUsd) : '∞'})\n`);
    for (const a of s.agents) console.log(`${a.enabled ? '●' : '○'} ${a.id.padEnd(17)} ${a.state.padEnd(15)} ${a.model.padEnd(7)} ${String(a.usage.runs).padStart(2)}/${a.budget.runs ?? '∞'} corridas ${fmtUsd(a.usage.costUsd)}  ${a.detail || ''}`);
    const open = s.tasks.filter((t) => !['done', 'failed', 'cancelled'].includes(t.status));
    console.log(`\nTareas abiertas: ${open.length}`); for (const t of open) console.log(`  ${t.id} ${t.agentId}/${t.intent} [${t.status}] p${t.priority}`);
    const dec = s.decisions.filter((d) => d.status === 'open');
    console.log(`Decisiones abiertas: ${dec.length}`); for (const d of dec) console.log(`  ${d.id} [${d.level || d.kind}] ${d.agentId}: ${d.title}`);
    break;
  }
  case 'serve': {
    const modeProvider = () => resolveMode({ ws: core.W, store: core.store });
    core.modeProvider = modeProvider;
    const sandbox = new Core(wsPath, { instance: 'sandbox', modeProvider });
    // Phase 2 default: Sandbox until a human chooses otherwise.
    if (!core.store.getFlag('mode.initialized')) {
      core.store.setFlag('mode.manual', { mode: 'sandbox', until: null, by: 'system', at: new Date().toISOString(), reason: 'Fase 2: Sandbox por defecto' });
      core.store.setFlag('mode.initialized', true);
    }
    seedSandbox(sandbox);
    // Tasks interrupted by a previous shutdown go back to the queue (they only run again when the mode allows it).
    for (const c of [core, sandbox]) for (const t of c.store.listTasks({ status: 'interrupted', limit: 500 })) c.store.updateTask(t.id, { status: 'queued' });
    const shutdown = async () => {
      for (const c of [core, sandbox]) for (const r of c.running.values()) r.controller?.abort();
      const pending = [core, sandbox].flatMap((c) => [...c.running.values()].map((r) => r.promise));
      await Promise.race([Promise.allSettled(pending), new Promise((ok) => setTimeout(ok, 8000))]);
      console.log('agent-core detenido');
      process.exit(0);
    };
    const { port } = startServer({ real: core, sandbox }, { port: Number(opt('port', 0)) || undefined, onShutdown: shutdown });
    core.startLoop(60_000);
    process.on('SIGINT', shutdown);
    const m = modeProvider();
    console.log(`agent-core · ${core.W.name} · http://127.0.0.1:${port} · modo ${m.mode}${m.blockedReason ? ' (' + m.blockedReason + ')' : ''}`);
    break;
  }
  case 'tick': {
    const r = await core.tick({ sensors: !flag('no-sensors'), force: flag('force'), manual: true, maxRuns: Number(opt('max-runs', Infinity)) });
    console.log(JSON.stringify({ sensors: r.sensors?.map((x) => ({ id: x.id, diff: !!x.diff, error: x.error })), created: r.created, runs: r.runs?.map((x) => ({ task: x.taskId, status: x.status, cost: x.record?.costUsdEstimate })) }, null, 2));
    break;
  }
  case 'sensors': {
    const force = flag('force');
    const ids = argv.length ? argv : undefined;
    const r = await core.runSensors({ ids, force });
    const created = core.processTriggers();
    for (const x of r) console.log(`${x.id}: ${x.ran ? (x.error ? 'error ' + x.error : x.diff ? `diff +${x.diff.added.length} ~${x.diff.changed.length} -${x.diff.removed.length}` : 'sin cambios') : x.reason}`);
    console.log(`Tareas creadas: ${created}`);
    break;
  }
  case 'task': {
    const [agentId, intent] = argv;
    const input = opt('input'); const model = opt('model'); const run = flag('run');
    const r = core.createManualTask({ agentId, intent, input: input ? JSON.parse(input) : undefined, model });
    console.log(`${r.created ? 'Creada' : 'Existente (' + r.reason + ')'}: ${r.task.id}`);
    if (run) { const out = await core.runQueue({ manual: true, agentId, maxRuns: 1 }); console.log(JSON.stringify(out.map((x) => ({ task: x.taskId, status: x.status, summary: x.output?.summary, cost: x.record?.costUsdEstimate })), null, 2)); }
    break;
  }
  case 'queue': {
    const out = await core.runQueue({ manual: true, agentId: opt('agent'), maxRuns: Number(opt('max-runs', Infinity)) });
    console.log(JSON.stringify(out.map((x) => ({ task: x.taskId, status: x.status, summary: x.output?.summary?.slice(0, 300), cost: x.record?.costUsdEstimate })), null, 2));
    break;
  }
  case 'decisions': {
    for (const d of core.store.listDecisions({ status: 'open' })) {
      console.log(`\n${d.id} · ${d.agentId} · ${d.level || d.kind}${d.actionClass ? ' · ' + d.actionClass : ''}\n  ${d.title}\n  ${(d.context || '').slice(0, 400).replace(/\n/g, '\n  ')}`);
      if (d.proposedAction) console.log(`  → ${d.proposedAction.tool} ${JSON.stringify(d.proposedAction.args).slice(0, 300)}`);
    }
    break;
  }
  case 'decide': {
    const [id, verdict] = argv;
    const d = core.resolveDecision(id, { status: verdict === 'approve' ? 'approved' : 'rejected', note: opt('note') });
    console.log(`${d.id} → ${d.status}${d.proposedAction ? ` (aplicación: ${core.W.runtime.applyEnabled ? 'pendiente' : 'manual, applyEnabled=false'})` : ''}`);
    break;
  }
  case 'config': { const [k, v] = argv; core.store.setOverride(k, v === 'null' ? null : isNaN(Number(v)) ? v : Number(v)); console.log('OK'); break; }
  case 'stop': core.setStopped(true); console.log('Kill switch activo'); break;
  case 'start': core.setStopped(false); console.log('Kill switch desactivado'); break;
  case 'resume': core.store.setFlag('paused', false); core.store.setFlag('pausedUntil', null); console.log('Pausas removidas'); break;
  case 'usage': {
    const s = core.snapshot();
    console.log(`Hoy: ${s.usage.today.runs} corridas · ${fmtUsd(s.usage.today.costUsd)}`);
    for (const a of s.usage.byAgent) console.log(`  ${a.agentId.padEnd(28)} ${String(a.runs).padStart(3)} corridas ${fmtUsd(a.costUsd)}`);
    break;
  }
  default: console.log(HELP); process.exit(1);
}
if (cmd !== 'serve') core.store.close();
