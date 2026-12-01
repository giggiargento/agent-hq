import { WORK_INTENT, workPrompt } from './work.mjs';
import { SCOUT_INTENT, scoutPrompt } from './initiatives.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** Optional plain-language style guide of the workspace (.agentcore/style/idioma-giggi.md). Generic: absent = no layer. */
export function styleGuide(ws) {
  try { const f = join(ws.root, '.agentcore', 'style', 'idioma-giggi.md'); return existsSync(f) ? readFileSync(f, 'utf8').trim() : ''; } catch { return ''; }
}

// Compiles an AgentSpec + task into the system prompt addendum and the task prompt. Domain-agnostic.
export function systemPrompt({ ws, agent }) {
  const w = ws.workspace;
  const lines = [];
  lines.push(`# agent-core · ${w.name}`);
  lines.push(`Sos el agente "${agent.name}" (id: ${agent.id}) de un equipo de agentes autónomos. Trabajás sin supervisión directa; una persona revisa tus propuestas en una bandeja de decisiones.`);
  if (w.language) lines.push(`Idioma de tus documentos y propuestas: ${w.language}.`);
  lines.push('', '## Objetivo', agent.objective.trim());
  if (w.goals?.length) lines.push('', '## Objetivos del workspace', ...w.goals.map((g) => `- ${g}`));
  if (agent.instructions) lines.push('', '## Instrucciones', agent.instructions.trim());
  if (agent.responsibilities?.length) lines.push('', '## Responsabilidades', ...agent.responsibilities.map((x) => `- ${x}`));
  if (agent.limits?.length) lines.push('', '## Límites', ...agent.limits.map((x) => `- ${x}`));
  if (agent.doneCriteria?.length) lines.push('', '## Criterios de finalización', ...agent.doneCriteria.map((x) => `- ${x}`));
  if (agent.skills?.length) {
    lines.push('', '## Skills (usalas con la herramienta Skill)');
    for (const s of agent.skills) {
      const decl = (w.skills || []).find((x) => x.name === s.name);
      const name = decl?.source === 'org' ? `anthropic-skills:${s.name}` : s.name;
      lines.push(`- \`${name}\`: ${s.when}${s.constraints ? ` Restricción: ${s.constraints}` : ''}`);
    }
  }
  lines.push('', '## Protocolo agent-core (obligatorio)',
    '- Empezá con `mcp__agentcore__get_context`.',
    '- No tenés herramientas de escritura sobre sistemas externos. Para cualquier cambio externo usá `mcp__agentcore__propose_action` con la tool y los argumentos exactos: queda en la bandeja de aprobación.',
    '- Escribí archivos solo con `mcp__agentcore__write_document` y entidades con `mcp__agentcore__record_entity` (quedan con trazabilidad).',
    '- write_document es solo para entregables de tickets o de tus tareas (propuestas, matrices, specs, guiones, auditorías). Mensajes, respuestas o textos para otra persona van en tu respuesta, dentro de un bloque ``` listo para copiar.',
    '- Antes de crear tareas, entidades o propuestas, verificá que no existan (`list_tasks`, `query_entities`, decisiones abiertas en get_context). No dupliques.',
    `- Delegá solo con \`mcp__agentcore__create_task\` y solo a: ${(agent.canDelegateTo || []).join(', ') || 'nadie'}.`,
    '- Pedí decisiones humanas con `mcp__agentcore__request_decision` solo cuando sean realmente necesarias.',
    '- Distinguí hechos verificados de suposiciones. No inventes datos: si algo no está disponible, decilo.',
    '- Sé eficiente: no repitas consultas ni leas más de lo necesario. Si no hay nada que hacer, cerrá enseguida.',
    '- Si la tarea supera claramente tu capacidad, podés usar `mcp__agentcore__request_escalation`.',
    '- Terminá SIEMPRE con `mcp__agentcore__complete_task` (status y resumen).');
  const style = styleGuide(ws);
  if (style) lines.push('', '## Estilo para lo que lee la persona (obligatorio)',
    'Los títulos y contextos de `request_decision` y `propose_action`, el summary de `complete_task` y tus respuestas de chat deben seguir esta guía.',
    'Los argumentos de una acción propuesta (ej. el texto de un comentario en Linear) NO se simplifican: usá el idioma y estilo propios del sistema de destino.', '', style);
  return lines.join('\n');
}

export function taskPrompt({ task }) {
  if (task.intent === WORK_INTENT) return workPrompt(task);
  if (task.intent === SCOUT_INTENT) return scoutPrompt(task);
  if (task.intent === 'user_message') {
    return [`Mensaje directo de la persona responsable del workspace (tarea ${task.id}):`, '', String(task.input?.message || ''), '',
      'Respondé con claridad y brevedad. Si te pide trabajo, hacelo dentro de tus permisos o creá las tareas/propuestas correspondientes.',
      'Tu respuesta final va en el summary de complete_task (es lo que la persona va a leer).',
      'Si te pide un mensaje o texto para alguien, va en la respuesta dentro de un bloque ``` listo para copiar; nunca armes un documento para eso.',
      'Escribila en tono amigable y en criollo (vos): primero la respuesta en 1 o 2 líneas, después como mucho 6 bullets de una línea; cada ticket con su explicación en palabras simples, nada de códigos sueltos; sin contar qué buscaste; una sola pregunta al final si necesitás algo; menos de 120 palabras.'].join('\n');
  }
  const parts = [`Tarea ${task.id} · intent: ${task.intent}`, `Disparador: ${task.trigger || 'manual'}`];
  if (task.input != null) parts.push('Datos de entrada (JSON):', '```json', JSON.stringify(task.input, null, 2).slice(0, 12000), '```');
  parts.push('Ejecutá la tarea según tus instrucciones y cerrala con complete_task.');
  return parts.join('\n');
}
