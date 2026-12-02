// Giggi's little desk, opened from objects in the office: the cat picture (notes), the cat clock (pomodoro + reminders,
// see Pomodoro.tsx)
// and the windows (ambient sounds). Notes and reminders live in the engine (/api/desk); the engine notifies reminders and
// the end of a pomodoro even with the app closed. The pomodoro timer and the sounds keep running across tabs.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { get, post } from '../api/client';
import { Md } from '../ui/Md';

interface Note { id: string; text: string; pinned?: boolean; updatedAt: string }
interface Reminder { id: string; text: string; at: string; done: boolean; fired: boolean }
interface DeskState { notes: Note[]; reminders: Reminder[] }

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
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

export function Reminders() {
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
