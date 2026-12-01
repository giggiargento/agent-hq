// Replacement for herdr's APIs (agents(), terminals(), spaces(), ...) fed by the engine snapshot.
// Mapping: working/thinking/collaborating -> working; waiting/needs_approval/error -> blocked; completed -> done; idle -> idle.
// Nameplate = agent name · current task; sticky note = ticket key found in the current task; interns = sub-tasks created by another agent.
import type { Snapshot } from '../../api/client';

interface HAgent { raw?: string; address: string; status: string; tab: string; space: string; space_name: string; tab_name: string; title: string; pane: string; focused: boolean; program: { key: string; name: string }; app: string }
const store = { agents: [] as HAgent[], terminals: [] as any[], panes: [] as any[], changed: {} as Record<string, number>, working: {} as Record<string, number>, onFocus: (_id: string) => {} };
const since = new Map<string, { status: string; at: number }>();
const REST_AGE = 60 * 60 * 1000; // rest / disabled agents count as idle for long enough to nap

export const STATUS_OF: Record<string, string> = { working: 'working', thinking: 'working', collaborating: 'working', waiting: 'blocked', needs_approval: 'blocked', error: 'blocked', completed: 'done', idle: 'idle' };
const TICKET = /\b[A-Z][A-Z0-9]{1,6}-\d+\b/;

export function setEngine(snap: Snapshot | null, names: Record<string, string>, selected: string | null, onFocus: (id: string) => void) {
  store.onFocus = onFocus;
  if (!snap) { store.agents = []; store.terminals = []; store.panes = []; return; }
  const now = Date.now();
  const rest = snap.mode.mode === 'rest';
  const ids = new Set(snap.agents.map((a) => a.id));
  const live = (t: any) => t.status === 'running' || t.status === 'queued';
  const turns = new Map(snap.usage.byAgent.map((u) => [u.agentId, u.runs]));
  store.agents = []; store.panes = []; store.changed = {}; store.working = {};
  for (const a of snap.agents) {
    const status = STATUS_OF[a.state] || 'idle';
    const prev = since.get(a.id);
    if (!prev || prev.status !== status) since.set(a.id, { status, at: now });
    const at = since.get(a.id)!.at;
    const mine = snap.tasks.filter((t) => t.agentId === a.id && live(t)).sort((x, y) => (x.status === 'running' ? 0 : 1) - (y.status === 'running' ? 0 : 1))[0];
    const input = mine ? JSON.stringify(mine.input || {}) : '';
    const key = mine ? (`${mine.intent} ${input}`.match(TICKET) || [])[0] : undefined;
    const idleLong = status === 'idle' && (rest || !a.enabled);
    store.changed[a.id] = idleLong ? now - REST_AGE : at;
    if (status === 'working') store.working[a.id] = at;
    store.agents.push({ raw: a.state, address: a.id, status: rest && status === 'working' ? 'idle' : status, tab: a.id, space: a.id, space_name: names[a.id] || a.name, tab_name: mine?.intent || '', title: mine ? `${mine.intent}${mine.input?.title ? ` · ${mine.input.title}` : ''}` : '', pane: a.id, focused: selected === a.id, program: { key: 'claude', name: 'Claude' }, app: 'claude' });
    if (key) store.panes.push({ pane: a.id, branch: key });
    if (rest) store.changed[a.id] = now - REST_AGE;
  }
  store.terminals = snap.agents.map((a) => ({ address: a.id, turn: turns.get(a.id) || 0, state: 'live', parent: null, status: STATUS_OF[a.state] || 'idle' }));
  // Interns: live sub-tasks created by one agent for another.
  for (const t of snap.tasks) {
    if (!live(t) || !ids.has(t.createdBy) || t.createdBy === t.agentId) continue;
    store.terminals.push({ address: `task:${t.id}`, parent: t.createdBy, state: 'live', status: t.status === 'running' ? 'working' : 'idle', turn: 0 });
  }
}

export const agents = () => store.agents;
export const terminals = () => store.terminals;
export const panes = () => store.panes;
export const spaces = () => [{ id: 'hq', tabs: store.agents.map((a) => ({ id: a.tab, changed_at: store.changed[a.address], working_since: store.working[a.address] })) }];
export const shared = (_k: string): any => ({});
export const setAgentOrder = (_l: string[]) => {};
export function run(cmd: string, args: any) {
  if (cmd === 'pane.focus') store.onFocus(args.pane);
  if (cmd === 'hq.open') window.dispatchEvent(new CustomEvent('hq:office', { detail: args.what })); // clock, window, cat picture
}
