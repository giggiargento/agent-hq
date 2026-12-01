// Documents agents write (write_document) shown inside the app: chips in work threads, a viewer popup and the "Documentos" tab.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { get, post } from '../api/client';
import { Empty } from '../ui/kit';
import { Md } from '../ui/Md';
import { Linkify } from './common';

export interface DocInfo { path: string; agentId: string; taskId: string; ts: string; ref: string | null; topic: string | null }

/** Title of a doc: its first "# heading", else the file name. */
export const docName = (path: string) => path.split('/').pop()!.replace(/\.md$/, '').replace(/[-_]+/g, ' ');
const clean = (c: string) => c.replace(/^<!--[^\n]*-->\n?/, '');

async function removeDoc(path: string, title: string) {
  if (!window.confirm(`¿Borrar «${title}»? No se puede recuperar.`)) return false;
  await post('/api/docs/delete', { path });
  return true;
}

export function DocViewer({ path, onClose, onDeleted }: { path: string; onClose: () => void; onDeleted?: () => void }) {
  const [content, setContent] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { get<{ content: string | null }>(`/api/knowledge/doc?path=${encodeURIComponent(path)}`).then((r) => r.content == null ? setErr('El documento ya no existe.') : setContent(clean(r.content))).catch((e) => setErr(e.message)); }, [path]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [onClose]);
  const title = content?.match(/^#\s+(.+)$/m)?.[1] || docName(path);
  const copy = () => content && navigator.clipboard?.writeText(content).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return createPortal(
    <div className="drawer-bg doc-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer px-frame thick" role="dialog" aria-label={title} style={{ width: 'min(900px, 100%)' }}>
        <div className="row"><b className="grow">{title}</b><button className="btn sm" onClick={copy} disabled={!content}>{copied ? '✓ Copiado' : 'Copiar'}</button><button className="btn sm" onClick={() => removeDoc(path, title).then((ok) => { if (ok) { onDeleted?.(); onClose(); } }).catch((e) => setErr(e.message))} data-tip="Borrar el documento">Borrar</button><button className="btn sm" onClick={onClose} aria-label="Cerrar">✕</button></div>
        <div className="dbody" style={{ maxHeight: 'none', marginTop: 8 }}>
          {err ? <span style={{ color: 'var(--coral)' }}>{err}</span> : content == null ? <span className="mute">Cargando…</span> : <Md text={content} />}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

/** Clickable chips for the documents an agent wrote in one turn. */
export function DocChips({ paths }: { paths: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const list = (paths || []).filter((p) => !gone.includes(p));
  if (!list.length) return null;
  return (
    <div>
      {list.map((p) => <button key={p} className="btn sm doc-chip" onClick={() => setOpen(p)} data-tip="Abrir el documento acá">📄 {docName(p)}</button>)}
      {open && <DocViewer path={open} onClose={() => setOpen(null)} onDeleted={() => setGone((g) => [...g, open])} />}
    </div>
  );
}

export function DocsPanel({ names }: { names: Record<string, string> }) {
  const [docs, setDocs] = useState<DocInfo[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = () => get<{ docs: DocInfo[] }>('/api/docs').then((r) => setDocs(r.docs)).catch(() => setDocs([]));
  useEffect(() => { load(); }, []);
  const del = (d: DocInfo) => removeDoc(d.path, docName(d.path)).then((ok) => { if (ok) load(); });
  if (docs === null) return <Empty>Cargando…</Empty>;
  if (!docs.length) return <Empty icon="tasks">Los agentes todavía no armaron documentos.</Empty>;
  return (
    <>
      <table className="tbl small" style={{ width: '100%' }}>
        <thead><tr><th>Documento</th><th>Ticket</th><th>Agente</th><th>Fecha</th><th></th></tr></thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.path} className="click" onClick={() => setOpen(d.path)}>
              <td>📄 {docName(d.path)}</td>
              <td>{d.ref?.startsWith('ticket:') ? <Linkify text={d.ref.slice(7)} /> : '—'}</td>
              <td>{names[d.agentId] || d.agentId}</td>
              <td className="mute">{new Date(d.ts).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
              <td><button className="btn sm" onClick={(e) => { e.stopPropagation(); del(d); }} aria-label={`Borrar ${docName(d.path)}`} data-tip="Borrar el documento">Borrar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && <DocViewer path={open} onClose={() => setOpen(null)} onDeleted={load} />}
    </>
  );
}
