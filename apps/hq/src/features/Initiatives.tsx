// "Iniciativas" board: ideas the agents propose on their own (components to standardize, platform pieces not yet on the
// design system, customer problems without a ticket…) plus Giggi's own. Each one opens a popup with the agent's case and a
// work thread to "roll" it with an agent (ref initiative:<id>); Giggi moves it along the board or drops it.
import { useEffect, useState } from 'react';
import { get, post, type Snapshot } from '../api/client';
import { Empty } from '../ui/kit';
import { Md } from '../ui/Md';
import { Linkify, type Act } from './common';
import { WorkThread } from './WorkThread';

export interface Initiative { id: string; title: string; status: string; owner?: string; area?: string; why?: string; problem?: string; effort?: string; firstStep?: string; linearIssues?: string }

export const STAGES = [
  ['idea', 'Ideas'], ['proposed', 'Para hacer'], ['discovery', 'Investigando'], ['design', 'Diseñando'], ['delivery', 'Construyendo'], ['done', 'Hecho'],
] as const;
const ALL_STATES = [...STAGES, ['dropped', 'Descartada']] as const;
const AREA: Record<string, string> = { componentes: 'Componentes', 'design-system': 'Design system', prototipo: 'Prototipo', research: 'Research', producto: 'Producto', proceso: 'Proceso' };
const EFFORT: Record<string, string> = { chica: 'Esfuerzo chico', media: 'Esfuerzo medio', grande: 'Esfuerzo grande' };
const ownerName = (o: string | undefined, names: Record<string, string>) => (!o ? 'sin dueño' : o === 'giggi' ? 'Giggi' : names[o] || o);

function InitiativeDrawer({ ini, snap, names, act, onClose, onChanged }: { ini: Initiative; snap: Snapshot; names: Record<string, string>; act: Act; onClose: () => void; onChanged: () => void }) {
  const [entity, setEntity] = useState<{ data: any; body: string } | null>(null);
  const [status, setStatus] = useState(ini.status);
  useEffect(() => { get(`/api/entity?type=initiative&id=${ini.id}`, 'real').then(setEntity).catch(() => {}); }, [ini.id]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const d = { ...ini, ...(entity?.data || {}) } as Initiative;
  const move = (s: string) => { if (s === status) return; const prev = status; setStatus(s);
    act(() => post(`/api/initiatives/${ini.id}/status`, { status: s }).then((r) => { onChanged(); return r; }).catch((e) => { setStatus(prev); throw e; }), s === 'dropped' ? 'Iniciativa descartada' : 'Iniciativa movida'); };
  const ctx = { initiative: { id: d.id, title: d.title, status, area: d.area, problem: d.problem, why: d.why, effort: d.effort, firstStep: d.firstStep, owner: d.owner }, body: (entity?.body || '').slice(0, 6000) };
  return (
    <div className="drawer-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer px-frame thick" role="dialog" aria-label={`Iniciativa ${d.title}`}>
        <div className="row"><span className="chip">{AREA[d.area || ''] || 'Iniciativa'}</span>{d.effort && <span className="chip">{EFFORT[d.effort] || d.effort}</span>}<span className="grow" /><button className="btn ghost icon sm" onClick={onClose} aria-label="Cerrar">×</button></div>
        <div className="h2" style={{ margin: '6px 0 8px' }}><Linkify text={d.title} /></div>
        <div className="dgrid small">
          <span className="mute">Estado</span>
          <span><select className="select" value={status} onChange={(e) => move(e.target.value)} aria-label="Estado de la iniciativa">{ALL_STATES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></span>
          <span className="mute">La propuso</span><span>{ownerName(d.owner, names)}</span>
          {d.linearIssues && <><span className="mute">Tickets</span><span><Linkify text={d.linearIssues} /></span></>}
        </div>
        {(d.problem || d.why || d.firstStep) && (
          <div className="px-inset dbody small" style={{ marginTop: 8 }}>
            {d.problem && <p><b>Qué pasa hoy:</b> <Linkify text={d.problem} /></p>}
            {d.why && <p><b>Por qué conviene:</b> <Linkify text={d.why} /></p>}
            {d.firstStep && <p><b>Primer paso:</b> <Linkify text={d.firstStep} /></p>}
          </div>
        )}
        {entity?.body?.trim() && <><div className="label" style={{ marginTop: 8 }}>Detalle</div><div className="px-inset dbody small"><Md text={entity.body} /></div></>}
        <WorkThread refId={`initiative:${ini.id}`} title={d.title} context={ctx} snap={snap} names={names} act={act} firstText="" startLabel="Charlarla con el agente" defaultAgent={d.owner} />
        <div className="row" style={{ marginTop: 10 }}>
          <span className="small mute grow">¿No va?</span>
          {status !== 'dropped' && <button className="btn sm" onClick={() => move('dropped')}>Descartar</button>}
          {status === 'idea' && <button className="btn ok sm" onClick={() => move('proposed')}>Me interesa</button>}
        </div>
      </aside>
    </div>
  );
}

export function InitiativesPanel({ inits, snap, names, act, agent, reload }: { inits: Initiative[] | null; snap: Snapshot | null; names: Record<string, string>; act: Act; agent: string | null; reload: () => void }) {
  const [open, setOpen] = useState<Initiative | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [showDropped, setShowDropped] = useState(false);
  if (inits === null || !snap) return <Empty>Cargando…</Empty>;
  const shown = inits.filter((i) => !agent || i.owner === agent);
  const working = snap.mode.mode === 'working';
  const add = () => act(() => post('/api/initiatives', { title, text }).then((r: any) => { setTitle(''); setText(''); setAdding(false); reload(); setOpen({ id: r.id, title, status: 'idea', owner: 'giggi', why: text }); return r; }), 'Iniciativa creada');
  const scout = () => act(() => post('/api/initiatives/scout', {}).then((r: any) => { reload(); return r; }), 'Un agente está buscando iniciativas; aparecen acá en unos minutos');
  const dropped = shown.filter((i) => i.status === 'dropped');
  return (
    <>
      <div className="row" style={{ marginBottom: 8, gap: 6 }}>
        <span className="small mute grow">Ideas que los agentes encuentran solos (un agente por día) y las tuyas. Abrí una para charlarla con un agente, moverla o descartarla.</span>
        {working && <button className="btn sm" onClick={scout} data-tip="Le pide a un agente que busque ahora">Buscar ideas ahora</button>}
        <button className="btn primary sm" onClick={() => setAdding((v) => !v)}>+ Mi idea</button>
      </div>
      {adding && (
        <div className="card" style={{ marginBottom: 8 }}>
          <input className="input" style={{ width: '100%' }} placeholder="Título (ej.: Estandarizar las tablas del prototipo)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título de la iniciativa" />
          <textarea className="input" rows={2} style={{ width: '100%', marginTop: 6 }} placeholder="Por qué te parece que conviene (opcional)" value={text} onChange={(e) => setText(e.target.value)} aria-label="Por qué conviene" />
          <div className="row" style={{ marginTop: 6 }}><span className="grow" /><button className="btn sm" onClick={() => setAdding(false)}>Cancelar</button><button className="btn primary sm" disabled={!title.trim()} onClick={add}>Crear</button></div>
        </div>
      )}
      <div className="kanban">{STAGES.map(([st, label]) => {
        const list = shown.filter((i) => i.status === st);
        return (
          <div key={st} className="col"><div className="label">{label} · {list.length}</div>
            {list.map((i) => (
              <button key={i.id} className="card ini click" onClick={() => setOpen(i)} style={{ textAlign: 'left', width: '100%', color: 'inherit' }}>
                <div className="small" style={{ fontWeight: 700 }}>{i.title}</div>
                {i.why && <div className="small dim" style={{ marginTop: 2 }}>{i.why.length > 110 ? i.why.slice(0, 109) + '…' : i.why}</div>}
                <div className="small mute" style={{ marginTop: 4 }}>{[AREA[i.area || ''], ownerName(i.owner, names)].filter(Boolean).join(' · ')}</div>
              </button>))}
            {st === 'idea' && !list.length && <div className="small mute">Todavía no hay ideas. Los agentes buscan una vez por día en Working Mode.</div>}
          </div>
        );
      })}</div>
      {!!dropped.length && <div style={{ marginTop: 8 }}><button className="btn ghost sm" onClick={() => setShowDropped((v) => !v)}>{showDropped ? 'Ocultar' : 'Ver'} descartadas ({dropped.length})</button>
        {showDropped && dropped.map((i) => <button key={i.id} className="card ini click" onClick={() => setOpen(i)} style={{ textAlign: 'left', width: '100%', marginTop: 4, color: 'inherit' }}><span className="small mute">{i.title}</span></button>)}</div>}
      {open && <InitiativeDrawer ini={open} snap={snap} names={names} act={act} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}
