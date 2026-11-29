// Minimal 5-field cron matcher (minute hour day-of-month month day-of-week) plus "<n>m|h|d" intervals.
function field(spec, min, max) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS ? parseInt(stepS, 10) : 1;
    let [a, b] = range === '*' ? [min, max] : range.split('-').map((x) => parseInt(x, 10));
    if (b === undefined) b = stepS ? max : a;
    for (let i = a; i <= b; i += step) out.add(i);
  }
  return out;
}

export function parseCron(expr) {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) throw new Error(`invalid cron "${expr}"`);
  return { m: field(f[0], 0, 59), h: field(f[1], 0, 23), dom: field(f[2], 1, 31), mon: field(f[3], 1, 12), dow: field(f[4].replace(/7/g, '0'), 0, 6), domAny: f[2] === '*', dowAny: f[4] === '*' };
}

export function cronMatches(c, d) {
  const domOk = c.dom.has(d.getDate()), dowOk = c.dow.has(d.getDay());
  const dayOk = c.domAny || c.dowAny ? domOk && dowOk : domOk || dowOk;
  return c.m.has(d.getMinutes()) && c.h.has(d.getHours()) && c.mon.has(d.getMonth() + 1) && dayOk;
}

export function parseInterval(s) {
  const m = /^(\d+)\s*(m|h|d)$/.exec(String(s).trim());
  if (!m) return null;
  return parseInt(m[1], 10) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
}

/** Is a schedule due between lastRun (exclusive) and now (inclusive)? Never-run cron schedules are not due (baseline). */
export function isDue(schedule, lastRunIso, nowD = new Date()) {
  const iv = parseInterval(schedule);
  if (iv) return !lastRunIso || nowD - Date.parse(lastRunIso) >= iv;
  if (!lastRunIso) return false;
  const c = parseCron(schedule);
  const start = new Date(Math.max(Date.parse(lastRunIso), nowD - 7 * 86_400_000));
  start.setSeconds(0, 0);
  for (let t = start.getTime() + 60_000; t <= nowD.getTime(); t += 60_000) {
    if (cronMatches(c, new Date(t))) return true;
  }
  return false;
}
