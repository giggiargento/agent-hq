import { useEffect, useState } from 'react';
import { get, post, type Decision } from '../api/client';
import { Empty } from '../ui/kit';
import { ago } from '../ui/kit';
import { DecisionCard, Linkify, openTicket, type Act } from './common';

// pending = the last word is someone else's · fix = you promised a change that isn't in the code yet · answered / resolved
type TState = 'pending' | 'fix' | 'answered' | 'resolved';
interface Msg { by: string; at: string; text: string; url?: string }
interface Thread { state?: TState; rabbit?: boolean; who?: string; followUp?: boolean; key?: string; last?: Msg | null; reply?: Msg | null; commentId?: number; path: string; line?: number; outdated: boolean; url: string; at: string; severity: string; kind: string; title: string; text: string }
interface Review { who: string; state: string; at: string; url: string; text: string }
interface Pr { repo: string; number: number; title: string; url: string; updatedAt: string; draft: boolean; ticket: string | null; threads: Thread[]; reviews?: Review[]; pending?: number; fix?: number }
export interface PrsData { at: string | null; prs: Pr[]; pending: number; fix?: number; error: { error: string } | null; proposed?: Record<string, string>; syncing: boolean }

const SEV: Record<string, string> = { critical: 'var(--coral)', major: 'var(--coral)', minor: 'var(--lamp)', trivial: 'var(--mute, #9a8)', nitpick: 'var(--mute, #9a8)' };
const sevColor = (s: string) => SEV[s.toLowerCase()] || 'var(--lamp)';
// Plain-language label for CodeRabbit's severity words.
const SEV_ES: Record<string, string> = { critical: 'Crítico', major: 'Importante', minor: 'Menor', trivial: 'Detalle', nitpick: 'Detalle' };
const REVIEW_ES: Record<string, string> = { APPROVED: 'aprobó', CHANGES_REQUESTED: 'pidió cambios', COMMENTED: 'comentó' };
/** Reply proposals for CodeRabbit live in the PRs tab, not in the Bandeja. */
export const isPrReply = (d: Decision) => d.proposedAction?.tool === 'github.reply';

export function usePrs() {
  const [data, setData] = useState<PrsData | null>(null);
  const load = () => get<PrsData>('/api/prs').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  return { data, reload: load };
}

const stateOf = (t: Thread): TState => t.state || 'pending';
type View = 'pending' | 'fix' | 'done';
const inView = (v: View, t: Thread) => (v === 'pending' ? stateOf(t) === 'pending' : v === 'fix' ? stateOf(t) === 'fix' : ['answered', 'resolved'].includes(stateOf(t)));
const asks = (p: Pr) => (p.reviews || []).filter((r) => r.state !== 'APPROVED');

export function PrsPanel({ data, reload, decisions, act }: { data: PrsData | null; reload: () => void; decisions: Decision[]; act: Act }) {
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<View>('pending');
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await post('/api/prs/sync'); setTimeout(() => { reload(); setBusy(false); }, 6000); } catch { setBusy(false); } };
  if (!data) return <Empty>Cargando…</Empty>;
  const replies = decisions.filter(isPrReply);
  // A thread's proposal: the one made for its latest comment (threadKey); older ones only when CodeRabbit hasn't answered back.
  const proposalFor = (t: Thread) => replies.find((d) => d.proposedAction?.args?.threadKey === t.key && d.status === 'open')
    || (!t.followUp ? replies.find((d) => String(d.proposedAction?.args?.commentId) === String(t.commentId) && d.status === 'open') : undefined);
  const list = data.prs.map((p) => ({ ...p, shown: p.threads.filter((t) => inView(view, t)), asks: view === 'pending' ? asks(p) : [] }))
    .filter((p) => p.shown.length || p.asks.length);
  const count = (v: View) => data.prs.reduce((n, p) => n + p.threads.filter((t) => inView(v, t)).length + (v === 'pending' ? asks(p).length : 0), 0);
  return (
    <>
      <div className="row small" style={{ marginBottom: 8 }}>
        <span className="mute grow">Lo que tus PRs abiertos te piden: comentarios de CodeRabbit y de personas, y cambios que prometiste. Frontend propone las respuestas al conejo; las que aprobás se publican con tu cuenta.</span>
        {data.at && <span className="mute">actualizado {ago(data.at)}</span>}
        <button className="btn sm" onClick={refresh} disabled={busy || data.syncing}>{busy || data.syncing ? 'Actualizando…' : 'Actualizar'}</button>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="tab" aria-selected={view === 'pending'} onClick={() => setView('pending')} data-tip="La última palabra es de otro: responder o leer">Para responder{count('pending') > 0 && <span className="badge" style={{ marginLeft: 6 }}>{count('pending')}</span>}</button>
        <button className="tab" aria-selected={view === 'fix'} onClick={() => setView('fix')} data-tip="Dijiste que lo cambiabas y el código todavía no cambió">Cambios por hacer{count('fix') > 0 && <span className="badge" style={{ marginLeft: 6 }}>{count('fix')}</span>}</button>
        <button className="tab" aria-selected={view === 'done'} onClick={() => setView('done')}>Listos <span className="mute small">({count('done')})</span></button>
      </div>
      {data.error && <div className="small" style={{ color: 'var(--coral)', marginBottom: 8 }}>No se pudo leer GitHub: {data.error.error}</div>}
      {list.length === 0 ? <Empty icon="check">{view === 'pending' ? 'Nada para responder. 🐰' : view === 'fix' ? 'No hay cambios prometidos sin hacer.' : 'Todavía no hay hilos cerrados.'}</Empty> : list.map((p) => {
        const id = `${p.repo}#${p.number}`;
        const isOpen = open === id;
        return (
          <article key={id} className="card" style={{ marginBottom: 8 }}>
            <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : id)}>
              <span className="badge">{p.shown.length + p.asks.length}</span>
              <span className="grow"><b>{p.title.replace(/^[A-Z][A-Z0-9]+-\d+\s*/, '')}</b> <span className="small mute">{p.repo.split('/')[1]} #{p.number}{p.draft ? ' · borrador' : ''}</span></span>
              {p.ticket && <button className="btn sm" onClick={(e) => { e.stopPropagation(); openTicket(p.ticket!); }}>{p.ticket}</button>}
              <a className="btn sm ghost" href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>GitHub ↗</a>
              <span className="small mute">{isOpen ? '▾' : '▸'}</span>
            </div>
            {isOpen && p.asks.map((r) => (
              <div key={r.url} className="px-inset small" style={{ padding: 8, marginTop: 6, borderLeft: '3px solid var(--coral)' }}>
                <div className="row"><span className="chip">👤 {r.who} {REVIEW_ES[r.state] || r.state.toLowerCase()}</span><span className="grow mute">{ago(r.at)}</span><a className="btn sm ghost" href={r.url} target="_blank" rel="noreferrer">Ver ↗</a></div>
                <div className="pre" style={{ marginTop: 4 }}><Linkify text={r.text} /></div>
              </div>
            ))}
            {isOpen && p.shown.map((t) => {
              const d = t.rabbit ? proposalFor(t) : undefined;
              const st = stateOf(t);
              return (
                <div key={t.url} className="px-inset small" style={{ padding: 8, marginTop: 6 }}>
                  <div className="row">
                    {t.rabbit ? <span className="chip" style={{ color: sevColor(t.severity) }}>{SEV_ES[t.severity.toLowerCase()] || t.severity || 'Comentario'}</span> : <span className="chip">👤 {t.who}</span>}
                    <b className="grow"><Linkify text={t.title.replace(/\*\*|`/g, '')} /></b>
                    {st === 'resolved' && <span className="chip">✓ resuelto</span>}
                    {st === 'answered' && <span className="chip">✓ respondido</span>}
                    {st === 'fix' && <span className="chip" style={{ color: 'var(--coral)' }}>falta el commit</span>}
                    {st === 'pending' && t.followUp && <span className="chip">te respondió</span>}
                    {st === 'pending' && t.rabbit && !d && <span className="chip mute" data-tip="Frontend la propone en unos minutos (en Working)">Frontend la está preparando</span>}
                    <a className="btn sm ghost" href={t.last?.url || t.url} target="_blank" rel="noreferrer">{st === 'pending' ? 'Responder ↗' : 'Ver ↗'}</a>
                  </div>
                  {t.text && <div className="dim" style={{ marginTop: 4 }}>{t.text}</div>}
                  <div className="mute" style={{ marginTop: 4 }}>{t.path.split('/').pop()}{t.line ? `:${t.line}` : ''}{t.outdated ? ' · el código ya cambió desde el comentario' : ''} · {ago(t.at)}</div>
                  {t.reply && <div style={{ marginTop: 6, paddingLeft: 8, borderLeft: '3px solid var(--aqua)' }}><span className="mute">vos · {ago(t.reply.at)}</span><div className="pre">{t.reply.text}</div></div>}
                  {t.last && <div style={{ marginTop: 6, paddingLeft: 8, borderLeft: '3px solid var(--lamp)' }}><span className="mute">{t.last.by} · {ago(t.last.at)}</span><div className="pre">{t.last.text}</div></div>}
                  {st === 'pending' && d && <div style={{ marginTop: 6 }}><DecisionCard d={d} instance="real" act={act} /></div>}
                </div>
              );
            })}
          </article>
        );
      })}
    </>
  );
}
