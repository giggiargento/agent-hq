import { useEffect, useState } from 'react';
import { get } from '../api/client';
import { ago, usd } from '../ui/kit';

interface Win { pct: number; resetsAt: string | null; status: string | null }
export interface PlanData { plan: { at: string; fiveHour: Win | null; sevenDay: Win | null } | null; stopAt: number; week: { runs: number; costUsd: number; tokens: number } }

export function usePlanUsage() {
  const [data, setData] = useState<PlanData | null>(null);
  useEffect(() => { const load = () => get<PlanData>('/api/usage/plan').then(setData).catch(() => {}); load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  return data;
}

const color = (pct: number, stop: number) => (pct >= stop ? 'var(--coral)' : pct >= 75 ? 'var(--lamp)' : 'var(--aqua)');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

function Bar({ label, w, stop }: { label: string; w: Win | null; stop: number }) {
  if (!w) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="row small"><b className="grow">{label}</b><b style={{ color: color(w.pct, stop) }}>{w.pct}%</b></div>
      <div className="px-inset" style={{ height: 14, position: 'relative', marginTop: 4 }}>
        <div style={{ position: 'absolute', inset: 0, width: `${Math.min(100, w.pct)}%`, background: color(w.pct, stop) }} />
        <div data-tip={`Los agentes paran al ${stop}%`} style={{ position: 'absolute', top: -3, bottom: -3, left: `${stop}%`, width: 2, background: 'var(--ink)' }} />
      </div>
      <div className="small mute" style={{ marginTop: 2 }}>se renueva {when(w.resetsAt)}</div>
    </div>
  );
}

/** Claude Team plan limits (shared by Giggi's own Claude use and the agents). */
export function PlanUsageCard({ data }: { data: PlanData | null }) {
  if (!data) return null;
  const p = data.plan;
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <div className="label">Plan de Claude (tu cuenta Team)</div>
      {!p ? <div className="small mute">Todavía no hay medición: aparece después de la próxima corrida de un agente.</div> : <>
        <Bar label="Semana (todos los modelos)" w={p.sevenDay} stop={data.stopAt} />
        <Bar label="Últimas 5 horas" w={p.fiveHour} stop={data.stopAt} />
        <div className="small dim">
          Es el mismo límite que usás vos en Claude y Claude Code. Los agentes de Agent HQ se frenan solos al {data.stopAt}% de la semana para no comerse tu cuota.
          En los últimos 7 días los agentes hicieron {data.week.runs} corridas (≈ {usd(data.week.costUsd)} a precio de lista); casi todo el resto del consumo es uso directo de Claude.
        </div>
        <div className="small mute" style={{ marginTop: 4 }}>medido {ago(p.at)}</div>
      </>}
    </div>
  );
}
