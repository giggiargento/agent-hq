import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
// Budget guard: decides whether a run may start now. Limits are daily (local day) and can be overridden from the app.
// Keys: budget.workspace.runs, budget.workspace.costUsd, budget.agent.<id>.runs, budget.agent.<id>.costUsd
import { now } from './store.mjs';

export function limits({ ws, agent, store }) {
  const ov = (k) => store.getOverride(k);
  return {
    workspaceRuns: ov('budget.workspace.runs') ?? ws.budgets?.dailyRuns ?? ws.runtime?.dailyRunBudget ?? null,
    workspaceCost: ov('budget.workspace.costUsd') ?? ws.budgets?.dailyCostUsd ?? null,
    agentRuns: agent ? ov(`budget.agent.${agent.id}.runs`) ?? agent.dailyRunBudget ?? null : null,
    agentCost: agent ? ov(`budget.agent.${agent.id}.costUsd`) ?? agent.dailyCostBudgetUsd ?? null : null,
  };
}

/** @returns {{ ok: boolean, reason?: string, usage, limits }} */
/** Latest Claude plan usage seen by any run ({ at, fiveHour:{pct,resetsAt}, sevenDay:{pct,resetsAt} }) or null. */
export function planUsage(store) {
  try { return JSON.parse(readFileSync(join(dirname(store.path), 'plan-usage.json'), 'utf8')); } catch { return null; }
}
// The agents stop before eating Giggi's own weekly Claude budget (her interactive work matters more).
export const PLAN_WEEKLY_STOP = 90;

export function checkBudget({ ws, agent, store }) {
  const plan = planUsage(store);
  if (plan?.sevenDay?.pct >= PLAN_WEEKLY_STOP) return { ok: false, reason: `límite semanal de Claude al ${plan.sevenDay.pct}% (los agentes paran al ${PLAN_WEEKLY_STOP}%)` };
  const paused = store.getFlag('pausedUntil');
  if (paused && Date.parse(paused) > Date.now()) return { ok: false, reason: `paused until ${paused} (${store.getFlag('pausedReason') || 'manual'})` };
  if (store.getFlag('paused') === true) return { ok: false, reason: 'paused manually' };
  const l = limits({ ws, agent, store });
  const w = store.usage();
  if (l.workspaceRuns != null && w.runs >= l.workspaceRuns) return { ok: false, reason: `workspace daily run budget reached (${w.runs}/${l.workspaceRuns})`, usage: w, limits: l };
  if (l.workspaceCost != null && w.costUsd >= l.workspaceCost) return { ok: false, reason: `workspace daily cost budget reached (USD ${w.costUsd.toFixed(2)}/${l.workspaceCost})`, usage: w, limits: l };
  if (agent) {
    const a = store.usage({ agentId: agent.id });
    if (l.agentRuns != null && a.runs >= l.agentRuns) return { ok: false, reason: `agent ${agent.id} daily run budget reached (${a.runs}/${l.agentRuns})`, usage: a, limits: l };
    if (l.agentCost != null && a.costUsd >= l.agentCost) return { ok: false, reason: `agent ${agent.id} daily cost budget reached (USD ${a.costUsd.toFixed(2)}/${l.agentCost})`, usage: a, limits: l };
  }
  return { ok: true, usage: w, limits: l };
}

/** Detects subscription usage-limit errors in a run result and pauses the workspace. */
export function handleLimitError({ ws, store, result }) {
  const txt = `${result?.result || ''} ${result?.terminal_reason || ''} ${result?.api_error_status || ''}`;
  if (!result?.is_error || !/(usage limit|rate.?limit|limit reached|429|overloaded|quota)/i.test(txt)) return false;
  const minutes = ws.budgets?.pauseOnSubscriptionLimitMinutes ?? 60;
  const until = new Date(Date.now() + minutes * 60000).toISOString();
  store.setFlag('pausedUntil', until);
  store.setFlag('pausedReason', 'subscription limit');
  store.emit('system.paused', { payload: { until, reason: 'subscription limit', at: now() } });
  return true;
}

export function isActiveHours(ws, d = new Date()) {
  const ah = ws.runtime?.activeHours;
  if (!ah) return true;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: ah.timezone || undefined, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const hm = `${get('hour')}:${get('minute')}`;
  if (ah.weekdays && !ah.weekdays.includes(wd)) return false;
  if (ah.from && hm < ah.from) return false;
  if (ah.to && hm >= ah.to) return false;
  return true;
}
