// Side-view office strip: DOM/CSS sprites (herdr-office art, MIT) + whales driven by the engine snapshot. No Phaser.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Snapshot } from '../api/client';
import type { WhaleAnim } from '../office/assets/whale';
import { whaleFrames, WS, PIVOT_Y } from './whaleFrames';

const A = (n: string) => `${import.meta.env.BASE_URL}office-strip/${n}`;
const SZ: Record<string, [number, number]> = {
  desk: [60, 35], chair: [29, 43], monitor: [29, 25], couch: [60, 36], counter: [56, 57], cooler: [21, 47], rug: [60, 26],
  monstera: [46, 59], floorlamp: [19, 45], ivy: [23, 32], boat: [28, 23],
};
const DESKS = ['blue', 'mint', 'pink', 'lilac', 'butter', 'wood'], CHAIRS = ['sky', 'mint', 'pink', 'butter'];
const SLOT = 92, IDLE_LONG_MS = 5 * 60_000;

export type Spot = 'desk' | 'cafe' | 'couch' | 'attention' | 'cheer';
const WORKING = ['working', 'thinking', 'collaborating'];

/** Where a whale is, derived only from engine state (same mapping as OfficeView). */
export function spotOf(a: { state: string; enabled: boolean }, rest: boolean, longIdle: boolean): Spot {
  if (rest || !a.enabled || longIdle) return 'couch';
  if (WORKING.includes(a.state)) return 'desk';
  if (a.state === 'waiting' || a.state === 'needs_approval' || a.state === 'error') return 'attention';
  if (a.state === 'completed') return 'cheer';
  return 'cafe';
}

function Actor({ id, label, anim, x, lift, z, s, base, selected, bubble, onClick }: {
  id: string; label: string; anim: WhaleAnim; x: number; lift: number; z: number; s: number; base: number; selected: boolean; bubble?: string; onClick: () => void;
}) {
  const [i, setI] = useState(0);
  const prev = useRef(x);
  const [move, setMove] = useState({ walking: false, left: false, dur: 0 });
  useEffect(() => {
    if (prev.current === x) return;
    const dur = Math.min(2500, Math.abs(x - prev.current) * 16);
    setMove({ walking: true, left: x < prev.current, dur });
    prev.current = x;
    const t = setTimeout(() => setMove((m) => ({ ...m, walking: false })), dur);
    return () => clearTimeout(t);
  }, [x]);
  const shown: WhaleAnim = move.walking ? 'walk' : anim;
  const f = useMemo(() => whaleFrames(shown), [shown]);
  useEffect(() => { setI(0); const t = setInterval(() => setI((n) => (n + 1) % f.urls.length), 1000 / f.fps); return () => clearInterval(t); }, [f]);
  const air = move.walking ? 0 : lift;
  return (
    <button onClick={onClick} title={label} aria-label={`${label}${selected ? ' (filtrando)' : ''}`} aria-pressed={selected} data-agent={id} data-spot={move.walking ? 'walking' : anim}
      style={{ position: 'absolute', left: x * s - (WS / 2) * s, top: base - air * s - PIVOT_Y * s, width: WS * s, height: WS * s, padding: 0, border: 0, background: 'none', cursor: 'pointer', zIndex: move.walking ? 6 : z,
        transition: `left ${move.dur}ms linear, top 250ms`, filter: selected ? 'drop-shadow(0 0 5px #FFE27A) drop-shadow(0 0 1px #FFE27A)' : undefined }}>
      <img src={f.urls[i % f.urls.length]} alt="" draggable={false} style={{ width: '100%', height: '100%', imageRendering: 'pixelated', transform: move.walking && move.left ? 'scaleX(-1)' : undefined, display: 'block' }} />
      {bubble && !move.walking && <span style={{ position: 'absolute', left: '60%', top: 0, padding: '0 6px', fontWeight: 800, fontSize: 13, background: bubble === '!' ? '#FF6F91' : '#e3efff', color: '#2a0712', boxShadow: '0 0 0 2px #000a2e' }}>{bubble}</span>}
    </button>
  );
}

export function OfficeStrip({ snap, names, height, selected, onSelect }: {
  snap: Snapshot | null; names: Record<string, string>; height: number; selected: string | null; onSelect: (id: string | null) => void;
}) {
  const s = height < 300 ? 2 : 3;
  const H = height, base = H - 6 * s;
  const agents = snap?.agents || [];
  const rest = snap?.mode.mode === 'rest';
  // Long idle: tracked client-side (the engine does not expose how long an agent has been idle).
  const since = useRef(new Map<string, number>());
  const [, force] = useState(0);
  useEffect(() => { const t = setInterval(() => force((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const nowMs = Date.now();
  for (const a of agents) if (a.state !== 'idle' || !since.current.has(a.id)) since.current.set(a.id, nowMs);

  const n = Math.max(agents.length, 1);
  const cafeX = 10 + n * SLOT + 8, couchX = cafeX + 96, W = couchX + 120;
  const spots = agents.map((a) => spotOf(a, rest, nowMs - (since.current.get(a.id) || nowMs) > IDLE_LONG_MS));
  const counts = { work: spots.filter((p) => p === 'desk').length, wait: spots.filter((p) => p === 'attention').length, free: spots.filter((p) => p === 'cafe' || p === 'cheer').length, sleep: spots.filter((p) => p === 'couch').length };
  let cafeK = 0, couchK = 0;

  const sprite = (src: string, name: string, x: number, z = 1, bottomUnits = 0, extra: CSSProperties = {}) => (
    <img key={`${src}${x}${z}`} src={A(src)} alt="" draggable={false} style={{ position: 'absolute', left: x * s, top: base - bottomUnits * s - SZ[name][1] * s, width: SZ[name][0] * s, height: SZ[name][1] * s, imageRendering: 'pixelated', zIndex: z, ...extra }} />
  );
  const wallH = H - 15 * s;
  const winH = Math.max(24 * s, Math.min(wallH - 14 * s, 54 * s));
  const wins = Array.from({ length: Math.ceil(W / 150) }, (_, k) => 20 + k * 150);

  return (
    <div style={{ position: 'relative', height: H, overflowX: 'auto', overflowY: 'hidden', background: '#0b2a6b' }} role="region" aria-label="Oficina: ballenas en sus lugares">
      <div style={{ position: 'relative', width: W * s, minWidth: '100%', height: H }}>
        <div style={{ position: 'absolute', inset: `0 0 ${15 * s}px 0`, background: 'linear-gradient(180deg,#123a8f,#0c2a72)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 15 * s, height: 9 * s, background: '#0a2262', borderTop: `${s}px solid #1b4bb8` }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 15 * s, background: `repeating-linear-gradient(90deg,#7a4a33 0 ${28 * s}px,#5a3425 ${28 * s}px ${29 * s}px)`, boxShadow: 'inset 0 4px 0 rgba(0,0,0,.3)' }} />
        {wins.map((x, k) => (
          <div key={k} style={{ position: 'absolute', left: x * s, top: 8 * s, width: 64 * s, height: winH, background: 'linear-gradient(180deg,#2fa8e8,#0a47b8 60%,#06226b)', border: `${2 * s}px solid #d9e6ff`, overflow: 'hidden' }}>
            <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle,rgba(255,255,255,.55) 2px,transparent 3px),radial-gradient(circle,rgba(255,255,255,.35) 1.5px,transparent 2.5px)', backgroundSize: '34px 40px,23px 31px', backgroundPosition: '6px 4px,15px 18px' }} />
            <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2 * s, background: '#d9e6ff' }} />
          </div>
        ))}
        {/* whiteboard */}
        <div style={{ position: 'absolute', left: (cafeX + 2) * s, top: 8 * s, width: 80 * s, height: Math.min(44 * s, wallH - 12 * s), background: '#f4f8ff', border: `${s}px solid #8fa7d8`, boxShadow: `0 ${s}px 0 #051446`, padding: '3px 8px', fontFamily: 'var(--font)', fontSize: 12, lineHeight: 1.3, fontWeight: 700, color: '#0a1b78', overflow: 'hidden', zIndex: 1 }}>
          <div style={{ color: '#1a8c8c' }}>Trabajando <b style={{ float: 'right' }}>{counts.work}</b></div>
          <div style={{ color: '#d6573a' }}>Esperando aprobación <b style={{ float: 'right' }}>{counts.wait}</b></div>
          <div style={{ color: '#3b4f96' }}>Libres <b style={{ float: 'right' }}>{counts.free}</b></div>
          <div style={{ color: '#7a3aa8' }}>Durmiendo <b style={{ float: 'right' }}>{counts.sleep}</b></div>
        </div>

        {agents.map((a, i) => {
          const x0 = 10 + i * SLOT, sel = selected === a.id;
          return (
            <div key={a.id}>
              {sprite(`chair-side-${CHAIRS[i % 4]}.png`, 'chair', x0, 1)}
              {sprite(`desk-${DESKS[i % 6]}-xl.png`, 'desk', x0 + 26, 3)}
              {sprite(`chair-side-${CHAIRS[i % 4]}-front.png`, 'chair', x0, 4)}
              {sprite(`monitor-${i % 2 ? 'pink' : 'white'}.png`, 'monitor', x0 + 56, 3, 30)}
              <div onClick={() => onSelect(sel ? null : a.id)} style={{ position: 'absolute', left: (x0 + 14) * s, top: base - 7 * s, zIndex: 8, cursor: 'pointer', padding: '0 8px', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', background: sel ? '#FFE27A' : '#0a1b78', color: sel ? '#2a1c0a' : '#e3efff', boxShadow: '0 0 0 2px #000a2e' }}>{names[a.id] || a.name}</div>
            </div>
          );
        })}

        {sprite('counter.webp', 'counter', cafeX, 1)}
        {sprite('cooler.png', 'cooler', cafeX + 62, 1)}
        {sprite('couch-lavender.png', 'couch', couchX, 2)}
        {sprite('floorlamp.png', 'floorlamp', couchX + 62, 1)}
        {sprite('monstera.png', 'monstera', couchX + 80, 1)}
        <div style={{ position: 'absolute', left: (cafeX + 4) * s, top: base - 7 * s, zIndex: 8, padding: '0 8px', fontSize: 12, fontWeight: 700, background: '#0a1b78', color: '#e3efff', boxShadow: '0 0 0 2px #000a2e' }}>Café</div>

        {agents.map((a, i) => {
          const sp = spots[i], x0 = 10 + i * SLOT;
          let x = x0 + 14, lift = 0, anim: WhaleAnim = 'idle', z = 6, bubble: string | undefined;
          if (sp === 'desk') { anim = 'type'; lift = 12; z = 2; }
          else if (sp === 'cafe') { const k = cafeK++; x = cafeX + 12 + (k % 5) * 14; anim = k % 2 ? 'idle' : 'sip'; }
          else if (sp === 'couch') { const k = couchK++; x = couchX + 14 + (k % 4) * 14; lift = 10; anim = 'sleep'; z = 3; bubble = 'zZz'; }
          else if (sp === 'attention') { x = x0 + 70; anim = 'raise_fin'; bubble = '!'; }
          else { x = x0 + 70; anim = 'celebrate'; }
          return <Actor key={a.id} id={a.id} label={`${names[a.id] || a.name} · ${a.state}`} anim={anim} x={x} lift={lift} z={z} s={s} base={base} selected={selected === a.id} bubble={bubble} onClick={() => onSelect(selected === a.id ? null : a.id)} />;
        })}
      </div>
    </div>
  );
}
