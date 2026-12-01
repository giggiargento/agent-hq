import { useEffect, useState } from 'react';
import { get, post, type Decision } from '../api/client';
import { Empty } from '../ui/kit';
import { ago } from '../ui/kit';
import { DecisionCard, Linkify, openTicket, type Act } from './common';

type TState = 'pending' | 'answered' | 'resolved';
interface Thread { state?: TState; reply?: { by: string; at: string; text: string } | null; commentId?: number; path: string; line?: number; outdated: boolean; url: string; at: string; severity: string; kind: string; title: string; text: string }
interface Pr { repo: string; number: number; title: string; url: string; updatedAt: string; draft: boolean; ticket: string | null; threads: Thread[]; pending?: number }
export interface PrsData { at: string | null; prs: Pr[]; pending: number; error: { error: string } | null; proposed?: Record<string, string>; syncing: boolean }

const SEV: Record<string, string> = { critical: 'var(--coral)', major: 'var(--coral)', minor: 'var(--lamp)', trivial: 'var(--mute, #9a8)', nitpick: 'var(--mute, #9a8)' };
const sevColor = (s: string) => SEV[s.toLowerCase()] || 'var(--lamp)';
// Plain-language label for CodeRabbit's severity words.
const SEV_ES: Record<string, string> = { critical: 'Crítico', major: 'Importante', minor: 'Menor', trivial: 'Detalle', nitpick: 'Detalle' };
/** Reply proposals for CodeRabbit live in the PRs tab, not in the Bandeja. */
export const isPrReply = (d: Decision) => d.proposedAction?.tool === 'github.reply';

export function usePrs() {
  const [data, setData] = useState<PrsData | null>(null);
  const load = () => get<PrsData>('/api/prs').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  return { data, reload: load };
}

const stateOf = (t: Thread): TState => t.state || 'pending';

export function PrsPanel({ data, reload, decisions, act }: { data: PrsData | null; reload: () => void; decisions: Decision[]; act: Act }) {
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<'pending' | 'done'>('pending');
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await post('/api/prs/sync'); setTimeout(() => { reload(); setBusy(false); }, 6000); } catch { setBusy(false); } };
  if (!data) return <Empty>Cargando…</Empty>;
  const byId = new Map(decisions.filter(isPrReply).map((d) => [String(d.proposedAction?.args?.commentId), d]));
  const want = (t: Thread) => (view === 'pending' ? stateOf(t) === 'pending' : stateOf(t) !== 'pending');
  const list = data.prs.map((p) => ({ ...p, shown: p.threads.filter(want) })).filter((p) => p.shown.length);
  const done = data.prs.reduce((n, p) => n + p.threads.filter((t) => stateOf(t) !== 'pending').length, 0);
  return (
    <>
      <div className="row small" style={{ marginBottom: 8 }}>
        <span className="mute grow">Comentarios de CodeRabbit en tus PRs abiertos. Frontend propone cada respuesta acá; las que aprobás se publican en GitHub con tu cuenta.</span>
        {data.at && <span className="mute">actualizado {ago(data.at)}</span>}
        <button className="btn sm" onClick={refresh} disabled={busy || data.syncing}>{busy || data.syncing ? 'Actualizando…' : 'Actualizar'}</button>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="tab" aria-selected={view === 'pending'} onClick={() => setView('pending')}>Pendientes{data.pending > 0 && <span className="badge" style={{ marginLeft: 6 }}>{data.pending}</span>}</button>
        <button className="tab" aria-selected={view === 'done'} onClick={() => setView('done')}>Respondidos <span className="mute small">({done})</span></button>
      </div>
      {data.error && <div className="small" style={{ color: 'var(--coral)', marginBottom: 8 }}>No se pudo leer GitHub: {data.error.error}</div>}
      {list.length === 0 ? <Empty icon="check">{view === 'pending' ? 'No hay comentarios del conejo pendientes. 🐰' : 'Todavía no hay comentarios respondidos.'}</Empty> : list.map((p) => {
        const id = `${p.repo}#${p.number}`;
        const isOpen = open === id;
        return (
          <article key={id} className="card" style={{ marginBottom: 8 }}>
            <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : id)}>
              <span className="badge">{p.shown.length}</span>
              <span className="grow"><b>{p.title.replace(/^[A-Z][A-Z0-9]+-\d+\s*/, '')}</b> <span className="small mute">{p.repo.split('/')[1]} #{p.number}{p.draft ? ' · borrador' : ''}</span></span>
              {p.ticket && <button className="btn sm" onClick={(e) => { e.stopPropagation(); openTicket(p.ticket!); }}>{p.ticket}</button>}
              <a className="btn sm ghost" href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>GitHub ↗</a>
              <span className="small mute">{isOpen ? '▾' : '▸'}</span>
            </div>
            {isOpen && p.shown.map((t) => {
              const d = t.commentId ? byId.get(String(t.commentId)) : undefined;
              const st = stateOf(t);
              return (
                <div key={t.url} className="px-inset small" style={{ padding: 8, marginTop: 6 }}>
                  <div className="row">
                    <span className="chip" style={{ color: sevColor(t.severity) }}>{SEV_ES[t.severity.toLowerCase()] || t.severity || 'Comentario'}</span>
                    <b className="grow"><Linkify text={t.title} /></b>
                    {st !== 'pending' && <span className="chip">{st === 'resolved' ? '✓ resuelto' : '✓ respondido'}</span>}
                    {st === 'pending' && !d && <span className="chip mute" data-tip="Frontend la propone en unos minutos (en Working)">Frontend la está preparando</span>}
                    <a className="btn sm ghost" href={t.url} target="_blank" rel="noreferrer">{st === 'pending' ? 'Responder ↗' : 'Ver ↗'}</a>
                  </div>
                  {t.text && <div className="dim" style={{ marginTop: 4 }}>{t.text}</div>}
                  <div className="mute" style={{ marginTop: 4 }}>{t.path.split('/').pop()}{t.line ? `:${t.line}` : ''}{t.outdated ? ' · el código ya cambió desde el comentario' : ''} · {ago(t.at)}</div>
                  {t.reply && <div style={{ marginTop: 6, paddingLeft: 8, borderLeft: '3px solid var(--aqua)' }}><span className="mute">{t.reply.by} · {ago(t.reply.at)}</span><div className="pre">{t.reply.text}</div></div>}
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
