import { useEffect, useMemo, useRef, useState } from 'react';
import { useEngine, post, get, type EngineEvent } from '../api/client';
import { Icon, type IconName } from '../ui/icons';
import { Confirm, ToastProvider, useToast, usd } from '../ui/kit';
import { OfficeView, type OfficeViewHandle } from './OfficeView';
import { ModeSelector } from './ModeSelector';
import { AgentPanel } from '../features/AgentPanel';
import { InboxWindow, TasksWindow, AgentsWindow, InitiativesWindow, KnowledgeWindow, UsageWindow, ActivityWindow } from '../features/windows';
import { SettingsWindow } from '../features/Settings';
import { Home } from './Home';
import { PlainProvider, usePlain } from '../features/plain';

export type Section = 'inbox' | 'tasks' | 'agents' | 'initiatives' | 'knowledge' | 'usage' | 'activity' | 'settings';
const DOCK: { id: Section; label: string; icon: IconName }[] = [
  { id: 'inbox', label: 'Bandeja', icon: 'inbox' }, { id: 'tasks', label: 'Tareas', icon: 'tasks' }, { id: 'agents', label: 'Agentes', icon: 'whale' },
  { id: 'initiatives', label: 'Iniciativas', icon: 'star' }, { id: 'knowledge', label: 'Conocimiento', icon: 'book' },
  { id: 'usage', label: 'Consumo', icon: 'bars' }, { id: 'activity', label: 'Actividad', icon: 'pulse' }, { id: 'settings', label: 'Ajustes', icon: 'gear' },
];

const OLD_UI = ['station', 'legacy'].includes(new URLSearchParams(location.search).get('office') || '');
export default function App() { return <ToastProvider><PlainProvider><Shell /></PlainProvider></ToastProvider>; }

function Shell() {
  const [forced, setForced] = useState<'real' | 'sandbox' | null>(null);
  const { snap, error, events, refresh, onEvent } = useEngine(forced);
  const [section, setSection] = useState<Section | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'stop' | 'quit'>(null);
  const [closed, setClosed] = useState(false);
  const [presentation, setPresentation] = useState<any>({});
  const office = useRef<OfficeViewHandle>(null);
  const toast = useToast();
  const { setMap } = usePlain();
  useEffect(() => { setMap(snap?.plain || {}); }, [snap?.plain]);

  useEffect(() => { get('/api/presentation').then(setPresentation).catch(() => {}); }, []);
  // Leaving sandbox resets the "view real data" override.
  useEffect(() => { if (snap && snap.mode.mode !== 'sandbox' && forced === 'real') setForced(null); }, [snap?.mode.mode]);

  // Notifications + office reactions from real (or replay) events of the visible instance.
  useEffect(() => onEvent((e: EngineEvent) => {
    const visible = e.instance === 'replay' || e.instance === (snap?.instance ?? 'real');
    if (e.type === 'system.mode_changed') toast({ icon: 'gear', text: `Modo: ${e.payload?.to}` });
    if (!visible) return;
    if (e.type === 'decision.created' && e.instance !== 'replay') toast({ icon: 'inbox', tone: 'warn', text: <>Nueva aprobación de <b>{e.agentId}</b>: {e.payload?.title}</> });
    if (e.type === 'budget.exceeded') toast({ icon: 'coin', tone: 'danger', text: `Presupuesto alcanzado: ${e.payload?.reason}` });
    if (e.type === 'run.finished' && e.instance !== 'replay') toast({ icon: e.payload?.exit === 'success' ? 'check' : 'alert', tone: e.payload?.exit === 'success' ? 'ok' : 'danger', text: `${e.agentId}: corrida ${e.payload?.exit} · ${usd(e.payload?.costUsd)}` });
    office.current?.onEngineEvent(e);
  }), [onEvent, snap?.instance, toast]);

  const openDecisions = snap?.decisions.filter((d) => d.status === 'open').length ?? 0;
  const mode = snap?.mode;
  const stopped = !!snap?.workspace.stopped;

  async function act(fn: () => Promise<any>, ok?: string) {
    try { await fn(); if (ok) toast({ icon: 'check', tone: 'ok', text: ok }); refresh(); } catch (e: any) { toast({ icon: 'alert', tone: 'danger', text: e.message }); }
  }

  if (closed) return <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><div className="px-frame thick" style={{ padding: 24 }}><div className="h1">Agent HQ cerrado</div><p className="dim">Podés cerrar esta ventana. Para volver, usá el acceso directo “Agent HQ”.</p></div></div>;

  const win = section && snap && (() => {
    const close = () => setSection(null);
    const props = { snap, onClose: close, act, openAgent: (id: string) => { setAgentId(id); setSection(null); } };
    switch (section) {
      case 'inbox': return <InboxWindow {...props} />;
      case 'tasks': return <TasksWindow {...props} />;
      case 'agents': return <AgentsWindow {...props} />;
      case 'initiatives': return <InitiativesWindow {...props} />;
      case 'knowledge': return <KnowledgeWindow {...props} />;
      case 'usage': return <UsageWindow {...props} />;
      case 'activity': return <ActivityWindow {...props} events={events} />;
      case 'settings': return <SettingsWindow {...props} onSpriteLab={(on) => office.current?.spriteLab(on)} />;
    }
  })();

  const dialogs = (<>
      {confirm === 'stop' && (
        <Confirm title="¿Detener ya?" tone="danger" confirmLabel="Detener todo" onCancel={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); act(() => post('/api/stop-now'), 'Equipo detenido. Las tareas cortadas se re-encolan al reanudar.'); }}>
          <p>Corta las ejecuciones en curso y bloquea todas las herramientas. Las tareas interrumpidas quedan registradas y vuelven a la cola al reanudar. No se pierde nada.</p>
        </Confirm>
      )}
      {confirm === 'quit' && (
        <Confirm title="¿Cerrar Agent HQ?" confirmLabel="Cerrar" onCancel={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); post('/api/shutdown').finally(() => setClosed(true)); }}>
          <p>Se apaga el motor local. Si hay ejecuciones en curso se interrumpen de forma segura y se re-encolan al volver a abrir.</p>
        </Confirm>
      )}
  </>);
  // Default home = strip + board. The isometric station stays reachable with ?office=station (or ?office=legacy).
  if (!OLD_UI) return (<><Home snap={snap} error={error} events={events} presentation={presentation} act={act} forced={forced} setForced={setForced} onStop={() => setConfirm('stop')} onQuit={() => setConfirm('quit')} />{dialogs}</>);

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <OfficeView ref={office} snap={snap} presentation={presentation} selected={agentId}
        onSelect={(id) => { setAgentId(id); if (id) setSection(null); }} onOpen={(t) => { setSection(t as Section); setAgentId(null); }} />

      {/* ---------- top HUD ---------- */}
      <header style={{ position: 'absolute', top: 8, left: 8, right: 8, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start', pointerEvents: 'none', zIndex: 20 }}>
        <div className="px-frame thick" style={{ padding: '6px 14px', pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="whale" size={30} color="var(--aqua)" accent="var(--pearl)" />
          <div><div className="h2" style={{ lineHeight: 1 }}>Whalemate Agent HQ</div><div className="small mute">{snap?.workspace.name || 'conectando…'}</div></div>
        </div>
        <div style={{ pointerEvents: 'auto' }}>{mode && <ModeSelector mode={mode} act={act} />}</div>
        <div style={{ flex: 1 }} />
        {snap && (
          <div className="px-frame thick" style={{ padding: '6px 10px', pointerEvents: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
            <button className="btn ghost sm" onClick={() => setSection('usage')} data-tip="Consumo de hoy (estimado de cuota)">
              <Icon name="coin" size={16} color="var(--lamp)" accent="var(--amber)" />{snap.usage.today.runs}/{snap.budget.runs ?? '∞'} · {usd(snap.usage.today.costUsd)}
            </button>
            <button className="btn ghost sm" onClick={() => setSection('inbox')} data-tip="Bandeja de aprobaciones">
              <Icon name="inbox" size={16} />{openDecisions > 0 && <span className="badge">{openDecisions}</span>}
            </button>
            {stopped
              ? <button className="btn ok sm" onClick={() => act(() => post('/api/stop', { on: false }), 'Equipo reanudado')} data-tip="Quitar el freno de emergencia"><Icon name="play" size={14} />Reanudar</button>
              : <button className="btn danger sm" onClick={() => setConfirm('stop')} data-tip="Detener ya todas las ejecuciones"><Icon name="power" size={14} />Detener</button>}
            <button className="btn ghost icon sm" onClick={() => setConfirm('quit')} data-tip="Cerrar Agent HQ"><Icon name="close" size={14} /></button>
          </div>
        )}
      </header>

      {/* ---------- status banners ---------- */}
      <div style={{ position: 'absolute', bottom: 96, left: 12, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start', zIndex: 5, maxWidth: 'calc(100vw - 24px)' }}>
        {error && <div className="banner stopped"><Icon name="alert" size={14} />{error}</div>}
        {stopped && <div className="banner stopped"><Icon name="power" size={14} />Freno de emergencia activo: no se ejecuta nada.</div>}
        {snap?.workspace.paused && <div className="banner locked"><Icon name="coin" size={14} />Pausado: {snap.workspace.pausedReason}<button className="btn sm ghost" onClick={() => act(() => post('/api/resume'), 'Pausa removida')}>Quitar pausa</button></div>}
        {mode?.mode === 'sandbox' && (
          <div className="banner sandbox"><Icon name="flask" size={14} />
            {snap?.instance === 'real' ? 'Sandbox · viendo datos reales en solo lectura' : 'Sandbox · datos de prueba [PRUEBA], aislados de Whalemate'}
            <button className="btn sm ghost" onClick={() => setForced(forced === 'real' ? null : 'real')}>{forced === 'real' ? 'Volver al sandbox' : 'Ver datos reales'}</button>
          </div>
        )}
        {mode?.mode === 'rest' && <div className="banner rest"><Icon name="moon" size={14} />Rest Mode: el equipo descansa. Podés consultar todo; no se inician ejecuciones.</div>}
        {snap?.replay && <div className="banner replay"><Icon name="replay" size={14} />Reproducción de actividad grabada · no es actividad real ({snap.replay.sent}/{snap.replay.total})<button className="btn sm ghost" onClick={() => act(() => post('/api/replay/stop'))}>Detener</button></div>}
      </div>

      {/* ---------- window slot ---------- */}
      {(win || agentId) && snap && (
        <div style={{ position: 'absolute', top: 76, right: 8, bottom: 84, width: 'min(760px, 62vw)', display: 'flex', zIndex: 10 }}>
          {agentId ? <AgentPanel key={agentId} agentId={agentId} snap={snap} act={act} onClose={() => setAgentId(null)} /> : win}
        </div>
      )}

      {/* ---------- dock ---------- */}
      <nav aria-label="Secciones" className="px-frame thick" style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 2, padding: '4px 6px' }}>
        {DOCK.map((d) => (
          <button key={d.id} className={`btn dock-btn ${section === d.id ? 'on' : 'ghost'}`} onClick={() => { setSection(section === d.id ? null : d.id); setAgentId(null); }} aria-label={d.label}>
            <span style={{ position: 'relative' }}><Icon name={d.icon} size={24} />{d.id === 'inbox' && openDecisions > 0 && <span className="badge" style={{ position: 'absolute', top: -8, right: -14 }}>{openDecisions}</span>}</span>
            <span>{d.label}</span>
          </button>
        ))}
      </nav>

      {dialogs}
    </div>
  );
}
