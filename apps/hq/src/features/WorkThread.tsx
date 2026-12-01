// Work thread with an agent on a ticket or an inbox decision: assign → agent works and proposes → Giggi reviews,
// replies (ping-pong) and approves. Backed by /api/work (one task per message; the agent gets the conversation so far).
import { useEffect, useRef, useState } from 'react';
import { get, post, type Decision, type Snapshot } from '../api/client';
import { DecisionCard, Linkify, type Act } from './common';
import { Md } from '../ui/Md';
import { DocChips } from './Docs';
import { ProtoLinks, ProtoPanel, type WorktreeInfo } from './Proto';

interface Turn { id: string; agentId: string; from?: string | null; message: string; status: string; reply: string | null; docs?: string[]; error: string | null; createdAt: string; finishedAt: string | null }
interface Thread { ref: string; turns: Turn[]; decisions: Decision[]; review: { status: 'approved' | 'changes'; note?: string; at: string } | null; worktree?: WorktreeInfo | null }

/** The right agent for a ticket, from its title tags ([UX], [DS], [FE], [QA]…); falls back to the Orquestador. */
export function suggestAgent(title: string, agents: Snapshot['agents']) {
  const on = (id: string) => agents.find((a) => a.id === id && a.enabled)?.id;
  const t = title.toUpperCase();
  const pick = /\[UX\]|RESEARCH|ENTREVISTA/.test(t) ? on('ux-research')
    : /\[DS\]|^DS:|DESIGN SYSTEM|WHALEMATE-UI/.test(t) ? on('ds-audit')
    : /\[FE\]|\[BE\]/.test(t) ? on('frontend')
    : /\[QA\]/.test(t) ? on('qa')
    : /ESTRATEGIA|ROADMAP|OKR/.test(t) ? on('product-strategy') : undefined;
  return pick || on('orchestrator') || agents.find((a) => a.enabled)?.id || '';
}

const RUNNING = new Set(['queued', 'running']);

export function WorkThread({ refId, title, context, snap, names, act, firstText, startLabel = 'Poner a trabajar', defaultAgent }: {
  refId: string; title: string; context?: any; snap: Snapshot; names: Record<string, string>; act: Act; firstText: string; startLabel?: string; defaultAgent?: string;
}) {
  const [th, setTh] = useState<Thread | null>(null);
  const suggested = () => (defaultAgent && snap.agents.find((a) => a.id === defaultAgent && a.enabled)?.id) || suggestAgent(title, snap.agents);
  const [agentId, setAgentId] = useState(suggested);
  const [text, setText] = useState(firstText);
  const [err, setErr] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const load = () => get<Thread>(`/api/work?ref=${encodeURIComponent(refId)}`, 'real').then((t) => { setTh(t); return t; }).catch(() => null);
  useEffect(() => { setTh(null); setText(firstText); setAgentId(suggested()); load().then((t) => { if (t?.turns.length) setText(''); }); }, [refId]);
  const busy = !!th?.turns.some((t) => RUNNING.has(t.status));
  useEffect(() => { window.clearInterval(timer.current); if (busy) timer.current = window.setInterval(load, 5000); return () => window.clearInterval(timer.current); }, [busy]);
  useEffect(() => { const last = th?.turns.at(-1); if (last && agentId === suggested()) setAgentId(last.agentId); }, [th?.turns.length]);

  const working = snap.mode.mode === 'working';
  const send = async () => {
    setErr('');
    try { await post('/api/work', { ref: refId, agentId, instruction: text.trim(), title, context }); setText(''); load(); }
    catch (e: any) { setErr(e.message); }
  };
  const review = (status: 'approved' | 'changes') => act(() => post('/api/work/review', { ref: refId, status }).then(load), status === 'approved' ? 'Trabajo aprobado' : 'Marcado para cambios');
  const enabled = snap.agents.filter((a) => a.enabled);
  const has = !!th?.turns.length;
  const last = th?.turns.at(-1);
  const lastProtoTurn = th?.worktree ? [...th.turns].reverse().find((t) => t.agentId === th.worktree!.agentId && t.status === 'done')?.id : undefined;

  return (
    <div className="work">
      <div className="row" style={{ marginTop: 8 }}>
        <div className="label grow">Trabajo con agente</div>
        {th?.review?.status === 'approved' && <span className="chip" style={{ color: 'var(--ok, #3c8d5a)' }}>✓ aprobado</span>}
      </div>
      {th?.turns.map((t) => (
        <div key={t.id} style={{ marginBottom: 6 }}>
          {t.from
            ? <div className="bubble small handoff"><b>{names[t.from] || t.from} → {names[t.agentId] || t.agentId}:</b> <Linkify text={t.message} /></div>
            : <div className="bubble me small"><b>Giggi → {names[t.agentId] || t.agentId}:</b> <Linkify text={t.message} /></div>}
          <div className="bubble small" style={{ marginTop: 4, maxWidth: '100%' }}>
            <b>{names[t.agentId] || t.agentId}:</b>{' '}
            {t.reply ? <Md text={t.reply} /> : t.status === 'running' ? <span className="mute">trabajando… (puede tardar unos minutos)</span>
              : t.status === 'queued' ? <span className="mute">en cola, arranca en un momento</span>
              : t.status === 'paused_budget' ? <span className="mute">frenado: {names[t.agentId] || t.agentId} llegó a su límite de corridas de hoy. Probá con otro agente o subile el límite en Equipo.</span>
              : <span style={{ color: 'var(--coral)' }}>{t.error || t.status}</span>}
            <DocChips paths={t.docs || []} />
            {th?.worktree && t.id === lastProtoTurn && <ProtoLinks wt={th.worktree} />}
          </div>
        </div>
      ))}
      {th?.worktree && <ProtoPanel wt={th.worktree} refId={refId} names={names} act={act} busy={busy} reload={load} />}
      {!!th?.decisions.length && <>
        <div className="small mute" style={{ margin: '4px 0' }}>Lo que propone (aprobalo acá; se aplica solo lo que aprobás):</div>
        {th.decisions.map((d) => <DecisionCard key={d.id} d={d} instance="real" act={(fn, ok) => act(() => fn().then((x) => { load(); return x; }), ok)} compact={false} />)}
      </>}
      {has && !busy && th?.review?.status !== 'approved' && (
        <div className="row" style={{ margin: '4px 0' }}>
          <span className="small mute grow">¿Está bien lo que hizo {names[last!.agentId] || last!.agentId}?</span>
          <button className="btn ok sm" onClick={() => review('approved')}>Aprobar trabajo</button>
        </div>
      )}
      {!working ? <div className="small mute">Para asignar trabajo pasá a Working Mode.</div> : (
        <>
          <div className="row" style={{ marginTop: 4 }}>
            <select className="select" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agente">
              {enabled.map((a) => <option key={a.id} value={a.id}>{names[a.id] || a.name}{a.id === suggested() ? ' (sugerido)' : ''}</option>)}
            </select>
            <span className="small mute grow">{has ? 'Respondele o pedile cambios' : 'Asignale el trabajo'}</span>
          </div>
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={has ? 'Ej.: el texto está bien, pero sacá la parte de… / probá otra opción con…' : ''} aria-label="Mensaje al agente" style={{ marginTop: 6, resize: 'vertical', width: '100%' }} />
          <button className="btn primary sm" style={{ marginTop: 6 }} disabled={!text.trim() || !agentId || busy} onClick={send}>{busy ? 'Esperando respuesta…' : has ? 'Enviar' : startLabel}</button>
          {err && <div className="small" style={{ color: 'var(--coral)', marginTop: 4 }}>{err}</div>}
        </>
      )}
    </div>
  );
}
