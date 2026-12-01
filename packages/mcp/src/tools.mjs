// agentcore MCP tools. Pure functions over (ctx, args) so they are testable without a transport.
import { Store, now, hash } from '../../core/src/store.mjs';
import { loadWorkspace } from '../../core/src/workspace.mjs';
import { Knowledge } from '../../core/src/knowledge.mjs';
import { handoffWork } from '../../core/src/work.mjs';
import { resolveLevel, graduationSuggestion } from '../../core/src/policy.mjs';
import { canEscalate, resolveModel } from '../../core/src/models.mjs';

export function makeContext(env = process.env) {
  const ws = loadWorkspace(env.AGENTCORE_WORKSPACE);
  const store = new Store(env.AGENTCORE_DATA_DIR || ws.runtime.dataDir);
  const agent = ws.agents.find((a) => a.id === env.AGENTCORE_AGENT_ID);
  if (!agent) throw new Error(`agentcore MCP: unknown agent ${env.AGENTCORE_AGENT_ID}`);
  return {
    ws, store, agent,
    taskId: env.AGENTCORE_TASK_ID,
    runId: env.AGENTCORE_RUN_ID,
    knowledge: new Knowledge({ root: ws.root, entities: ws.entities, base: env.AGENTCORE_KNOWLEDGE_ROOT || undefined }),
    sandbox: env.AGENTCORE_SANDBOX === '1',
  };
}

const prov = (ctx) => ({ agentId: ctx.agent.id, taskId: ctx.taskId, runId: ctx.runId, at: now() });
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = (d) => ({ type: 'string', description: d });

export const TOOLS = {
  get_context: {
    description: 'Contexto de trabajo: tu tarea actual, objetivos del workspace, tareas abiertas del equipo, decisiones abiertas y consumo de hoy. Llamalo primero.',
    inputSchema: S({}),
    run(ctx) {
      const t = ctx.store.getTask(ctx.taskId);
      const open = ctx.store.listTasks({ status: ['queued', 'running', 'blocked', 'waiting_human', 'paused_budget'], limit: 50 })
        .map((x) => ({ id: x.id, agentId: x.agentId, intent: x.intent, status: x.status, priority: x.priority, dedupeKey: x.dedupeKey }));
      const decisions = ctx.store.listDecisions({ status: 'open', limit: 30 }).map((d) => ({ id: d.id, agentId: d.agentId, title: d.title, actionClass: d.actionClass }));
      return {
        task: t && { id: t.id, intent: t.intent, input: t.input, trigger: t.trigger, depth: t.depth, parentTaskId: t.parentTaskId },
        workspace: { id: ctx.ws.workspace.id, name: ctx.ws.workspace.name, goals: ctx.ws.workspace.goals || [] },
        team: ctx.ws.agents.filter((a) => a.enabled !== false).map((a) => ({ id: a.id, name: a.name, objective: a.objective })),
        canDelegateTo: ctx.agent.canDelegateTo || [],
        proposableActions: (ctx.agent.actions || []).map((a) => a.class),
        entityTypes: Object.keys(ctx.knowledge.types),
        openTasks: open,
        openDecisions: decisions,
        usageToday: ctx.store.usage(),
      };
    },
  },

  list_tasks: {
    description: 'Lista tareas (para evitar duplicados y ver el estado del equipo).',
    inputSchema: S({ status: { type: 'string' }, agentId: { type: 'string' }, limit: { type: 'integer' } }),
    run(ctx, a) {
      return ctx.store.listTasks({ status: a.status, agentId: a.agentId, limit: a.limit || 30 })
        .map((t) => ({ id: t.id, agentId: t.agentId, intent: t.intent, status: t.status, priority: t.priority, createdBy: t.createdBy, output: t.output?.summary }));
    },
  },

  pass_to: {
    description: 'Dentro de un hilo de trabajo (ticket), le pasa el siguiente paso a otro agente del equipo. Corre solo, en el mismo hilo, y Giggi lo ve. Usalo cuando tu parte terminó y lo que sigue no necesita una decisión de Giggi.',
    inputSchema: S({ agentId: str('Agente que sigue (id)'), instruction: str('Qué tiene que hacer, concreto y autosuficiente') }, ['agentId', 'instruction']),
    run(ctx, a) {
      const isEnabled = (ag) => { const ov = ctx.store.getOverride(`agent.${ag.id}.enabled`); return ov === undefined ? ag.enabled !== false : ov === true; };
      const t = handoffWork({ store: ctx.store, knowledge: ctx.knowledge, isEnabled }, {
        fromTask: ctx.store.getTask(ctx.taskId), fromAgent: ctx.agent, toAgent: ctx.ws.agents.find((x) => x.id === a.agentId), instruction: a.instruction,
      });
      return { taskId: t?.id, to: a.agentId, note: 'Queda en cola y arranca solo cuando termines.' };
    },
  },

  create_task: {
    description: 'Delega trabajo a otro agente (solo a los de canDelegateTo). Se deduplica por dedupeKey. Con followUpIntent, crea además una tarea para vos que corre cuando la delegada termina.',
    inputSchema: S({
      agentId: str('Agente destino'), intent: str('Qué tiene que hacer (snake_case)'), input: { type: 'object', description: 'Datos para la tarea' },
      priority: { type: 'integer', minimum: 0, maximum: 100 }, dedupeKey: str('Clave estable: fuente:entidad:intención'),
      followUpIntent: str('Intent de tu propia tarea de seguimiento (opcional)'),
    }, ['agentId', 'intent']),
    run(ctx, a) {
      const allowed = ctx.agent.canDelegateTo || [];
      if (a.agentId !== ctx.agent.id && !allowed.includes(a.agentId)) throw new Error(`no podés delegar a ${a.agentId} (canDelegateTo: ${allowed.join(', ') || 'ninguno'})`);
      const target = ctx.ws.agents.find((x) => x.id === a.agentId);
      if (!target) throw new Error(`agente desconocido ${a.agentId}`);
      if (target.enabled === false || ctx.store.getOverride(`agent.${target.id}.enabled`) === false) throw new Error(`el agente ${a.agentId} está deshabilitado`);
      const parent = ctx.store.getTask(ctx.taskId);
      const depth = (parent?.depth ?? 0) + 1;
      const maxDepth = ctx.ws.workspace.runtime.maxDelegationDepth ?? 2;
      if (depth > maxDepth) throw new Error(`profundidad de delegación máxima (${maxDepth}) alcanzada`);
      const maxPerRun = ctx.ws.workspace.runtime.maxTasksPerRun ?? 5;
      if (ctx.store.tasksCreatedByTask(ctx.taskId) >= maxPerRun) throw new Error(`límite de ${maxPerRun} tareas creadas por corrida alcanzado`);
      const r = ctx.store.createTask({
        agentId: a.agentId, intent: a.intent, input: a.input ?? null, priority: a.priority ?? 50, depth,
        parentTaskId: ctx.taskId, createdBy: ctx.agent.id, trigger: `delegated:${ctx.agent.id}`, dedupeKey: a.dedupeKey,
        cooldownMinutes: ctx.ws.workspace.runtime.dedupeCooldownMinutes ?? 60,
      });
      let followUp = null;
      if (r.created && a.followUpIntent) {
        followUp = ctx.store.createTask({
          agentId: ctx.agent.id, intent: a.followUpIntent, input: { afterTask: r.task.id, ...(a.input || {}) }, priority: a.priority ?? 50,
          depth: parent?.depth ?? 0, parentTaskId: ctx.taskId, createdBy: ctx.agent.id, trigger: `followup:${r.task.id}`, dependsOn: [r.task.id],
        }).task.id;
      }
      return { taskId: r.task.id, created: r.created, reason: r.reason, status: r.task.status, followUpTaskId: followUp };
    },
  },

  propose_action: {
    description: 'Propone una acción sobre un sistema externo (Linear, Calendar, Figma, git…). No se ejecuta: el core la evalúa con la política de autonomía y normalmente la envía a la bandeja de Giggi. Incluí los argumentos exactos de la tool.',
    inputSchema: S({
      class: str('Clase de acción declarada (ej. linear.comment)'), tool: str('Nombre exacto de la tool MCP que la aplicaría'),
      args: { type: 'object', description: 'Argumentos exactos para esa tool' }, title: str('Título corto para la bandeja'),
      rationale: str('Por qué; evidencia'), reversible: { type: 'boolean' }, undoHint: str('Cómo deshacer'),
    }, ['class', 'tool', 'args', 'title', 'rationale']),
    run(ctx, a) {
      const lv = resolveLevel({ policy: ctx.ws.policy, agent: ctx.agent, actionClass: a.class, store: ctx.store });
      if (!lv.allowed) throw new Error(`la clase ${a.class} no está declarada en tus actions (${(ctx.agent.actions || []).map((x) => x.class).join(', ')})`);
      const proposedAction = { class: a.class, tool: a.tool, args: a.args, rationale: a.rationale, reversible: a.reversible ?? null, undoHint: a.undoHint ?? null };
      if (lv.level === 'A0' || lv.level === 'A1') throw new Error(`la clase ${a.class} es interna (${lv.level}); no corresponde propose_action`);
      if (lv.level === 'A3' && ctx.ws.workspace.runtime.applyEnabled) {
        const r = ctx.store.createDecision({ taskId: ctx.taskId, agentId: ctx.agent.id, title: a.title, context: a.rationale, proposedAction, actionClass: a.class, level: 'A3' });
        if (r.created) ctx.store.resolveDecision(r.decision.id, { status: 'approved', note: 'auto (A3)', by: 'policy' });
        return { decisionId: r.decision.id, level: 'A3', outcome: 'auto_approved_will_apply' };
      }
      const r = ctx.store.createDecision({ taskId: ctx.taskId, agentId: ctx.agent.id, title: a.title, context: a.rationale, proposedAction, actionClass: a.class, level: lv.level });
      const grad = graduationSuggestion({ policy: ctx.ws.policy, store: ctx.store, actionClass: a.class, level: lv.level });
      return { decisionId: r.decision.id, created: r.created, level: lv.level, outcome: 'queued_for_approval', graduationSuggestion: grad };
    },
  },

  request_decision: {
    description: 'Pide una decisión humana (trade-off estratégico, conflicto, bloqueo que depende de una persona). No la uses para acciones externas: para eso está propose_action.',
    inputSchema: S({ title: str('Pregunta concreta'), context: str('Contexto y recomendación'), options: { type: 'array', items: { type: 'string' } }, kind: { enum: ['choice', 'input', 'approval'] } }, ['title', 'context']),
    run(ctx, a) {
      const r = ctx.store.createDecision({ taskId: ctx.taskId, agentId: ctx.agent.id, kind: a.kind || (a.options?.length ? 'choice' : 'input'), title: a.title, context: a.context, options: a.options });
      return { decisionId: r.decision.id, created: r.created };
    },
  },

  record_entity: {
    description: 'Crea o actualiza una entidad del workspace (tipos y campos en entities.yaml). Queda registrada la trazabilidad (agente, tarea, corrida).',
    inputSchema: S({ type: str('Tipo de entidad'), id: str('Id existente para actualizar (opcional)'), data: { type: 'object' }, body: str('Cuerpo markdown (opcional)') }, ['type', 'data']),
    run(ctx, a) {
      const r = ctx.knowledge.record({ type: a.type, id: a.id, data: a.data, body: a.body, provenance: prov(ctx) });
      ctx.store.emit('entity.recorded', { agentId: ctx.agent.id, taskId: ctx.taskId, payload: { type: a.type, id: r.id, created: r.created, path: r.path, fields: Object.keys(a.data) } });
      return r;
    },
  },

  query_entities: {
    description: 'Busca entidades por tipo, igualdad de campos (where) y/o texto.',
    inputSchema: S({ type: { type: 'string' }, where: { type: 'object' }, text: { type: 'string' }, limit: { type: 'integer' } }),
    run(ctx, a) { return ctx.knowledge.query(a); },
  },

  get_entity: {
    description: 'Lee una entidad completa (frontmatter y cuerpo).',
    inputSchema: S({ type: { type: 'string' }, id: { type: 'string' } }, ['type', 'id']),
    run(ctx, a) { return ctx.knowledge.get(a.type, a.id); },
  },

  write_document: {
    description: 'Guarda un documento markdown dentro del conocimiento del workspace, SOLO para entregables de tickets o tareas (propuestas, matrices, specs, guiones, auditorías). NO para mensajes, respuestas ni textos para otra persona: esos van en tu respuesta, en un bloque ``` para copiar. Es la única forma de escribir archivos. Con la misma carpeta y nombre SOBREESCRIBE el documento: usalo para corregir uno existente en vez de crear otro.',
    inputSchema: S({ folder: str('Carpeta dentro de knowledge/ (ej. digests, research/prep, design-system/audits)'), name: str('Nombre del archivo sin extensión'), content: str('Markdown') }, ['folder', 'name', 'content']),
    run(ctx, a) {
      const path = ctx.knowledge.writeDocument({ ...a, provenance: prov(ctx) });
      ctx.store.emit('entity.recorded', { agentId: ctx.agent.id, taskId: ctx.taskId, payload: { type: 'document', path } });
      return { path };
    },
  },

  read_document: {
    description: 'Lee un documento del conocimiento del workspace.',
    inputSchema: S({ path: str('Ruta relativa a knowledge/') }, ['path']),
    run(ctx, a) { return { content: ctx.knowledge.readDocument(a.path) }; },
  },

  list_documents: {
    description: 'Lista documentos de una carpeta del conocimiento (más recientes primero).',
    inputSchema: S({ folder: str('Carpeta dentro de knowledge/') }, ['folder']),
    run(ctx, a) { return ctx.knowledge.listDocuments(a.folder); },
  },

  remember: {
    description: 'Guarda un dato en memoria persistente (scope agent = solo vos; workspace = todo el equipo).',
    inputSchema: S({ key: { type: 'string' }, value: { type: 'string' }, scope: { enum: ['agent', 'workspace'] } }, ['key', 'value']),
    run(ctx, a) {
      const scope = a.scope === 'workspace' ? 'workspace' : `agent:${ctx.agent.id}`;
      ctx.store.remember(scope, a.key, a.value, { agentId: ctx.agent.id, taskId: ctx.taskId });
      return { ok: true, scope };
    },
  },

  recall: {
    description: 'Busca en memoria persistente (tu memoria y la del workspace).',
    inputSchema: S({ query: { type: 'string' }, limit: { type: 'integer' } }),
    run(ctx, a) { return ctx.store.recall([`agent:${ctx.agent.id}`, 'workspace'], a.query || '', a.limit || 20); },
  },

  get_sensor_items: {
    description: 'Devuelve los últimos datos que ya obtuvo un sensor del workspace (sin volver a consultar la fuente: 0 tokens extra). Usalo antes de consultar la misma fuente por tu cuenta.',
    inputSchema: S({ sensorId: str('Id del sensor'), text: str('Filtro de texto (opcional)'), limit: { type: 'integer' } }, ['sensorId']),
    run(ctx, a) {
      const st = ctx.store.getSensor(a.sensorId);
      if (!st) return { error: `sensor ${a.sensorId} sin datos`, sensors: (ctx.ws.workspace.sensors || []).map((s) => s.id) };
      let items = st.items ? JSON.parse(st.items) : [];
      if (a.text) items = items.filter((i) => JSON.stringify(i).toLowerCase().includes(String(a.text).toLowerCase()));
      return { sensorId: a.sensorId, lastRunAt: st.last_run_at, total: items.length, items: items.slice(0, a.limit || 300) };
    },
  },

  emit_event: {
    description: 'Emite un evento de dominio que puede disparar a otros agentes (ej. opportunity.detected, evidence.recorded).',
    inputSchema: S({ name: str('Nombre del evento'), payload: { type: 'object' } }, ['name']),
    run(ctx, a) {
      const e = ctx.store.emit('event.emitted', { agentId: ctx.agent.id, taskId: ctx.taskId, payload: { name: a.name, data: a.payload || {} } });
      return { seq: e.seq };
    },
  },

  request_escalation: {
    description: 'Pide re-ejecutar esta tarea con un modelo más potente cuando la complejidad lo justifica. Solo si está permitido y hay presupuesto. Si se acepta, terminá tu tarea con complete_task status "blocked".',
    inputSchema: S({ model: str('Modelo destino (ej. opus)'), reason: str('Por qué hace falta') }, ['model', 'reason']),
    run(ctx, a) {
      const t = ctx.store.getTask(ctx.taskId);
      const current = resolveModel({ ws: ctx.ws.workspace, agent: ctx.agent, task: t, store: ctx.store }).model;
      const ok = canEscalate({ ws: ctx.ws.workspace, store: ctx.store, from: current, to: a.model });
      if (!ok.ok) return { accepted: false, reason: ok.reason };
      const r = ctx.store.createTask({
        agentId: ctx.agent.id, intent: t.intent, input: { ...(t.input || {}), escalatedFrom: t.id, escalationReason: a.reason }, priority: t.priority,
        depth: t.depth, parentTaskId: t.id, createdBy: `escalation:${ctx.agent.id}`, trigger: t.trigger, model: a.model, cwd: t.cwd,
        dedupeKey: `${t.dedupeKey}:esc:${a.model}`,
      });
      return { accepted: true, newTaskId: r.task.id, model: a.model };
    },
  },

  complete_task: {
    description: 'Cierra tu tarea. Siempre llamalo al final. status: done (cumpliste los criterios de finalización o no había nada que hacer), blocked (necesita algo externo), failed.',
    inputSchema: S({ status: { enum: ['done', 'blocked', 'failed'] }, summary: str('Resumen breve de lo hecho y resultados'), outputs: { type: 'object' } }, ['status', 'summary']),
    run(ctx, a) {
      ctx.store.setFlag(`completion:${ctx.taskId}`, { status: a.status, summary: a.summary, outputs: a.outputs || null, at: now(), runId: ctx.runId });
      return { ok: true };
    },
  },
};

export function listTools() {
  return Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema }));
}

export async function callTool(ctx, name, args) {
  const t = TOOLS[name];
  if (!t) throw new Error(`unknown tool ${name}`);
  return t.run(ctx, args || {});
}

export { hash };
