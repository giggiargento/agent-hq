import { useEffect, useState } from 'react';
import { get, post } from '../api/client';
import { Empty } from '../ui/kit';
import { Linkify } from './common';

interface Entry { date: string; text: string }
interface Slack { channel: string | null; sent: Record<string, { at: string; channel: string }> }
interface DailyData { entries: Entry[]; generating: boolean; last: { date: string; at: string } | null; slack?: Slack }

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

function Report({ e, slack, onSent }: { e: Entry; slack?: Slack; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const [serr, setSerr] = useState('');
  const sent = slack?.sent?.[e.date];
  const send = () => {
    if (sent && !window.confirm('Este daily ya se mandó a Slack. ¿Mandarlo de nuevo?')) return;
    if (!sent && !window.confirm('¿Mandar este daily al canal de Slack del equipo?')) return;
    setSending(true); setSerr('');
    post('/api/daily/slack', { date: e.date }).then(onSent).catch((x) => setSerr(String(x.message || x))).finally(() => setSending(false));
  };
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(e.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return (
    <article className="card" style={{ marginBottom: 8 }}>
      <div className="row"><b className="grow" style={{ textTransform: 'capitalize' }}>{fmt(e.date)}</b><button className="btn sm" onClick={copy}>{copied ? '✓ Copiado' : 'Copiar'}</button>
        {slack?.channel && <button className={`btn sm${sent ? '' : ' primary'}`} onClick={send} disabled={sending} data-tip={sent ? `Enviado ${new Date(sent.at).toLocaleString('es-AR', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}` : 'Lo publica en el canal del daily'}>{sending ? 'Enviando…' : sent ? '✓ Enviado a Slack' : 'Enviar a Slack'}</button>}</div>
      {serr && <div className="small" style={{ color: 'var(--coral)', marginTop: 4 }}>{serr}</div>}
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
      {!first ? <Empty icon="tasks">{data.generating ? 'Armando el primero…' : 'Todavía no hay reports.'}</Empty> : <Report e={first} slack={data.slack} onSent={load} />}
      {rest.length > 0 && <button className="btn sm ghost" onClick={() => setOld(!old)}>{old ? 'Ocultar anteriores' : `Ver anteriores (${rest.length})`}</button>}
      {old && rest.map((e) => <Report key={e.date} e={e} slack={data.slack} onSent={load} />)}
    </>
  );
}
