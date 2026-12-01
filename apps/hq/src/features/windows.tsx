import { PlanUsageCard, usePlanUsage } from './PlanUsage';
import { isPrReply } from './PrsPanel';
import { useEffect, useMemo, useState } from 'react';
import { get, post, type Snapshot, type EngineEvent, type Task } from '../api/client';
import { Icon, WhaleAvatar } from '../ui/icons';
import { Window, Tabs, Meter, Empty, StatePill, ago, usd } from '../ui/kit';
import { usePlain } from './plain';
import { DecisionCard, Linkify, TaskRow, TaskStatus, type Act } from './common';
import { Md } from '../ui/Md';

export interface WinProps { snap: Snapshot; onClose: () => void; act: Act; openAgent: (id: string, tab?: string) => void }
const flex1 = { flex: 1 };

// ---------------- Inbox
export function InboxWindow({ snap, onClose, act }: WinProps) {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [agent, setAgent] = useState('');
  const list = snap.decisions.filter((d) => !isPrReply(d) && (tab === 'open' ? d.status === 'open' : d.status !== 'open') && (!agent || d.agentId === agent));
  const open = snap.decisions.filter((d) => d.status === 'open' && !isPrReply(d)).length;
  return (
    <Window title="Bandeja de aprobaciones" icon="inbox" onClose={onClose} style={flex1}>
      <div className="row">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'open', label: 'Pendientes', badge: open }, { id: 'resolved', label: 'Resueltas' }]} />
        <span className="grow" />
        <select className="select" value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Filtrar por agente">
          <option value="">Todos los agentes</option>{snap.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      {!snap.workspace.applyEnabled && <div className="banner locked" style={{ margin: '8px 4px' }}><Icon name="lock" size={14} />Aprobar registra tu decisión; nada se escribe en sistemas externos (aplicación manual).</div>}
      <div className="sep" />
      {list.length ? list.map((d) => <DecisionCard key={d.id} d={d} instance={snap.instance} act={act} snap={snap} />) : <Empty icon="inbox">{tab === 'open' ? 'Bandeja vacía. ¡Todo en orden!' : 'Sin decisiones resueltas.'}</Empty>}
    </Window>
  );
}

// ---------------- Tasks
export function TasksWindow({ snap, onClose, act }: WinProps) {
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');
  const [detail, setDetail] = useState<any>(null);
  const { on: plainOn, map: plainMap } = usePlain();
  const OPEN = ['queued', 'running', 'blocked', 'waiting_human', 'paused_budget', 'interrupted'];
  const list = snap.tasks.filter((t) => filter === 'all' || (filter === 'open' ? OPEN.includes(t.status) : !OPEN.includes(t.status)));
  const canRun = (snap.mode.mode === 'sandbox' && snap.instance === 'sandbox') || (snap.mode.mode === 'working' && snap.instance === 'real');
  const show = (id: string) => get(`/api/tasks/${id}`, snap.instance).then(setDetail);
  if (detail) {
    const t = detail.task as Task;
    const pl = plainOn ? plainMap[t.id] : undefined;
    return (
      <Window title={`${t.agentId} · ${t.intent}`} icon="tasks" onClose={() => setDetail(null)} style={flex1}
        actions={<button className="btn sm ghost" onClick={() => setDetail(null)}>← Volver</button>}>
        <div className="row small"><TaskStatus status={t.status} /><span className="chip">prioridad {t.priority}</span><span className="chip">profundidad {t.depth}</span><span className="chip">{t.model || 'modelo —'}</span><span className="chip">{t.trigger || t.createdBy}</span></div>
        <div className="label" style={{ marginTop: 10 }}>Entrada</div><pre className="px-inset mono pre" style={{ padding: 8 }}>{JSON.stringify(t.input, null, 2)}</pre>
        <div className="label">Resultado</div>{pl && <div className="px-inset pre small" style={{ padding: 8, marginBottom: 6 }}><b>{pl.title}</b>{pl.text && <><br /><Linkify text={pl.text} /></>}</div>}<div className="px-inset small" style={{ padding: 8 }}>{pl && <div className="label">Original</div>}<Md text={t.output?.summary || t.error || '—'} /></div>
        <div className="label" style={{ marginTop: 8 }}>Corridas</div>
        {detail.runs.map((r: any) => <div key={r.id} className="small dim">{r.id} · {r.model} · {r.turns ?? '—'} turnos · {usd(r.cost_usd)} · {r.exit || 'en curso'}</div>)}
        <div className="label" style={{ marginTop: 8 }}>Subtareas</div>
        {detail.children.length ? detail.children.map((c: any) => <div key={c.id} className="small">{c.agent_id}/{c.intent} · {c.status}</div>) : <div className="small mute">—</div>}
        {['queued', 'paused_budget', 'blocked', 'interrupted'].includes(t.status) && <button className="btn danger" style={{ marginTop: 10 }} onClick={() => { act(() => post(`/api/tasks/${t.id}/cancel`, { instance: snap.instance }), 'Tarea cancelada'); setDetail(null); }}>Cancelar tarea</button>}
      </Window>
    );
  }
  return (
    <Window title="Tareas" icon="tasks" onClose={onClose} style={flex1}
      actions={canRun ? <>
        <button className="btn sm" onClick={() => act(() => post('/api/queue/run', { instance: snap.instance }), 'Ejecutando cola')} disabled={!!snap.busy} data-tip="Ejecuta las tareas en cola (manual)"><Icon name="play" size={12} />Cola</button>
        {snap.instance === 'real' && <button className="btn sm" onClick={() => act(() => post('/api/cycle', {}), 'Ciclo iniciado')} disabled={!!snap.busy} data-tip="Sensores → disparadores → cola"><Icon name="replay" size={12} />Ciclo</button>}
      </> : null}>
      <Tabs value={filter} onChange={setFilter} tabs={[{ id: 'open', label: 'En curso y en cola' }, { id: 'done', label: 'Terminadas' }, { id: 'all', label: 'Todas' }]} />
      {snap.busy && <div className="small dim">En curso: {snap.busy}…</div>}
      <div className="sep" />
      {list.length ? <table className="table"><thead><tr><th className="label">Agente</th><th className="label">Estado</th><th className="label">Origen</th><th className="label">Actualizada</th><th className="label">Resultado</th></tr></thead>
        <tbody>{list.map((t) => <TaskRow key={t.id} t={t} onClick={() => show(t.id)} />)}</tbody></table> : <Empty icon="tasks">Sin tareas en esta vista.</Empty>}
    </Window>
  );
}

// ---------------- Agents
export function AgentsWindow({ snap, onClose, openAgent, act }: WinProps) {
  const [assign, setAssign] = useState<string | null>(null);
  const [text, setText] = useState('');
  const inst = snap.instance;
  const canWork = (snap.mode.mode === 'sandbox' && inst === 'sandbox') || (snap.mode.mode === 'working' && inst === 'real');
  const send = (id: string) => {
    const t = text.trim(); if (!t) return;
    act(() => post(`/api/agents/${id}/tasks`, { intent: 'user_request', input: { instruction: t }, instance: inst }), 'Tarea creada');
    setText(''); setAssign(null);
  };
  return (
    <Window title="Equipo" icon="whale" onClose={onClose} style={flex1}>
      <div className="grid">
        {snap.agents.map((a) => (
          <div key={a.id} className="card" style={{ opacity: a.enabled ? 1 : 0.6 }}>
            <div className="row"><WhaleAvatar size={40} sleeping={!a.enabled || snap.mode.mode === 'rest'} /><div className="grow"><div className="h3">{a.name}</div><div className="small mute">{a.model} · {a.enabled ? 'activo' : 'pausado'}</div></div></div>
            <div style={{ margin: '6px 0' }}><StatePill state={a.state} /></div>
            <div className="small dim" style={{ minHeight: 36 }}><Linkify text={(a.detail || a.objective).slice(0, 90)} /></div>
            <Meter value={a.usage.runs} max={a.budget.runs} label={<><span>hoy</span><span>{a.usage.runs}/{a.budget.runs ?? '∞'} · {usd(a.usage.costUsd)}</span></>} />
            <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" onClick={() => openAgent(a.id, 'chat')}>Chat</button>
              <button className="btn sm" disabled={!canWork} onClick={() => { setAssign(assign === a.id ? null : a.id); setText(''); }}>Asignar tarea</button>
              <button className="btn sm ghost" onClick={() => act(() => post('/api/config', { key: `agent.${a.id}.enabled`, value: !a.enabled, instance: inst }), a.enabled ? 'Agente pausado' : 'Agente activo')}>{a.enabled ? 'Pausar' : 'Activar'}</button>
            </div>
            {assign === a.id && (
              <div className="row" style={{ marginTop: 6 }}>
                <input className="input grow" autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(a.id)} placeholder="¿Qué tiene que hacer?" aria-label="Instrucción" />
                <button className="btn primary sm" onClick={() => send(a.id)}>Crear</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Window>
  );
}

// ---------------- Initiatives (entities with traceability)
const TYPE_ICON: Record<string, any> = { objective: 'star', initiative: 'folder', opportunity: 'spark', hypothesis: 'bubbleFish', evidence: 'search', solution: 'check', metric: 'bars', decision: 'shield' };
export function InitiativesWindow({ snap, onClose }: WinProps) {
  const [data, setData] = useState<{ types: string[]; items: any[] } | null>(null);
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<any>(null);
  useEffect(() => { get(`/api/entities?${type ? `type=${type}&` : ''}${q ? `q=${encodeURIComponent(q)}` : ''}`, snap.instance).then(setData).catch(() => setData({ types: [], items: [] })); }, [type, q, snap.instance]);
  if (open) return (
    <Window title={open.data?.title || open.data?.statement || open.data?.summary || open.data?.id} icon={TYPE_ICON[open.data?.type] || 'star'} onClose={() => setOpen(null)} style={flex1}
      actions={<button className="btn sm ghost" onClick={() => setOpen(null)}>← Volver</button>}>
      <div className="grid">{Object.entries(open.data || {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => <div key={k} className="card"><div className="label">{k}</div><div className="small pre">{typeof v === 'string' ? v : JSON.stringify(v)}</div></div>)}</div>
      {open.body && <><div className="label">Detalle</div><div className="px-inset pre small" style={{ padding: 8 }}>{open.body}</div></>}
      <div className="label" style={{ marginTop: 8 }}>Trazabilidad</div>
      {(open.data?._history || []).map((h: any, i: number) => <div key={i} className="small dim">{h.at?.slice(0, 16).replace('T', ' ')} · {h.agentId} · {h.action} · tarea {h.taskId}</div>)}
    </Window>
  );
  return (
    <Window title="Iniciativas y evidencia" icon="star" onClose={onClose} style={flex1}>
      <div className="row">
        <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo"><option value="">Todo</option>{data?.types.map((t) => <option key={t}>{t}</option>)}</select>
        <input className="input grow" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="sep" />
      {data?.items.length ? data.items.map((e) => (
        <button key={`${e.type}-${e.id}`} className="card click" style={{ display: 'block', width: 'calc(100% - 6px)', textAlign: 'left', border: 0, color: 'inherit' }}
          onClick={() => get(`/api/entity?type=${e.type}&id=${e.id}`, snap.instance).then(setOpen)}>
          <div className="row"><Icon name={TYPE_ICON[e.type] || 'star'} size={16} color="var(--lamp)" /><span className="chip">{e.type}</span>
            {e.kind && <span className="chip" style={{ color: e.kind === 'opinion' ? 'var(--amber)' : 'var(--teal)' }}>{e.kind}</span>}
            {e.status && <span className="chip">{e.status}</span>}<span className="grow" /><span className="small mute">{e._updatedBy} · {ago(e._updatedAt)}</span></div>
          <div style={{ marginTop: 4 }}><Linkify text={String(e.title || e.statement || e.summary || e.name || e.id)} /></div>
        </button>
      )) : <Empty icon="star">Sin entidades todavía.</Empty>}
    </Window>
  );
}

// ---------------- Knowledge (documents)
export function KnowledgeWindow({ snap, onClose }: WinProps) {
  const [folders, setFolders] = useState<{ folder: string; docs: string[] }[]>([]);
  const [doc, setDoc] = useState<{ path: string; content: string } | null>(null);
  useEffect(() => { get('/api/knowledge', snap.instance).then(setFolders).catch(() => {}); }, [snap.instance]);
  const openDoc = (path: string) => get(`/api/knowledge/doc?path=${encodeURIComponent(path)}`, snap.instance).then((r) => setDoc({ path, content: r.content }));
  if (doc) return <Window title={doc.path} icon="book" onClose={() => setDoc(null)} style={flex1} actions={<button className="btn sm ghost" onClick={() => setDoc(null)}>← Biblioteca</button>}>
    <div className="px-inset pre" style={{ padding: 12 }}>{doc.content?.replace(/^<!--.*?-->\n/, '')}</div></Window>;
  return (
    <Window title="Biblioteca de conocimiento" icon="book" onClose={onClose} style={flex1}>
      {folders.map((f) => (
        <div key={f.folder} style={{ marginBottom: 12 }}>
          <div className="row"><Icon name="folder" size={16} color="var(--amber)" accent="var(--lamp)" /><span className="h3">{f.folder}</span><span className="chip">{f.docs.length}</span></div>
          {f.docs.length ? f.docs.map((d) => <button key={d} className="card click" style={{ display: 'block', width: 'calc(100% - 6px)', textAlign: 'left', border: 0, color: 'inherit' }} onClick={() => openDoc(`${f.folder}/${d}`)}>{d.replace(/\.md$/, '')}</button>)
            : <div className="small mute" style={{ marginLeft: 24 }}>vacío</div>}
        </div>
      ))}
    </Window>
  );
}

// ---------------- Usage
export function UsageWindow({ snap, onClose }: WinProps) {
  const plan = usePlanUsage();
  const t = snap.usage.today;
  const hist = [...snap.usage.history].reverse();
  const max = Math.max(0.01, ...hist.map((h) => h.costUsd));
  return (
    <Window title={`Consumo · ${snap.instance === 'sandbox' ? 'sandbox' : 'trabajo'}`} icon="bars" onClose={onClose} style={flex1}>
      <PlanUsageCard data={plan} />
      <div className="grid">
        <div className="card kpi"><div className="label">Corridas hoy</div><div className="v">{t.runs}</div><Meter value={t.runs} max={snap.budget.runs} label={<><span>límite</span><span>{snap.budget.runs ?? '∞'}</span></>} /></div>
        <div className="card kpi"><div className="label">Costo estimado hoy*</div><div className="v">{usd(t.costUsd)}</div><Meter value={t.costUsd} max={snap.budget.costUsd} label={<><span>límite</span><span>{snap.budget.costUsd != null ? usd(snap.budget.costUsd) : '∞'}</span></>} /></div>
        <div className="card kpi"><div className="label">Tokens de salida</div><div className="v">{t.outputTokens.toLocaleString('es-AR')}</div></div>
        <div className="card kpi"><div className="label">Caché leída</div><div className="v">{t.cacheReadTokens.toLocaleString('es-AR')}</div></div>
      </div>
      <p className="small mute">* Precio de lista estimado por Claude Code. Con la suscripción Team no se factura por token: es una medida relativa de cuota.</p>
      <div className="card">
        <div className="label">Últimos días</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, padding: '8px 4px 20px' }}>
          {hist.length ? hist.map((h) => (
            <div key={h.day} data-tip={`${h.day}: ${h.runs} corridas · ${usd(h.costUsd)}`} style={{ flex: 1, position: 'relative', height: `${Math.max(4, (h.costUsd / max) * 100)}%`, background: 'repeating-linear-gradient(0deg, var(--aqua) 0 6px, var(--sky) 6px 8px)', boxShadow: '0 0 0 2px var(--ink)' }}>
              <span className="label" style={{ position: 'absolute', bottom: -18, left: 0, right: 0, textAlign: 'center', fontSize: 9 }}>{h.day.slice(5)}</span>
            </div>)) : <Empty>Sin consumo registrado.</Empty>}
        </div>
      </div>
      <div className="label" style={{ marginTop: 8 }}>Por agente (hoy)</div>
      <table className="table"><tbody>{snap.usage.byAgent.map((a) => <tr key={a.agentId}><td>{a.agentId}</td><td>{a.runs} corridas</td><td>{usd(a.costUsd)}</td><td className="small mute">{a.outputTokens.toLocaleString('es-AR')} tok</td></tr>)}</tbody></table>
      <div className="label" style={{ marginTop: 8 }}>Corridas recientes</div>
      <table className="table"><tbody>{snap.runs.slice(0, 25).map((r) => <tr key={r.id}><td className="small">{r.agent_id}</td><td className="small">{(r.model || '').replace('claude-', '')}</td><td className="small">{r.turns ?? '—'} turnos</td><td className="small">{usd(r.cost_usd)}</td><td className="small">{r.exit || 'en curso'}</td><td className="small mute">{ago(r.started_at)}</td></tr>)}</tbody></table>
    </Window>
  );
}

// ---------------- Activity
export function ActivityWindow({ snap, onClose, events }: WinProps & { events: EngineEvent[] }) {
  const [recent, setRecent] = useState<EngineEvent[]>([]);
  useEffect(() => { get('/api/events/recent?limit=150', snap.instance).then(setRecent).catch(() => {}); }, [snap.instance]);
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...events, ...recent].filter((e) => {
      if (e.instance !== snap.instance && e.instance !== 'replay') return false;
      const k = `${e.instance}:${e.seq}:${e.type}`; if (seen.has(k)) return false; seen.add(k); return true;
    }).slice(0, 250);
  }, [events, recent, snap.instance]);
  return (
    <Window title="Actividad en vivo" icon="pulse" onClose={onClose} style={flex1}>
      {all.length ? all.map((e, i) => (
        <div key={i} className="row small" style={{ borderBottom: '2px dashed var(--navy)', padding: '3px 0' }}>
          <span className="mute mono">{e.ts ? new Date(e.ts).toLocaleTimeString('es-AR') : ''}</span>
          {e.replay && <span className="chip" style={{ color: 'var(--orchid)' }}>replay</span>}
          <b>{e.type}</b><span className="dim">{e.agentId || ''}</span>
          <span className="mute grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{JSON.stringify(e.payload || {}).slice(0, 160)}</span>
        </div>
      )) : <Empty icon="pulse">Silencio en la oficina.</Empty>}
    </Window>
  );
}
