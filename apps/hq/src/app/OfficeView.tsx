// Bridges engine state/events to the Phaser office through the office contract. No agent logic here.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { mountOffice } from '../office';
import type { OfficeAgent, OfficeHandle, BubbleIcon, AgentState } from '../office/contract';
import type { EngineEvent, Snapshot } from '../api/client';

export interface OfficeViewHandle { onEngineEvent(e: EngineEvent): void; spriteLab(on: boolean): void }

const DEFAULT_AVATARS: OfficeAgent['avatar'][] = [
  { body: 'blue', head: 'headset' }, { body: 'teal', eyes: 'glasses' }, { body: 'lilac', head: 'cap' }, { body: 'navy', eyes: 'goggles' },
  { body: 'coral', fin: 'mug' }, { body: 'blue', head: 'beanie', eyes: 'round-glasses' }, { body: 'teal', fin: 'clipboard' },
];

function iconFor(detail?: string | null): BubbleIcon {
  const d = (detail || '').toLowerCase();
  if (d.includes('linear')) return 'linear';
  if (d.includes('calendar')) return 'calendar';
  if (d.includes('figma')) return 'figma';
  if (d.includes('write_document') || d.includes('record_entity')) return 'doc';
  if (d.includes('granola') || d.includes('search') || d.includes('query') || d.includes('grep') || d.includes('glob')) return 'search';
  if (d.includes('create_task')) return 'delegate';
  return 'tool';
}

export const OfficeView = forwardRef<OfficeViewHandle, {
  snap: Snapshot | null; presentation: any; selected: string | null;
  onSelect: (id: string | null) => void; onOpen: (t: string) => void;
}>(function OfficeView({ snap, presentation, selected, onSelect, onOpen }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const handle = useRef<OfficeHandle | null>(null);
  const replayStates = useRef(new Map<string, { state: AgentState; detail: string | null }>());
  const replaying = useRef(false);
  const cb = useRef({ onSelect, onOpen });
  cb.current = { onSelect, onOpen };

  useEffect(() => {
    if (!el.current) return;
    handle.current = mountOffice(el.current, {
      onSelectAgent: (id) => cb.current.onSelect(id),
      onOpen: (t) => cb.current.onOpen(t),
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
    return () => { handle.current?.destroy(); handle.current = null; };
  }, []);

  const toOffice = (s: Snapshot): OfficeAgent[] => s.agents.map((a, i) => {
    const p = presentation?.agents?.[a.id] || {};
    const r = replaying.current ? replayStates.current.get(a.id) : undefined;
    return {
      id: a.id, name: p.displayName || a.name, state: (r?.state || a.state) as AgentState, detail: r ? r.detail : a.detail,
      enabled: a.enabled, pendingApprovals: replaying.current ? 0 : s.decisions.filter((d) => d.status === 'open' && d.agentId === a.id).length,
      avatar: p.avatar || DEFAULT_AVATARS[i % DEFAULT_AVATARS.length], color: p.color || '#5CB3EA', isOrchestrator: a.id === 'orchestrator',
    };
  });

  useEffect(() => {
    const h = handle.current;
    if (!h || !snap) return;
    replaying.current = !!snap.replay;
    if (!snap.replay) replayStates.current.clear();
    h.setAgents(toOffice(snap));
    const m = snap.workspace.stopped ? 'stopped' : snap.mode.mode;
    h.setMode(m, { replay: !!snap.replay });
  }, [snap, presentation]);

  useEffect(() => { handle.current?.setSelected(selected); }, [selected]);

  useImperativeHandle(ref, () => ({
    spriteLab: (on) => handle.current?.showSpriteLab(on),
    onEngineEvent: (e) => {
      const h = handle.current;
      if (!h) return;
      if (e.type === 'replay.started') { replaying.current = true; replayStates.current.clear(); }
      if (e.type === 'replay.finished' || e.type === 'replay.stopped') { replaying.current = false; replayStates.current.clear(); }
      if (e.type === 'agent.state' && e.agentId) {
        if (e.instance === 'replay') replayStates.current.set(e.agentId, { state: e.payload?.state, detail: e.payload?.detail ?? null });
        const st = e.payload?.state;
        if (st === 'working') h.bubble(e.agentId, iconFor(e.payload?.detail));
        if (st === 'completed') h.bubble(e.agentId, 'check');
        if (st === 'error') h.bubble(e.agentId, 'alert');
        if (snap && replaying.current) h.setAgents(toOffice(snap));
      }
      // Real delegation (or a recorded one in replay): a task created by one agent for another.
      if (e.type === 'task.created' && e.agentId && e.payload?.createdBy && e.payload.createdBy !== e.agentId && snap?.agents.some((a) => a.id === e.payload.createdBy)) {
        h.collaborate(e.payload.createdBy, e.agentId, 6000);
      }
      if (e.type === 'decision.created' && e.agentId) h.bubble(e.agentId, 'approval');
    },
  }), [snap, presentation]);

  return <div ref={el} style={{ position: 'absolute', inset: 0, background: 'var(--abyss)' }} aria-label="Oficina submarina: seleccioná una ballenita con el mouse o con Tab" />;
});
