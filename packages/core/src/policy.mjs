// Autonomy policy: resolves the level (A0..A4) of an action class for an agent.
// Order: policy.never (A4, cannot be overridden) → override "level.<class>" (set from the app; never below
// the agent cap) → policy.actionClasses → agent.actions → policy.defaults.external.
const RANK = { A0: 0, A1: 1, A2: 2, A3: 3, A4: 4 };

export function globMatch(glob, s) {
  const re = new RegExp('^' + glob.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(s);
}

/**
 * @returns {{ level: 'A0'|'A1'|'A2'|'A3'|'A4', source: string, allowed: boolean }}
 *   allowed=false when the agent did not declare this action class (it cannot propose it).
 */
export function resolveLevel({ policy, agent, actionClass, store }) {
  const declared = (agent.actions || []).find((a) => a.class === actionClass || globMatch(a.class, actionClass));
  const allowed = !!declared;
  if ((policy?.never || []).some((g) => globMatch(g, actionClass))) return { level: 'A4', source: 'policy.never', allowed };
  const ov = store?.getOverride(`level.${actionClass}`);
  if (ov && RANK[ov] !== undefined) return { level: ov, source: 'override', allowed };
  const pc = policy?.actionClasses?.[actionClass];
  if (pc) return { level: pc, source: 'policy.actionClasses', allowed };
  if (declared?.level) return { level: declared.level, source: 'agent.actions', allowed };
  return { level: policy?.defaults?.external || 'A2', source: 'policy.defaults', allowed };
}

/** Whether the app may suggest promoting an action class to A3. */
export function graduationSuggestion({ policy, store, actionClass, level }) {
  if (level !== 'A2') return null;
  if ((policy?.never || []).some((g) => globMatch(g, actionClass))) return null;
  const need = policy?.graduation?.suggestAfterApprovals;
  if (!need) return null;
  const streak = store.approvalStreak(actionClass);
  return streak >= need ? { actionClass, streak, suggest: 'A3' } : null;
}
