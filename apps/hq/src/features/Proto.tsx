// Agent branch of the prototype for a work thread: what changed, a live preview, and Giggi's call (bring it in / discard).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { post } from '../api/client';
import type { Act } from './common';

export interface WorktreeInfo {
  slug: string; branch: string; base: string; exists: boolean; agentId: string;
  files: string[]; commits: string[]; previews: { file: string; changed: boolean }[];
}

const pageName = (f: string) => f.replace(/\.html$/, '').replace(/[-_]+/g, ' ');

function ProtoViewer({ slug, file, onClose }: { slug: string; file: string; onClose: () => void }) {
  const [stamp] = useState(() => Date.now()); // fresh copy on open, no reload while the thread polls
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [onClose]);
  return createPortal(
    <div className="drawer-bg doc-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer px-frame thick proto-view" role="dialog" aria-label={`Prototipo ${pageName(file)}`}>
        <div className="row"><b className="grow">Prototipo · {pageName(file)} <span className="mute small">(rama del agente)</span></b><button className="btn sm" onClick={onClose} aria-label="Cerrar">✕</button></div>
        <iframe title={`Prototipo ${file}`} src={`/proto/${slug}/${file}?t=${stamp}`} />
      </aside>
    </div>,
    document.body,
  );
}

/** "▶ Ver …" buttons for the pages the agent changed, shown right under its reply. */
export function ProtoLinks({ wt }: { wt: WorktreeInfo }) {
  const [open, setOpen] = useState<string | null>(null);
  const pages = wt.previews.filter((p) => p.changed);
  if (!pages.length) return null;
  return (
    <div style={{ marginTop: 6 }}>
      {pages.map((p) => <button key={p.file} className="btn sm primary doc-chip" onClick={() => setOpen(p.file)}>▶ Ver {pageName(p.file)}</button>)}
      {open && <ProtoViewer slug={wt.slug} file={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function ProtoPanel({ wt, refId, names, act, busy, reload }: { wt: WorktreeInfo; refId: string; names: Record<string, string>; act: Act; busy: boolean; reload: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const who = names[wt.agentId] || wt.agentId;
  const merge = () => { if (window.confirm(`¿Pasar lo que hizo ${who} a tu prototipo (${wt.base})? Queda como un commit; podés revertirlo después.`)) act(() => post('/api/work/merge', { ref: refId }).then(reload), 'Listo: ya está en tu prototipo'); };
  const discard = () => { if (window.confirm(`¿Descartar la rama de ${who}? Se borra lo que hizo y no se puede recuperar.`)) act(() => post('/api/work/discard', { ref: refId }).then(reload), 'Rama descartada'); };
  return (
    <div className="card proto-card">
      <div className="row"><b className="grow">Prototipo en la rama de {who}</b><span className="small mute">{wt.commits.length} cambio(s) · {wt.files.length} archivo(s)</span></div>
      {wt.previews.length ? (
        <div style={{ marginTop: 6 }}>
          {wt.previews.map((p) => <button key={p.file} className={`btn sm doc-chip${p.changed ? ' primary' : ''}`} onClick={() => setOpen(p.file)} data-tip={p.changed ? 'Cambió en esta rama' : 'Sin cambios en esta rama'}>▶ Ver {pageName(p.file)}</button>)}
        </div>
      ) : <div className="small mute" style={{ marginTop: 6 }}>Todavía no hay pantallas para ver.</div>}
      {!!wt.commits.length && <details className="small" style={{ marginTop: 6 }}><summary>Qué cambió</summary>{wt.commits.map((c) => <div key={c} className="mute">• {c.replace(/^\w+ /, '')}</div>)}</details>}
      {!!wt.commits.length && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="small mute grow">{busy ? 'Hay un agente trabajando: esperá que termine para decidir.' : 'Tu prototipo no cambia hasta que lo pases.'}</span>
          <button className="btn sm" disabled={busy} onClick={discard}>Descartar</button>
          <button className="btn ok sm" disabled={busy} onClick={merge}>Pasar a mi prototipo</button>
        </div>
      )}
      {open && <ProtoViewer slug={wt.slug} file={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
