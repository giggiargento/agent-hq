// Tickets = trabajo real de Linear (solo lectura aquí). Se guardan como entidades `ticket` del workspace.
// TODO(linear-sync): la sincronización de solo lectura con Linear (token propio) escribirá entidades `ticket`
// mediante `TicketSource.sync()`; esta capa no cambia. Hoy el sandbox se alimenta con datos [PRUEBA] (seed.mjs).
/** @typedef {{ name: string, sync(knowledge: any): Promise<{ upserted: number }> }} TicketSource */

/** Flat entity fields (cycleNumber/cycleName/cycleStartsAt/cycleEndsAt) -> { number, name, startsAt, endsAt } | undefined. */
export function cycleOf(t) {
  if (t.cycleNumber == null && !t.cycleStartsAt) return undefined;
  return { number: t.cycleNumber, name: t.cycleName || `Ciclo ${t.cycleNumber}`, startsAt: t.cycleStartsAt, endsAt: t.cycleEndsAt };
}

/** Cycle bucket of a ticket at `at`: previous | current | next | backlog (no cycle). */
export function cycleBucket(ticket, at = new Date()) {
  const c = ticket.cycle || cycleOf(ticket);
  if (!c || !c.startsAt || !c.endsAt) return 'backlog';
  const t = at.getTime();
  const s = Date.parse(c.startsAt), e = Date.parse(c.endsAt);
  if (Number.isNaN(s) || Number.isNaN(e)) return 'backlog';
  if (t < s) return 'next';
  if (t > e) return 'previous';
  return 'current';
}

/** Read-only listing. filters: { cycle: current|next|previous|backlog|all, assignee }. Returns flat items + groups by bucket. */
export function listTickets(knowledge, { cycle, assignee, at } = {}) {
  if (!knowledge.types.ticket) return { items: [], groups: { current: [], next: [], previous: [], backlog: [] }, available: false };
  const now = at || new Date();
  const items = knowledge.query({ type: 'ticket', limit: 2000 })
    .map((t) => { const cycle = cycleOf(t); return { ...t, cycle, bucket: cycleBucket({ cycle }, now) }; })
    .filter((t) => (!cycle || cycle === 'all' || t.bucket === cycle) && (!assignee || t.assignee === assignee))
    .sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9) || String(a.key).localeCompare(String(b.key)));
  const groups = { current: [], next: [], previous: [], backlog: [] };
  for (const t of items) groups[t.bucket].push(t);
  return { items, groups, available: true };
}
