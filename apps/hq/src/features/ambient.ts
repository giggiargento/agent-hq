// Ambient sounds made with Web Audio (no files, no network): rain, sea, brown noise and fireplace. Module-level singleton so
// the sound keeps playing while Giggi moves between tabs. Plus a soft chime for the end of a pomodoro.
export type Ambient = 'none' | 'rain' | 'sea' | 'brown' | 'fire';
export const AMBIENTS: { id: Ambient; label: string }[] = [
  { id: 'none', label: 'Silencio' }, { id: 'rain', label: '🌧 Lluvia' }, { id: 'sea', label: '🌊 Mar' }, { id: 'brown', label: '🟫 Ruido marrón' }, { id: 'fire', label: '🔥 Chimenea' },
];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let nodes: AudioNode[] = [];
let timers: number[] = [];
let current: Ambient = 'none';
let volume = 0.5;

function ac() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noiseBuffer(c: AudioContext, kind: 'white' | 'brown' | 'pink') {
  const len = c.sampleRate * 4, buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else { b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.6; }
    }
  }
  return buf;
}

function loop(c: AudioContext, kind: 'white' | 'brown' | 'pink') {
  const s = c.createBufferSource(); s.buffer = noiseBuffer(c, kind); s.loop = true; s.start(); nodes.push(s); return s;
}
const filter = (c: AudioContext, type: BiquadFilterType, f: number, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; nodes.push(n); return n; };
const gain = (c: AudioContext, v: number) => { const g = c.createGain(); g.gain.value = v; nodes.push(g); return g; };

function stopAll() {
  for (const n of nodes) { try { (n as AudioScheduledSourceNode).stop?.(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* */ } }
  nodes = []; timers.forEach((t) => window.clearInterval(t)); timers = [];
}

export function playAmbient(kind: Ambient) {
  stopAll(); current = kind;
  if (kind === 'none') return;
  const c = ac();
  if (kind === 'rain') {
    loop(c, 'pink').connect(filter(c, 'highpass', 600)).connect(filter(c, 'lowpass', 7000)).connect(gain(c, 0.55)).connect(master!);
    // drops: tiny filtered noise ticks at random
    const drops = gain(c, 0.25); drops.connect(master!);
    timers.push(window.setInterval(() => {
      if (current !== 'rain') return;
      const s = c.createBufferSource(); s.buffer = noiseBuffer(c, 'white'); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500 + Math.random() * 3000; f.Q.value = 8;
      const g = c.createGain(); const t = c.currentTime; g.gain.setValueAtTime(0.6 * Math.random(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      s.connect(f).connect(g).connect(drops); s.start(t, Math.random() * 3, 0.06);
    }, 45));
  } else if (kind === 'sea') {
    const g = gain(c, 0.4);
    loop(c, 'brown').connect(filter(c, 'lowpass', 600)).connect(g).connect(master!);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09; const depth = gain(c, 0.35); lfo.connect(depth).connect(g.gain); lfo.start(); nodes.push(lfo);
    loop(c, 'white').connect(filter(c, 'highpass', 2500)).connect(gain(c, 0.04)).connect(master!);
  } else if (kind === 'brown') {
    loop(c, 'brown').connect(filter(c, 'lowpass', 900)).connect(gain(c, 0.7)).connect(master!);
  } else if (kind === 'fire') {
    loop(c, 'brown').connect(filter(c, 'lowpass', 320)).connect(gain(c, 0.55)).connect(master!);
    const crackle = gain(c, 0.35); crackle.connect(master!);
    timers.push(window.setInterval(() => {
      if (current !== 'fire' || Math.random() > 0.35) return;
      const s = c.createBufferSource(); s.buffer = noiseBuffer(c, 'white'); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500 + Math.random() * 2500;
      const g = c.createGain(); const t = c.currentTime; g.gain.setValueAtTime(0.3 + Math.random() * 0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.02 + Math.random() * 0.05);
      s.connect(f).connect(g).connect(crackle); s.start(t, Math.random() * 3, 0.08);
    }, 70));
  }
}

export function setVolume(v: number) { volume = v; if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }
export const ambientNow = () => ({ kind: current, volume });

/** Soft two-note chime (end of a pomodoro or a break). */
export function chime() {
  const c = ac();
  [[660, 0], [880, 0.28], [990, 0.56]].forEach(([f, d]) => {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = c.createGain(); const t = c.currentTime + d;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1.3);
  });
}
