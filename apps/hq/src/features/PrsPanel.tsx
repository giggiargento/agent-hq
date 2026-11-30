import { useEffect, useState } from 'react';
import { get, post } from '../api/client';
import { Empty } from '../ui/kit';
import { ago } from '../ui/kit';
import { Linkify, openTicket } from './common';

interface Thread { commentId?: number; path: string; line?: number; outdated: boolean; url: string; at: string; severity: string; kind: string; title: string; text: string }
interface Pr { repo: string; number: number; title: string; url: string; updatedAt: string; draft: boolean; ticket: string | null; threads: Thread[] }
export interface PrsData { at: string | null; prs: Pr[]; pending: number; error: { error: string } | null; proposed?: Record<string, string>; syncing: boolean }

const SEV: Record<string, string> = { critical: 'var(--coral)', major: 'var(--coral)', minor: 'var(--lamp)', trivial: 'var(--mute, #9a8)', nitpick: 'var(--mute, #9a8)' };
const sevColor = (s: string) => SEV[s.toLowerCase()] || 'var(--lamp)';
// Plain-language label for CodeRabbit's severity words.
const SEV_ES: Record<string, string> = { critical: 'Crítico', major: 'Importante', minor: 'Menor', trivial: 'Detalle', nitpick: 'Detalle' };

export function usePrs() {
  const [data, setData] = useState<PrsData | null>(null);
  const load = () => get<PrsData>('/api/prs').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  return { data, reload: load };
}

export function PrsPanel({ data, reload }: { data: PrsData | null; reload: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await post('/api/prs/sync'); setTimeout(() => { reload(); setBusy(false); }, 6000); } catch { setBusy(false); } };
  if (!data) return <Empty>Cargando…</Empty>;
  const list = data.prs.filter((p) => p.threads.length);
  return (
    <>
      <div className="row small" style={{ marginBottom: 8 }}>
        <span className="mute grow">Tus PRs abiertos con comentarios de CodeRabbit sin responder . Frontend te propone cada respuesta en la Bandeja; las que aprobás se publican en GitHub con tu cuenta.</span>
        {data.at && <span className="mute">actualizado {ago(data.at)}</span>}
        <button className="btn sm" onClick={refresh} disabled={busy || data.syncing}>{busy || data.syncing ? 'Actualizando…' : 'Actualizar'}</button>
      </div>
      {data.error && <div className="small" style={{ color: 'var(--coral)', marginBottom: 8 }}>No se pudo leer GitHub: {data.error.error}</div>}
      {list.length === 0 ? <Empty icon="check">No hay comentarios del conejo pendientes. 🐰</Empty> : list.map((p) => {
        const id = `${p.repo}#${p.number}`;
        const isOpen = open === id;
        return (
          <article key={id} className="card" style={{ marginBottom: 8 }}>
            <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : id)}>
              <span className="badge">{p.threads.length}</span>
              <span className="grow"><b>{p.title.replace(/^[A-Z][A-Z0-9]+-\d+\s*/, '')}</b> <span className="small mute">{p.repo.split('/')[1]} #{p.number}{p.draft ? ' · borrador' : ''}</span></span>
              {p.ticket && <button className="btn sm" onClick={(e) => { e.stopPropagation(); openTicket(p.ticket!); }}>{p.ticket}</button>}
              <a className="btn sm ghost" href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>GitHub ↗</a>
              <span className="small mute">{isOpen ? '▾' : '▸'}</span>
            </div>
            {isOpen && p.threads.map((t) => (
              <div key={t.url} className="px-inset small" style={{ padding: 8, marginTop: 6 }}>
                <div className="row">
                  <span className="chip" style={{ color: sevColor(t.severity) }}>{SEV_ES[t.severity.toLowerCase()] || t.severity || 'Comentario'}</span>
                  <b className="grow"><Linkify text={t.title} /></b>
                  {(() => { const pd = t.commentId ? data.proposed?.[t.commentId] : undefined; return pd ? <span className="chip" data-tip={pd.startsWith('d_') ? 'Frontend propuso una respuesta: aprobala en la Bandeja' : 'Frontend no pudo proponer; respondé en GitHub'}>{pd.startsWith('d_') ? 'Respuesta propuesta en Bandeja' : 'Sin propuesta'}</span> : <span className="chip mute" data-tip="Frontend la propone en unos minutos (en Working)">Frontend la está preparando</span>; })()}
                  <a className="btn sm ghost" href={t.url} target="_blank" rel="noreferrer">Responder ↗</a>
                </div>
                {t.text && <div className="dim" style={{ marginTop: 4 }}>{t.text}</div>}
                <div className="mute" style={{ marginTop: 4 }}>{t.path.split('/').pop()}{t.line ? `:${t.line}` : ''}{t.outdated ? ' · el código ya cambió desde el comentario' : ''} · {ago(t.at)}</div>
              </div>
            ))}
          </article>
        );
      })}
    </>
  );
}
