// Bell + Windows notifications. The engine decides what is worth telling Giggi (`notification` events, /api/notifications);
// here we show them as native notifications (Chrome → Windows) and keep a list with unread count. Clicking opens the ticket.
import { useEffect, useRef, useState } from 'react';
import { get, post, type EngineEvent } from '../api/client';

export interface Notif { id: string; at: string; read: boolean; kind: string; title: string; body?: string; ref?: string | null; decisionId?: string }

const ICON = { work: '✅', approval: '🟡', error: '⚠️', chat: '💬', daily: '📝', reminder: '⏰', pomodoro: '🍅' } as Record<string, string>;
const canNotify = () => typeof Notification !== 'undefined';
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
};

export function NotificationBell({ events, onOpen }: { events: EngineEvent[]; onOpen: (n: Notif) => void }) {
  const [items, setItems] = useState<Notif[]>([]);
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(() => (canNotify() ? Notification.permission : 'denied'));
  const seen = useRef<Set<string>>(new Set());
  const load = () => get<{ items: Notif[] }>('/api/notifications', 'real').then((r) => { setItems(r.items); r.items.forEach((n) => seen.current.add(n.id)); }).catch(() => {});
  useEffect(() => { load(); }, []);

  const go = (n: Notif) => {
    setOpen(false);
    if (!n.read) post('/api/notifications/read', { id: n.id }).then(load).catch(() => {});
    onOpen(n);
  };

  // New notification from the engine → list + native notification (Windows) + attention in the tab title.
  useEffect(() => {
    const fresh = events.slice(0, 30).filter((e) => e.type === 'notification' && e.instance === 'real' && e.payload?.id && !seen.current.has(e.payload.id)).map((e) => e.payload as Notif).reverse();
    for (const n of fresh) {
      seen.current.add(n.id);
      setItems((x) => [n, ...x.filter((y) => y.id !== n.id)].slice(0, 100));
      if (canNotify() && Notification.permission === 'granted') {
        try {
          const w = new Notification(n.title, { body: n.body || '', tag: n.id, requireInteraction: n.kind === 'approval' || n.kind === 'error' });
          w.onclick = () => { window.focus(); w.close(); go(n); };
        } catch { /* some windows refuse; the bell still has it */ }
      }
    }
  }, [events]);

  const unread = items.filter((n) => !n.read).length;
  useEffect(() => { const base = 'Whalemate Agent HQ'; document.title = unread ? `(${unread}) ${base}` : base; }, [unread]);
  useEffect(() => { // ask once: Windows notifications are the point of this feature
    if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(setPerm).catch(() => {});
  }, []);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);

  useEffect(() => { // tell the engine (again every minute, it may have restarted) so it toasts itself when this window can't
    const tell = () => post('/api/notifications/permission', { granted: perm === 'granted' }).catch(() => {});
    tell(); const iv = window.setInterval(tell, 60_000); return () => window.clearInterval(iv);
  }, [perm]);
  const enable = () => Notification.requestPermission().then(setPerm).catch(() => {});
  const readAll = () => post('/api/notifications/read', {}).then(load).catch(() => {});

  return (
    <div className="bell-wrap">
      <button className="btn ghost sm bell" onClick={() => setOpen((v) => !v)} aria-label={`Avisos${unread ? `: ${unread} sin leer` : ''}`} aria-expanded={open} data-tip="Avisos">
        🔔{unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel px-frame" role="dialog" aria-label="Avisos">
          <div className="row" style={{ marginBottom: 6 }}><b className="grow">Avisos</b>{unread > 0 && <button className="btn sm" onClick={readAll}>Marcar todo leído</button>}</div>
          {perm !== 'granted' && canNotify() && (
            <div className="small bell-perm">{perm === 'denied'
              ? 'Los avisos de Windows están bloqueados para esta ventana: habilitalos desde el candado de la barra de Chrome.'
              : <>Activá los avisos de Windows para enterarte aunque no estés mirando. <button className="btn sm primary" onClick={enable}>Activar</button></>}</div>
          )}
          {!items.length ? <div className="small mute">Nada por ahora. Te aviso cuando un agente termine, te pida aprobar algo o se frene.</div> : (
            <div className="bell-list">
              {items.slice(0, 40).map((n) => (
                <button key={n.id} className={`bell-item${n.read ? '' : ' unread'}`} onClick={() => go(n)}>
                  <span aria-hidden>{ICON[n.kind] || '•'}</span>
                  <span className="grow" style={{ textAlign: 'left' }}><b>{n.title}</b>{n.body && <span className="small mute"> · {n.body}</span>}</span>
                  <span className="small mute">{ago(n.at)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
