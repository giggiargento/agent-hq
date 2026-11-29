// PROVISIONAL — procedural "whale-base" character atlas (PIXEL-ART-SPEC §4–§5).
// The whale is rasterized per pixel from simple volumes (body, tail, flukes, fin, belly) with sphere-like
// shading lit from the top-left, quantized to the reserved body ramp with ordered dithering, then
// outlined with the ramp's dark color. Face details are placed with explicit pixel rules so they stay
// readable at 32, 48 and 64 px. The same generator, parametrized by size, feeds the Sprite Lab.
// Frame names: `whale-base/{anim}_{dir}/{nn}`, pivot (32,58) at 64px, anchors in frame.customData.

import { P } from '../palette';
import { PixelCanvas, dither, rgba } from './pixel';
import type { FrameSpec } from './atlas';

export type WhaleDir = 'se' | 'ne';
export type EyeKind = 'open' | 'closed' | 'happy' | 'half' | 'sad' | 'wide';
export type MouthKind = 'smile' | 'open' | 'o' | 'flat' | 'frown' | 'none';
export type WhaleAnim =
  | 'idle' | 'walk' | 'sit' | 'type' | 'think' | 'talk' | 'wait' | 'raise_fin'
  | 'celebrate' | 'sad' | 'sleep' | 'read' | 'sip';

export interface Pose {
  dy: number; sx: number; sy: number; tail: number; fin: number;
  eyes: EyeKind; mouth: MouthKind; tear?: boolean;
}

export interface Anchors { head: [number, number]; eyes: [number, number]; fin: [number, number] }

export interface AnimDef { frames: number; fps: number; loop: boolean; dirs: WhaleDir[]; poses: Partial<Pose>[] }

const BASE: Pose = { dy: 0, sx: 1, sy: 1, tail: 0, fin: 0, eyes: 'open', mouth: 'smile' };

/** Animation table (spec §5). Poses are deltas over BASE. */
export const WHALE_ANIMS: Record<WhaleAnim, AnimDef> = {
  idle: { frames: 4, fps: 4, loop: true, dirs: ['se', 'ne'], poses: [
    {}, { dy: -1, tail: -6, sy: 1.02 }, { dy: -1, tail: -10, sy: 1.03, sx: 0.98 }, { tail: -4 },
  ] },
  walk: { frames: 6, fps: 8, loop: true, dirs: ['se', 'ne'], poses: [
    { sx: 1.07, sy: 0.92, tail: 8, fin: 10 }, { dy: -2, sx: 0.98, sy: 1.04, fin: -5 },
    { dy: -4, sx: 0.96, sy: 1.05, tail: -8, fin: -15 }, { dy: -5, tail: -12, fin: -20 },
    { dy: -3, tail: -5, fin: -10 }, { dy: -1, sx: 1.03, sy: 0.97, tail: 4 },
  ] },
  sit: { frames: 3, fps: 8, loop: false, dirs: ['se', 'ne'], poses: [
    {}, { dy: 1, sx: 1.05, sy: 0.94 }, { dy: 1, sx: 1.02, sy: 0.97 },
  ] },
  type: { frames: 4, fps: 8, loop: true, dirs: ['ne'], poses: [
    { fin: -35 }, { fin: -15, dy: 0 }, { fin: -35, tail: -4 }, { fin: -15, tail: -4, dy: -1 },
  ] },
  think: { frames: 4, fps: 4, loop: true, dirs: ['ne'], poses: [
    { fin: -20 }, { dy: -1, fin: -40 }, { dy: -1, tail: -8, fin: -55 }, { tail: -4, fin: -55 },
  ] },
  talk: { frames: 4, fps: 6, loop: true, dirs: ['se', 'ne'], poses: [
    { mouth: 'open', fin: -25 }, { mouth: 'smile', fin: -5, dy: -1 },
    { mouth: 'open', fin: -45, tail: -6 }, { mouth: 'o', fin: -15, tail: -3 },
  ] },
  wait: { frames: 2, fps: 2, loop: true, dirs: ['ne'], poses: [
    { dy: 1, sy: 0.97, sx: 1.02, tail: 6, eyes: 'half', mouth: 'flat' },
    { dy: 1, sy: 0.95, sx: 1.03, tail: 10, fin: 5, eyes: 'half', mouth: 'flat' },
  ] },
  raise_fin: { frames: 4, fps: 6, loop: true, dirs: ['se'], poses: [
    { fin: -80, eyes: 'wide', mouth: 'open' }, { fin: -100, dy: -1, eyes: 'wide', mouth: 'open' },
    { fin: -80, dy: -1, eyes: 'wide', mouth: 'o' }, { fin: -65, eyes: 'wide', mouth: 'open' },
  ] },
  celebrate: { frames: 6, fps: 10, loop: false, dirs: ['se'], poses: [
    { sx: 1.08, sy: 0.9, eyes: 'happy', mouth: 'open', fin: -40 },
    { dy: -5, sx: 0.96, sy: 1.06, eyes: 'happy', mouth: 'open', fin: -90, tail: -10 },
    { dy: -9, eyes: 'happy', mouth: 'open', fin: -100, tail: -14 },
    { dy: -10, eyes: 'happy', mouth: 'open', fin: -90, tail: -10 },
    { dy: -6, eyes: 'happy', mouth: 'open', fin: -60, tail: -4 },
    { dy: -1, sx: 1.05, sy: 0.94, eyes: 'happy', mouth: 'smile', fin: -20 },
  ] },
  sad: { frames: 2, fps: 3, loop: true, dirs: ['se'], poses: [
    { dy: 1, sy: 0.95, sx: 1.03, tail: 10, fin: 15, eyes: 'sad', mouth: 'frown' },
    { dy: 1, sy: 0.94, sx: 1.04, tail: 12, fin: 18, eyes: 'sad', mouth: 'frown', tear: true },
  ] },
  sleep: { frames: 4, fps: 2, loop: true, dirs: ['se'], poses: [
    { dy: 2, sy: 0.92, sx: 1.05, tail: 12, fin: 20, eyes: 'closed', mouth: 'o' },
    { dy: 2, sy: 0.94, sx: 1.04, tail: 12, fin: 20, eyes: 'closed', mouth: 'o' },
    { dy: 2, sy: 0.96, sx: 1.03, tail: 10, fin: 18, eyes: 'closed', mouth: 'flat' },
    { dy: 2, sy: 0.94, sx: 1.04, tail: 11, fin: 19, eyes: 'closed', mouth: 'flat' },
  ] },
  read: { frames: 4, fps: 4, loop: true, dirs: ['ne'], poses: [
    { fin: -45 }, { fin: -45, dy: -1 }, { fin: -50, tail: -6 }, { fin: -45, tail: -3 },
  ] },
  sip: { frames: 4, fps: 4, loop: true, dirs: ['se'], poses: [
    { fin: -30 }, { fin: -70, mouth: 'o' }, { fin: -75, eyes: 'happy', mouth: 'o' }, { fin: -35, eyes: 'happy' },
  ] },
};

export const WHALE_ANIM_NAMES = Object.keys(WHALE_ANIMS) as WhaleAnim[];

/** Frame name per spec §8. */
export function whaleFrame(anim: WhaleAnim, dir: WhaleDir, i: number): string {
  return `whale-base/${anim}_${dir}/${String(i).padStart(2, '0')}`;
}

// ---- geometry (design space = 64x64 frame, body-local coordinates) ----

interface Geo {
  cx: number; cy: number; rx: number; ry: number;
  tailRoot: [number, number]; tailTip: [number, number]; tailR0: number; tailR1: number;
  finA: [number, number]; finRest: number; finLen: number;
  belly: [number, number, number, number];
  head: [number, number]; eyes: [number, number];
  tailFront: boolean;
}

const GEO: Record<WhaleDir, Geo> = {
  se: {
    cx: 32, cy: 39, rx: 18.5, ry: 19.5,
    tailRoot: [17, 47], tailTip: [8.5, 33], tailR0: 5.5, tailR1: 2.3,
    finA: [47.5, 46.5], finRest: 40, finLen: 12,
    belly: [40, 51, 14.5, 11.5],
    head: [35, 20], eyes: [40.5, 37], tailFront: false,
  },
  ne: {
    cx: 32, cy: 39, rx: 18.5, ry: 19.5,
    tailRoot: [18, 48], tailTip: [9, 35], tailR0: 5.5, tailR1: 2.3,
    finA: [48.5, 45], finRest: 30, finLen: 11,
    belly: [52, 50, 6, 9],
    head: [31, 20], eyes: [41, 32], tailFront: false,
  },
};

const LX = -0.494, LY = -0.642, LZ = 0.573; // light from the top-left, toward the viewer

function rot(x: number, y: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Returns normalized ellipse coords if inside a rotated ellipse, else null. */
function inRotEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number, deg: number): [number, number] | null {
  const [lx, ly] = rot(x - cx, y - cy, -deg);
  const a = lx / rx, b = ly / ry;
  if (a * a + b * b > 1) return null;
  const [nx, ny] = rot(a, b, deg);
  return [nx, ny];
}

function lightOf(nx: number, ny: number): number {
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  return nx * LX + ny * LY + nz * LZ;
}

const K_NONE = 0, K_BODY = 1, K_TAIL = 2, K_FIN = 3, K_BELLY = 4;

export interface WhaleFrameResult { pc: PixelCanvas; anchors: Anchors }

/** Rasterizes one whale frame at size S (32/48/64). */
export function drawWhaleFrame(S: number, dir: WhaleDir, pose: Pose): WhaleFrameResult {
  const f = S / 64;
  const g = GEO[dir];
  const pc = new PixelCanvas(S, S);
  const kind = new Uint8Array(S * S);
  const C = {
    out: rgba(P.bOut), d: rgba(P.b1), m: rgba(P.b2), l: rgba(P.b3), belly: rgba(P.bBelly),
  };

  const finAng = g.finRest + pose.fin;
  const finC = (() => { const [rx, ry] = rot(g.finLen * 0.5, 0, finAng); return [g.finA[0] + rx, g.finA[1] + ry]; })();
  const finTip = (() => { const [rx, ry] = rot(g.finLen, 0, finAng); return [g.finA[0] + rx, g.finA[1] + ry]; })();

  // Tail geometry (unrotated) + lobes perpendicular to the stalk.
  const [trx, try_] = g.tailRoot, [ttx, tty] = g.tailTip;
  const sdx = ttx - trx, sdy = tty - try_, slen = Math.hypot(sdx, sdy);
  const ux = sdx / slen, uy = sdy / slen; // stalk direction
  const px = uy * -1, py = ux; // perpendicular (toward upper-right for SE)
  const perpDeg = (Math.atan2(-py, -px) * 180) / Math.PI;
  const lobe1: [number, number] = [ttx - px * 4.2 + ux * 1.2, tty - py * 4.2 + uy * 1.2];
  const lobe2: [number, number] = [ttx + px * 4.2 + ux * 1.2, tty + py * 4.2 + uy * 1.2];

  const toLocal = (x: number, y: number): [number, number] => [
    (x - 32) / pose.sx + 32,
    (y - 58 - pose.dy) / pose.sy + 58,
  ];
  const toTarget = (qx: number, qy: number): [number, number] => [
    ((qx - 32) * pose.sx + 32) * f,
    ((qy - 58) * pose.sy + 58 + pose.dy) * f,
  ];

  const shadeRamp = (I: number, i: number, j: number, hi: number, lo: number, cols: [number, number, number]): number => {
    // cols = [light, mid, dark]
    const band = 0.07;
    if (I > hi + band) return cols[0];
    if (I > hi - band) return dither(i, j, (I - (hi - band)) / (2 * band)) ? cols[0] : cols[1];
    if (I > lo + band) return cols[1];
    if (I > lo - band) return dither(i, j, (I - (lo - band)) / (2 * band)) ? cols[1] : cols[2];
    return cols[2];
  };

  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const [qx, qy] = toLocal((i + 0.5) / f, (j + 0.5) / f);
      let k = K_NONE, col = 0;

      // Body
      const bx = (qx - g.cx) / g.rx, by = (qy - g.cy) / g.ry;
      const inBody = bx * bx + by * by <= 1 && qy <= 57.6;
      // Tail: rotate the query around the root by -tail angle.
      const [tqx0, tqy0] = rot(qx - trx, qy - try_, -pose.tail);
      const tqx = tqx0 + trx, tqy = tqy0 + try_;
      let tailN: [number, number] | null = null;
      {
        const t = Math.max(0, Math.min(1, ((tqx - trx) * ux + (tqy - try_) * uy) / slen));
        const cxp = trx + ux * slen * t, cyp = try_ + uy * slen * t;
        const r = g.tailR0 + (g.tailR1 - g.tailR0) * t;
        const d = Math.hypot(tqx - cxp, tqy - cyp);
        if (d <= r) tailN = [(tqx - cxp) / r * 0.9, (tqy - cyp) / r * 0.9];
        if (!tailN) tailN = inRotEllipse(tqx, tqy, lobe1[0], lobe1[1], 5, 2.3, perpDeg - 18);
        if (!tailN) tailN = inRotEllipse(tqx, tqy, lobe2[0], lobe2[1], 5, 2.3, perpDeg + 18);
        if (tailN) {
          const [rnx, rny] = rot(tailN[0], tailN[1], pose.tail);
          tailN = [rnx, rny];
        }
      }
      const finN = inRotEllipse(qx, qy, finC[0], finC[1], g.finLen * 0.55, 3.3, finAng);

      const bodyCol = () => {
        const I = lightOf(bx, by);
        if (by > 0.82) return C.d;
        return shadeRamp(I, i, j, 0.74, 0.22, [C.l, C.m, C.d]);
      };
      const tailCol = () => shadeRamp(lightOf(tailN![0], tailN![1]), i, j, 0.62, 0.15, [C.l, C.m, C.d]);

      if (g.tailFront) {
        if (inBody) { k = K_BODY; col = bodyCol(); }
        if (tailN) { k = K_TAIL; col = tailCol(); }
      } else {
        if (tailN) { k = K_TAIL; col = tailCol(); }
        if (inBody) { k = K_BODY; col = bodyCol(); }
      }
      // Belly (front lower body)
      if (k === K_BODY) {
        const [ex, ey, erx, ery] = g.belly;
        const a = (qx - ex) / erx, b = (qy - ey) / ery;
        if (a * a + b * b <= 1) {
          k = K_BELLY;
          const I = lightOf(bx, by);
          col = I < -0.05 ? C.l : (I < 0.05 && dither(i, j, 0.5) ? C.l : C.belly);
        }
      }
      // Fin (always on the near side)
      if (finN) {
        k = K_FIN;
        col = shadeRamp(lightOf(finN[0] * 0.8, finN[1] * 0.8), i, j, 0.75, 0.3, [C.l, C.m, C.d]);
      }
      if (k) { kind[j * S + i] = k; pc.px[j * S + i] = col; }
    }
  }

  // Silhouette outline.
  pc.outline(C.out);

  // Internal separations: fin edge and tail/body seam.
  const inner = S >= 48 ? C.out : C.d;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= S || y >= S ? K_NONE : kind[y * S + x]);
  const seams: number[] = [];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = kind[y * S + x];
      if (k === K_FIN) {
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const n = at(x + ox, y + oy);
          if (n !== K_FIN && n !== K_NONE) { seams.push(y * S + x, inner); break; }
        }
      } else if (k === K_TAIL && g.tailFront) {
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const n = at(x + ox, y + oy);
          if (n === K_BODY || n === K_BELLY) { seams.push(y * S + x, inner); break; }
        }
      } else if ((k === K_BODY) && !g.tailFront) {
        for (const [ox, oy] of [[-1, 0], [0, -1]] as const) {
          if (at(x + ox, y + oy) === K_TAIL) { seams.push(y * S + x, C.d); break; }
        }
      }
    }
  }
  for (let s = 0; s < seams.length; s += 2) pc.px[seams[s]] = seams[s + 1];

  // Glossy shine on the top-left of the head (lightest ramp color so it follows variants).
  {
    const [sx, sy] = toTarget(g.cx - 8, g.cy - 10);
    const x = Math.round(sx), y = Math.round(sy);
    if (kind[y * S + x] === K_BODY) {
      pc.set(x, y, C.belly);
      if (S >= 48) { pc.set(x + 1, y, C.belly); pc.set(x, y + 1, C.l); pc.set(x - 1, y + 1, C.belly); }
    }
  }

  if (dir === 'se') drawFace(pc, S, pose, toTarget);
  else {
    // Back view: blowhole + a sliver of blush on the cheek edge.
    const [hx, hy] = toTarget(35, 28.5);
    pc.set(Math.round(hx), Math.round(hy), C.d);
    if (S >= 48) pc.set(Math.round(hx) + 1, Math.round(hy), C.d);
    const [bxp, byp] = toTarget(48.5, 43);
    if (S >= 48) { pc.set(Math.round(bxp), Math.round(byp), rgba(P.c1)); pc.set(Math.round(bxp) - 1, Math.round(byp), rgba(P.c2)); }
  }

  const tt = (p: [number, number]): [number, number] => {
    const [x, y] = toTarget(p[0], p[1]);
    return [Math.round(x), Math.round(y)];
  };
  return {
    pc,
    anchors: { head: tt(g.head), eyes: tt(g.eyes), fin: tt([finTip[0], finTip[1]]) },
  };
}

/** Eyes, blush and mouth for the front (SE) view, placed with size-aware pixel rules. */
function drawFace(pc: PixelCanvas, S: number, pose: Pose, toTarget: (x: number, y: number) => [number, number]): void {
  const f = S / 64;
  const dark = rgba(P.n0), white = rgba(P.n6), lid = rgba(P.bOut), pink = rgba(P.c1), pinkL = rgba(P.c2);
  const ew = Math.max(2, Math.round(4 * f)), eh = Math.max(2, Math.round(5 * f));
  const eyes: [number, number][] = [[35, 37], [46, 37]];

  for (const [ex, ey] of eyes) {
    const [cx, cy] = toTarget(ex, ey);
    const x0 = Math.round(cx - ew / 2), y0 = Math.round(cy - eh / 2);
    switch (pose.eyes) {
      case 'closed': {
        const y = y0 + eh - 2;
        pc.set(x0 - (S >= 48 ? 1 : 0), y, lid);
        for (let i = 0; i < ew; i++) pc.set(x0 + i, y + 1, lid);
        pc.set(x0 + ew - (S >= 48 ? 0 : 1), y, lid);
        break;
      }
      case 'happy': {
        const y = y0 + 1;
        pc.set(x0 - (S >= 48 ? 1 : 0), y + 1, dark);
        for (let i = 0; i < ew; i++) pc.set(x0 + i, y, dark);
        pc.set(x0 + ew - (S >= 48 ? 0 : 1), y + 1, dark);
        break;
      }
      case 'half':
        pc.rect(x0, y0 + 1, ew, eh - 1, dark);
        for (let i = -1; i <= ew; i++) pc.set(x0 + i, y0, lid);
        if (S >= 48) pc.set(x0, y0 + 1, white);
        break;
      case 'sad':
        pc.rect(x0, y0, ew, eh, dark);
        pc.set(x0, y0, white);
        if (S >= 48) {
          // slanted brow toward the face center
          const inner = ex < 40 ? 1 : -1;
          pc.set(x0 + (inner > 0 ? ew : -1), y0 - 2, lid);
          pc.set(x0 + (inner > 0 ? ew - 1 : 0), y0 - 2, lid);
          pc.set(x0 + (inner > 0 ? 0 : ew - 1), y0 - 1, lid);
        }
        break;
      case 'wide':
        pc.rect(x0, y0 - (S >= 48 ? 1 : 0), ew, eh + (S >= 48 ? 1 : 0), dark);
        pc.set(x0, y0 - (S >= 48 ? 1 : 0), white);
        if (S >= 48) pc.set(x0 + ew - 1, y0 + eh - 1, white);
        break;
      default:
        if (S >= 64) {
          // rounded corners + 2px glint + bottom reflection
          pc.rect(x0 + 1, y0, ew - 2, eh, dark);
          pc.rect(x0, y0 + 1, ew, eh - 2, dark);
          pc.rect(x0 + 1, y0 + 1, 1, 2, white);
          pc.set(x0 + 2, y0 + eh - 2, rgba(P.n2));
        } else { pc.rect(x0, y0, ew, eh, dark); pc.set(x0, y0, white); }
    }
  }

  // Blush
  for (const [bx, by] of [[31, 42], [50, 42]] as const) {
    const [cx, cy] = toTarget(bx, by);
    const x = Math.round(cx), y = Math.round(cy);
    if (S >= 64) { pc.rect(x - 2, y, 4, 2, pinkL); pc.rect(x - 1, y, 2, 1, pink); }
    else if (S >= 48) { pc.set(x - 1, y, pinkL); pc.set(x, y, pink); }
    else pc.set(x, y, pink);
  }

  // Mouth
  {
    const [cx, cy] = toTarget(40.5, 41.5);
    const x = Math.round(cx), y = Math.round(cy);
    switch (pose.mouth) {
      case 'smile':
        if (S >= 64) { pc.set(x - 2, y, dark); pc.set(x - 1, y + 1, dark); pc.set(x, y + 1, dark); pc.set(x + 1, y, dark); }
        else if (S >= 48) { pc.set(x - 1, y, dark); pc.set(x, y + 1, dark); pc.set(x + 1, y, dark); }
        else pc.set(x, y, dark);
        break;
      case 'open':
        if (S >= 64) { pc.rect(x - 2, y, 4, 2, dark); pc.rect(x - 1, y + 1, 2, 1, pink); pc.set(x - 2, y + 2, dark); pc.hline(x - 1, x, y + 2, dark); }
        else if (S >= 48) { pc.rect(x - 1, y, 3, 2, dark); pc.set(x, y + 1, pink); }
        else { pc.set(x, y, dark); pc.set(x, y + 1, dark); }
        break;
      case 'o':
        if (S >= 48) pc.rect(x - 1, y, 2, 2, dark); else pc.set(x, y, dark);
        break;
      case 'flat':
        if (S >= 48) pc.hline(x - 1, x + 1, y, dark); else pc.set(x, y, dark);
        break;
      case 'frown':
        if (S >= 64) { pc.set(x - 2, y + 1, dark); pc.set(x - 1, y, dark); pc.set(x, y, dark); pc.set(x + 1, y + 1, dark); }
        else if (S >= 48) { pc.set(x - 1, y + 1, dark); pc.set(x, y, dark); pc.set(x + 1, y + 1, dark); }
        else pc.set(x, y, dark);
        break;
      default:
    }
  }

  if (pose.tear) {
    const [cx, cy] = toTarget(47.5, 41);
    const x = Math.round(cx), y = Math.round(cy);
    pc.set(x, y, rgba(P.o7));
    pc.set(x, y + 1, rgba(P.o6));
    if (S >= 48) pc.set(x, y + 2, rgba(P.o7));
  }
}

/** Builds every frame of the whale-base atlas at size S. */
export function buildWhaleFrames(S: number): FrameSpec[] {
  const out: FrameSpec[] = [];
  const pivot: [number, number] = [S / 2, Math.round((58 * S) / 64)];
  for (const anim of WHALE_ANIM_NAMES) {
    const def = WHALE_ANIMS[anim];
    for (const dir of def.dirs) {
      def.poses.forEach((delta, i) => {
        const pose: Pose = { ...BASE, ...delta };
        const { pc, anchors } = drawWhaleFrame(S, dir, pose);
        out.push({ name: whaleFrame(anim, dir, i), pc, pivot, data: { anchors } });
      });
    }
  }
  return out;
}
