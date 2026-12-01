// Giggi's little desk, opened from objects in the office: the cat picture (notes), the cat clock (pomodoro + reminders)
// and the windows (ambient sounds). Notes and reminders live in the engine (/api/desk); the engine notifies reminders and
// the end of a pomodoro even with the app closed. The pomodoro timer and the sounds keep running across tabs.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { get, post } from '../api/client';
import { Md } from '../ui/Md';
import { AMBIENTS, ambientNow, chime, playAmbient, setVolume, type Ambient } from './ambient';

interface Note { id: string; text: string; pinned?: boolean; updatedAt: string }
interface Reminder { id: string; text: string; at: string; done: boolean; fired: boolean }
interface DeskState { notes: Note[]; reminders: Reminder[] }

// ---------- pomodoro store (module level: survives tab switches; mirrored in localStorage and the engine)
interface Pomo { phase: 'focus' | 'break'; endsAt: number; minutes: number; focus?: number; round: number; paused?: number | null }
const POMO_KEY = 'hq.pomodoro';
let pomo: Pomo | null = (() => { try { return JSON.parse(localStorage.getItem(POMO_KEY) || 'null'); } catch { return null; } })();
const subs = new Set<() => void>();
const emit = () => { try { localStorage.setItem(POMO_KEY, JSON.stringify(pomo)); } catch { /* */ } subs.forEach((f) => f()); };
const setPomo = (p: Pomo | null) => {
  pomo = p; emit();
  post('/api/desk/pomodoro', p && !p.paused ? { phase: p.phase, endsAt: new Date(p.endsAt).toISOString(), minutes: p.minutes, round: p.round } : {}).catch(() => {});
};
export const usePomodoro = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pomo);
// One ticker for the whole app: chime when a phase ends.
let tick = 0;
window.setInterval(() => {
  tick++; subs.forEach((f) => f());
  if (pomo && !pomo.paused && Date.now() >= pomo.endsAt) {
    chime();
    const next: Pomo = pomo.phase === 'focus'
      ? { phase: 'break', minutes: pomo.round % 4 === 0 ? 15 : 5, focus: pomo.focus ?? pomo.minutes, endsAt: 0, round: pomo.round, paused: Date.now() }
      : { phase: 'focus', minutes: pomo.focus ?? 25, focus: pomo.focus ?? 25, endsAt: 0, round: pomo.round + 1, paused: Date.now() };
    next.endsAt = Date.now() + next.minutes * 60_000;
    pomo = next; emit(); // waits paused: Giggi starts the break / next round herself
  }
}, 1000);
const left = (p: Pomo) => Math.max(0, (p.paused ? p.endsAt - p.paused : p.endsAt - Date.now()) / 1000);
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Tiny timer for the top bar while a pomodoro runs; click opens the clock. */
export function PomodoroChip({ onOpen }: { onOpen: () => void }) {
  const p = usePomodoro();
  void tick;
  if (!p) return null;
  return <button className="btn ghost sm" onClick={onOpen} data-tip={p.phase === 'focus' ? 'Pomodoro' : 'Descanso'}>{p.phase === 'focus' ? '🍅' : '☕'} {mmss(left(p))}{p.paused ? ' ⏸' : ''}</button>;
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="drawer-bg doc-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer px-frame thick" role="dialog" aria-label={title} style={{ width: wide ? 'min(760px, 100%)' : 'min(520px, 100%)' }}>
        <div className="row" style={{ marginBottom: 8 }}><b className="grow">{title}</b><button className="btn ghost icon sm" onClick={onClose} aria-label="Cerrar">×</button></div>
        {children}
      </aside>
    </div>,
    document.body,
  );
}

const useDesk = () => {
  const [d, setD] = useState<DeskState | null>(null);
  const load = () => get<DeskState>('/api/desk', 'real').then(setD).catch(() => setD({ notes: [], reminders: [] }));
  useEffect(() => { load(); }, []);
  return { d, load };
};

// ---------- notes
function NoteItem({ n, onSaved }: { n: Note; onSaved: () => void }) {
  const [edit, setEdit] = useState(!n.text);
  const [text, setText] = useState(n.text);
  const t = useRef<number | undefined>(undefined);
  const save = (v: string) => { window.clearTimeout(t.current); t.current = window.setTimeout(() => post('/api/desk/note', { id: n.id, text: v }).then(onSaved).catch(() => {}), 600); };
  const del = () => { if (window.confirm('¿Borrar esta nota?')) post('/api/desk/note/delete', { id: n.id }).then(onSaved); };
  return (
    <div className="card note">
      {edit
        ? <textarea className="input" autoFocus rows={Math.min(14, Math.max(3, text.split('\n').length + 1))} value={text} onChange={(e) => { setText(e.target.value); save(e.target.value); }} onBlur={() => text.trim() && setEdit(false)} style={{ width: '100%', resize: 'vertical' }} placeholder="Escribí lo que quieras (podés usar listas con - y tickets como DEV-1234)" aria-label="Nota" />
        : <div onClick={() => setEdit(true)} style={{ cursor: 'text' }}><Md text={text} /></div>}
      <div className="row small" style={{ marginTop: 4 }}>
        <span className="mute grow">{new Date(n.updatedAt).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(text)}>Copiar</button>
        <button className="btn ghost sm" onClick={del}>Borrar</button>
      </div>
    </div>
  );
}

export function NotesPopup({ onClose }: { onClose: () => void }) {
  const { d, load } = useDesk();
  const add = () => post('/api/desk/note', { text: '' }).then(load);
  return (
    <Modal title="📝 Notas" onClose={onClose} wide>
      <div className="row" style={{ marginBottom: 8 }}><span className="small mute grow">Se guardan solas mientras escribís.</span><button className="btn primary sm" onClick={add}>+ Nota nueva</button></div>
      {!d ? <div className="small mute">Cargando…</div> : !d.notes.length ? <div className="small mute">Todavía no hay notas.</div>
        : <div className="notes-grid">{d.notes.map((n) => <NoteItem key={n.id} n={n} onSaved={load} />)}</div>}
    </Modal>
  );
}

// ---------- pomodoro + reminders (the cat clock)
const inMin = (m: number) => new Date(Date.now() + m * 60_000);
const tomorrow9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; };
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function Reminders() {
  const { d, load } = useDesk();
  const [text, setText] = useState('');
  const [at, setAt] = useState(() => localInput(inMin(60)));
  const [err, setErr] = useState('');
  const add = (when?: Date) => { setErr(''); post('/api/desk/reminder', { text, at: (when || new Date(at)).toISOString() }).then(() => { setText(''); load(); }).catch((e) => setErr(e.message)); };
  const upcoming = (d?.reminders || []).filter((r) => !r.done).sort((a, b) => a.at.localeCompare(b.at));
  return (
    <div>
      <div className="label" style={{ marginTop: 14 }}>⏰ Recordatorios</div>
      <input className="input" style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej.: pasarle el mensaje a Cele" aria-label="Recordatorio" />
      <div className="row" style={{ marginTop: 6, gap: 6, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={!text.trim()} onClick={() => add(inMin(15))}>En 15 min</button>
        <button className="btn sm" disabled={!text.trim()} onClick={() => add(inMin(60))}>En 1 h</button>
        <button className="btn sm" disabled={!text.trim()} onClick={() => add(tomorrow9())}>Mañana 9:00</button>
        <input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Fecha y hora" />
        <button className="btn primary sm" disabled={!text.trim()} onClick={() => add()}>Agregar</button>
      </div>
      {err && <div className="small" style={{ color: 'var(--coral)' }}>{err}</div>}
      <div style={{ marginTop: 8 }}>
        {upcoming.map((r) => (
          <div key={r.id} className="row small rem">
            <input type="checkbox" checked={false} onChange={() => post('/api/desk/reminder/update', { id: r.id, done: true }).then(load)} aria-label="Hecho" />
            <span className="grow">{r.text}</span>
            <span className={r.fired ? 'chip' : 'mute'}>{r.fired ? 'ya sonó' : new Date(r.at).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            <button className="btn ghost sm" onClick={() => post('/api/desk/reminder/delete', { id: r.id }).then(load)} aria-label="Borrar">×</button>
          </div>
        ))}
        {d && !upcoming.length && <div className="small mute">Nada pendiente. Te aviso por Windows a la hora, aunque la app esté cerrada.</div>}
      </div>
    </div>
  );
}

export function PomodoroPopup({ onClose }: { onClose: () => void }) {
  const p = usePomodoro();
  const [minutes, setMinutes] = useState(25);
  void tick;
  const start = (m = minutes) => setPomo({ phase: 'focus', minutes: m, focus: m, round: 1, endsAt: Date.now() + m * 60_000, paused: null });
  const pause = () => p && setPomo({ ...p, paused: Date.now() });
  const resume = () => p && setPomo({ ...p, endsAt: p.endsAt + (Date.now() - (p.paused || Date.now())), paused: null });
  const stop = () => setPomo(null);
  const total = p ? p.minutes * 60 : minutes * 60;
  const pct = p ? 1 - left(p) / total : 0;
  return (
    <Modal title="🐱 Pomodoro" onClose={onClose}>
      <div className="pomo">
        <div className="pomo-ring" style={{ ['--p' as any]: pct }}>
          <div className="pomo-time">{p ? mmss(left(p)) : mmss(minutes * 60)}</div>
          <div className="small mute">{p ? (p.phase === 'focus' ? `Foco · vuelta ${p.round}` : 'Descanso') : 'Listo para arrancar'}</div>
        </div>
        <div className="row" style={{ gap: 6, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          {!p && [15, 25, 50].map((m) => <button key={m} className={`btn sm${m === minutes ? ' primary' : ''}`} onClick={() => setMinutes(m)}>{m} min</button>)}
          {!p && <button className="btn ok sm" onClick={() => start()}>Arrancar</button>}
          {p && !p.paused && <button className="btn sm" onClick={pause}>Pausar</button>}
          {p && p.paused && <button className="btn ok sm" onClick={resume}>{left(p) >= p.minutes * 60 - 1 ? (p.phase === 'break' ? 'Arrancar descanso' : 'Arrancar foco') : 'Seguir'}</button>}
          {p && <button className="btn sm" onClick={stop}>Terminar</button>}
        </div>
        <div className="small mute" style={{ textAlign: 'center', marginTop: 6 }}>Cuando termina suena una campanita y te llega un aviso. Los sonidos ambientales están en las ventanas.</div>
      </div>
      <Reminders />
    </Modal>
  );
}

// ---------- ambient sounds (the windows)
export function SoundsPopup({ onClose }: { onClose: () => void }) {
  const [now, setNow] = useState(ambientNow());
  const pick = (k: Ambient) => { playAmbient(k); setNow(ambientNow()); try { localStorage.setItem('hq.ambient', JSON.stringify(ambientNow())); } catch { /* */ } };
  const vol = (v: number) => { setVolume(v); setNow(ambientNow()); try { localStorage.setItem('hq.ambient', JSON.stringify(ambientNow())); } catch { /* */ } };
  return (
    <Modal title="🪟 Sonidos ambientales" onClose={onClose}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {AMBIENTS.map((a) => <button key={a.id} className={`btn sm${now.kind === a.id ? ' primary' : ''}`} onClick={() => pick(a.id)} aria-pressed={now.kind === a.id}>{a.label}</button>)}
      </div>
      <label className="row small" style={{ marginTop: 12, gap: 8 }}>Volumen
        <input type="range" min={0} max={1} step={0.05} value={now.volume} onChange={(e) => vol(Number(e.target.value))} className="grow" aria-label="Volumen" />
      </label>
      <div className="small mute" style={{ marginTop: 8 }}>Siguen sonando aunque cierres esto o cambies de pestaña. Se generan en la app, sin internet.</div>
    </Modal>
  );
}

/** Restores the volume Giggi left (sound itself starts only on her click: browsers block autoplay). */
try { const s = JSON.parse(localStorage.getItem('hq.ambient') || 'null'); if (s?.volume != null) setVolume(s.volume); } catch { /* */ }
