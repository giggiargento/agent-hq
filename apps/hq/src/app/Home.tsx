// Default home: office strip (top) + work board (below). The board shows REAL Linear tickets and, separately, agent initiatives.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, type Snapshot, type EngineEvent } from '../api/client';
import { Icon } from '../ui/icons';
import { Empty, usd } from '../ui/kit';
import { HerdrOffice } from '../strip/HerdrOffice';
import { ModeSelector } from './ModeSelector';
import { AgentPanel } from '../features/AgentPanel';
import { InboxWindow, AgentsWindow, KnowledgeWindow, UsageWindow, ActivityWindow } from '../features/windows';
import { SettingsWindow } from '../features/Settings';
import { TicketDrawer } from '../features/TicketDrawer';
import { PrsPanel, usePrs, isPrReply } from '../features/PrsPanel';
import { usePlanUsage } from '../features/PlanUsage';
import { DailyPanel } from '../features/DailyPanel';
import { DocsPanel } from '../features/Docs';
import { InitiativesPanel } from '../features/Initiatives';
import { NotesPopup } from '../features/Desk';
import { PomodoroPopup, SoundsPopup, PomodoroChip } from '../features/Pomodoro';
import { NotificationBell, type Notif } from '../features/Notifications';
import { PlainToggle, usePlain, Untranslated } from '../features/plain';

type Act = (fn: () => Promise<any>, ok?: string) => void;
type Tab = 'tickets' | 'initiatives' | 'inbox' | 'prs' | 'docs' | 'daily';
type Cycle = 'current' | 'next' | 'backlog' | 'all';
type Menu = 'activity' | 'agents' | 'usage' | 'knowledge' | 'settings';
interface Ticket { key: string; title: string; state?: string; assignee?: string; priority?: number; cycle?: { number: number; name: string; startsAt: string; endsAt: string }; url?: string; team?: string; initiative?: string; bucket: 'current' | 'next' | 'previous' | 'backlog' }
interface Initiative { id: string; title: string; status: string; owner?: string; linearIssues?: string }

const STAGES = ['idea', 'proposed', 'discovery', 'design', 'delivery', 'done'] as const;
const BUCKET_LABEL = { current: 'Ciclo actual', next: 'Próximo ciclo', previous: 'Ciclo anterior', backlog: 'Backlog' } as const;
const PRIO = ['—', 'Urgente', 'Alta', 'Media', 'Baja'];
const STATE_DOT: Record<string, string> = { idle: 'var(--haze)', working: 'var(--aqua)', thinking: 'var(--orchid)', collaborating: 'var(--lamp)', waiting: 'var(--amber)', needs_approval: 'var(--coral)', completed: 'var(--teal)', error: 'var(--ember)' };
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : '');
const linkedIds = (i: Initiative) => (i.linearIssues || '').split(',').map((x) => x.trim()).filter(Boolean);

export function Home({ snap, error, events, presentation, act, forced, setForced, onStop, onQuit }: {
  snap: Snapshot | null; error: string | null; events: EngineEvent[]; presentation: any; act: Act;
  forced: 'real' | 'sandbox' | null; setForced: (v: 'real' | 'sandbox' | null) => void; onStop: () => void; onQuit: () => void;
}) {
  const [tab, setTab] = useState<Tab>('tickets');
  const prs = usePrs();
  const plan = usePlanUsage();
  const [cycle, setCycle] = useState<Cycle>('current');
  const [agent, setAgent] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelAgent, setPanelAgent] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<string | undefined>(undefined);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [desk, setDesk] = useState<'notes' | 'pomodoro' | 'sounds' | null>(null);
  useEffect(() => { const f = (e: Event) => setDesk((e as CustomEvent).detail); window.addEventListener('hq:office', f); return () => window.removeEventListener('hq:office', f); }, []); // clock, window, cat picture
  const openAgent = (id: string, t?: string) => { setPanelTab(t); setPanelAgent(id); setMenu(null); };
  /** Bell / Windows notification clicked: go where Giggi has to look. */
  const openNotif = (n: Notif) => {
    if (n.kind === 'reminder' || n.kind === 'pomodoro') { setDesk('pomodoro'); return; }
    if (n.ref?.startsWith('ticket:')) { window.dispatchEvent(new CustomEvent('hq:open-ticket', { detail: n.ref.slice(7) })); return; }
    setTicket(null);
    setTab(n.kind === 'daily' ? 'daily' : 'inbox');
  };
  const [stripOpen, setStripOpen] = useState(() => { try { return localStorage.getItem('hq.strip') !== '0'; } catch { return true; } });
  const [stripH, setStripH] = useState(() => { try { return Math.min(420, Math.max(160, Number(localStorage.getItem('hq.stripH')) || 220)); } catch { return 220; } });
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [inits, setInits] = useState<Initiative[] | null>(null);
  const [sync, setSync] = useState<{ lastSync: { at: string; upserted: number } | null; syncing: boolean }>({ lastSync: null, syncing: false });
  const inst = snap?.instance;
  const { on: plainOn } = usePlain();
  const translate = () => act(() => post('/api/plain/translate'), 'Traduciendo a idioma Giggi (1 ejecución Haiku)');

  useEffect(() => { try { localStorage.setItem('hq.strip', stripOpen ? '1' : '0'); localStorage.setItem('hq.stripH', String(stripH)); } catch { /* ignore */ } }, [stripOpen, stripH]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'i') setStripOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const load = useCallback(() => {
    if (!inst) return;
    get('/api/tickets', inst).then((r) => { setTickets(r.items || []); setSync({ lastSync: r.lastSync || null, syncing: !!r.syncing }); }).catch(() => setTickets([]));
    get('/api/entities?type=initiative', inst).then((r) => setInits(r.items || [])).catch(() => setInits([]));
  }, [inst]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  // Ticket keys clicked anywhere (inbox cards, chat…) open the preview; unknown keys open Linear directly.
  useEffect(() => {
    const onOpen = async (e: Event) => {
      const key = String((e as CustomEvent).detail || '');
      const local = (tickets || []).find((t) => t.key === key);
      if (local) { setTicket(local); return; }
      for (const i of [inst, 'real']) {
        try { const t = await get(`/api/entity?type=ticket&id=tk-${key.toLowerCase()}`, i); if (t && t.key) { setTicket(t); return; } } catch { /* not synced */ }
      }
      const sample = (tickets || []).find((t) => t.url)?.url || '';
      const slug = sample.match(/^https:\/\/linear\.app\/([^/]+)\//)?.[1];
      window.open(slug ? `https://linear.app/${slug}/issue/${key}` : `https://linear.app/search?q=${encodeURIComponent(key)}`, '_blank', 'noopener');
    };
    window.addEventListener('hq:open-ticket', onOpen);
    return () => window.removeEventListener('hq:open-ticket', onOpen);
  }, [tickets, inst]);
  useEffect(() => { if (events[0]?.type === 'entity.recorded') load(); }, [events, load]);

  const names = useMemo(() => Object.fromEntries((snap?.agents || []).map((a) => [a.id, presentation?.agents?.[a.id]?.displayName || a.name])), [snap?.agents, presentation]);
  const open = snap?.decisions.filter((d) => d.status === 'open' && !isPrReply(d)).length ?? 0;
  const stopped = !!snap?.workspace.stopped;
  const mode = snap?.mode;
  const sinTraducir = (snap?.decisions || []).filter((d) => d.status === 'open' && !isPrReply(d) && !snap?.plain?.[d.id]).length;

  // drag-resize of the strip
  const drag = useRef<{ y: number; h: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { drag.current = { y: e.clientY, h: stripH }; (e.target as HTMLElement).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { if (drag.current) setStripH(Math.min(420, Math.max(160, drag.current.h + e.clientY - drag.current.y))); };

  const shownTickets = (tickets || []).filter((t) => (!agent || t.assignee === agent) && (cycle === 'all' || t.bucket === cycle));
  const shownInits = (inits || []).filter((i) => !agent || i.owner === agent);
  const groups = (['current', 'next', 'previous', 'backlog'] as const).map((b) => ({ b, list: shownTickets.filter((t) => t.bucket === b) })).filter((g) => g.list.length);
  const ticketsOf = (i: Initiative) => Array.from(new Set([...linkedIds(i), ...(tickets || []).filter((t) => t.initiative === i.id).map((t) => t.key)]));

  const close = () => setMenu(null);
  const menuWin = menu && snap && (() => {
    const p = { snap, onClose: close, act, openAgent };
    switch (menu) {
      case 'activity': return <ActivityWindow {...p} events={events} />;
      case 'agents': return <AgentsWindow {...p} />;
      case 'usage': return <UsageWindow {...p} />;
      case 'knowledge': return <KnowledgeWindow {...p} />;
      case 'settings': return <SettingsWindow {...p} onSpriteLab={() => {}} />;
    }
  })();

  return (
    <div className="home">
      <header className="home-top">
        <Icon name="whale" size={22} color="var(--aqua)" accent="var(--pearl)" />
        <span className="h2">Whalemate Agent HQ</span>
        <span className="small mute">{snap?.workspace.name || 'conectando…'}</span>
        <span style={{ flex: 1 }} />
        <PomodoroChip onOpen={() => setDesk('pomodoro')} />
        <NotificationBell events={events} onOpen={openNotif} />
        <PlainToggle />
        <button className="btn ghost sm" onClick={() => setStripOpen((v) => !v)} data-tip="Mostrar/ocultar la oficina (tecla i)" aria-pressed={stripOpen}>{stripOpen ? 'Ocultar oficina' : 'Mostrar oficina'} <kbd>i</kbd></button>
      </header>

      {stripOpen && (
        <div className="strip-wrap" style={{ height: stripH }}>
          <HerdrOffice snap={snap} names={names} height={stripH} selected={null} onSelect={(id) => { if (id) openAgent(id); }} />
          <div className="strip-grip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} role="separator" aria-label="Alto de la oficina" title="Arrastrá para cambiar el alto" />
        </div>
      )}

      <div className="home-main">
        <aside className="side" aria-label="Filtros">
          <div className="label">Ciclo</div>
          {([['current', 'Actual'], ['next', 'Próximo'], ['backlog', 'Backlog'], ['all', 'Todos']] as const).map(([id, l]) => (
            <button key={id} className="side-item" aria-pressed={cycle === id} onClick={() => { setCycle(id); setTab('tickets'); }}>{l}</button>
          ))}
          <div className="label" style={{ marginTop: 12 }}>Agente</div>
          <button className="side-item" aria-pressed={!agent} onClick={() => setAgent(null)}>Todos</button>
          {snap?.agents.map((a) => (
            <button key={a.id} className="side-item" aria-pressed={agent === a.id} onClick={() => setAgent(agent === a.id ? null : a.id)}>
              <i className="dot" style={{ background: STATE_DOT[a.state] || 'var(--haze)' }} />{names[a.id]}
            </button>
          ))}
          {agent && <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => openAgent(agent)}>Ver panel del agente</button>}
        </aside>

        <main className="board">
          <div className="tabs" role="tablist">
            {([['tickets', 'Tickets'], ['initiatives', 'Iniciativas'], ['inbox', 'Bandeja'], ['prs', 'PRs'], ['docs', 'Documentos'], ['daily', 'Daily']] as const).map(([id, l]) => (
              <button key={id} role="tab" aria-selected={tab === id} className="tab" onClick={() => setTab(id)}>{l}{id === 'inbox' && open > 0 && <span className="badge" style={{ marginLeft: 6 }}>{open}</span>}{id === 'prs' && ((prs.data?.pending || 0) + (prs.data?.fix || 0)) > 0 && <span className="badge" style={{ marginLeft: 6 }} data-tip="Para responder y cambios por hacer en tus PRs">{(prs.data?.pending || 0) + (prs.data?.fix || 0)}</span>}</button>
            ))}
            {agent && <span className="chip" style={{ alignSelf: 'center', marginLeft: 8 }}>Agente: {names[agent]} <button className="x" onClick={() => setAgent(null)} aria-label="Quitar filtro">×</button></span>}
          </div>
          <div className="board-body">
            {tab === 'tickets' && (tickets === null ? <Empty>Cargando…</Empty> : groups.length === 0 ? <Empty icon="tasks">Sin tickets para este filtro.</Empty> : groups.map(({ b, list }) => {
              const c = list.find((t) => t.cycle)?.cycle;
              return (
                <section key={b} className="grp">
                  <h3 className="grp-h"><span className="h3">{BUCKET_LABEL[b]}</span>{c && <span className="small mute">{c.name} · {day(c.startsAt)} – {day(c.endsAt)}</span>}<span className="chip">{list.length}</span></h3>
                  <table className="tbl"><tbody>{list.map((t) => (
                    <tr key={t.key} className="click" onClick={() => setTicket(t)}>
                      <td className="mono key">{t.key}</td>
                      <td className="ttl">{plainOn && (t as any).plain ? <>{(t as any).plain}<div className="small mute" style={{ fontWeight: 400 }}>{t.title}</div></> : <>{t.title}{plainOn && <> <Untranslated /></>}</>}</td>
                      <td><span className="chip">{t.state || '—'}</span></td>
                      <td className="small dim">{t.assignee ? names[t.assignee] || t.assignee : <span className="mute">sin asignar</span>}</td>
                      <td className="small dim">{PRIO[t.priority ?? 0]}</td>
                      <td>{t.url && <a href={t.url} target="_blank" rel="noreferrer" className="lnk" title="Abrir en Linear" onClick={(e) => e.stopPropagation()}>Linear ↗</a>}</td>
                    </tr>))}</tbody></table>
                </section>
              );
            }))}
            {tab === 'tickets' && (
              <div className="row small mute" style={{ marginTop: 8 }}>
                <span className="grow">Tickets de Linear (solo lectura). Las iniciativas de los agentes están en la pestaña “Iniciativas”.</span>
                {inst === 'real' && <>
                  <span>{sync.syncing ? 'Actualizando desde Linear…' : sync.lastSync ? `Última actualización: ${new Date(sync.lastSync.at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · ${sync.lastSync.upserted} tickets` : 'Nunca actualizado'}</span>
                  <button className="btn sm" disabled={sync.syncing} data-tip="Lee tus tickets con el conector de Linear de Claude (1 ejecución Haiku, solo lectura)"
                    onClick={() => { setSync((v) => ({ ...v, syncing: true })); act(() => post('/api/tickets/sync'), 'Actualizando desde Linear (tarda 1–2 min)'); setTimeout(load, 5000); }}>Actualizar desde Linear</button>
                  {sinTraducir > 0 && <button className="btn sm" data-tip="1 ejecución Haiku, solo lectura" onClick={translate}>Traducir a idioma Giggi</button>}
                </>}
              </div>
            )}

            {tab === 'daily' && <DailyPanel />}
            {tab === 'docs' && <DocsPanel names={names} />}
            {tab === 'prs' && <PrsPanel data={prs.data} reload={prs.reload} decisions={snap?.decisions || []} act={act} />}
            {tab === 'initiatives' && <InitiativesPanel inits={inits} snap={snap} names={names} act={act} agent={agent} reload={load} />}

            {tab === 'inbox' && snap && sinTraducir > 0 && inst === 'real' && <div className="row small" style={{ margin: '0 0 6px' }}><span className="mute grow">{sinTraducir} decisión(es) sin versión en idioma Giggi.</span><button className="btn sm" data-tip="1 ejecución Haiku, solo lectura" onClick={translate}>Traducir a idioma Giggi</button></div>}
            {tab === 'inbox' && snap && <div className="embed"><InboxWindow snap={snap} onClose={() => setTab('tickets')} act={act} openAgent={openAgent} /></div>}
          </div>
        </main>
      </div>

      {(error || stopped || snap?.workspace.paused || mode?.mode === 'sandbox' || mode?.mode === 'rest') && (
        <div className="banners">
          {error && <span className="banner stopped"><Icon name="alert" size={14} />{error}</span>}
          {stopped && <span className="banner stopped"><Icon name="power" size={14} />Freno de emergencia activo</span>}
          {snap?.workspace.paused && <span className="banner locked"><Icon name="coin" size={14} />Pausado: {snap.workspace.pausedReason}<button className="btn sm ghost" onClick={() => act(() => post('/api/resume'), 'Pausa removida')}>Quitar pausa</button></span>}
          {mode?.mode === 'sandbox' && <span className="banner sandbox"><Icon name="flask" size={14} />{snap?.instance === 'real' ? 'Sandbox · datos reales en solo lectura' : 'Sandbox · datos de prueba [PRUEBA]'}<button className="btn sm ghost" onClick={() => setForced(forced === 'real' ? null : 'real')}>{forced === 'real' ? 'Volver al sandbox' : 'Ver datos reales'}</button></span>}
          {mode?.mode === 'rest' && <span className="banner rest"><Icon name="moon" size={14} />Rest Mode: el equipo descansa</span>}
        </div>
      )}

      <footer className="statusbar">
        {mode && <ModeSelector mode={mode} act={act} up />}
        <span style={{ flex: 1 }} />
        {snap && <button className="btn ghost sm" onClick={() => setMenu('agents')} data-tip="Equipo: estado y acciones rápidas"><Icon name="whale" size={16} color="var(--aqua)" accent="var(--pearl)" />Equipo</button>}
        {snap && <button className="btn ghost sm" onClick={() => setMenu('usage')} data-tip="Plan de Claude: % de la semana usado · corridas de agentes hoy"><Icon name="coin" size={16} color="var(--lamp)" accent="var(--amber)" />{plan?.plan?.sevenDay ? <span style={{ color: plan.plan.sevenDay.pct >= 75 ? 'var(--coral)' : undefined }}>Semana {plan.plan.sevenDay.pct}% · </span> : null}{snap.usage.today.runs}/{snap.budget.runs ?? '∞'} · {usd(snap.usage.today.costUsd)}</button>}
        <span style={{ position: 'relative' }}>
          <button className="btn ghost sm" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen}>Más ▴</button>
          {menuOpen && (
            <div className="px-frame thick menu" onClick={() => setMenuOpen(false)}>
              {([['activity', 'Actividad (corridas de agentes)'], ['agents', 'Equipo'], ['usage', 'Consumo'], ['knowledge', 'Conocimiento'], ['settings', 'Ajustes']] as const).map(([id, l]) => <button key={id} className="side-item" onClick={() => setMenu(id)}>{l}</button>)}
              <button className="side-item" onClick={() => setDesk('notes')}>📝 Notas</button>
              <button className="side-item" onClick={() => setDesk('pomodoro')}>🐱 Pomodoro y recordatorios</button>
              <button className="side-item" onClick={() => setDesk('sounds')}>🪟 Sonidos ambientales</button>
              <a className="side-item" href="?office=station">Oficina isométrica</a>
            </div>
          )}
        </span>
        {stopped
          ? <button className="btn ok sm" onClick={() => act(() => post('/api/stop', { on: false }), 'Equipo reanudado')}><Icon name="play" size={14} />Reanudar</button>
          : <button className="btn danger sm" onClick={onStop} data-tip="Detener ya todas las ejecuciones"><Icon name="power" size={14} />Detener</button>}
        <button className="btn ghost icon sm" onClick={onQuit} data-tip="Cerrar Agent HQ" aria-label="Cerrar Agent HQ"><Icon name="close" size={14} /></button>
      </footer>

      {desk === 'notes' && <NotesPopup onClose={() => setDesk(null)} />}
      {desk === 'pomodoro' && <PomodoroPopup onClose={() => setDesk(null)} />}
      {desk === 'sounds' && <SoundsPopup onClose={() => setDesk(null)} />}
      {ticket && snap && <TicketDrawer ticket={ticket} snap={snap} names={names} initiativeTitle={(inits || []).find((i) => i.id === ticket.initiative)?.title} act={act} onClose={() => setTicket(null)} onChanged={load}
        onOpenInitiative={() => { setTab('initiatives'); setTicket(null); }} />}

      {(menuWin || panelAgent) && snap && (
        <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) { setMenu(null); setPanelAgent(null); } }}>
          <div className="overlay-win">{panelAgent ? <AgentPanel key={panelAgent} agentId={panelAgent} snap={snap} act={act} initialTab={panelTab} onClose={() => setPanelAgent(null)} onFilter={() => { setAgent(panelAgent); setTab('tickets'); setPanelAgent(null); }} /> : menuWin}</div>
        </div>
      )}
    </div>
  );
}
