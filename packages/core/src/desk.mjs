// Giggi's desk: free notes, reminders and the pomodoro. Everything lives in the app's store (kv flags) so it survives
// restarts and the engine can notify when a reminder is due or a pomodoro ends, even with the app window closed.
import { pushNotification } from './notify.mjs';

const NOTES = 'desk.notes', REMINDERS = 'desk.reminders', POMO = 'desk.pomodoro';
const id = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();

export function deskState(store) {
  return { notes: store.getFlag(NOTES) || [], reminders: store.getFlag(REMINDERS) || [], pomodoro: store.getFlag(POMO) || null };
}

// ---------- notes
export function saveNote(store, { id: nid, text, pinned }) {
  const notes = store.getFlag(NOTES) || [];
  const t = String(text ?? '');
  if (t.length > 20000) throw new Error('la nota es demasiado larga');
  const i = nid ? notes.findIndex((n) => n.id === nid) : -1;
  const note = i >= 0 ? { ...notes[i], text: t, ...(pinned != null ? { pinned: !!pinned } : {}), updatedAt: now() } : { id: id('note'), text: t, pinned: !!pinned, createdAt: now(), updatedAt: now() };
  if (i >= 0) notes[i] = note; else notes.unshift(note);
  store.setFlag(NOTES, notes.slice(0, 300));
  return note;
}
export function deleteNote(store, nid) {
  store.setFlag(NOTES, (store.getFlag(NOTES) || []).filter((n) => n.id !== nid));
  return { deleted: true };
}

// ---------- reminders
export function addReminder(store, { text, at }) {
  const t = String(text || '').trim();
  if (!t) throw new Error('falta el recordatorio');
  const when = Date.parse(at);
  if (!Number.isFinite(when)) throw new Error('fecha u hora inválida');
  const r = { id: id('rem'), text: t.slice(0, 500), at: new Date(when).toISOString(), done: false, fired: false, createdAt: now() };
  store.setFlag(REMINDERS, [...(store.getFlag(REMINDERS) || []), r].sort((a, b) => a.at.localeCompare(b.at)).slice(-300));
  return r;
}
export function updateReminder(store, rid, fields) {
  const all = (store.getFlag(REMINDERS) || []).map((r) => (r.id === rid ? { ...r, ...fields } : r));
  store.setFlag(REMINDERS, all);
  return all.find((r) => r.id === rid) || null;
}
export function deleteReminder(store, rid) {
  store.setFlag(REMINDERS, (store.getFlag(REMINDERS) || []).filter((r) => r.id !== rid));
  return { deleted: true };
}

// ---------- pomodoro (the timer runs in the app; the engine only keeps it and announces the end)
export function setPomodoro(store, p) {
  if (!p || !p.endsAt) { store.setFlag(POMO, null); return null; }
  const v = { phase: p.phase === 'break' ? 'break' : 'focus', endsAt: new Date(Date.parse(p.endsAt)).toISOString(), minutes: Number(p.minutes) || 25, round: Number(p.round) || 1, notified: false };
  store.setFlag(POMO, v);
  return v;
}

/** Called every few seconds by the server: fires due reminders and the pomodoro end as notifications. */
export function deskTick(store) {
  const t = Date.now();
  const rems = store.getFlag(REMINDERS) || [];
  let changed = false;
  for (const r of rems) {
    if (r.done || r.fired || Date.parse(r.at) > t) continue;
    r.fired = true; changed = true;
    pushNotification(store, { kind: 'reminder', title: 'Recordatorio', body: r.text, reminderId: r.id });
  }
  if (changed) store.setFlag(REMINDERS, rems);
  const p = store.getFlag(POMO);
  if (p && !p.notified && Date.parse(p.endsAt) <= t) {
    store.setFlag(POMO, { ...p, notified: true });
    pushNotification(store, p.phase === 'focus'
      ? { kind: 'pomodoro', title: 'Terminó el pomodoro 🍅', body: `Llevás ${p.round} ${p.round === 1 ? 'vuelta' : 'vueltas'}. Tomate un descanso.` }
      : { kind: 'pomodoro', title: 'Terminó el descanso', body: 'Cuando quieras, arrancá el próximo pomodoro.' });
  }
}
