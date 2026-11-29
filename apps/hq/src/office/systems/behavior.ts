// Pure mapping: real engine state (+ office mode) -> visual intent. No simulation happens here;
// the only autonomous behavior allowed is idle wandering, decided by the Whale actor itself.

import type { AgentState, BubbleIcon, OfficeAgent, OfficeMode } from '../contract';
import type { WhaleAnim } from '../assets/whale';

export type Place = 'desk' | 'meeting' | 'approval' | 'rest' | 'wander' | 'stroll';

export interface Intent {
  place: Place;
  anim: WhaleAnim;
  /** Face away from the desk (SE) instead of toward the monitor. */
  faceOut?: boolean;
  bubble: BubbleIcon | null;
  bubbleText?: string;
  /** Rest mode: small badge instead of a bubble. */
  badge?: { color: string; glyph: '!' | '.' | 'x' | 'z' | '?' } | null;
  monitor: 'off' | 'code' | 'chart' | 'alert';
  dim: boolean;
}

/** Tool icon derived from the engine's `detail` string. */
export function iconForDetail(detail: string | null | undefined, state: AgentState): BubbleIcon {
  if (!detail) return state === 'thinking' ? 'think' : 'code';
  const d = detail.toLowerCase();
  if (d.includes('linear')) return 'linear';
  if (d.includes('google_calendar') || d.includes('calendar')) return 'calendar';
  if (d.includes('figma')) return 'figma';
  if (d.includes('core:write_document') || d.includes('write_document') || d.includes('record_entity')) return 'doc';
  if (d.includes('granola') || d.includes('search') || d.includes('query')) return 'search';
  if (d.includes('create_task') || d.includes('delegate')) return 'delegate';
  return 'tool';
}

const STATE_BADGE: Record<AgentState, { color: string; glyph: '!' | '.' | 'x' | 'z' | '?' }> = {
  idle: { color: '#7A84A8', glyph: 'z' },
  working: { color: '#39C2B0', glyph: '.' },
  thinking: { color: '#C46BE0', glyph: '?' },
  collaborating: { color: '#5CB3EA', glyph: '.' },
  waiting: { color: '#FFB347', glyph: '.' },
  needs_approval: { color: '#FF6F91', glyph: '!' },
  completed: { color: '#5DBB63', glyph: '.' },
  error: { color: '#F27A2E', glyph: 'x' },
};

export function intentFor(agent: OfficeAgent, mode: OfficeMode, collabWith: OfficeAgent | null): Intent {
  const base: Intent = { place: 'desk', anim: 'idle', bubble: null, monitor: 'off', dim: false };
  if (!agent.enabled) {
    return { ...base, anim: 'sleep', faceOut: true, bubble: 'zzz', dim: true };
  }
  if (mode === 'rest') {
    const quiet = agent.state === 'idle' || agent.state === 'completed';
    // Everyone heads for a beanbag (the scene falls back to a slow stroll when none is free);
    // the real state stays visible as a small badge.
    return { ...base, place: 'rest', anim: 'sleep', faceOut: true, badge: quiet ? null : STATE_BADGE[agent.state], bubble: quiet ? 'zzz' : null, monitor: 'off' };
  }
  if (collabWith) {
    return { ...base, place: 'meeting', anim: 'talk', bubble: 'meeting', bubbleText: collabWith.name.slice(0, 10), monitor: 'off' };
  }
  switch (agent.state) {
    case 'thinking':
      return { ...base, anim: 'think', bubble: iconForDetail(agent.detail, 'thinking'), monitor: 'chart' };
    case 'working':
      return { ...base, anim: 'type', bubble: iconForDetail(agent.detail, 'working'), monitor: 'code' };
    case 'collaborating':
      return { ...base, place: 'meeting', anim: 'talk', bubble: 'chat', monitor: 'off' };
    case 'waiting':
      return { ...base, anim: 'wait', bubble: 'wait', monitor: 'chart' };
    case 'needs_approval':
      return { ...base, place: 'approval', anim: 'raise_fin', bubble: 'approval', bubbleText: agent.pendingApprovals > 0 ? String(agent.pendingApprovals) : undefined, monitor: 'off' };
    case 'completed':
      return { ...base, anim: 'celebrate', faceOut: true, bubble: 'check', monitor: 'off' };
    case 'error':
      return { ...base, anim: 'sad', faceOut: true, bubble: 'alert', monitor: 'alert' };
    default:
      return { ...base, place: 'wander', anim: 'idle', monitor: 'off' };
  }
}
