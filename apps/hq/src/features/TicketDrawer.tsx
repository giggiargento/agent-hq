// Right-side drawer with the ticket preview: Linear fields, linked initiative, cached description/comments, and "ask an agent".
import { useEffect, useRef, useState } from 'react';
import { get, post, type Snapshot } from '../api/client';
import { Linkify, type Act } from './common';
import { usePlain, Untranslated } from './plain';
import { WorkThread } from './WorkThread';
import { Md } from '../ui/Md';

export interface TicketLite { key: string; title: string; state?: string; assignee?: string; priority?: number; cycle?: { number: number; name: string; startsAt: string; endsAt: string }; url?: string; team?: string; initiative?: string }
const PRIO = ['Sin prioridad', 'Urgente', 'Alta', 'Media', 'Baja'];
const STATES = ['Backlog', 'Todo', 'In Progress', 'In Review', 'Release', 'Done', 'Canceled'];
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : '');

export function TicketDrawer({ ticket: t, snap, names, initiativeTitle, onOpenInitiative, act, onClose, onChanged }: {
  ticket: TicketLite; snap: Snapshot; names: Record<string, string>; initiativeTitle?: string; onOpenInitiative: () => void; act: Act; onClose: () => void; onChanged: () => void;
}) {
  const [entity, setEntity] = useState<{ data: any; body: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const poll = useRef<number | undefined>(undefined);
  const id = `tk-${t.key.toLowerCase()}`;
  const real = snap.instance === 'real';
  const readEntity = () => get(`/api/entity?type=ticket&id=${id}`, 'real').then((e) => { setEntity(e); return e; }).catch(() => null);
  useEffect(() => { setEntity(null); setLoading(false); setErr(null); readEntity(); return () => window.clearInterval(poll.current); }, [t.key]);

  const loadDetail = async () => {
    setErr(null);
    const before = entity?.data?.detailAt;
    try { await post(`/api/tickets/${t.key}/detail`, {}); } catch (e: any) { setErr(e.message); return; }
    setLoading(true);
    const started = Date.now();
    window.clearInterval(poll.current);
    poll.current = window.setInterval(async () => {
      const e = await readEntity();
      if (e?.data?.detailAt && e.data.detailAt !== before) { window.clearInterval(poll.current); setLoading(false); onChanged(); }
      else if (Date.now() - started > 180000) { window.clearInterval(poll.current); setLoading(false); setErr('No llegó el detalle (revisá Actividad).'); }
    }, 4000);
  };
  const [state, setState] = useState(t.state || '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setState(t.state || ''), [t.key, t.state]);
  const changeState = (next: string) => { if (next === state) return; const prev = state; setState(next); setSaving(true);
    act(() => post(`/api/tickets/${t.key}/state`, { state: next }).then((r) => { onChanged(); return r; }).catch((e) => { setState(prev); throw e; }).finally(() => setSaving(false)), `${t.key} → ${next} en Linear`); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const inProgress =/^(In Progress|In Review|Release)$/i.test(state);
  const { on } = usePlain();
  const detailAt = entity?.data?.detailAt;
  const rawBody = (entity?.body || '').trim();
  const m = rawBody.match(/^## En idioma Giggi\s*\n([\s\S]*?)\n## Original\s*\n([\s\S]*)$/);
  const plainBody = m ? m[1].trim() : '';
  const body = m ? m[2].trim() : rawBody;
  const plainLine = (entity?.data?.plain || (t as any).plain) as string | undefined;

  return (
    <div className="drawer-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer px-frame thick" role="dialog" aria-label={`Ticket ${t.key}`}>
        <div className="row"><span className="mono key">{t.key}</span><span className="grow" /><button className="btn ghost icon sm" onClick={onClose} aria-label="Cerrar">×</button></div>
        <div className="h2" style={{ margin: '4px 0 8px' }}>{on && plainLine ? plainLine : t.title}</div>
        {on && plainLine && <div className="small mute" style={{ marginBottom: 6 }}>{t.title}</div>}
        {on && !plainLine && <div style={{ marginBottom: 6 }}><Untranslated /></div>}
        <div className="dgrid small">
          <span className="mute">Estado</span><span>{real && snap.mode.mode !== 'rest'
            ? <select className="select" value={state} disabled={saving} onChange={(e) => changeState(e.target.value)} aria-label="Estado en Linear" data-tip="Cambia el estado en Linear">
                {[...new Set([...STATES, state])].map((s) => <option key={s}>{s}</option>)}
              </select>
            : <span className="chip">{state || '—'}</span>}{saving && <span className="small mute"> guardando en Linear…</span>}</span>
          <span className="mute">Prioridad</span><span>{PRIO[t.priority ?? 0]}</span>
          <span className="mute">Asignado</span><span>{t.assignee ? names[t.assignee] || t.assignee : 'sin asignar'}</span>
          <span className="mute">Equipo</span><span>{t.team || '—'}</span>
          <span className="mute">Ciclo</span><span>{t.cycle ? `${t.cycle.name} · ${day(t.cycle.startsAt)} – ${day(t.cycle.endsAt)}` : 'Backlog'}</span>
          <span className="mute">Iniciativa</span><span>{t.initiative ? <button className="lnk" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={onOpenInitiative}>{initiativeTitle || t.initiative}</button> : '—'}</span>
        </div>
        {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="btn sm" style={{ alignSelf: 'flex-start', margin: '8px 0' }}>Abrir en Linear ↗</a>}

        {on && plainBody && <><div className="label">En idioma Giggi</div><div className="px-inset dbody small"><Md text={plainBody} /></div></>}
        <div className="label">{on && plainBody ? 'Original (técnico)' : 'Descripción y comentarios'}</div>
        <div className="px-inset dbody small">{body ? <Md text={body} /> : <span className="mute">Todavía no se cargó el detalle de este ticket.</span>}</div>
        <div className="row small mute" style={{ margin: '6px 0' }}>
          <span className="grow">{loading ? 'Leyendo desde Linear… (1 ejecución Haiku)' : detailAt ? `Cargado ${new Date(detailAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</span>
          {real && <button className="btn sm" disabled={loading} onClick={loadDetail} data-tip="Lee descripción y últimos comentarios con el conector de Linear (1 ejecución Haiku, solo lectura)">{detailAt ? 'Recargar detalle' : 'Cargar detalle desde Linear'}</button>}
        </div>
        {err && <div className="banner stopped small">{err}</div>}

        <WorkThread refId={`ticket:${t.key}`} title={`${t.key} ${t.title}`} snap={snap} names={names} act={act}
          context={{ ticket: { key: t.key, title: t.title, state, url: t.url, team: t.team, cycle: t.cycle?.name }, description: body.slice(0, 4000) || undefined }}
          {...(inProgress
            ? { startLabel: 'Revisar qué falta', firstText: `El ticket ${t.key} ya está ${state}: revisá lo que ya está hecho (PRs, commits, Figma, comentarios) y decime qué falta, sin rehacer ni pisar nada.` }
            : { firstText: `Trabajá el ticket ${t.key}: revisalo y proponé cómo resolverlo (qué cambiar, en qué pantallas y el texto concreto si aplica).` })} />
      </aside>
    </div>
  );
}
