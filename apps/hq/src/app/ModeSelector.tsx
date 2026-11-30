import { useState } from 'react';
import { post, type ModeInfo, type Mode } from '../api/client';
import { Icon, type IconName } from '../ui/icons';
import { hhmm } from '../ui/kit';

const MODES: { id: Mode; label: string; icon: IconName; tip: string }[] = [
  { id: 'working', label: 'Working', icon: 'sun', tip: 'Sensores y ejecución real según permisos y presupuesto' },
  { id: 'sandbox', label: 'Sandbox', icon: 'flask', tip: 'Pruebas aisladas con datos [PRUEBA]; Replay sin tokens' },
  { id: 'rest', label: 'Rest', icon: 'moon', tip: 'Todo en pausa; consulta sin ejecuciones' },
];

export function ModeSelector({ mode, act, up }: { up?: boolean; mode: ModeInfo; act: (fn: () => Promise<any>, ok?: string) => void }) {
  const [pending, setPending] = useState<Mode | null>(null);
  const [until, setUntil] = useState('18:30');
  const source = mode.source === 'manual' ? (mode.until ? `manual hasta ${hhmm(mode.until)}` : 'manual') : 'por horario';

  function choose(m: Mode, duration: string) {
    const body: any = { mode: m, duration };
    if (duration === 'until_time') { const d = new Date(); const [h, mi] = until.split(':').map(Number); d.setHours(h, mi, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); body.until = d.toISOString(); }
    setPending(null);
    act(() => post('/api/mode', body), `Modo ${m}`);
  }

  return (
    <div className="px-frame thick" style={{ padding: '4px 6px', position: 'relative' }}>
      <div className="row" style={{ gap: 0, flexWrap: 'nowrap' }} role="radiogroup" aria-label="Modo de funcionamiento">
        {MODES.map((m) => {
          const locked = m.id === 'working' && !mode.authorized;
          const active = mode.mode === m.id;
          return (
            <button key={m.id} role="radio" aria-checked={active} disabled={locked}
              className={`btn sm ${active ? 'on' : 'ghost'}`} onClick={() => setPending(pending === m.id ? null : m.id)}
              data-tip={locked ? 'Bloqueado: requiere autorización corporativa' : m.tip}>
              <Icon name={locked ? 'lock' : m.icon} size={16} />{m.label}
            </button>
          );
        })}
      </div>
      <div className="small mute" style={{ textAlign: 'center', marginTop: 2, fontSize: 13 }}>
        {source}{mode.next ? ` · próximo: ${mode.next.mode} ${hhmm(mode.next.at)}` : ''}{mode.blockedReason && mode.requested === 'working' ? ' · horario laboral bloqueado' : ''}
      </div>
      {pending && (
        <div className="px-frame thick" style={{ position: 'absolute', ...(up ? { bottom: '100%', marginBottom: 10 } : { top: '100%', marginTop: 10 }), left: 0, padding: 10, width: 300, zIndex: 30 }}>
          <div className="h3" style={{ marginBottom: 6 }}>Cambiar a {pending}</div>
          <div className="col" style={{ gap: 2 }}>
            <button className="btn sm" onClick={() => choose(pending, 'until_next_change')}><Icon name="clock" size={14} />Hasta el próximo cambio de horario</button>
            <div className="row" style={{ gap: 0 }}>
              <button className="btn sm" onClick={() => choose(pending, 'until_time')}><Icon name="clock" size={14} />Hasta las</button>
              <input className="input" type="time" value={until} onChange={(e) => setUntil(e.target.value)} style={{ width: 110 }} aria-label="Hora" />
            </div>
            <button className="btn sm" onClick={() => choose(pending, 'indefinite')}><Icon name="lock" size={14} />Indefinido</button>
            {mode.source === 'manual' && <button className="btn sm violet" onClick={() => { setPending(null); act(() => post('/api/mode', { mode: 'schedule' }), 'Volviste al horario'); }}><Icon name="replay" size={14} />Volver al horario</button>}
            <p className="small dim" style={{ margin: '6px 4px 0' }}>Las ejecuciones en curso terminan normalmente; las tareas en cola se conservan.</p>
          </div>
        </div>
      )}
    </div>
  );
}
