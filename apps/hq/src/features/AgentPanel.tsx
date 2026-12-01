import { useEffect, useRef, useState } from 'react';
import { get, post, type Snapshot } from '../api/client';
import { Icon, WhaleAvatar } from '../ui/icons';
import { Window, Tabs, Toggle, Meter, Empty, StatePill, ago, usd } from '../ui/kit';
import { DecisionCard, Linkify, TaskLabel, TaskStatus, type Act } from './common';
import { Md } from '../ui/Md';

type Tab = 'now' | 'tasks' | 'results' | 'chat' | 'approvals' | 'config';
const MODELS = ['haiku', 'sonnet', 'opus'];

export function AgentPanel({ agentId, snap, act, onClose, initialTab, onFilter }: { agentId: string; snap: Snapshot; act: Act; onClose: () => void; initialTab?: string; onFilter?: () => void }) {
  const [tab, setTab] = useState<Tab>((initialTab as Tab) || 'now');
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const inst = snap.instance;
  const load = () => get(`/api/agents/${agentId}`, inst).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [agentId, inst, snap]);
  const waiting = !!d?.chat?.some((m: any) => m.status === 'queued' || m.status === 'running');
  useEffect(() => { if (!waiting) return; const t = setInterval(load, 3000); return () => clearInterval(t); }, [waiting, agentId, inst]);
  if (err) return <Window title="Agente" onClose={onClose}><Empty>{err}</Empty></Window>;
  if (!d) return <Window title="Cargando…" onClose={onClose}><Empty>Buscando a la ballenita…</Empty></Window>;
  const a = d.agent;
  const openDec = d.decisions.filter((x: any) => x.status === 'open');
  const pending = d.tasks.filter((t: any) => ['queued', 'running', 'blocked', 'paused_budget', 'interrupted'].includes(t.status));
  const completed = d.tasks.filter((t: any) => ['done', 'failed', 'cancelled'].includes(t.status));
  const canWork = (snap.mode.mode === 'sandbox' && inst === 'sandbox') || (snap.mode.mode === 'working' && inst === 'real');

  return (
    <Window title={<span className="row" style={{ gap: 10 }}><WhaleAvatar size={44} sleeping={snap.mode.mode === 'rest'} />{a.name}</span>} onClose={onClose}
      actions={<span className="row" style={{ gap: 8 }}>{onFilter && <button className="btn sm ghost" onClick={onFilter}>Filtrar tablero</button>}<StatePill state={a.state} /></span>} style={{ flex: 1 }}>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'now', label: 'Ahora', icon: 'pulse' }, { id: 'tasks', label: 'Tareas', icon: 'tasks', badge: pending.length },
        { id: 'results', label: 'Resultados', icon: 'book' }, { id: 'chat', label: 'Chat', icon: 'chat' },
        { id: 'approvals', label: 'Aprobaciones', icon: 'inbox', badge: openDec.length }, { id: 'config', label: 'Config', icon: 'gear' },
      ]} />
      <div className="sep" />
      {tab === 'now' && (
        <div className="col">
          <div className="card">
            <div className="label">Ahora</div>
            <div className="h3">{a.detail ? a.detail : a.state === 'idle' ? 'Sin tareas: descansando sin consumir tokens.' : a.state}</div>
            {a.taskId && <div className="small dim">Tarea {a.taskId}</div>}
          </div>
          <div className="card"><div className="label">Objetivo</div><div>{a.objective}</div></div>
          <div className="grid">
            <div className="card"><div className="label">Modelo</div><div className="h3">{a.model}</div><div className="small mute">{a.modelSource}</div></div>
            <div className="card"><Meter value={a.usage.runs} max={a.budget.runs} label={<><span>Corridas hoy</span><span>{a.usage.runs}/{a.budget.runs ?? '∞'}</span></>} /><div className="small dim" style={{ marginTop: 6 }}>{usd(a.usage.costUsd)} estimado</div></div>
          </div>
          {d.runs[0] && <div className="small dim">Última corrida: {ago(d.runs[0].started_at)} · {d.runs[0].exit || 'en curso'} · {d.runs[0].turns ?? '—'} turnos</div>}
        </div>
      )}
      {tab === 'tasks' && (
        <div className="col">
          <div className="label">Pendientes ({pending.length})</div>
          {pending.length ? pending.map((t: any) => <TaskCard key={t.id} t={t} />) : <Empty icon="check">Nada pendiente.</Empty>}
          <div className="label">Completadas</div>
          {completed.slice(0, 30).map((t: any) => <TaskCard key={t.id} t={t} />)}
          {canWork && a.triggers.length > 0 && <EnqueueRow agentId={a.id} intents={[...new Set<string>(a.triggers.map((t: any) => t.intent))]} act={act} inst={inst} />}
        </div>
      )}
      {tab === 'results' && (
        <div className="col">
          {d.results.length ? d.results.map((e: any) => (
            <div key={`${e.type}-${e.id}`} className="card"><span className="chip">{e.type}</span> <b><Linkify text={String(e.title || e.statement || e.summary || e.name || e.id)} /></b>
              <div className="small mute">{e.status || e.kind || ''} · {ago(e._updatedAt)}</div></div>
          )) : <Empty icon="book">Todavía no registró entidades.</Empty>}
          {completed.filter((t: any) => t.output?.summary).slice(0, 10).map((t: any) => (
            <div key={t.id} className="card"><div className="label"><TaskLabel t={t} /> · {ago(t.finishedAt)}</div><Md className="small" text={t.output.summary} /></div>
          ))}
        </div>
      )}
      {tab === 'chat' && <Chat agentId={a.id} name={a.name} chat={d.chat} act={act} inst={inst} canWork={canWork} mode={snap.mode.mode} />}
      {tab === 'approvals' && (openDec.length ? openDec.map((x: any) => <DecisionCard key={x.id} d={x} instance={inst} act={act} />) : <Empty icon="inbox">Sin aprobaciones pendientes.</Empty>)}
      {tab === 'config' && <AgentConfig a={a} snap={snap} act={act} inst={inst} />}
    </Window>
  );
}

function TaskCard({ t }: { t: any }) {
  return (
    <div className="card">
      <div className="row small"><b><TaskLabel t={t} /></b><TaskStatus status={t.status} /><span className="grow" /><span className="mute">{t.trigger || t.createdBy} · {ago(t.updatedAt)}</span></div>
      {(t.output?.summary || t.error) && <div className="small dim" style={{ marginTop: 4, maxHeight: 160, overflow: 'auto' }}><Md text={t.output?.summary || t.error} /></div>}
    </div>
  );
}

function EnqueueRow({ agentId, intents, act, inst }: { agentId: string; intents: string[]; act: Act; inst: string }) {
  const [intent, setIntent] = useState(intents[0]);
  return (
    <div className="row">
      <select className="select grow" value={intent} onChange={(e) => setIntent(e.target.value)} aria-label="Tarea">{intents.map((i) => <option key={i}>{i}</option>)}</select>
      <button className="btn" onClick={() => act(() => post(`/api/agents/${agentId}/tasks`, { intent, instance: inst }), 'Tarea encolada')}><Icon name="tasks" size={14} />Encolar</button>
    </div>
  );
}

function Chat({ agentId, name, chat, act, inst, canWork, mode }: { agentId: string; name: string; chat: any[]; act: Act; inst: string; canWork: boolean; mode: string }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.length]);
  const send = () => { if (!text.trim()) return; const t = text; setText(''); act(() => post(`/api/agents/${agentId}/message`, { text: t, instance: inst })); };
  return (
    <div className="col" style={{ minHeight: 300 }}>
      <div className="col px-inset" style={{ padding: 10, gap: 4, flex: 1, minHeight: 260, overflow: 'auto' }}>
        {chat.length === 0 && <div className="bubble sys">Escribile a {name}. Cada mensaje se convierte en una tarea; su respuesta aparece acá.</div>}
        {chat.map((m) => (
          <div key={m.id} className="col" style={{ gap: 0 }}>
            <div className="bubble me"><Linkify text={String(m.message || '')} /></div>
            {m.reply ? <div className="bubble"><Md text={m.reply} /></div>
              : m.status === 'failed' ? <div className="bubble sys">No pudo responder: <Linkify text={String(m.error || '')} /></div>
              : <div className="bubble sys">{m.status === 'running' ? 'Pensando…' : m.status === 'queued' ? 'En cola' : m.status}</div>}
          </div>
        ))}
        <div ref={end} />
      </div>
      {canWork ? (
        <div className="row">
          <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder={`Mensaje para ${name}…`} aria-label="Mensaje" />
          <button className="btn primary" onClick={send}><Icon name="send" size={14} />Enviar</button>
        </div>
      ) : (
        <div className="banner rest"><Icon name="lock" size={14} />{mode === 'rest' ? 'En Rest Mode no se envían mensajes.' : mode === 'sandbox' ? 'Estás viendo datos reales: el chat real requiere Working Mode.' : 'El chat no está disponible en este modo.'}</div>
      )}
      {canWork && inst === 'sandbox' && <div className="small mute">Sandbox: enviar inicia una corrida real de prueba (presupuesto de pruebas, sin acceso a datos de Whalemate).</div>}
    </div>
  );
}

function AgentConfig({ a, snap, act, inst }: { a: any; snap: Snapshot; act: Act; inst: string }) {
  const set = (key: string, value: any, ok = 'Guardado') => act(() => post('/api/config', { key, value, instance: inst }), ok);
  const intents = [...new Set<string>(a.triggers.map((t: any) => t.intent))];
  return (
    <div className="col">
      <div className="card">
        <div className="label">Modelo del agente</div>
        <div className="row">
          {MODELS.map((m) => <button key={m} className={`btn sm ${a.model === m ? 'on' : 'ghost'}`} onClick={() => set(`model.agent.${a.id}`, m, `Modelo: ${m}`)}>{m}</button>)}
          <button className="btn sm violet" onClick={() => set(`model.agent.${a.id}`, null, 'Modelo por defecto')}>por defecto</button>
        </div>
        <div className="label" style={{ marginTop: 8 }}>Por tipo de tarea</div>
        {intents.map((i) => {
          const ov = snap.overrides[`model.intent.${a.id}.${i}`];
          return (
            <div key={i} className="row small"><span className="grow">{i}</span>
              <select className="select" value={ov || ''} onChange={(e) => set(`model.intent.${a.id}.${i}`, e.target.value || null)} aria-label={`Modelo para ${i}`}>
                <option value="">(del agente)</option>{MODELS.map((m) => <option key={m}>{m}</option>)}
              </select></div>
          );
        })}
        <div className="small mute">Prohibidos: {snap.models.forbidden.join(', ')} · escalado permitido: {(snap.models.escalation.allowed || []).join(', ') || '—'}</div>
      </div>
      <div className="card">
        <div className="label">Skills</div>
        {a.skillsDetail.length ? a.skillsDetail.map((s: any) => (
          <div key={s.name} className="row" style={{ alignItems: 'flex-start' }}>
            <Toggle checked={s.enabled} onChange={(v) => set(`agent.${a.id}.skill.${s.name}.enabled`, v ? null : false, v ? 'Skill activada' : 'Skill desactivada')} />
            <div className="grow"><b>{s.name}</b><div className="small dim">{s.when}</div></div>
          </div>
        )) : <div className="small mute">Sin skills declaradas.</div>}
      </div>
      <div className="card">
        <div className="label">Permisos (acciones que puede proponer)</div>
        {a.actions.length ? a.actions.map((x: any) => (
          <div key={x.class} className="row small"><Icon name="shield" size={14} color={x.level === 'A4' ? 'var(--coral)' : 'var(--teal)'} /><span className="grow">{x.class}</span>
            {x.level === 'A4' ? <span className="chip" data-tip="Nunca automático">A4 · bloqueado</span>
              : x.level === 'A0' || x.level === 'A1' ? <span className="chip" data-tip="Trabajo interno del workspace">{x.level} · interno</span> : (
              <select className="select" value={x.level} onChange={(e) => set(`level.${x.class}`, e.target.value)} aria-label={`Nivel de ${x.class}`}>
                <option>A2</option><option>A3</option>
              </select>)}
          </div>
        )) : <div className="small mute">Solo trabajo interno.</div>}
        <div className="small mute">A2 = requiere tu aprobación · A3 = automática con aviso (solo tiene efecto cuando haya autorización y se habilite la aplicación de acciones).</div>
      </div>
      <div className="card">
        <div className="label">Presupuesto diario</div>
        <div className="row small">
          <label className="field">Corridas<input className="input" type="number" min={0} defaultValue={a.budget.runs ?? ''} style={{ width: 90 }} onBlur={(e) => set(`budget.agent.${a.id}.runs`, e.target.value === '' ? null : Number(e.target.value))} /></label>
          <label className="field">Costo est. USD<input className="input" type="number" min={0} step={0.5} defaultValue={a.budget.costUsd ?? ''} style={{ width: 90 }} onBlur={(e) => set(`budget.agent.${a.id}.costUsd`, e.target.value === '' ? null : Number(e.target.value))} /></label>
          <Toggle checked={a.enabled} onChange={(v) => set(`agent.${a.id}.enabled`, v, v ? 'Agente activo' : 'Agente desactivado')} label="Activo" />
        </div>
      </div>
      <div className="card small dim">
        <div className="label">Herramientas permitidas</div><div className="mono pre">{a.tools.join('\n') || '—'}</div>
        <div className="label" style={{ marginTop: 6 }}>Delegación</div>{a.canDelegateTo.join(', ') || '—'}
      </div>
    </div>
  );
}
