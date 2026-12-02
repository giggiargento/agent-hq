// Ambient sounds, ported from Giggi's Snoopy Study Buddy (ambient.py): five seamless loops (rain, snow, wind, campfire,
// forest) mixed together, any combination at once, each with its own volume. Switching one on or off fades it (700 ms);
// the slider → loudness curve is squared for finer control at low volume; volumes are remembered, what's playing is not
// (the app always starts quiet). Module-level, so sounds keep playing while Giggi moves around the app.
export const SOUNDS = [
  { id: 'rain', label: 'Lluvia', icon: '🌧' },
  { id: 'snow', label: 'Nieve', icon: '❄️' },
  { id: 'wind', label: 'Viento', icon: '🌬' },
  { id: 'fire', label: 'Fogata', icon: '🔥' },
  { id: 'forest', label: 'Bosque', icon: '🌲' },
] as const;
export type SoundId = typeof SOUNDS[number]['id'];

const DEFAULT_VOLUME = 0.6;
const FADE_S = 0.7;
const CURVE = 2.0;
const KEY = 'hq.ambient.volumes';

let ctx: AudioContext | null = null;
const buffers = new Map<SoundId, Promise<AudioBuffer>>();
const gains = new Map<SoundId, GainNode>();
const sources = new Map<SoundId, AudioBufferSourceNode>();
const playing = new Set<SoundId>();
let volumes: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; subs.forEach((f) => f()); };
export const subscribeAmbient = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const ambientVersion = () => version;

function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const load = (id: SoundId) => {
  if (!buffers.has(id)) buffers.set(id, fetch(`/sounds/${id}.wav`).then((r) => r.arrayBuffer()).then((b) => ac().decodeAudioData(b)));
  return buffers.get(id)!;
};
const gainFor = (id: SoundId) => (volumes[id] ?? DEFAULT_VOLUME) ** CURVE;

export const volumeOf = (id: SoundId) => volumes[id] ?? DEFAULT_VOLUME;
export const isPlaying = (id: SoundId) => playing.has(id);
export const anyPlaying = () => playing.size > 0;

export async function setPlaying(id: SoundId, on: boolean) {
  if (on === playing.has(id)) return;
  const c = ac();
  if (on) {
    playing.add(id); emit();
    const buf = await load(id).catch(() => null);
    if (!buf || !playing.has(id)) return;
    let g = gains.get(id);
    if (!g) { g = c.createGain(); g.gain.value = 0; g.connect(c.destination); gains.set(id, g); }
    if (!sources.has(id)) { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(g); s.start(); sources.set(id, s); }
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setValueAtTime(g.gain.value, c.currentTime);
    g.gain.linearRampToValueAtTime(gainFor(id), c.currentTime + FADE_S);
  } else {
    playing.delete(id); emit();
    const g = gains.get(id), s = sources.get(id);
    if (!g || !s) return;
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setValueAtTime(g.gain.value, c.currentTime);
    g.gain.linearRampToValueAtTime(0, c.currentTime + FADE_S);
    window.setTimeout(() => { if (!playing.has(id)) { try { s.stop(); } catch { /* */ } s.disconnect(); sources.delete(id); } }, FADE_S * 1000 + 80);
  }
}
export const toggleSound = (id: SoundId) => setPlaying(id, !playing.has(id));

/** Moving a slider also switches its sound on: you clearly want to hear it (same as Snoopy). */
export function setSoundVolume(id: SoundId, v: number) {
  volumes = { ...volumes, [id]: Math.max(0, Math.min(1, v)) };
  try { localStorage.setItem(KEY, JSON.stringify(volumes)); } catch { /* */ }
  const g = gains.get(id);
  if (g && ctx && playing.has(id)) g.gain.setTargetAtTime(gainFor(id), ctx.currentTime, 0.05);
  if (!playing.has(id) && v > 0) setPlaying(id, true); else emit();
}
export function stopAllSounds() { for (const id of [...playing]) setPlaying(id, false); }

/** The pomodoro chime (chime.wav from Snoopy). */
let chimeBuf: Promise<AudioBuffer> | null = null;
export async function chime() {
  const c = ac();
  chimeBuf ??= fetch('/sounds/chime.wav').then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b));
  const buf = await chimeBuf.catch(() => null);
  if (!buf) return;
  const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.start();
}
