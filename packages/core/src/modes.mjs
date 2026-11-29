// Operating modes (working | sandbox | rest) and schedules. Domain-agnostic.
//
// Effective mode = manual override (if not expired) → schedule (by local day/time in the configured timezone)
// → outsideHours. "working" is only effective when workspace.authorization.working === true; otherwise it degrades
// to the configured fallback (default: rest) and the reason is reported.
export const MODES = ['working', 'sandbox', 'rest'];
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DEFAULT_SCHEDULE = {
  timezone: 'America/Argentina/Buenos_Aires',
  days: {
    mon: { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' },
    tue: { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' },
    wed: { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' },
    thu: { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' },
    fri: { mode: 'working', from: '09:00', to: '18:30', autonomy: 'auto' },
    sat: { mode: 'rest' },
    sun: { mode: 'rest' },
  },
  outsideHours: 'rest',
};

/** Normalizes a schedule; accepts ranges like "mon-fri" as keys. */
export function normalizeSchedule(s = {}) {
  const out = { timezone: s.timezone || DEFAULT_SCHEDULE.timezone, days: {}, outsideHours: s.outsideHours || 'rest' };
  const src = s.days || DEFAULT_SCHEDULE.days;
  for (const [k, v] of Object.entries(src)) {
    const m = /^(\w{3})-(\w{3})$/.exec(k);
    if (m) {
      const a = DAY_KEYS.indexOf(m[1]), b = DAY_KEYS.indexOf(m[2]);
      for (let i = a; ; i = (i + 1) % 7) { out.days[DAY_KEYS[i]] = { ...v }; if (i === b) break; }
    } else out.days[k] = { ...v };
  }
  for (const d of DAY_KEYS) out.days[d] ??= { mode: out.outsideHours };
  return out;
}

function localParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  const g = (t) => parts.find((p) => p.type === t)?.value;
  const day = DAY_KEYS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday'))];
  const hh = g('hour') === '24' ? '00' : g('hour');
  return { day, hm: `${hh}:${g('minute')}` };
}

/** Mode dictated by the schedule at a given instant. */
export function scheduledMode(schedule, date = new Date()) {
  const s = normalizeSchedule(schedule);
  const { day, hm } = localParts(date, s.timezone);
  const d = s.days[day];
  if (!d || d.mode !== 'working') return { mode: d?.mode || s.outsideHours, autonomy: null, day };
  const inHours = (!d.from || hm >= d.from) && (!d.to || hm < d.to);
  return inHours ? { mode: 'working', autonomy: d.autonomy || 'auto', day } : { mode: s.outsideHours, autonomy: null, day };
}

/** Next instant (minute resolution, up to 8 days) when the scheduled mode changes. */
export function nextScheduleChange(schedule, from = new Date()) {
  const cur = scheduledMode(schedule, from);
  const t = new Date(from); t.setSeconds(0, 0);
  for (let i = 1; i <= 8 * 24 * 60; i++) {
    const d = new Date(t.getTime() + i * 60_000);
    const m = scheduledMode(schedule, d);
    if (m.mode !== cur.mode || m.autonomy !== cur.autonomy) return { at: d.toISOString(), mode: m.mode, autonomy: m.autonomy };
  }
  return null;
}

/**
 * @returns {{ mode, autonomy, source: 'manual'|'schedule', until, next, requested, blockedReason, authorized }}
 */
export function resolveMode({ ws, store, now = new Date() }) {
  const schedule = store.getOverride('schedule') || ws.schedule || DEFAULT_SCHEDULE;
  const authorized = ws.authorization?.working === true;
  const manual = store.getFlag('mode.manual');
  let requested, source, until = null, autonomy = null;
  if (manual && (!manual.until || Date.parse(manual.until) > now.getTime())) {
    requested = manual.mode; source = 'manual'; until = manual.until || null; autonomy = manual.autonomy || 'on_demand';
  } else {
    const s = scheduledMode(schedule, now);
    requested = s.mode; source = 'schedule'; autonomy = s.autonomy;
  }
  let mode = requested, blockedReason = null;
  if (requested === 'working' && !authorized) {
    mode = ws.authorization?.fallback || 'rest';
    blockedReason = 'Working Mode requiere autorización corporativa (authorization.working)';
    autonomy = null;
  }
  if (mode !== 'working') autonomy = null;
  return { mode, autonomy, source, until, requested, blockedReason, authorized, schedule: normalizeSchedule(schedule), next: nextScheduleChange(schedule, now) };
}

/** Sets a manual mode. duration: until_next_change | until_time | indefinite */
export function setManualMode({ ws, store, mode, duration = 'until_next_change', until, autonomy = 'on_demand', by = 'human', reason }) {
  if (!MODES.includes(mode)) throw new Error(`invalid mode ${mode}`);
  if (mode === 'working' && ws.authorization?.working !== true) throw new Error('Working Mode requiere autorización corporativa');
  const schedule = store.getOverride('schedule') || ws.schedule || DEFAULT_SCHEDULE;
  let end = null;
  if (duration === 'until_next_change') end = nextScheduleChange(schedule)?.at || null;
  else if (duration === 'until_time') { if (!until) throw new Error('until required'); end = new Date(until).toISOString(); }
  const before = resolveMode({ ws, store });
  store.setFlag('mode.manual', { mode, autonomy, until: end, by, at: new Date().toISOString(), reason: reason || null });
  const after = resolveMode({ ws, store });
  store.emit('system.mode_changed', { payload: { from: before.mode, to: after.mode, source: 'manual', until: end, by, reason: reason || null } });
  return after;
}

export function clearManualMode({ ws, store, by = 'human' }) {
  const before = resolveMode({ ws, store });
  store.setFlag('mode.manual', null);
  const after = resolveMode({ ws, store });
  store.emit('system.mode_changed', { payload: { from: before.mode, to: after.mode, source: 'schedule', by } });
  return after;
}
