// Work threads: Giggi assigns a ticket (or an inbox decision) to an agent, the agent works and proposes,
// Giggi reviews, replies (ping-pong) and finally approves. Each message is one `work` task; the thread is keyed by `ref`
// (e.g. "ticket:DEV-1234", "decision:d_abc"). Agents receive the previous turns, so they keep the conversation.

import { Knowledge } from './knowledge.mjs';

export const WORK_INTENT = 'work';
const kn = (core) => new Knowledge({ root: core.ws.root, entities: core.ws.entities, base: core.ws.knowledgeRoot });

/** Live documents written in the given tasks (deleted files are left out). Map taskId → paths. */
function docsByTask(core, ids) {
  const k = kn(core), out = new Map();
  for (const d of core.store.documentsWritten()) {
    if (!ids.has(d.taskId) || !k.docExists(d.path)) continue;
    if (!out.has(d.taskId)) out.set(d.taskId, []);
    if (!out.get(d.taskId).includes(d.path)) out.get(d.taskId).push(d.path);
  }
  return out;
}
const REVIEW_FLAG = 'work.review';

export function workTasks(core, ref) {
  return core.store.listTasks({ limit: 1000 }).filter((t) => t.intent === WORK_INTENT && t.input?.ref === ref).reverse();
}

/** Thread as the app shows it: turns (Giggi's message + agent's answer) + decisions the agent created + review state. */
export function workThread(core, ref) {
  const tasks = workTasks(core, ref);
  const ids = new Set(tasks.map((t) => t.id));
  const decisions = core.store.listDecisions({ limit: 500 }).filter((d) => ids.has(d.taskId));
  const docs = docsByTask(core, ids);
  return {
    ref,
    turns: tasks.map((t) => ({ id: t.id, agentId: t.agentId, message: t.input?.instruction, status: t.status, reply: t.output?.summary || null, docs: docs.get(t.id) || [], error: t.error, createdAt: t.createdAt, finishedAt: t.finishedAt })),
    decisions,
    review: (core.store.getFlag(REVIEW_FLAG) || {})[ref] || null,
  };
}

/** Every thread (for the "Trabajo" list): last turn and review state per ref. */
export function workIndex(core) {
  const review = core.store.getFlag(REVIEW_FLAG) || {};
  const by = new Map();
  for (const t of core.store.listTasks({ limit: 1000 }).filter((x) => x.intent === WORK_INTENT)) {
    const r = t.input?.ref; if (!r) continue;
    if (!by.has(r)) by.set(r, { ref: r, title: t.input?.title || r, agentId: t.agentId, status: t.status, updatedAt: t.updatedAt, turns: 0, review: review[r] || null });
    by.get(r).turns++;
  }
  return [...by.values()];
}

/** Every document agents wrote, with the thread (ticket) it belongs to, for the "Documentos" tab. */
export function documentIndex(core) {
  const seen = new Set();
  const out = [];
  const k = kn(core);
  for (const d of core.store.documentsWritten()) {
    if (seen.has(d.path)) continue; seen.add(d.path);
    if (!k.docExists(d.path)) continue;
    const t = d.taskId ? core.store.getTask(d.taskId) : null;
    out.push({ ...d, ref: t?.input?.ref || null, topic: t?.input?.title || null });
  }
  return out;
}

/** New message in a thread → one task for the agent, with the conversation so far. */
export function sendWork(core, { ref, agentId, instruction, title, context }) {
  if (!ref || !/^(ticket|decision):[\w-]+$/.test(ref)) throw new Error('ref inválida');
  if (!String(instruction || '').trim()) throw new Error('falta la instrucción');
  const agent = core.agent(agentId);
  if (!agent) throw new Error(`agente desconocido: ${agentId}`);
  if (!core.isEnabled(agent)) throw new Error(`${agent.name} está deshabilitado: activalo en Equipo o elegí otro agente`);
  const history = workTasks(core, ref).map((t) => ({ by: 'Giggi', text: t.input?.instruction, agent: t.agentId, reply: t.output?.summary || (t.status === 'failed' ? `(falló: ${t.error || 'error'})` : '(sin respuesta todavía)') }));
  const prev = workTasks(core, ref);
  const docs = [...new Set([...docsByTask(core, new Set(prev.map((t) => t.id))).values()].flat())];
  const reviews = core.store.getFlag(REVIEW_FLAG) || {};
  if (reviews[ref]?.status === 'approved') { delete reviews[ref]; core.store.setFlag(REVIEW_FLAG, reviews); } // reopened by a new message
  const r = core.store.createTask({
    agentId, intent: WORK_INTENT, priority: 85, createdBy: 'human', trigger: 'work',
    input: { ref, title: title || ref, instruction: String(instruction).trim(), context: context || null, history, docs },
    dedupeKey: `${agentId}:work:${ref}:${Date.now()}`,
  });
  return r.task;
}

export function reviewWork(core, ref, { status, note }) {
  if (!['approved', 'changes'].includes(status)) throw new Error('status: approved | changes');
  const all = core.store.getFlag(REVIEW_FLAG) || {};
  all[ref] = { status, note: note || null, at: new Date().toISOString() };
  core.store.setFlag(REVIEW_FLAG, all);
  return all[ref];
}

export function workPrompt(task) {
  const i = task.input || {};
  return [
    `Giggi (Product Designer, responsable del workspace) te asignó este trabajo (tarea ${task.id}, hilo ${i.ref}).`,
    i.title ? `Tema: ${i.title}` : '',
    i.context ? `Contexto (JSON):\n\`\`\`json\n${JSON.stringify(i.context, null, 2).slice(0, 8000)}\n\`\`\`` : '',
    i.history?.length ? `Conversación previa en este hilo (de la más vieja a la más nueva):\n${i.history.map((h, n) => `${n + 1}. Giggi: ${h.text}\n   ${h.agent}: ${h.reply}`).join('\n').slice(0, 10000)}` : '',
    /^(in progress|in review|release)$/i.test(i.context?.ticket?.state || '')
      ? `IMPORTANTE: el ticket ya está "${i.context.ticket.state}": hay trabajo hecho. NO lo rehagas ni sobreescribas nada. Revisá lo que existe (PRs, commits, ramas, Figma, comentarios del ticket) y decí qué está hecho, qué falta y qué riesgos ves; proponé solo lo que falta.`
      : '',
    `Pedido actual de Giggi:\n${i.instruction}`,
    '',
    'Si el ticket o sus comentarios tienen imágenes o archivos adjuntos (links a uploads.linear.app, que son temporales), leelos con',
    'mcp__claude_ai_Linear__extract_images (capturas) o mcp__claude_ai_Linear__get_attachment (adjuntos) antes de opinar sobre ellos.',
    'Hacé el trabajo dentro de tus permisos (leé tickets, Figma, repos, conocimiento). Si hace falta cambiar algo en un sistema externo',
    '(Linear, GitHub, etc.), NO lo hagas: proponelo con propose_action y Giggi lo aprueba. Si hay una decisión que es de ella, usá request_decision.',
    'Cerrá con complete_task. Si te pide cambios, partí de tu propuesta anterior.',
    'Si armás un documento (propuesta, matriz, textos), guardalo con write_document: Giggi lo ve y lo abre dentro de la app, en este mismo hilo.',
    i.docs?.length ? `Documentos que ya existen en este hilo:\n${i.docs.map((d) => `- ${d}`).join('\n')}\nSi el pedido es sobre uno de ellos, leelo con read_document y SOBREESCRIBILO: write_document con la misma carpeta y el mismo nombre (la ruta sin "knowledge/" ni ".md"). No crees versiones nuevas, copias ni resúmenes de lo mismo.` : '',
    'Un documento por tema. Antes de crear uno nuevo, fijate que no exista otro sobre lo mismo; si existe, actualizalo.',
    'No le pases rutas de archivos ni carpetas, no armes páginas HTML ni archivos por otro lado. En el summary nombrá el documento por su título ("te dejé la propuesta de las 5 pantallas").',
    '',
    'CÓMO ESCRIBIR EL SUMMARY (es lo único que Giggi lee; obligatorio):',
    '- Tono amigable, en criollo, como se lo contarías a una compañera de equipo. Español rioplatense con "vos".',
    '- Primero la respuesta en 1 o 2 líneas: qué hay que hacer, en palabras simples.',
    '- Después como mucho 6 bullets de UNA línea cada uno, solo lo que ella necesita para actuar. Si hay más, cerrá con "hay N cosas más, ¿te las paso?".',
    '- Cada ticket que nombres va con su explicación en criollo: "DEV-4961 (la validación con 2 clientes)". Nunca un código solo.',
    '- Nada de códigos de documento (RF-13, G14, D-0349, E-01, PDR) salvo que sean imprescindibles; si aparecen, explicalos en 3 o 4 palabras.',
    '- No cuentes qué revisaste ni dónde buscaste. No repitas lo que ella dijo ni tu respuesta anterior. Sin títulos en negrita ni cierres tipo "no cambié nada".',
    '- Si necesitás algo de ella: UNA sola pregunta al final, concreta.',
    '- Largo total: menos de 120 palabras.',
  ].filter(Boolean).join('\n');
}
