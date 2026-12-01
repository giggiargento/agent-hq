import { useState } from 'react';
import { post, type Decision, type Snapshot, type Task } from '../api/client';
import { WorkThread } from './WorkThread';
import { Icon } from '../ui/icons';
import { ago, StatePill } from '../ui/kit';
import { usePlain, Untranslated } from './plain';

export type Act = (fn: () => Promise<any>, ok?: string) => void;

const TASK_STATE: Record<string, string> = { running: 'working', done: 'completed', failed: 'error', queued: 'idle', paused_budget: 'waiting', blocked: 'waiting', interrupted: 'waiting', cancelled: 'idle', waiting_human: 'needs_approval' };
export function TaskStatus({ status }: { status: string }) {
  return <span className={`chip st st-${TASK_STATE[status] || 'idle'}`}>{status}</span>;
}


// Ticket keys (DEV-1234) become links that open the ticket preview (Home listens to 'hq:open-ticket').
const KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
export const openTicket = (key: string) => window.dispatchEvent(new CustomEvent('hq:open-ticket', { detail: key }));
export function Linkify({ text }: { text: string }) {
  const out: (string | JSX.Element)[] = []; let last = 0;
  for (const m of text.matchAll(KEY_RE)) {
    out.push(text.slice(last, m.index));
    const key = m[0];
    out.push(<span key={m.index} role="link" tabIndex={0} className="tk-link" data-tip="Ver ticket"
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); openTicket(key); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); openTicket(key); } }}>{key}</span>);
    last = (m.index || 0) + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}
const keysIn = (...parts: unknown[]) => Array.from(new Set(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p ?? ''))).join(' ').match(KEY_RE) || []));

export function DecisionCard({ d, instance, act, compact, snap }: { d: Decision; instance: string; act: Act; compact?: boolean; snap?: Snapshot }) {
  const [work, setWork] = useState(false);
  const [note, setNote] = useState('');
  const [choice, setChoice] = useState(d.options?.[0] || '');
  const [showArgs, setShowArgs] = useState(d.proposedAction?.tool === 'github.reply');
  const [tech, setTech] = useState(false);
  const { on, map } = usePlain();
  const pl = on ? map[d.id] : undefined;
  const resolve = (status: 'approved' | 'rejected') => act(() => post(`/api/decisions/${d.id}/resolve`, { status, note: note || undefined, choice: d.options?.length ? choice : undefined, instance }), status === 'approved' ? 'Aprobada' : 'Rechazada');
  const where = d.proposedAction?.tool === 'github.reply' ? 'GitHub' : 'Linear';
  const copy = () => navigator.clipboard?.writeText(typeof d.proposedAction?.args?.body === 'string' ? d.proposedAction.args.body : JSON.stringify(d.proposedAction?.args, null, 2));
  return (
    <article className="card" style={{ marginBottom: 10 }}>
      <div className="row small">
        <span className="chip"><Icon name="whale" size={12} />{d.agentId}</span>
        {d.level && <span className="chip" style={{ color: d.level === 'A4' ? 'var(--coral)' : 'var(--lamp)' }}>{d.level}</span>}
        {d.actionClass && <span className="chip">{d.actionClass}</span>}
        <span className="grow" /><span className="mute">{ago(d.createdAt)}</span>
      </div>
      <div className="h3" style={{ margin: '6px 0' }}><Linkify text={pl ? pl.title : d.title} />{on && !pl && <> <Untranslated /></>}</div>
      {pl && !compact && pl.text && <div className="small pre" style={{ marginBottom: 6 }}><Linkify text={pl.text} /></div>}
      {pl && !compact && d.context && <button className="btn sm ghost" onClick={() => setTech(!tech)}>{tech ? 'ocultar versión técnica' : 'ver versión técnica'}</button>}
      {!compact && d.context && (!pl || tech) && <div className="px-inset pre small" style={{ padding: 8, maxHeight: 180, overflow: 'auto' }}>{pl && <div className="label">Original: {d.title}</div>}<Linkify text={d.context} /></div>}
      {keysIn(d.title, d.context, d.proposedAction?.args).length > 0 && <div className="row small" style={{ marginTop: 6 }}><span className="mute">Tickets:</span>{keysIn(d.title, d.context, d.proposedAction?.args).map((k) => <button key={k} className="btn sm" onClick={() => openTicket(k)}>{k}</button>)}</div>}
      {d.proposedAction && (
        <div style={{ marginTop: 6 }}>
          <button className="btn sm ghost" onClick={() => setShowArgs(!showArgs)}><Icon name="send" size={12} />{d.proposedAction.tool === 'github.reply' ? 'Respuesta en GitHub' : d.proposedAction.tool.replace(/^mcp__claude_ai_/, '').replace('__', ' · ')}</button>
          <button className="btn sm ghost" onClick={copy} data-tip="Copiar el contenido para aplicarlo a mano">Copiar</button>
          {showArgs && (typeof d.proposedAction.args?.body === 'string'
            ? <div className="px-inset pre small" style={{ padding: 8, maxHeight: 240, overflow: 'auto' }}><div className="label">Texto propuesto</div>{d.proposedAction.args.body}</div>
            : <pre className="px-inset mono pre" style={{ padding: 8, maxHeight: 200, overflow: 'auto' }}>{JSON.stringify(d.proposedAction.args, null, 2)}</pre>)}
        </div>
      )}
      {snap && snap.instance === 'real' && d.status === 'open' && <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setWork(!work)} data-tip="Que un agente lo trabaje y te proponga; después lo revisás y aprobás">{work ? 'Ocultar trabajo con agente' : 'Trabajar con un agente'}</button>}
      {work && snap && <WorkThread refId={`decision:${d.id}`} title={d.title} snap={snap} names={Object.fromEntries(snap.agents.map((a) => [a.id, a.name]))} act={act}
        context={{ decision: { title: d.title, context: d.context, proposedAction: d.proposedAction, agent: d.agentId } }} firstText={`Trabajá esta decisión: analizala y proponé qué hacer, con el texto o cambio concreto.`} />}
      {d.status === 'open' ? (
        <div className="row" style={{ marginTop: 8 }}>
          {d.options?.length ? <select className="select" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Opción">{d.options.map((o) => <option key={o}>{o}</option>)}</select> : null}
          <input className="input grow" placeholder={d.proposedAction?.tool === 'github.reply' ? 'Nota (opcional, se suma a la respuesta)' : 'Nota (opcional)'} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn ok sm" onClick={() => resolve('approved')}><Icon name="check" size={14} />Aprobar</button>
          <button className="btn danger sm" onClick={() => resolve('rejected')}><Icon name="x" size={14} />Rechazar</button>
        </div>
      ) : (
        <div className="small dim" style={{ marginTop: 6 }}>
          {d.status === 'approved' ? '✓ aprobada' : d.status === 'rejected' ? '✗ rechazada' : d.status}
          {d.applyStatus === 'pending_manual' && ` · se aplica en ${where} en unos minutos`}{d.applyStatus === 'pending' && ' · aplicándose…'}{d.applyStatus === 'applied' && ` · ✓ aplicada en ${where}`}{d.applyStatus === 'apply_failed' && ' · ✗ no se pudo aplicar, reintento manual con Copiar'}
          {d.resolution?.choice && ` · ${d.resolution.choice}`}{d.resolution?.note && ` · “${d.resolution.note}”`}
        </div>
      )}
    </article>
  );
}

export function TaskRow({ t, onClick }: { t: Task; onClick?: () => void }) {
  const { on, map } = usePlain();
  const pl = on ? map[t.id] : undefined;
  return (
    <tr className={onClick ? 'click' : ''} onClick={onClick}>
      <td><b>{t.agentId}</b><div className="small mute"><TaskLabel t={t} /></div></td>
      <td><TaskStatus status={t.status} /></td>
      <td className="small dim">{t.trigger || t.createdBy}</td>
      <td className="small dim">{ago(t.updatedAt)}</td>
      <td className="small">{pl ? <Linkify text={pl.title} /> : <><Linkify text={(t.output?.summary || t.error || '').slice(0, 120)} />{on && t.output?.summary && <> <Untranslated /></>}</>}</td>
    </tr>
  );
}

/** "work · DEV-4950" with the ticket linked (work threads), else the intent. */
export function TaskLabel({ t }: { t: { intent: string; input?: any } }) {
  const ref = String(t.input?.ref || '');
  if (ref.startsWith('ticket:')) return <>{t.intent === 'work' ? 'trabajo' : t.intent} · <Linkify text={ref.slice(7)} /></>;
  return <>{t.intent}</>;
}

export { StatePill };
