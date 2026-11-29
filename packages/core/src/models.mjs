// Model routing: which model runs a task, and whether an escalation is allowed.
// Precedence (highest first): task.model (explicit/escalation) → override "model.intent.<agent>.<intent>" →
// override "model.intent.<intent>" → workspace.models.byIntent["<agent>.<intent>"|"<intent>"] →
// override "model.agent.<agent>" → agent.model → trigger model → workspace.models.default → runtime.defaultModel.
// A forbidden model (default: fable) is never returned; the router falls back to the next candidate.
const FAMILY_RANK = { haiku: 1, sonnet: 2, opus: 3, fable: 4 };

export function family(model = '') {
  const m = model.toLowerCase();
  return Object.keys(FAMILY_RANK).find((f) => m.includes(f)) || m;
}

export function forbiddenModels(ws) {
  return (ws.models?.forbidden ?? ['fable']).map((x) => x.toLowerCase());
}

export function resolveModel({ ws, agent, task, store }) {
  const by = ws.models?.byIntent || {};
  const ov = (k) => store?.getOverride(k);
  const candidates = [
    [task?.model, 'task'],
    [ov(`model.intent.${agent.id}.${task?.intent}`), 'override:agent.intent'],
    [ov(`model.intent.${task?.intent}`), 'override:intent'],
    [by[`${agent.id}.${task?.intent}`], 'workspace.byIntent(agent.intent)'],
    [by[task?.intent], 'workspace.byIntent(intent)'],
    [ov(`model.agent.${agent.id}`), 'override:agent'],
    [agent.model, 'agent'],
    [ws.models?.default, 'workspace.default'],
    [ws.runtime?.defaultModel, 'runtime.default'],
    ['sonnet', 'fallback'],
  ];
  const forb = forbiddenModels(ws);
  for (const [m, source] of candidates) {
    if (!m) continue;
    if (forb.includes(family(m)) || forb.includes(m.toLowerCase())) continue;
    return { model: m, source };
  }
  return { model: 'haiku', source: 'safe-fallback' };
}

/** @returns {{ ok: boolean, reason?: string }} */
export function canEscalate({ ws, store, from, to }) {
  const esc = ws.models?.escalation || {};
  const allowed = (esc.allowed || []).map((x) => x.toLowerCase());
  const forb = forbiddenModels(ws);
  if (forb.includes(family(to))) return { ok: false, reason: `model ${to} is forbidden without explicit authorization` };
  if (!allowed.includes(family(to)) && !allowed.includes(to.toLowerCase())) return { ok: false, reason: `model ${to} not in models.escalation.allowed` };
  if ((FAMILY_RANK[family(to)] || 0) <= (FAMILY_RANK[family(from)] || 0)) return { ok: false, reason: 'escalation must target a more capable model' };
  const max = esc.maxPerDay ?? 0;
  if (store.escalationsToday() >= max) return { ok: false, reason: `daily escalation limit reached (${max})` };
  return { ok: true };
}
