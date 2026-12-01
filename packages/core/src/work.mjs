// Work threads: Giggi assigns a ticket (or an inbox decision) to an agent, the agent works and proposes,
// Giggi reviews, replies (ping-pong) and finally approves. Each message is one `work` task; the thread is keyed by `ref`
// (e.g. "ticket:DEV-1234", "decision:d_abc"). Agents receive the previous turns, so they keep the conversation.

import { Knowledge } from './knowledge.mjs';

export const WORK_INTENT = 'work';
/** Agent-to-agent passes in a row (without a message from Giggi) before the thread stops and waits for her. */
export const MAX_HANDOFFS = 4;
const REVIEW_FLAG = 'work.review';
const kn = (core) => new Knowledge({ root: core.ws.root, entities: core.ws.entities, base: core.ws.knowledgeRoot });

/** Live documents written in the given tasks (deleted files are left out). Map taskId → paths. */
function docsByTask(store, k, ids) {
  const out = new Map();
  for (const d of store.documentsWritten()) {
    if (!ids.has(d.taskId) || !k.docExists(d.path)) continue;
    if (!out.has(d.taskId)) out.set(d.taskId, []);
    if (!out.get(d.taskId).includes(d.path)) out.get(d.taskId).push(d.path);
  }
  return out;
}

export function threadTasks(store, ref) {
  return store.listTasks({ limit: 1000 }).filter((t) => t.intent === WORK_INTENT && t.input?.ref === ref).reverse();
}
export const workTasks = (core, ref) => threadTasks(core.store, ref);

/** Input for a new turn: the conversation so far and the thread's documents. */
function turnInput(store, k, ref, { title, instruction, context, from }) {
  const prev = threadTasks(store, ref);
  const history = prev.map((t) => ({ by: t.input?.from || 'Giggi', text: t.input?.instruction, agent: t.agentId, reply: t.output?.summary || (t.status === 'failed' ? `(falló: ${t.error || 'error'})` : '(sin respuesta todavía)') }));
  const docs = [...new Set([...docsByTask(store, k, new Set(prev.map((t) => t.id))).values()].flat())];
  const first = prev[0]?.input || {};
  return { ref, title: title || first.title || ref, instruction: String(instruction).trim(), context: context ?? first.context ?? null, history, docs, from: from || null };
}

/** Thread as the app shows it: turns (who asked + the agent's answer) + decisions the agents created + review state. */
export function workThread(core, ref) {
  const tasks = workTasks(core, ref);
  const ids = new Set(tasks.map((t) => t.id));
  const decisions = core.store.listDecisions({ limit: 500 }).filter((d) => ids.has(d.taskId));
  const docs = docsByTask(core.store, kn(core), ids);
  return {
    ref,
    turns: tasks.map((t) => ({ id: t.id, agentId: t.agentId, from: t.input?.from || null, message: t.input?.instruction, status: t.status, reply: t.output?.summary || null, docs: docs.get(t.id) || [], error: t.error, createdAt: t.createdAt, finishedAt: t.finishedAt })),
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

/** New message from Giggi in a thread → one task for the agent, with the conversation so far. */
export function sendWork(core, { ref, agentId, instruction, title, context }) {
  if (!ref || !/^(ticket|decision|initiative):[\w-]+$/.test(ref)) throw new Error('ref inválida');
  if (!String(instruction || '').trim()) throw new Error('falta la instrucción');
  const agent = core.agent(agentId);
  if (!agent) throw new Error(`agente desconocido: ${agentId}`);
  if (!core.isEnabled(agent)) throw new Error(`${agent.name} está deshabilitado: activalo en Equipo o elegí otro agente`);
  const input = turnInput(core.store, kn(core), ref, { title, instruction, context });
  const reviews = core.store.getFlag(REVIEW_FLAG) || {};
  if (reviews[ref]?.status === 'approved') { delete reviews[ref]; core.store.setFlag(REVIEW_FLAG, reviews); } // reopened by a new message
  const r = core.store.createTask({
    agentId, intent: WORK_INTENT, priority: 85, createdBy: 'human', trigger: 'work',
    input, dedupeKey: `${agentId}:work:${ref}:${Date.now()}`,
  });
  return r.task;
}

/**
 * An agent passes the thread to a teammate (agent -> agent, same thread). Used by the `pass_to` MCP tool.
 * Stops after MAX_HANDOFFS passes in a row without Giggi, so agents never loop on their own.
 */
export function handoffWork({ store, knowledge, isEnabled }, { fromTask, fromAgent, toAgent, instruction }) {
  const ref = fromTask?.input?.ref;
  if (fromTask?.intent !== WORK_INTENT || !ref) throw new Error('pass_to solo se usa dentro de un hilo de trabajo');
  if (!toAgent) throw new Error('agente destino desconocido');
  if (toAgent.id === fromAgent.id) throw new Error('no podés pasártelo a vos mismo');
  if (!isEnabled(toAgent)) throw new Error(`${toAgent.name} está deshabilitado`);
  if (!String(instruction || '').trim()) throw new Error('falta la instrucción');
  const prev = threadTasks(store, ref);
  if (prev.some((t) => t.id !== fromTask.id && ['queued', 'running'].includes(t.status))) throw new Error('ya hay otro turno en curso en este hilo');
  let streak = 0;
  for (let n = prev.length - 1; n >= 0 && prev[n].input?.from; n--) streak++;
  if (streak >= MAX_HANDOFFS) throw new Error(`ya hubo ${MAX_HANDOFFS} pases seguidos entre agentes: cerrá y preguntale a Giggi cómo seguir`);
  const r = store.createTask({
    agentId: toAgent.id, intent: WORK_INTENT, priority: 84, createdBy: fromAgent.id, trigger: `handoff:${fromAgent.id}`,
    parentTaskId: fromTask.id, depth: (fromTask.depth ?? 0) + 1,
    input: turnInput(store, knowledge, ref, { instruction, from: fromAgent.id }),
    dedupeKey: `${toAgent.id}:work:${ref}:${Date.now()}`,
  });
  store.emit('work.handoff', { agentId: fromAgent.id, taskId: fromTask.id, payload: { ref, to: toAgent.id, taskId: r.task?.id } });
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
    i.from
      ? `Tu compañero "${i.from}" te pasó este trabajo en el hilo ${i.ref} (tarea ${task.id}). Giggi (Product Designer, responsable del workspace) revisa todo el hilo.`
      : `Giggi (Product Designer, responsable del workspace) te asignó este trabajo (tarea ${task.id}, hilo ${i.ref}).`,
    i.title ? `Tema: ${i.title}` : '',
    i.context ? `Contexto (JSON):\n\`\`\`json\n${JSON.stringify(i.context, null, 2).slice(0, 8000)}\n\`\`\`` : '',
    i.history?.length ? `Conversación previa en este hilo (de la más vieja a la más nueva):\n${i.history.map((h, n) => `${n + 1}. ${h.by}: ${h.text}\n   ${h.agent}: ${h.reply}`).join('\n').slice(0, 10000)}` : '',
    /^(in progress|in review|release)$/i.test(i.context?.ticket?.state || '')
      ? `IMPORTANTE: el ticket ya está "${i.context.ticket.state}": hay trabajo hecho. NO lo rehagas ni sobreescribas nada. Revisá lo que existe (PRs, commits, ramas, Figma, comentarios del ticket) y decí qué está hecho, qué falta y qué riesgos ves; proponé solo lo que falta.`
      : '',
    /^initiative:/.test(i.ref || '') ? `Esto es una INICIATIVA del tablero (no un ticket): ${i.ref.slice(11)}. Ayudá a Giggi a pensarla y desarrollarla (rolearla): alcance, por qué conviene, riesgos, primeros pasos. Si hay que actualizarla, usá record_entity type "initiative" con id "${i.ref.slice(11)}" mandando todos sus campos (title, status y los que cambien).` : '',
    `Pedido actual${i.from ? ` de ${i.from}` : ' de Giggi'}:\n${i.instruction}`,
    i.worktree ? [
      '',
      `TRABAJÁS SOBRE EL PROTOTIPO EN UNA RAMA APARTE: estás en la carpeta ${i.worktree.dir} (rama ${i.worktree.branch}), una copia solo para este hilo.`,
      'Podés editar archivos con Write/Edit, pero SOLO dentro de esa carpeta. El prototipo de Giggi no se toca: ella ve tu rama en la app y decide si entra.',
      i.worktree.build ? `Después de editar, reconstruí con: ${i.worktree.build} (desde esa carpeta) y revisá que no falle.` : '',
      'No uses git: el sistema guarda tus cambios solo al terminar cada turno.',
      'Seguí el CLAUDE.md del repo y el design system de Whalemate. Datos de ejemplo claramente ficticios.',
      i.worktree.previewDir ? `Giggi lo mira con un botón "▶ Ver <página>" que la app pone debajo de tu respuesta (una página por cada .html de ${i.worktree.previewDir}/ que cambió). En el summary NO pongas rutas, ramas, carpetas ni "backoffice/prototypes": decile "tocá ▶ Ver <nombre de la página> acá abajo" y qué mirar. Ya se ve en la app: no digas que no la abriste en un navegador.` : '',
    ].filter(Boolean).join('\n') : '',
    i.team?.length ? [
      '',
      'TU EQUIPO (podés pasarle trabajo a cualquiera con mcp__agentcore__pass_to, en este mismo hilo):',
      ...i.team.map((a) => `- ${a.id} (${a.name}): ${a.does}`),
      'Cuando termines tu parte: si el siguiente paso lo puede hacer otro agente y NO necesita una decisión de Giggi, pasáselo ya con pass_to',
      '(una instrucción concreta y autosuficiente: qué hacer, con qué documento o pantalla, y qué tiene que dejar). No esperes a que Giggi lo pida.',
      'Si el siguiente paso necesita que Giggi decida o apruebe algo, no pases nada: preguntale. Pasá a un solo agente por vez y nunca algo para que te lo devuelva sin avanzar.',
      'En el summary contá en una línea a quién se lo pasaste y para qué.',
    ].join('\n') : '',
    '',
    'Si el ticket o sus comentarios tienen imágenes o archivos adjuntos (links a uploads.linear.app, que son temporales), leelos con',
    'mcp__claude_ai_Linear__extract_images (capturas) o mcp__claude_ai_Linear__get_attachment (adjuntos) antes de opinar sobre ellos.',
    'Hacé el trabajo dentro de tus permisos (leé tickets, Figma, repos, conocimiento). Si hace falta cambiar algo en un sistema externo',
    '(Linear, GitHub, etc.), NO lo hagas: proponelo con propose_action y Giggi lo aprueba. Si hay una decisión que es de ella, usá request_decision.',
    'Cerrá con complete_task. Si te pide cambios, partí de tu propuesta anterior.',
    'Documentos (write_document) SOLO para entregables del ticket: propuestas, matrices, specs, textos de pantallas. '
    + 'Si Giggi te pide un mensaje, una respuesta, un resumen para alguien, un texto para Slack, mail o un comentario, NO armes documento: '
    + 'ponelo en tu respuesta, listo para copiar, dentro de un bloque entre ``` (la app le pone un botón Copiar).',
    'Si armás un entregable del ticket, guardalo con write_document: Giggi lo ve y lo abre dentro de la app, en este mismo hilo.',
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
    '- Largo total: menos de 120 palabras (sin contar el bloque ``` con el texto para copiar, si te lo pidió).',
  ].filter(Boolean).join('\n');
}
