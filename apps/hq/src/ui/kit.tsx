// Pixel UI Kit components (no third-party UI library).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { Icon, type IconName } from './icons';

export const STATE_LABEL: Record<string, string> = {
  idle: 'Idle', working: 'Working', thinking: 'Thinking', collaborating: 'Collaborating', waiting: 'Waiting',
  needs_approval: 'Needs Approval', completed: 'Completed', error: 'Error',
};
export function StatePill({ state }: { state: string }) {
  return <span className={`chip st st-${state}`}>{STATE_LABEL[state] || state}</span>;
}

export function Window({ title, icon, onClose, children, actions, style, className = '' }:
  { title: ReactNode; icon?: IconName; onClose?: () => void; children: ReactNode; actions?: ReactNode; style?: CSSProperties; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <section ref={ref} className={`window px-frame thick px-texture ${className}`} style={style} role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
      <header className="titlebar">
        <div className="h2">{icon && <Icon name={icon} size={22} color="var(--lamp)" />}{title}</div>
        {actions}
        {onClose && <button className="btn icon sm ghost" onClick={onClose} aria-label="Cerrar" data-tip="Cerrar (Esc)"><Icon name="close" size={14} /></button>}
      </header>
      <div className="body">{children}</div>
    </section>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode; icon?: IconName; badge?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} className="tab" onClick={() => onChange(t.id)}>
          {t.icon && <Icon name={t.icon} size={14} />}{t.label}{t.badge ? <span className="badge">{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="toggle" style={disabled ? { opacity: 0.5 } : undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />{label && <span className="small">{label}</span>}
    </label>
  );
}

export function Meter({ value, max, label }: { value: number; max: number | null | undefined; label?: ReactNode }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="col" style={{ gap: 3 }}>
      {label && <div className="row small dim" style={{ justifyContent: 'space-between' }}>{label}</div>}
      <div className={`meter ${pct >= 90 ? 'hot' : pct >= 70 ? 'warm' : ''}`} role="meter" aria-valuenow={value} aria-valuemax={max ?? undefined}>
        <i style={{ width: `calc(${pct}% - 4px)` }} />
      </div>
    </div>
  );
}

export function Empty({ children, icon = 'bubbleFish' }: { children: ReactNode; icon?: IconName }) {
  return <div className="empty col" style={{ alignItems: 'center' }}><Icon name={icon} size={36} color="var(--steel)" accent="var(--navy)" /><div>{children}</div></div>;
}

// ---------- Toasts
type Toast = { id: number; text: ReactNode; icon?: IconName; tone?: 'info' | 'ok' | 'warn' | 'danger' };
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { ...t, id }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
  }, []);
  const tone = { info: 'var(--aqua)', ok: 'var(--teal)', warn: 'var(--amber)', danger: 'var(--coral)' };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="toast px-frame">
            <Icon name={t.icon || 'bubbleFish'} size={20} color={tone[t.tone || 'info']} />
            <div className="small">{t.text}</div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Confirm dialog
export function Confirm({ title, children, confirmLabel = 'Confirmar', tone = 'primary', onConfirm, onCancel }:
  { title: string; children: ReactNode; confirmLabel?: string; tone?: 'primary' | 'danger'; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(5,8,25,.55)', zIndex: 80 }} onClick={onCancel}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 'min(460px, 92vw)' }}>
        <Window title={title} icon="alert" onClose={onCancel}>
          <div className="col">{children}</div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="btn ghost" onClick={onCancel}>Cancelar</button>
            <button className={`btn ${tone}`} onClick={onConfirm} autoFocus>{confirmLabel}</button>
          </div>
        </Window>
      </div>
    </div>
  );
}

export const usd = (n?: number | null) => `USD ${(n || 0).toFixed(2)}`;
export const ago = (iso?: string | null) => {
  if (!iso) return '—';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 60 ? `hace ${s | 0}s` : s < 3600 ? `hace ${(s / 60) | 0}m` : s < 86400 ? `hace ${(s / 3600) | 0}h` : `hace ${(s / 86400) | 0}d`;
};
export const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
