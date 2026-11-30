// "Idioma Giggi" layer: plain-language versions of open decisions and recent task summaries.
// One Haiku call, NO tools, read-only. Results live in kv flag `plain.items` (id -> { title, text, at }).
import { itemsFromLlm } from './sensors.mjs';
import { styleGuide } from './prompt.mjs';

const RULES = 'Idioma Giggi: español rioplatense, tuteo con vos, frases cortas, sin jerga de código (si es imprescindible, explicala entre paréntesis). Claves de ticket (DEV-1234) y nombres de pantallas/personas tal cual. Título ≤ 90 caracteres. Explicación ≤ 3 oraciones: qué es, por qué importa, qué se espera de Giggi.';

/** Open decisions + last 20 finished task summaries that have no translation yet. */
export function untranslated(core, map = core.store.getFlag('plain.items') || {}) {
  const decisions = core.store.listDecisions({ status: 'open', limit: 100 }).filter((d) => !map[d.id]).map((d) => ({ id: d.id, title: d.title, context: String(d.context || '').slice(0, 1500) }));
  const tasks = core.store.listTasks({ status: 'done', limit: 20 }).filter((t) => t.output?.summary && !map[t.id]).map((t) => ({ id: t.id, summary: String(t.output.summary).slice(0, 1500) }));
  return { decisions, tasks };
}

export function plainPromptFor({ decisions, tasks }, guide = '') {
  return [
    'Reescribí cada elemento en idioma Giggi para una Product Designer que no necesita jerga de desarrollo. No uses herramientas.',
    guide || RULES,
    'Devolvé un item por cada id recibido: id = mismo id, summary = título simple (≤ 90 caracteres), data = { "text": explicación simple }.',
    'Decisiones (id, title, context):', JSON.stringify(decisions),
    'Resúmenes de tareas terminadas (id, summary): el título es una frase corta de qué se hizo y text el resultado en simple:', JSON.stringify(tasks),
  ].join('\n');
}

export async function translatePlain(core) {
  if (core.isStopped()) throw new Error('kill switch activo');
  const map = core.store.getFlag('plain.items') || {};
  const todo = untranslated(core, map);
  if (!todo.decisions.length && !todo.tasks.length) return { translated: 0 };
  const ids = new Set([...todo.decisions, ...todo.tasks].map((x) => x.id));
  const items = await itemsFromLlm(core.ws, core.store, { id: 'plain-translate', model: 'haiku', tools: [], prompt: plainPromptFor(todo, styleGuide(core.ws)) });
  let n = 0;
  for (const it of items) {
    if (!ids.has(it.id) || !it.summary) continue;
    map[it.id] = { title: it.summary.slice(0, 200), text: String(it.data?.text || '').slice(0, 1200), at: new Date().toISOString() };
    n++;
  }
  core.store.setFlag('plain.items', map);
  return { translated: n };
}
