// PROVISIONAL — floor, diorama slab, back walls (with arched windows/porthole) and wall-mounted
// screens/signs. Everything is painted per pixel in iso plane coordinates, so windows and text are
// correctly skewed. Parametrized by tile scale k (Sprite Lab uses k = 0.5 / 0.75 / 1).

import { P } from '../palette';
import { PixelCanvas, dither, rgba, rng } from './pixel';
import { Iso } from './isoPaint';
import { forEachTextPixel } from './font';
import type { FloorKind, WallFeature } from '../world/layout';

const c = (k: keyof typeof P) => rgba(P[k]);

/** Darker partner of each palette color (ambient occlusion / shadow side). */
const DARKER = new Map<number, number>();
([
  ['n6', 'n5'], ['n5', 'n4'], ['n4', 'n3'], ['n3', 'n2'], ['n2', 'n1'], ['n1', 'n0'], ['d3', 'd2'], ['d2', 'd1'], ['d1', 'd0'],
  ['v3', 'v2'], ['v2', 'v1'], ['v1', 'v0'], ['c0', 'v2'], ['w2', 'w1'], ['w1', 'w0'], ['w0', 'o1'], ['o3', 'o2'], ['o2', 'o1'],
  ['o4', 'o3'], ['o1', 'o0'], ['c1', 'v2'], ['l0', 'l1'], ['l1', 'l2'], ['f0', 'n1'], ['f1', 'f0'], ['f2', 'f0'],
] as const).forEach(([a, b]) => DARKER.set(c(a), c(b)));
export function darker(col: number): number { return DARKER.get(col) ?? col; }

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface CanvasAt { pc: PixelCanvas; ox: number; oy: number } // (ox, oy) = canvas pixel of world (0,0)

/** Shades one floor pixel. (u, v) continuous grid coords, k scale, kindAt for neighbor-aware borders. */
function floorPixel(u: number, v: number, x: number, y: number, k: number, kindAt: (gx: number, gy: number) => FloorKind | null): number {
  const gx = Math.floor(u), gy = Math.floor(v);
  const fu = u - gx, fv = v - gy;
  const px = 1 / (32 * k); // one pixel step in tile units
  const kind = kindAt(gx, gy) ?? 'tile';
  let col: number;
  switch (kind) {
    case 'wood': {
      const p4 = v * 4, plank = Math.floor(p4), fp = p4 - plank;
      const seamU = (u + plank * 0.37) % 1.5;
      if (fp < 4 * px) col = c('d1');
      else if (seamU < px * 1.2) col = c('d1');
      else if (fp < 8 * px) col = c('d3');
      else {
        const n = hash(Math.floor(u * 40), plank);
        col = n < 0.1 ? c('d1') : c('d2');
        if (fp > 0.8 && n > 0.6) col = c('d1');
      }
      break;
    }
    case 'grate': {
      const q = 4, gu = (u * q) % 1, gv = (v * q) % 1;
      if (fu < px || fv < px) col = c('n3');
      else if (gu < 2 * q * px || gv < 2 * q * px) col = c('n2');
      else col = (Math.floor(u * q * 3) + Math.floor(v * q * 3)) % 2 ? c('n1') : c('o2');
      break;
    }
    case 'carpet-purple':
    case 'carpet-teal': {
      const purple = kind === 'carpet-purple';
      const base = purple ? c('v1') : c('w0'), pat = purple ? c('v2') : c('w1'), hi = purple ? c('c0') : c('w2');
      const d = Math.abs(fu - 0.5) + Math.abs(fv - 0.5);
      // border band when the neighbor is not the same carpet
      const edge = (dx: number, dy: number, f: number) => kindAt(gx + dx, gy + dy) !== kind && f < 0.14;
      if (edge(-1, 0, fu) || edge(1, 0, 1 - fu) || edge(0, -1, fv) || edge(0, 1, 1 - fv)) {
        const e = Math.min(edge(-1, 0, fu) ? fu : 1, edge(1, 0, 1 - fu) ? 1 - fu : 1, edge(0, -1, fv) ? fv : 1, edge(0, 1, 1 - fv) ? 1 - fv : 1);
        col = e < 0.05 ? pat : e < 0.09 ? hi : pat;
      } else if (d < 0.07) col = hi;
      else if (Math.abs(d - 0.28) < 0.035) col = pat;
      else col = base;
      break;
    }
    default: {
      // Blue-grey stone tiles: 1px low-contrast seam, gentle per-tile tone variation, rare soft glint.
      const variant = hash(gx * 7 + 3, gy * 13 + 1);
      if (fu < px || fv < px) col = c('f0');
      else {
        col = variant < 0.18 ? c('f1') : variant > 0.86 ? c('f2') : c('n2');
        if (variant > 0.93 && Math.abs(fu - fv) < px * 1.2 && fu > 0.2 && fu < 0.34) col = c('f1');
      }
    }
  }
  // Ambient occlusion along the back walls.
  const ao = Math.min(u, v);
  if (ao < 0.16) col = darker(col);
  return col;
}

/** Floor + front slab of the diorama. */
export function buildFloor(cols: number, rows: number, kindAt: (gx: number, gy: number) => FloorKind | null, k = 1, slab = 40, porthole = true): CanvasAt {
  const m = 2;
  const W = Math.ceil((cols + rows) * 32 * k) + m * 2;
  const H = Math.ceil((cols + rows) * 16 * k + slab * k) + m * 2;
  const pc = new PixelCanvas(W, H);
  const ox = rows * 32 * k + m, oy = m;
  const iso = new Iso(pc, ox, oy, k);
  iso.top(0, 0, cols, rows, 0, (u, v, x, y) => floorPixel(Math.min(u, cols - 1e-6), Math.min(v, rows - 1e-6), x, y, k, kindAt));
  if (slab > 0) {
    // front-left face (v = rows): lighter hull
    iso.faceV(rows, 0, cols, -slab, 0, (u, z, x, y) => hull(u, z, x, y, slab, k, true));
    // front-right face (u = cols): darker hull, with a glowing porthole
    const pv = rows * 0.62, pz = -slab * 0.5, pr = Math.min(13, slab * 0.36);
    iso.faceU(cols, 0, rows, -slab, 0, (v, z, x, y) => {
      if (porthole) {
        const ds = (v - pv) * 32 * k, dz = (z - pz) * 1;
        const d = Math.hypot(ds, dz) / k;
        if (d < pr) {
          if (d > pr - 3) return d > pr - 1 ? c('n1') : (ds < 0 && dz > 0 ? c('n4') : c('n3'));
          const g = (z - pz) / pr;
          let col = g > 0.2 ? c('w2') : g > -0.4 ? c('w1') : c('w0');
          if (hash(x, y) < 0.04) col = c('w3');
          if (Math.abs(ds + 4) < 1.6 && Math.abs(dz - 2) < 1) col = c('l0');
          if (Math.abs(ds - 3) < 1.2 && Math.abs(dz + 3) < 0.8) col = c('l1');
          return col;
        }
      }
      return hull(v, z, x, y, slab, k, false);
    });
  }
  return { pc, ox, oy };
}

function hull(a: number, z: number, x: number, y: number, slab: number, k: number, lit: boolean): number {
  const depth = -z / slab;
  if (z > -2.5) return lit ? c('n4') : c('n3');
  if (z > -5) return lit ? c('n2') : c('n1');
  const seam = (a * 32 * k) % 64 < 1.1;
  if (seam) return c('n1');
  const rivet = Math.abs(z + 9) < 0.8 && (a * 32 * k) % 16 < 1.1;
  if (rivet) return lit ? c('n3') : c('n2');
  let col = lit ? c('o2') : c('o1');
  if (depth > 0.6) col = darker(col);
  if (depth > 0.88) col = c('o0');
  return col;
}

// ---- walls ----

interface WallShape { s0: number; s1: number; sc: number; halfW: number; archH: number; zc: number; z0: number; z1: number }

function shapeOf(f: WallFeature, wallH: number): WallShape {
  const s0 = f.from * 32, s1 = f.to * 32, halfW = (s1 - s0) / 2;
  const z0 = 25, z1 = wallH - 4;
  const archH = Math.min(halfW * 0.62, 36);
  return { s0, s1, sc: (s0 + s1) / 2, halfW, archH, zc: z1 - archH, z0, z1 };
}

function inArch(sh: WallShape, s: number, z: number, inset: number): boolean {
  if (s < sh.s0 + inset || s > sh.s1 - inset || z < sh.z0 + inset) return false;
  if (z <= sh.zc) return true;
  const a = (s - sh.sc) / (sh.halfW - inset), b = (z - sh.zc) / (sh.archH - inset);
  return a * a + b * b <= 1;
}

/**
 * Painted ocean seen through a window (semi-transparent so the live ocean layer and fish still show
 * through): light-to-deep bands, god rays, sunken ruins, kelp, seabed and a few tiny fish.
 */
function glassView(sh: WallShape, s: number, z: number): number {
  const ws = s - sh.s0, wz = z - sh.z0, H = sh.z1 - sh.z0, W = sh.s1 - sh.s0;
  const t = wz / H, seed = Math.floor(sh.s0);
  const wave = Math.sin(ws * 0.09 + seed) * 2;
  // seabed
  const bed = 5 + Math.sin(ws * 0.12 + seed) * 2 + Math.sin(ws * 0.31) * 1;
  if (wz < bed) return rgba(P.o1, 235);
  // kelp strands
  for (let i = 0; i < 4; i++) {
    const kx = (hash(seed, i) * W) | 0, kh = H * (0.25 + hash(seed + 3, i) * 0.35);
    const sway = Math.sin(wz * 0.18 + i) * 1.5;
    if (wz < kh && Math.abs(ws - kx - sway) < 1.3) return rgba(i % 2 ? P.w0 : P.g0, 240);
    if (wz < kh - 3 && (Math.floor(wz) % 7 === 3) && ws - kx - sway > 0 && ws - kx - sway < 4) return rgba(P.w0, 240);
  }
  // ruins: two columns and an arch
  for (let i = 0; i < 2; i++) {
    const rx = W * (0.2 + 0.55 * i + (hash(seed, 9 + i) - 0.5) * 0.15), rw = 4, rh = H * (0.28 + 0.12 * i);
    if (ws > rx && ws < rx + rw && wz < rh) return rgba(ws < rx + 1.2 ? P.o3 : P.o2, 225);
    if (ws > rx - 1.5 && ws < rx + rw + 1.5 && wz >= rh && wz < rh + 2) return rgba(P.o3, 225);
  }
  // small fish school
  const fy = H * 0.62 + Math.sin(seed) * 6;
  for (let i = 0; i < 5; i++) {
    const fx = W * (0.3 + hash(seed, 20 + i) * 0.4), fz = fy + (hash(seed, 30 + i) - 0.5) * 10;
    if (Math.abs(ws - fx) < 1.6 && Math.abs(wz - fz) < 0.6) return rgba(i % 2 ? P.l1 : P.w3, 230);
  }
  // god rays
  if (t > 0.25 && ((ws + wz * 0.55 + seed) % 38) < 5) return rgba(t > 0.6 ? P.o7 : P.o6, 70 + t * 60);
  const tw = t + wave / H;
  if (tw > 0.8) return rgba(P.o6, 170);
  if (tw > 0.56) return rgba(P.o5, 165);
  if (tw > 0.3) return rgba(P.o4, 170);
  return rgba(P.o3, 190);
}

/** Wall pixel at (s along the wall in px, z height). Returns 0 for glass (transparent). */
function wallPixel(s: number, z: number, x: number, y: number, wallH: number, lit: boolean, feats: { f: WallFeature; sh: WallShape }[]): number {
  const L = (a: keyof typeof P, b: keyof typeof P) => (lit ? c(a) : c(b));
  for (const { f, sh } of feats) {
    if (f.kind === 'window') {
      if (inArch(sh, s, z, 0)) {
        if (!inArch(sh, s, z, 4)) {
          if (!inArch(sh, s, z, 1)) return c('n0');
          if (!inArch(sh, s, z, 2)) return L('n3', 'n2');
          return L('n2', 'n1');
        }
        // mullions + transom
        if (Math.abs(s - sh.sc) < 1.5) return L('n3', 'n2');
        if (sh.halfW > 40 && (Math.abs(s - (sh.sc - sh.halfW / 2)) < 1 || Math.abs(s - (sh.sc + sh.halfW / 2)) < 1)) return L('n2', 'n1');
        if ((z > 48 && z < 50.5) || (z > sh.zc - 1.2 && z < sh.zc + 1)) return L('n2', 'n1');
        if (z > sh.zc + 1) {
          const ang = Math.atan2(z - sh.zc, s - sh.sc) * 180 / Math.PI;
          if (Math.abs(ang - 45) < 2.2 || Math.abs(ang - 135) < 2.2) return L('n2', 'n1');
        }
        // glass glints
        const g = s - sh.s0 + (z - sh.z0) * 0.9;
        if ((g > 14 && g < 15.6) || (g > 19 && g < 19.9)) return z < 46 ? c('o7') : glassView(sh, s, z);
        return glassView(sh, s, z);
      }
      if (z > sh.z0 - 4 && z <= sh.z0 && s > sh.s0 - 4 && s < sh.s1 + 4) return z > sh.z0 - 1.5 ? c('d3') : L('d2', 'd1');
    } else if (f.kind === 'porthole') {
      const zc = 58, r = Math.min(sh.halfW - 2, 18);
      const d = Math.hypot(s - sh.sc, z - zc);
      if (d < r) {
        if (d < r - 4.5) return 0;
        if (d > r - 1) return c('n0');
        const ang = Math.atan2(z - zc, s - sh.sc);
        if (Math.abs(((ang * 4) / Math.PI) % 1) < 0.12 && d > r - 3.5 && d < r - 2) return c('l1');
        return (s < sh.sc && z > zc) ? L('n4', 'n3') : L('n3', 'n2');
      }
    }
  }
  // Base wall
  if (z > wallH - 2) return L('n4', 'n3');
  if (z > wallH - 7) return L('n2', 'n1');
  if (z < 22) {
    if (z > 20.5) return L('d3', 'd2');
    const ps = s % 24;
    if (ps < 1) return L('d1', 'd0');
    if (ps < 2 && z > 3) return L('d3', 'd2');
    if (z < 2) return c('d0');
    return L('d2', 'd1');
  }
  if (z < 25) return L('d3', 'd2');
  if (z > 58 && z < 61.5) return (s % 12 < 1.2 && z > 59 && z < 60.5) ? L('n4', 'n3') : L('n2', 'n1');
  const ss = s % 32;
  if (ss < 1) return c('n1');
  if (ss < 2.2) return L('o4', 'o3');
  return z > 80 ? L('o2', 'o1') : L('o3', 'o2');
}

export interface WallsBuild { right: CanvasAt; left: CanvasAt }

export function buildWalls(cols: number, rows: number, wallH: number, features: WallFeature[], k = 1): WallsBuild {
  const cap = 0.22, m = 2;
  // Right wall: plane v = 0 along u.
  const rW = Math.ceil((cols + cap) * 32 * k) + m * 2, rH = Math.ceil((wallH + cap * 16 + cols * 16) * k) + m * 2;
  const right = new PixelCanvas(rW, rH);
  const rIso = new Iso(right, m, (wallH + cap * 16) * k + m, k);
  const rFeats = features.filter((f) => f.side === 'right').map((f) => ({ f, sh: shapeOf(f, wallH) }));
  rIso.faceV(0, 0, cols, 0, wallH, (u, z, x, y) => wallPixel(u * 32, z, x, y, wallH, true, rFeats));
  rIso.top(0, -cap, cols, 0, wallH, (u, v) => (v > -0.04 ? c('n4') : c('n3')));
  // Left wall: plane u = 0 along v.
  const lW = Math.ceil((rows + cap) * 32 * k) + m * 2, lH = Math.ceil((wallH + cap * 16 + rows * 16) * k) + m * 2;
  const left = new PixelCanvas(lW, lH);
  const lIso = new Iso(left, (rows + cap) * 32 * k + m, (wallH + cap * 16) * k + m, k);
  const lFeats = features.filter((f) => f.side === 'left').map((f) => ({ f, sh: shapeOf(f, wallH) }));
  lIso.faceU(0, 0, rows, 0, wallH, (v, z, x, y) => wallPixel(v * 32, z, x, y, wallH, false, lFeats));
  lIso.top(-cap, 0, 0, rows, wallH, (u) => (u > -0.04 ? c('n3') : c('n2')));
  // Corner column.
  rIso.box(-cap, -cap, 0.12, 0.02, 0, wallH + 2, c('n3'), c('n2'), c('n1'), c('n4'));
  return {
    right: { pc: right, ox: rIso.ox, oy: rIso.oy },
    left: { pc: left, ox: lIso.ox, oy: lIso.oy },
  };
}

// ---- wall-mounted screens and signs ----

export interface AgentPodEntry { name: string; color: string }

/** Canvas for a wall panel on the right wall (plane v=0) spanning u in [0, len]. Origin = (u=0, z=0). */
function rightPanel(len: number, zTop: number): { pc: PixelCanvas; iso: Iso } {
  const m = 3;
  const pc = new PixelCanvas(Math.ceil(len * 32) + m * 2, Math.ceil(zTop + len * 16) + m * 2);
  return { pc, iso: new Iso(pc, m, zTop + m, 1) };
}

function leftPanel(len: number, zTop: number): { pc: PixelCanvas; iso: Iso } {
  const m = 3;
  const pc = new PixelCanvas(Math.ceil(len * 32) + m * 2, Math.ceil(zTop + len * 16) + m * 2);
  return { pc, iso: new Iso(pc, len * 32 + m, zTop + m, 1) };
}

function scaledText(text: string, scale: number): (fn: (tx: number, ty: number) => void) => void {
  return (fn) => forEachTextPixel(text, (x, y) => {
    for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) fn(x * scale + i, y * scale + j);
  });
}

function screenFrame(iso: Iso, len: number, z0: number, z1: number, bg: number, neon: number): void {
  iso.faceV(0, 0, len, z0, z1, (u, z) => {
    const du = Math.min(u, len - u) * 32, dz = Math.min(z - z0, z1 - z);
    if (du < 1 || dz < 1) return c('n0');
    if (du < 2.5 || dz < 2.5) return c('n1');
    if (du < 3.5 || dz < 3.5) return neon;
    return Math.floor(z) % 3 === 0 ? darker(bg) : bg;
  });
}

export function paintAgentPod(len: number, entries: AgentPodEntry[]): CanvasAt {
  const z0 = 30, z1 = 88;
  const { pc, iso } = rightPanel(len, z1);
  screenFrame(iso, len, z0, z1, c('o1'), c('w1'));
  iso.textV(0, 7 / 32, z1 - 7, (fn) => forEachTextPixel('AGENT POD', fn), c('w3'));
  iso.faceV(0, 7 / 32, (len * 32 - 7) / 32, z1 - 14, z1 - 13, c('w1'));
  const max = 6;
  entries.slice(0, max).forEach((e, i) => {
    const zt = z1 - 18 - i * 7;
    const dot = rgba(e.color);
    iso.faceV(0, 8 / 32, 11 / 32, zt - 3, zt, dot);
    iso.textV(0, 14 / 32, zt, (fn) => forEachTextPixel(e.name.slice(0, 13), fn), c('n5'));
  });
  if (entries.length === 0) iso.textV(0, 8 / 32, z1 - 20, (fn) => forEachTextPixel('NO AGENTS', fn), c('n3'));
  if (entries.length > max) iso.textV(0, 8 / 32, z1 - 18 - max * 7, (fn) => forEachTextPixel(`+${entries.length - max}`, fn), c('n3'));
  return { pc, ox: iso.ox, oy: iso.oy };
}

export function paintMissionLog(len: number): CanvasAt {
  const z0 = 30, z1 = 88;
  const { pc, iso } = rightPanel(len, z1);
  screenFrame(iso, len, z0, z1, c('o1'), c('l1'));
  iso.textV(0, 7 / 32, z1 - 7, (fn) => forEachTextPixel('MISSION LOG', fn), c('l0'));
  iso.faceV(0, 7 / 32, (len * 32 - 7) / 32, z1 - 14, z1 - 13, c('l2'));
  const r = rng(7);
  for (let i = 0; i < 6; i++) {
    const zt = z1 - 18 - i * 7;
    iso.faceV(0, 8 / 32, 12 / 32, zt - 4, zt, (u, z) => ((u * 32 > 8.9 && u * 32 < 11.1 && z > zt - 3.1 && z < zt - 0.9) ? c('o1') : c('n3')));
    if (i < 3) iso.faceV(0, 9 / 32, 11 / 32, zt - 3, zt - 1, c('g1'));
    const w = 20 + Math.floor(r() * (len * 32 - 44));
    iso.faceV(0, 15 / 32, (15 + w) / 32, zt - 3, zt - 1, i < 3 ? c('n3') : c('n4'));
  }
  return { pc, ox: iso.ox, oy: iso.oy };
}

export function paintSignHq(len: number): CanvasAt {
  const z0 = 66, z1 = 92;
  const { pc, iso } = leftPanel(len, z1 + 2);
  iso.faceU(0, 0, len, z0, z1, (v, z) => {
    const dv = Math.min(v, len - v) * 32, dz = Math.min(z - z0, z1 - z);
    if (dv < 1 || dz < 1) return c('n0');
    if (dv < 2.5 || dz < 2.5) return c('o6');
    return c('o1');
  });
  // little whale icon
  const wx = len - 6 / 32;
  iso.faceU(0, wx - 14 / 32, wx, z0 + 6, z0 + 16, (v, z) => {
    const s = (wx - v) * 32, t = z - z0;
    const a = (s - 8) / 6, b = (t - 10) / 4.5;
    if (a * a + b * b <= 1) return t < 9 ? c('n5') : c('o6');
    if (s < 3.5 && t > 9 && t < 14 && Math.abs(t - 11.5 - (3.5 - s) * 0.4) < 2) return c('o6');
    return 0;
  });
  iso.textU(0, len - 22 / 32, z1 - 5, scaledText('WHALEMATE', 1), c('n6'));
  iso.textU(0, len - 22 / 32, z1 - 12, scaledText('AGENT HQ', 1), c('w3'));
  return { pc, ox: iso.ox, oy: iso.oy };
}

export function paintSignCoffee(len: number): CanvasAt {
  const z0 = 68, z1 = 92;
  const { pc, iso } = leftPanel(len, z1 + 2);
  const v0 = len * 0.18, v1 = len * 0.82;
  iso.faceU(0, v0, v1, z0, z1, (v, z) => {
    const dv = Math.min(v - v0, v1 - v) * 32, dz = Math.min(z - z0, z1 - z);
    if (dv < 1 || dz < 1) return c('d0');
    if (dv < 2.5 || dz < 2.5) return c('d2');
    return c('d1');
  });
  iso.textU(0, v1 - 6 / 32, z1 - 5, scaledText('COFFEE', 1), c('l0'));
  iso.textU(0, v1 - 6 / 32, z1 - 12, scaledText('& CODE', 1), c('l1'));
  // mug icon
  iso.faceU(0, v0 + 5 / 32, v0 + 12 / 32, z0 + 5, z0 + 12, (v, z) => ((v - v0) * 32 > 9.5 && z > z0 + 7 ? 0 : c('n5')));
  return { pc, ox: iso.ox, oy: iso.oy };
}
