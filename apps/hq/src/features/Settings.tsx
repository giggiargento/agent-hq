import { useEffect, useState } from 'react';
import { post, type Snapshot } from '../api/client';
import { Icon } from '../ui/icons';
import { Window, Tabs, Toggle, ago, hhmm } from '../ui/kit';
import type { Act } from './common';

type Tab = 'modes' | 'sandbox' | 'models' | 'budgets' | 'sensors' | 'office';
const DAYS: [string, string][] = [['mon', 'Lunes'], ['tue', 'Martes'], ['wed', 'Miércoles'], ['thu', 'Jueves'], ['fri', 'Viernes'], ['sat', 'Sábado'], ['sun', 'Domingo']];
const ZONES = ['America/Argentina/Buenos_Aires', 'America/Montevideo', 'America/Santiago', 'America/Bogota', 'America/Mexico_City', 'America/New_York', 'Europe/Madrid', 'UTC'];
const MODELS = ['haiku', 'sonnet', 'opus'];

export function SettingsWindow({ snap, onClose, act, onSpriteLab }: { snap: Snapshot; onClose: () => void; act: Act; onSpriteLab: (on: boolean) => void }) {
  const [tab, setTab] = useState<Tab>('modes');
  return (
    <Window title="Ajustes" icon="gear" onClose={onClose} style={{ flex: 1 }}>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'modes', label: 'Modos y horarios', icon: 'clock' }, { id: 'sandbox', label: 'Sandbox', icon: 'flask' }, { id: 'models', label: 'Modelos', icon: 'chip' },
        { id: 'budgets', label: 'Presupuestos', icon: 'coin' }, { id: 'sensors', label: 'Sensores', icon: 'pulse' }, { id: 'office', label: 'Oficina', icon: 'whale' },
      ]} />
      <div className="sep" />
      {tab === 'modes' && <Schedule snap={snap} act={act} />}
      {tab === 'sandbox' && <SandboxTab snap={snap} act={act} />}
      {tab === 'models' && <Models snap={snap} act={act} />}
      {tab === 'budgets' && <Budgets snap={snap} act={act} />}
      {tab === 'sensors' && <Sensors snap={snap} act={act} />}
      {tab === 'office' && <OfficeTab onSpriteLab={onSpriteLab} />}
    </Window>
  );
}

function Schedule({ snap, act }: { snap: Snapshot; act: Act }) {
  const [s, setS] = useState(snap.mode.schedule);
  useEffect(() => setS(snap.mode.schedule), [JSON.stringify(snap.mode.schedule)]);
  const setDay = (d: string, patch: any) => setS({ ...s, days: { ...s.days, [d]: { ...s.days[d], ...patch } } });
  const m = snap.mode;
  return (
    <div className="col">
      <div className="card">
        <div className="label">Modo efectivo</div>
        <div className="h3">{m.mode}{m.autonomy ? ` · ${m.autonomy === 'auto' ? 'automático' : 'bajo demanda'}` : ''}</div>
        <div className="small dim">{m.source === 'manual' ? `Elegido a mano${m.until ? ` hasta ${hhmm(m.until)}` : ' (indefinido)'}` : 'Según horario'}{m.next ? ` · próximo cambio: ${m.next.mode} ${hhmm(m.next.at)}` : ''}</div>
        {!m.authorized && <div className="banner locked" style={{ marginTop: 8 }}><Icon name="lock" size={14} />Working Mode bloqueado hasta la autorización corporativa: en horario laboral el equipo queda en {snap.mode.requested === 'working' ? 'Rest' : m.mode}.</div>}
      </div>
      <div className="card">
        <div className="row"><span className="label grow">Zona horaria</span>
          <select className="select" value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })} aria-label="Zona horaria">{[...new Set([s.timezone, ...ZONES])].map((z) => <option key={z}>{z}</option>)}</select></div>
        <table className="table"><tbody>
          {DAYS.map(([k, label]) => {
            const d = s.days[k] || { mode: 'rest' };
            return (
              <tr key={k}>
                <td style={{ width: 110 }}>{label}</td>
                <td><select className="select" value={d.mode} onChange={(e) => setDay(k, { mode: e.target.value })} aria-label={`Modo ${label}`}>
                  <option value="working">Working</option><option value="sandbox">Sandbox</option><option value="rest">Rest</option></select></td>
                <td>{d.mode === 'working' && <span className="row" style={{ gap: 0 }}>
                  <input className="input" type="time" value={d.from || '09:00'} onChange={(e) => setDay(k, { from: e.target.value })} aria-label="Desde" />
                  <input className="input" type="time" value={d.to || '18:30'} onChange={(e) => setDay(k, { to: e.target.value })} aria-label="Hasta" /></span>}</td>
                <td>{d.mode === 'working' && <select className="select" value={d.autonomy || 'auto'} onChange={(e) => setDay(k, { autonomy: e.target.value })} aria-label="Autonomía">
                  <option value="auto">Automático</option><option value="on_demand">Bajo demanda</option></select>}</td>
              </tr>
            );
          })}
        </tbody></table>
        <div className="row"><span className="label grow">Fuera de horario</span>
          <select className="select" value={s.outsideHours} onChange={(e) => setS({ ...s, outsideHours: e.target.value as any })}><option value="rest">Rest</option><option value="sandbox">Sandbox</option></select>
          <button className="btn primary" onClick={() => act(() => post('/api/schedule', { schedule: s }), 'Horario guardado')}><Icon name="check" size={14} />Guardar horario</button></div>
        <p className="small mute">“Bajo demanda”: dentro del horario, sin sensores ni ejecución automática; solo corre lo que pidas desde la app.</p>
      </div>
    </div>
  );
}

function SandboxTab({ snap, act }: { snap: Snapshot; act: Act }) {
  const [speed, setSpeed] = useState(4);
  const inSandbox = snap.mode.mode === 'sandbox';
  return (
    <div className="col">
      <div className="card">
        <div className="h3"><Icon name="replay" size={16} color="var(--orchid)" /> Replay (sin tokens)</div>
        <p className="small dim">Reproduce la actividad grabada del equipo para ver a las ballenitas trabajar. Se muestra siempre como “Reproducción — no es actividad real”.</p>
        <div className="row">
          <label className="small">Velocidad <select className="select" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{[1, 2, 4, 8, 16].map((v) => <option key={v} value={v}>×{v}</option>)}</select></label>
          {snap.replay ? <button className="btn danger" onClick={() => act(() => post('/api/replay/stop'))}><Icon name="pause" size={14} />Detener</button>
            : <button className="btn violet" onClick={() => act(() => post('/api/replay', { speed }), 'Reproduciendo')}><Icon name="play" size={14} />Reproducir</button>}
        </div>
      </div>
      <div className="card">
        <div className="h3"><Icon name="flask" size={16} color="var(--mint)" /> Corridas reales de prueba</div>
        <p className="small dim">Solo a pedido (chat o “Encolar” en el panel de un agente) y solo en Sandbox Mode. Usan el presupuesto de pruebas y no tienen acceso a Linear, Calendar, Granola, Figma ni repos: solo a datos [PRUEBA].</p>
        <div className="row">
          <button className="btn" disabled={!inSandbox || snap.instance !== 'sandbox'} onClick={() => act(() => post('/api/queue/run', { instance: 'sandbox' }), 'Ejecutando cola de prueba')}><Icon name="play" size={14} />Ejecutar cola de prueba</button>
          <button className="btn ghost" onClick={() => act(() => post('/api/sandbox/reseed'), 'Datos de prueba regenerados')}><Icon name="replay" size={14} />Regenerar datos de prueba</button>
        </div>
      </div>
    </div>
  );
}

function Models({ snap, act }: { snap: Snapshot; act: Act }) {
  const [key, setKey] = useState('');
  const [val, setVal] = useState('haiku');
  const ov = Object.entries(snap.overrides).filter(([k]) => k.startsWith('model.'));
  return (
    <div className="col">
      <div className="card"><div className="label">Por agente</div>
        {snap.agents.map((a) => (
          <div key={a.id} className="row small"><span className="grow">{a.name}</span>
            {MODELS.map((m) => <button key={m} className={`btn sm ${a.model === m ? 'on' : 'ghost'}`} onClick={() => act(() => post('/api/config', { key: `model.agent.${a.id}`, value: m, instance: snap.instance }), `${a.name}: ${m}`)}>{m}</button>)}</div>
        ))}
      </div>
      <div className="card"><div className="label">Por tipo de tarea</div>
        {Object.entries(snap.models.byIntent).map(([k, v]) => <div key={k} className="small">{k} → <b>{v}</b> <span className="mute">(workspace)</span></div>)}
        {ov.filter(([k]) => k.startsWith('model.intent.')).map(([k, v]) => <div key={k} className="row small">{k.slice(13)} → <b>{String(v)}</b><button className="btn sm ghost" onClick={() => act(() => post('/api/config', { key: k, value: null, instance: snap.instance }))}>quitar</button></div>)}
        <div className="row"><input className="input grow" value={key} onChange={(e) => setKey(e.target.value)} placeholder="agente.intent o intent" />
          <select className="select" value={val} onChange={(e) => setVal(e.target.value)}>{MODELS.map((m) => <option key={m}>{m}</option>)}</select>
          <button className="btn" disabled={!key} onClick={() => act(() => post('/api/config', { key: `model.intent.${key}`, value: val, instance: snap.instance }), 'Guardado')}>Guardar</button></div>
        <p className="small mute">Prohibidos sin autorización: {snap.models.forbidden.join(', ')}. Escalado: {(snap.models.escalation.allowed || []).join(', ') || '—'} (máx. {snap.models.escalation.maxPerDay ?? 0}/día).</p>
      </div>
    </div>
  );
}

function Budgets({ snap, act }: { snap: Snapshot; act: Act }) {
  const set = (key: string, v: string) => act(() => post('/api/config', { key, value: v === '' ? null : Number(v), instance: snap.instance }), 'Guardado');
  return (
    <div className="col">
      <div className="card"><div className="label">Workspace ({snap.instance === 'sandbox' ? 'pruebas' : 'trabajo'}) · por día</div>
        <div className="row">
          <label className="field small">Corridas<input className="input" type="number" min={0} defaultValue={snap.budget.runs ?? ''} onBlur={(e) => set('budget.workspace.runs', e.target.value)} style={{ width: 100 }} /></label>
          <label className="field small">Costo est. USD<input className="input" type="number" min={0} step={0.5} defaultValue={snap.budget.costUsd ?? ''} onBlur={(e) => set('budget.workspace.costUsd', e.target.value)} style={{ width: 100 }} /></label>
          <label className="field small">Simultáneas<input className="input" type="number" min={1} max={8} defaultValue={snap.workspace.maxParallelRuns} onBlur={(e) => act(() => post('/api/config', { key: 'runtime.maxParallelRuns', value: Number(e.target.value), instance: snap.instance }), 'Guardado')} style={{ width: 80 }} /></label>
        </div>
      </div>
      <div className="card"><div className="label">Por agente · por día</div>
        {snap.agents.map((a) => (
          <div key={a.id} className="row small"><span className="grow">{a.name}</span>
            <input className="input" type="number" min={0} defaultValue={a.budget.runs ?? ''} onBlur={(e) => set(`budget.agent.${a.id}.runs`, e.target.value)} style={{ width: 70 }} aria-label="Corridas" /> corridas
            <input className="input" type="number" min={0} step={0.5} defaultValue={a.budget.costUsd ?? ''} onBlur={(e) => set(`budget.agent.${a.id}.costUsd`, e.target.value)} style={{ width: 80 }} aria-label="USD" /> USD</div>
        ))}
      </div>
    </div>
  );
}

function Sensors({ snap, act }: { snap: Snapshot; act: Act }) {
  const working = snap.mode.mode === 'working';
  return (
    <div className="col">
      {!working && <div className="banner rest"><Icon name="lock" size={14} />Los sensores solo corren en Working Mode. Hoy están pausados.</div>}
      {snap.instance === 'sandbox' ? <p className="small dim">El sandbox no tiene sensores: no observa sistemas de Whalemate.</p> : snap.sensors.map((s) => (
        <div key={s.id} className="card row small">
          <Toggle checked={s.enabled} onChange={(v) => act(() => post('/api/config', { key: `sensor.${s.id}.enabled`, value: v ? null : false }), v ? 'Sensor activado' : 'Sensor pausado')} />
          <div className="grow"><b>{s.id}</b><div className="mute">{s.type || s.kind} · {s.schedule} · última {ago(s.lastRunAt)}{s.lastError ? ` · ⚠ ${s.lastError.slice(0, 60)}` : ''}</div></div>
          <button className="btn sm" disabled={!working} onClick={() => act(() => post(`/api/sensors/${s.id}/run`), 'Sensor en curso')}><Icon name="play" size={12} />Correr</button>
        </div>
      ))}
    </div>
  );
}

function OfficeTab({ onSpriteLab }: { onSpriteLab: (on: boolean) => void }) {
  const [lab, setLab] = useState(false);
  return (
    <div className="col">
      <div className="card">
        <div className="h3">Sprite Lab</div>
        <p className="small dim">Compará la misma ballenita a 32, 48 y 64 px junto a una sección de oficina, para validar el nivel de detalle antes de producir los assets definitivos.</p>
        <Toggle checked={lab} onChange={(v) => { setLab(v); onSpriteLab(v); }} label="Mostrar Sprite Lab" />
      </div>
      <div className="card small dim">
        Los assets actuales son <b>provisionales</b> (generados por código con la paleta oficial). La especificación para producir los definitivos está en <span className="mono">docs/PIXEL-ART-SPEC.md</span>.
        <div style={{ marginTop: 6 }}><a href="/legacy" target="_blank" rel="noreferrer">Abrir el dashboard de la Fase 1 (legacy)</a></div>
      </div>
    </div>
  );
}
