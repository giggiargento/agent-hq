// Pomodoro and ambient sounds, ported from Giggi's Snoopy Study Buddy (pomodoro.py, pomodoro_panel.py, pomodoro_clock.py)
// and drawn in Agent HQ's style. The cycle: focus → short break → … → long break after N rounds; presets (25/5/15,
// 50/10/20, 90/20/30) and steppers; breaks start on their own, focus waits for you (both configurable); a chime at the
// end of each phase. The clock is a ring that empties: tomato red while focusing, stem green on a break, mustard on the
// long break, grey when paused. State lives in this module (survives tab switches) and in localStorage; the engine is
// told when the current phase ends so it can notify even with the app closed.
import { useState, useSyncExternalStore } from 'react';
import { post } from '../api/client';
import { Modal, Reminders } from './Desk';
import { SOUNDS, chime, isPlaying, setSoundVolume, stopAllSounds, subscribeAmbient, ambientVersion, toggleSound, volumeOf, anyPlaying } from './ambient';

export type Kind = 'focus' | 'short_break' | 'long_break';
interface Config { focus_min: number; short_break_min: number; long_break_min: number; rounds: number; auto_start_breaks: boolean; auto_start_focus: boolean; chime: boolean }
interface State { kind: Kind | null; next: Kind; done: number; endsAt: number; totalMs: number; pausedLeft: number | null }

export const PRESETS: Record<string, [number, number, number]> = { 'Clásico': [25, 5, 15], 'Largo': [50, 10, 20], 'Profundo': [90, 20, 30] };
const LIMITS: Record<'focus_min' | 'short_break_min' | 'long_break_min' | 'rounds', [number, number, number]> = {
  focus_min: [5, 120, 5], short_break_min: [1, 30, 1], long_break_min: [5, 60, 5], rounds: [2, 8, 1],
};
const NAME: Record<Kind, string> = { focus: 'Enfoque', short_break: 'Descanso', long_break: 'Descanso largo' };
const ICON: Record<Kind, string> = { focus: '🍅', short_break: '☕', long_break: '⭐' };
export const COLOR: Record<Kind, string> = { focus: '#d9352e', short_break: '#5f9e4a', long_break: '#c99700' };
const DEFAULT: Config = { focus_min: 25, short_break_min: 5, long_break_min: 15, rounds: 4, auto_start_breaks: true, auto_start_focus: false, chime: true };

const load = <T,>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ? { ...d, ...v } : d; } catch { return d; } };
let config: Config = load('hq.pomo.config', DEFAULT);
let st: State = load('hq.pomo.state', { kind: null, next: 'focus', done: 0, endsAt: 0, totalMs: 0, pausedLeft: null } as State);
let ver = 0;
const subs = new Set<() => void>();
const save = () => {
  try { localStorage.setItem('hq.pomo.config', JSON.stringify(config)); localStorage.setItem('hq.pomo.state', JSON.stringify(st)); } catch { /* */ }
  ver++; subs.forEach((f) => f());
};
const tellEngine = () => post('/api/desk/pomodoro', st.kind && st.pausedLeft == null
  ? { phase: st.kind === 'focus' ? 'focus' : 'break', endsAt: new Date(st.endsAt).toISOString(), minutes: Math.round(st.totalMs / 60000), round: roundInCycle() }
  : {}).catch(() => {});
export const usePomo = () => { useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ver); return { st, config }; };

const minutes = (k: Kind) => (k === 'focus' ? config.focus_min : k === 'short_break' ? config.short_break_min : config.long_break_min);
const breakAfter = (focusCount: number): Kind => (focusCount % config.rounds === 0 ? 'long_break' : 'short_break');
export const remainingMs = () => (!st.kind ? 0 : st.pausedLeft != null ? st.pausedLeft : Math.max(0, st.endsAt - Date.now()));
export function roundInCycle() {
  const d = st.done % config.rounds;
  if (st.kind === 'short_break' || st.kind === 'long_break') return d === 0 ? config.rounds : d;
  return d + 1;
}
const isWaiting = () => !st.kind && (st.done > 0 || st.next !== 'focus');

function startPhase(k: Kind) {
  const total = minutes(k) * 60_000;
  st = { ...st, kind: k, totalMs: total, endsAt: Date.now() + total, pausedLeft: null };
  save(); tellEngine();
}
export const pomo = {
  start: (k?: Kind) => startPhase(k || st.next),
  pause: () => { if (st.kind && st.pausedLeft == null) { st = { ...st, pausedLeft: remainingMs() }; save(); tellEngine(); } },
  resume: () => { if (st.kind && st.pausedLeft != null) { st = { ...st, endsAt: Date.now() + st.pausedLeft, pausedLeft: null }; save(); tellEngine(); } },
  /** End the current phase now; skipping a focus doesn't count it as done. */
  skip: () => {
    if (!st.kind) { if (isWaiting() && st.next !== 'focus') { st = { ...st, next: 'focus', done: st.next === 'long_break' ? 0 : st.done }; save(); } return; }
    const nxt = st.kind === 'focus' ? breakAfter(st.done + 1) : 'focus';
    st = { ...st, kind: null }; startPhase(nxt);
  },
  stop: () => { st = { kind: null, next: 'focus', done: 0, endsAt: 0, totalMs: 0, pausedLeft: null }; save(); tellEngine(); },
  set: (values: Partial<Config>) => {
    config = { ...config, ...values };
    for (const [k, [lo, hi]] of Object.entries(LIMITS)) (config as any)[k] = Math.max(lo, Math.min(hi, Math.round((config as any)[k])));
    save();
  },
  preset: (name: string) => { const [f, s, l] = PRESETS[name]; pomo.set({ focus_min: f, short_break_min: s, long_break_min: l }); },
};

function finish() {
  const finished = st.kind!;
  let next: Kind, auto: boolean, done = st.done;
  if (finished === 'focus') { done += 1; next = breakAfter(done); auto = config.auto_start_breaks; }
  else { next = 'focus'; auto = config.auto_start_focus; if (finished === 'long_break') done = 0; }
  if (config.chime) chime();
  st = { ...st, kind: null, pausedLeft: null, next, done };
  if (auto) startPhase(next); else { save(); tellEngine(); }
}
// One ticker for the whole app.
window.setInterval(() => {
  if (st.kind && st.pausedLeft == null && Date.now() >= st.endsAt) finish();
  if (st.kind) { ver++; subs.forEach((f) => f()); }
}, 500);

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** Tiny timer for the top bar while a phase is on (or waiting for ▶ mid-cycle); click opens the clock. */
export function PomodoroChip({ onOpen }: { onOpen: () => void }) {
  usePomo();
  if (!st.kind && !isWaiting()) return null;
  if (!st.kind) return <button className="btn ghost sm" onClick={onOpen} data-tip="Pomodoro">{ICON[st.next]} ▶</button>;
  return <button className="btn ghost sm" onClick={onOpen} data-tip={NAME[st.kind]} style={{ color: st.pausedLeft != null ? undefined : COLOR[st.kind] }}>{ICON[st.kind]} {mmss(remainingMs())}{st.pausedLeft != null ? ' ⏸' : ''}</button>;
}

/** The clock: a ring that empties from 12 o'clock, minutes left in the middle. */
function Clock() {
  const kind = st.kind || st.next;
  const left = st.kind ? remainingMs() : minutes(kind) * 60_000;
  const frac = st.kind ? Math.min(1, left / Math.max(1, st.totalMs)) : 1;
  const paused = st.pausedLeft != null;
  const r = 64, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 160 160" width="168" height="168" role="img" aria-label={`${NAME[kind]}: ${mmss(left)}`}>
      <circle cx="80" cy="80" r="76" fill="#fffdf7" stroke="var(--c-ink, #5a3c28)" strokeWidth="3" />
      <circle cx="80" cy="80" r={r} fill="none" stroke="#dcdad6" strokeWidth="6" />
      <circle cx="80" cy="80" r={r} fill="none" stroke={paused || !st.kind ? '#b9b3ab' : COLOR[kind]} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 80 80)" style={{ transition: 'stroke-dasharray .5s linear' }} />
      <text x="80" y="84" textAnchor="middle" fontSize="34" fontWeight="800" fill="var(--c-ink, #3b2a20)" opacity={paused ? 0.5 : 1} style={{ fontVariantNumeric: 'tabular-nums' }}>{mmss(left)}</text>
      <text x="80" y="108" textAnchor="middle" fontSize="12" fill="#8a7a6c">{paused ? 'En pausa' : NAME[kind]}</text>
    </svg>
  );
}

/** One cycle as a strip of blocks whose widths follow their lengths; the current one fills up. */
function Strip() {
  const blocks: Kind[] = [];
  for (let i = 1; i <= config.rounds; i++) blocks.push('focus', i === config.rounds ? 'long_break' : 'short_break');
  const total = blocks.reduce((n, k) => n + minutes(k), 0);
  // index of the block now on (or next) in the cycle
  const d = st.done % config.rounds;
  const cur = st.kind === 'focus' || (!st.kind && st.next === 'focus') ? d * 2 : (d === 0 ? config.rounds : d) * 2 - 1;
  const fill = st.kind ? 1 - remainingMs() / Math.max(1, st.totalMs) : 0;
  const h = Math.floor(total / 60), m = total % 60;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="pomo-strip" aria-hidden>
        {blocks.map((k, i) => (
          <div key={i} className="pomo-block" title={`${NAME[k]} · ${minutes(k)} min`} style={{ flexGrow: minutes(k), borderColor: COLOR[k] }}>
            <div style={{ width: `${i < cur ? 100 : i === cur ? fill * 100 : 0}%`, background: COLOR[k] }} />
          </div>
        ))}
      </div>
      <div className="small mute" style={{ textAlign: 'center', marginTop: 4 }}>
        Ronda {roundInCycle()} de {config.rounds} · {h ? `${h} h ${m} min` : `${m} min`} en total
      </div>
    </div>
  );
}

function Stepper({ k, label, unit }: { k: keyof typeof LIMITS; label: string; unit: string }) {
  const [lo, hi, step] = LIMITS[k];
  const v = config[k];
  return (
    <div className="pomo-step" onWheel={(e) => pomo.set({ [k]: v + (e.deltaY < 0 ? step : -step) })}>
      <div className="small mute">{label}</div>
      <button className="btn ghost sm" disabled={v >= hi} onClick={() => pomo.set({ [k]: v + step })} aria-label={`Más ${label}`}>▲</button>
      <div className="pomo-num">{String(v).padStart(2, '0')}</div>
      <button className="btn ghost sm" disabled={v <= lo} onClick={() => pomo.set({ [k]: v - step })} aria-label={`Menos ${label}`}>▼</button>
      <div className="small mute">{unit}</div>
    </div>
  );
}

export function PomodoroPopup({ onClose }: { onClose: () => void }) {
  usePomo();
  const [cfg, setCfg] = useState(false);
  const active = !!st.kind, paused = st.pausedLeft != null;
  const preset = Object.entries(PRESETS).find(([, [f, s, l]]) => f === config.focus_min && s === config.short_break_min && l === config.long_break_min)?.[0];
  return (
    <Modal title="🐱 Pomodoro" onClose={onClose}>
      <div className="pomo">
        <Clock />
        <div className="row" style={{ gap: 6, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          {!active && <button className="btn ok sm" onClick={() => pomo.start()}>{isWaiting() ? `Empezar ${NAME[st.next].toLowerCase()} · ${minutes(st.next)} min` : 'Empezar sesión'}</button>}
          {active && !paused && <button className="btn sm" onClick={pomo.pause}>⏸ Pausar</button>}
          {active && paused && <button className="btn ok sm" onClick={pomo.resume}>▶ Seguir</button>}
          {(active || isWaiting()) && <button className="btn sm" onClick={pomo.skip} data-tip="Pasar a la siguiente fase">⏭ Saltar</button>}
          {(active || isWaiting()) && <button className="btn sm" onClick={pomo.stop}>Terminar</button>}
        </div>
        <Strip />
        <div className="row" style={{ gap: 6, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          {Object.keys(PRESETS).map((n) => <button key={n} className={`btn sm${preset === n ? ' primary' : ''}`} onClick={() => pomo.preset(n)} data-tip={PRESETS[n].join(' / ') + ' min'}>{n}</button>)}
          <button className="btn ghost sm" onClick={() => setCfg((v) => !v)} aria-expanded={cfg}>{cfg ? 'Listo' : 'Ajustar'}</button>
        </div>
        {cfg && (
          <>
            <div className="pomo-steps">
              <Stepper k="focus_min" label="Enfoque" unit="min" />
              <Stepper k="short_break_min" label="Descanso" unit="min" />
              <Stepper k="long_break_min" label="Largo" unit="min" />
              <Stepper k="rounds" label="Rondas" unit="veces" />
            </div>
            <div className="col small" style={{ gap: 4, marginTop: 8 }}>
              <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={config.auto_start_breaks} onChange={(e) => pomo.set({ auto_start_breaks: e.target.checked })} /> Los descansos arrancan solos</label>
              <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={config.auto_start_focus} onChange={(e) => pomo.set({ auto_start_focus: e.target.checked })} /> El enfoque arranca solo después del descanso</label>
              <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={config.chime} onChange={(e) => pomo.set({ chime: e.target.checked })} /> Campanita al terminar cada fase</label>
            </div>
            {active && <div className="small mute" style={{ marginTop: 4 }}>Los cambios valen desde la próxima fase.</div>}
          </>
        )}
      </div>
      <Reminders />
    </Modal>
  );
}

export function SoundsPopup({ onClose }: { onClose: () => void }) {
  useSyncExternalStore(subscribeAmbient, ambientVersion);
  return (
    <Modal title="🪟 Sonidos ambientales" onClose={onClose}>
      <div className="col" style={{ gap: 6 }}>
        {SOUNDS.map((s) => {
          const on = isPlaying(s.id);
          return (
            <div key={s.id} className={`row sound-row${on ? ' on' : ''}`}>
              <button className={`btn sm sound-btn${on ? ' primary' : ''}`} onClick={() => toggleSound(s.id)} aria-pressed={on} aria-label={`${on ? 'Apagar' : 'Prender'} ${s.label}`}>{s.icon}</button>
              <button className="sound-name" onClick={() => toggleSound(s.id)}>{s.label}</button>
              <input type="range" className="grow" style={{ opacity: on ? 1 : .55 }} min={0} max={1} step={0.02} value={on ? volumeOf(s.id) : 0}
                onChange={(e) => setSoundVolume(s.id, Number(e.target.value))} aria-label={`Volumen de ${s.label}`} />
            </div>
          );
        })}
      </div>
      <div className="row small" style={{ marginTop: 10 }}>
        <span className="mute grow">Podés mezclar los que quieras. Siguen sonando aunque cierres esto o cambies de pestaña.</span>
        {anyPlaying() && <button className="btn sm" onClick={stopAllSounds}>Apagar todo</button>}
      </div>
    </Modal>
  );
}
