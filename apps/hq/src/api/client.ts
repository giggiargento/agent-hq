// Typed client for the agent-core local API (http://127.0.0.1:4317). Read endpoints are open; mutations need the token.
import { useCallback, useEffect, useRef, useState } from 'react';

declare global { interface Window { __AGENTCORE_TOKEN__?: string } }
const TOKEN = () => (window.__AGENTCORE_TOKEN__ && !window.__AGENTCORE_TOKEN__.startsWith('__') ? window.__AGENTCORE_TOKEN__ : (import.meta.env.VITE_AGENTCORE_TOKEN as string) || '');

export type Mode = 'working' | 'sandbox' | 'rest';
export interface ModeInfo {
  mode: Mode; autonomy: 'auto' | 'on_demand' | null; source: 'manual' | 'schedule'; until: string | null; requested: Mode;
  blockedReason: string | null; authorized: boolean; next: { at: string; mode: Mode } | null;
  schedule: { timezone: string; days: Record<string, { mode: Mode; from?: string; to?: string; autonomy?: string }>; outsideHours: Mode };
}
export interface AgentSnap {
  id: string; name: string; enabled: boolean; phase?: string; objective: string; model: string; modelSource: string;
  state: string; detail: string | null; taskId?: string; count?: number;
  usage: { runs: number; costUsd: number }; budget: { runs: number | null; costUsd: number | null };
  skills: string[]; connectors: string[]; tools: string[]; actions: { class: string; level: string; source: string; allowed: boolean }[];
  triggers: { on: string; intent: string; model: string | null }[]; canDelegateTo: string[];
}
export interface Task { id: string; agentId: string; intent: string; status: string; priority: number; depth: number; parentTaskId: string | null; createdBy: string; trigger: string | null; model: string | null; input: any; output: any; error: string | null; createdAt: string; updatedAt: string; finishedAt: string | null; dependsOn: string[] }
export interface Decision { id: string; taskId: string; agentId: string; kind: string; title: string; context: string | null; options: string[] | null; proposedAction: any; actionClass: string | null; level: string | null; status: string; resolution: any; applyStatus: string | null; createdAt: string; resolvedAt: string | null }
export interface Snapshot {
  instance: 'real' | 'sandbox'; mode: ModeInfo; busy: string | null; replay: { sent: number; total: number } | null;
  workspace: { id: string; name: string; stopped: boolean; paused: boolean; pausedReason: string | null; maxParallelRuns: number; sandbox: boolean; applyEnabled: boolean };
  models: { default: string; byIntent: Record<string, string>; escalation: { allowed?: string[]; maxPerDay?: number }; forbidden: string[] };
  budget: { runs: number | null; costUsd: number | null };
  usage: { today: { runs: number; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }; byAgent: { agentId: string; runs: number; costUsd: number; outputTokens: number }[]; history: { day: string; runs: number; costUsd: number }[] };
  agents: AgentSnap[]; tasks: Task[]; decisions: Decision[]; runs: any[]; plain?: Record<string, { title: string; text: string; at: string }>;
  sensors: { id: string; kind: string; type?: string; schedule: string; enabled: boolean; lastRunAt: string | null; lastDiffAt: string | null; lastError: string | null }[];
  overrides: Record<string, any>;
}
export interface EngineEvent { seq?: number; type: string; ts?: string; agentId?: string | null; taskId?: string | null; payload?: any; instance: 'real' | 'sandbox' | 'replay'; replay?: boolean }

export async function get<T = any>(path: string, instance?: string): Promise<T> {
  const u = instance ? `${path}${path.includes('?') ? '&' : '?'}instance=${instance}` : path;
  const r = await fetch(u);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
}
export async function post<T = any>(path: string, body: any = {}): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-agentcore-token': TOKEN() }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

/** Live engine state: snapshot of the instance matching the current mode (or a forced one) + event stream. */
export function useEngine(forced: 'real' | 'sandbox' | null) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<EngineEvent[]>([]);
  const listeners = useRef(new Set<(e: EngineEvent) => void>());
  const timer = useRef<number | undefined>(undefined);
  const forcedRef = useRef(forced);
  forcedRef.current = forced;

  const refresh = useCallback(async () => {
    try { const s = await get<Snapshot>('/api/state', forcedRef.current || undefined); setSnap(s); setError(null); }
    catch (e: any) { setError(e.message); }
  }, []);

  useEffect(() => { refresh(); }, [forced, refresh]);
  useEffect(() => {
    const es = new EventSource('/api/events');
    const onAny = (ev: MessageEvent) => {
      let e: EngineEvent; try { e = JSON.parse(ev.data); } catch { return; }
      setEvents((x) => [e, ...x].slice(0, 300));
      listeners.current.forEach((l) => l(e));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(refresh, 350);
    };
    const types = ['agent.state', 'task.created', 'task.updated', 'decision.created', 'decision.resolved', 'run.started', 'run.finished', 'sensor.diff', 'sensor.checked',
      'budget.exceeded', 'system.paused', 'system.resumed', 'system.mode_changed', 'config.changed', 'entity.recorded', 'event.emitted',
      'replay.started', 'replay.finished', 'replay.stopped', 'notification'];
    types.forEach((t) => es.addEventListener(t, onAny as any));
    es.onerror = () => setError('Sin conexión con el motor. ¿Está abierto Agent HQ?');
    es.onopen = () => setError(null);
    const iv = window.setInterval(refresh, 20000);
    return () => { es.close(); window.clearInterval(iv); };
  }, [refresh]);

  const onEvent = useCallback((fn: (e: EngineEvent) => void) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);
  return { snap, error, events, refresh, onEvent };
}
