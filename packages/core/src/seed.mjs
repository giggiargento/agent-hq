// Sandbox seed: clearly labelled, fictional data so the UI can be validated without real work or tokens.
import { Knowledge } from './knowledge.mjs';
import { now } from './store.mjs';
import { SEED_TICKETS } from './seed-tickets.mjs';

const P = '[PRUEBA]';

export function seedSandbox(core) {
  if (!core.isSandbox) throw new Error('seed only runs on the sandbox instance');
  const { store } = core;
  const k = new Knowledge({ root: core.ws.root, entities: core.ws.entities, base: core.ws.knowledgeRoot });
  // Idempotent top-up (also on already-seeded sandboxes): initiatives + [PRUEBA] tickets. Real tickets will come from the Linear sync (tickets.mjs).
  topUpWork(core, k);
  if (store.getFlag('seeded')) return { seeded: false };
  const agents = core.ws.agents.filter((a) => core.isEnabled(a));
  const prov = (agentId) => ({ agentId, taskId: 'seed', runId: 'seed', at: now() });
  const done = (agentId, intent, summary) => {
    const { task } = store.createTask({ agentId, intent, createdBy: 'seed', trigger: 'seed', input: { note: `${P} dato de prueba` }, dedupeKey: `seed:${agentId}:${intent}` });
    store.updateTask(task.id, { status: 'done', output: { summary: `${P} ${summary}` }, finishedAt: now() });
    return task;
  };
  const queued = (agentId, intent) => store.createTask({ agentId, intent, createdBy: 'seed', trigger: 'seed', priority: 40, input: { note: `${P} tarea de prueba en cola` }, dedupeKey: `seed:${agentId}:${intent}:q` }).task;

  const ids = new Set(agents.map((a) => a.id));
  const first = agents[0]?.id;
  const pick = (id) => (ids.has(id) ? id : first);

  const t1 = done(pick('orchestrator'), 'daily_digest', 'Resumen diario de ejemplo: 2 decisiones pendientes, 1 bloqueo con otro equipo.');
  const t2 = done(pick('product-ops'), 'triage_changes', 'Revisé 6 tickets ficticios; propuse 2 comentarios y 1 decisión.');
  done(pick('ux-research'), 'extract_evidence', 'Extraje 3 evidencias de una entrevista ficticia con "Cliente Demo".');
  done(pick('ds-audit'), 'audit_changes', 'Auditoría de ejemplo del componente "BotónDemo": 1 hallazgo de contraste.');
  queued(pick('ux-research'), 'prepare_meeting_guide');
  queued(pick('ds-audit'), 'weekly_full_audit');

  store.createDecision({
    taskId: t2.id, agentId: pick('product-ops'), title: `${P} Comentar en DEMO-101 que está bloqueado por DEMO-99`,
    context: 'Decisión de prueba para validar la bandeja. No corresponde a ningún ticket real.',
    proposedAction: { class: 'linear.comment', tool: 'mcp__sandbox__save_comment', args: { issueId: 'DEMO-101', body: `${P} Bloqueado por DEMO-99.` }, rationale: 'prueba', reversible: true },
    actionClass: 'linear.comment', level: 'A2',
  });
  store.createDecision({
    taskId: t1.id, agentId: pick('orchestrator'), kind: 'choice', title: `${P} ¿Priorizamos la iniciativa A o la B esta semana?`,
    context: 'Elección de prueba para validar decisiones con opciones.', options: ['Iniciativa A', 'Iniciativa B', 'Ambas a medias'],
  });

  const tryRecord = (type, data, agentId, body = '') => { try { return k.record({ type, data, body, provenance: prov(agentId) }); } catch { return null; } };
  tryRecord('objective', { title: `${P} Mejorar la adopción del panel de reportes`, horizon: 'quarter', status: 'active' }, pick('orchestrator'));
  tryRecord('hypothesis', { statement: `${P} Si el reporte permite filtrar por área, bajará el tiempo de preparación de auditorías`, status: 'untested' }, pick('ux-research'));
  tryRecord('evidence', { summary: `${P} "Cliente Demo" exporta y filtra a mano cada mes`, kind: 'observed_behavior', source: 'interview', date: new Date().toISOString().slice(0, 10), strength: 'moderate', customer: 'Cliente Demo' }, pick('ux-research'));
  tryRecord('evidence', { summary: `${P} "Cliente Demo" opina que los gráficos son lindos`, kind: 'opinion', source: 'interview', date: new Date().toISOString().slice(0, 10), strength: 'weak', customer: 'Cliente Demo' }, pick('ux-research'));
  k.writeDocument({ folder: 'digests', name: 'prueba-resumen-diario', content: `# ${P} Resumen diario\n\n- 2 decisiones pendientes (de prueba)\n- 1 bloqueo con otro equipo (ficticio)\n`, provenance: prov(pick('orchestrator')) });
  k.writeDocument({ folder: 'research/prep', name: 'prueba-guion-cliente-demo', content: `# ${P} Guion para "Cliente Demo"\n\n1. ¿Cómo preparás hoy el reporte mensual?\n2. ¿Qué filtrás a mano?\n`, provenance: prov(pick('ux-research')) });

  store.setFlag('seeded', now());
  store.emit('system.resumed', { payload: { reason: 'sandbox seeded' } });
  return { seeded: true };
}

function topUpWork(core, k) {
  const agents = core.ws.agents.filter((a) => core.isEnabled(a));
  const ids = new Set(agents.map((a) => a.id));
  const pick = (id) => (ids.has(id) ? id : agents[0]?.id);
  const prov = (agentId) => ({ agentId, taskId: 'seed', runId: 'seed', at: now() });
  const tryRecord = (type, data, agentId, id) => { try { return k.record({ type, id, data, provenance: prov(agentId) }); } catch { return null; } };
  tryRecord('initiative', { title: `${P} Simplificar la exportación de reportes`, status: 'discovery', problem: 'Los usuarios ficticios filtran a mano en planillas.', linearIssues: 'DEMO-101, DEMO-102, DEMO-99', owner: pick('orchestrator') }, pick('orchestrator'));
  tryRecord('initiative', { title: `${P} Filtros por área en reportes`, status: 'proposed', problem: 'Preparar auditorías toma demasiado tiempo (ficticio).', linearIssues: 'DEMO-103', owner: pick('product-ops') }, pick('product-ops'));
  tryRecord('initiative', { title: `${P} Guía de onboarding para reportes`, status: 'idea', owner: pick('ux-research') }, pick('ux-research'));
  tryRecord('initiative', { title: `${P} Revisión de contraste del panel`, status: 'delivery', linearIssues: 'DEMO-104', owner: pick('ds-audit') }, pick('ds-audit'));
  for (const t of SEED_TICKETS(pick)) tryRecord('ticket', t.data, t.agent, `tk-${t.data.key.toLowerCase()}`);
}
