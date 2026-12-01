import { useEffect, useState } from 'react';
import { get, post } from '../api/client';
import { Empty } from '../ui/kit';
import { Linkify } from './common';

interface Entry { date: string; text: string }
interface DailyData { entries: Entry[]; generating: boolean; last: { date: string; at: string } | null }

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

function Report({ e }: { e: Entry }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(e.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return (
    <article className="card" style={{ marginBottom: 8 }}>
      <div className="row"><b className="grow" style={{ textTransform: 'capitalize' }}>{fmt(e.date)}</b><button className="btn sm" onClick={copy}>{copied ? '✓ Copiado' : 'Copiar'}</button></div>
      <div className="small" style={{ marginTop: 6 }}>
        {e.text.split('\n').map((l, i) => /^\*\*(.+)\*\*$/.test(l.trim())
          ? <div key={i} className="label" style={{ marginTop: i ? 8 : 0 }}>{l.trim().slice(2, -2)}</div>
          : l.trim() ? <div key={i} className={l.startsWith('Fuente no disponible') ? 'mute' : ''} style={{ paddingLeft: l.startsWith('- ') ? 8 : 0 }}><Linkify text={l.replace(/^- /, '• ')} /></div> : null)}
      </div>
    </article>
  );
}

export function DailyPanel() {
  const [data, setData] = useState<DailyData | null>(null);
  const [old, setOld] = useState(false);
  const [err, setErr] = useState('');
  const load = () => get<DailyData>('/api/daily').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, []);
  const generate = () => { setErr(''); post('/api/daily/generate').then(load).catch((e) => setErr(String(e.message || e))); };
  if (!data) return <Empty>Cargando…</Empty>;
  const [first, ...rest] = data.entries;
  return (
    <>
      <div className="row small" style={{ marginBottom: 8 }}>
        <span className="mute grow">Se arma solo cada día hábil a las 9:10 (commits, PRs, Linear y Granola). Listo para pegar en el daily del equipo.</span>
        <button className="btn sm" onClick={generate} disabled={data.generating} data-tip="1 ejecución Haiku, solo lectura">{data.generating ? 'Armando…' : 'Generar ahora'}</button>
      </div>
      {err && <div className="small" style={{ color: 'var(--coral)', marginBottom: 8 }}>{err}</div>}
      {!first ? <Empty icon="tasks">{data.generating ? 'Armando el primero…' : 'Todavía no hay reports.'}</Empty> : <Report e={first} />}
      {rest.length > 0 && <button className="btn sm ghost" onClick={() => setOld(!old)}>{old ? 'Ocultar anteriores' : `Ver anteriores (${rest.length})`}</button>}
      {old && rest.map((e) => <Report key={e.date} e={e} />)}
    </>
  );
}
