// Initiatives that agents propose on their own (the "Iniciativas" board): once per weekday in Working Mode one agent
// (rotating) looks for the kind of work Giggi usually does — components to standardize, platform pieces not yet on the
// design system, customer problems without a ticket — and records up to 3 new `initiative` entities as status "idea".
// Giggi moves them along the board, drops them, or "rolls" them with an agent in a work thread (ref initiative:<id>).
import { Knowledge } from './knowledge.mjs';

export const SCOUT_INTENT = 'scout_initiatives';
const FLAG = 'initiatives.scout';
const MAX_OPEN_IDEAS = 8;
export const INITIATIVE_STATES = ['idea', 'proposed', 'discovery', 'design', 'delivery', 'done', 'dropped'];

const FOCUS = {
  'ds-audit': [
    'Componentes del prototipo de Discovery Engine (prototypes/_src) armados a mano o con CSS propio que deberían salir de whalemate-ui (window.WM), o que no existen todavía en whalemate-ui.',
    'Componentes de la plataforma (whalemate-admin-new, whalemate-training) que todavía no usan whalemate-ui o lo usan con overrides: candidatos a migrar al design system.',
    'Inconsistencias repetidas: tokens, íconos que no son Solar, variantes duplicadas del mismo componente.',
  ],
  'product-strategy': [
    'Trabajo que Giggi repite (mirá tickets, el daily en knowledge/daily-reports.md y los digests) y que convendría convertir en algo reusable o en un proceso.',
    'Huecos entre los objetivos del workspace y los tickets: cosas importantes que no tienen a nadie trabajándolas.',
  ],
  'ux-research': [
    'Problemas o pedidos de clientes (evidencia, reuniones de Granola, respuestas de Discovery Engine) que todavía no tienen ticket ni iniciativa.',
    'Preguntas de investigación abiertas que convendría validar con un prototipo o una prueba.',
  ],
};

const kn = (core) => new Knowledge({ root: core.ws.root, entities: core.ws.entities, base: core.ws.knowledgeRoot });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** Who scouts next (rotating among enabled agents with a focus), or null if not due today / board already full. */
export function nextScout(core, { force = false } = {}) {
  const st = core.store.getFlag(FLAG) || {};
  if (!force && st.date === today()) return null;
  const ideas = kn(core).query({ type: 'initiative', where: { status: 'idea' }, limit: 50 });
  if (!force && ideas.length >= MAX_OPEN_IDEAS) return null;
  const order = Object.keys(FOCUS).filter((id) => { const a = core.agent(id); return a && core.isEnabled(a); });
  if (!order.length) return null;
  const i = (order.indexOf(st.agentId) + 1) % order.length;
  return order[i];
}

export function createScoutTask(core, agentId) {
  core.store.setFlag(FLAG, { date: today(), agentId, at: new Date().toISOString() });
  const r = core.store.createTask({
    agentId, intent: SCOUT_INTENT, priority: 40, createdBy: 'system', trigger: 'initiatives',
    input: { focus: FOCUS[agentId] || [] }, dedupeKey: `${agentId}:${SCOUT_INTENT}:${today()}`,
  });
  return r.task;
}

export function scoutPrompt(task) {
  const focus = task.input?.focus || [];
  return [
    `Tarea ${task.id}: proponé iniciativas nuevas para el tablero "Iniciativas" de Giggi (Product Designer de Whalemate).`,
    'Una iniciativa es un trabajo que conviene hacer y que nadie pidió todavía: no es un ticket. Giggi las mira, las descarta o las desarrolla con un agente.',
    '',
    'Dónde buscar (tu foco):',
    ...focus.map((f) => `- ${f}`),
    '',
    'Cómo:',
    '1. Primero mirá las iniciativas que ya existen con query_entities (type "initiative", sin filtro de estado): no repitas ninguna, tampoco las descartadas (status dropped).',
    '2. Buscá evidencia concreta: archivos, componentes, tickets, reuniones. Nada de ideas genéricas ("mejorar la UX"). Si no encontrás nada que valga la pena, no inventes: cerrá sin crear.',
    '3. Creá como mucho 3, las de más impacto, con record_entity type "initiative" y data:',
    '   { title, status: "idea", owner: "<tu id>", area: componentes|design-system|prototipo|research|producto|proceso,',
    '     problem: "qué pasa hoy, en 1 o 2 líneas", why: "por qué conviene, en criollo", effort: chica|media|grande, firstStep: "el primer paso concreto" }',
    '   y en body (markdown): "## Evidencia" con lo concreto que encontraste (archivo y línea, ticket con su explicación, reunión y fecha) y "## Qué haría" en 3 o 4 bullets.',
    '4. Títulos cortos y claros, como los escribiría Giggi ("Estandarizar los chips del prototipo con whalemate-ui").',
    '5. No crees tickets ni propongas acciones externas: esto es solo el tablero.',
    'Cerrá con complete_task: una línea por iniciativa creada (título y por qué), o "nada nuevo" si no encontraste nada.',
  ].join('\n');
}

/** Giggi writes an idea herself. */
export function createInitiative(core, { title, text, area }) {
  if (!String(title || '').trim()) throw new Error('falta el título');
  const data = { title: String(title).trim(), status: 'idea', owner: 'giggi' };
  if (text) data.why = String(text).trim();
  if (area) data.area = area;
  const r = kn(core).record({ type: 'initiative', data, provenance: { agentId: 'giggi', taskId: null, runId: null, at: new Date().toISOString() } });
  core.store.emit('entity.recorded', { agentId: null, payload: { type: 'initiative', id: r.id, created: r.created, by: 'human' } });
  return r;
}

export function setInitiativeStatus(core, id, status) {
  if (!INITIATIVE_STATES.includes(status)) throw new Error(`estado inválido: ${status}`);
  const k = kn(core);
  const prev = k.get('initiative', id);
  if (!prev) throw new Error('no existe esa iniciativa');
  const fields = Object.keys(k.types.initiative?.fields || {});
  const data = Object.fromEntries(Object.entries(prev.data).filter(([f, v]) => fields.includes(f) && v != null)); // validation needs the whole record
  const r = k.record({ type: 'initiative', id, data: { ...data, status }, provenance: { agentId: 'giggi', taskId: null, runId: null, at: new Date().toISOString() } });
  core.store.emit('entity.recorded', { agentId: null, payload: { type: 'initiative', id, fields: ['status'], status, by: 'human' } });
  return r;
}
