// Concept-style corals (docs/art/concept-reference.webp): lush, rounded, organic clumps — never single sticks.
// Species: thick branching coral with knobby bubble tips and pores, bushy lobe clusters (cauliflower /
// flower heads), segmented kelp with leaf blades and glowing tips, and small tube accents. Every piece is
// drawn as a flat mask, then shaded with 3–4 tones (lit top-left, darker interior / bottom-right) and a
// deep selective outline, so overlapping pieces read as soft separate volumes.

import { P } from '../palette';
import { PixelCanvas, rgba, rng } from './pixel';

const c = (k: keyof typeof P) => rgba(P[k]);
/** Opaque mask value. */
const ON = 0xffffffff;

/** [highlight, mid, dark, deep(outline)] */
export type CoralRamp = [number, number, number, number];

export const RAMPS = {
  pink: [rgba('#FFC2DC'), rgba('#F07AC0'), rgba('#C24A9A'), rgba('#6E2163')] as CoralRamp,
  magenta: [rgba('#FF9BD2'), rgba('#D94FB0'), rgba('#9A2F8E'), rgba('#4E1A5E')] as CoralRamp,
  purple: [rgba('#C9B6FA'), rgba('#9A82EC'), rgba('#6A55C8'), rgba('#2E2470')] as CoralRamp,
  violet: [rgba('#D9A6F2'), rgba('#B070E0'), rgba('#7E44B8'), rgba('#3A1F5C')] as CoralRamp,
  periwinkle: [rgba('#B8CEFB'), rgba('#7FA2EE'), rgba('#4D6FCC'), rgba('#1E3A8A')] as CoralRamp,
  green: [rgba('#B8EA7A'), rgba('#5DBB63'), rgba('#2E8A52'), rgba('#0F4A3A')] as CoralRamp,
  teal: [rgba('#8FE5D6'), rgba('#2EB8A8'), rgba('#167F7E'), rgba('#08404A')] as CoralRamp,
  orange: [rgba('#FFE27A'), rgba('#FFB347'), rgba('#F27A2E'), rgba('#7A2E1A')] as CoralRamp,
};

/** Shades a flat mask (any non-zero pixel) with the ramp: 2px lit rim top-left, dark rim bottom-right. */
function shadeMask(mask: PixelCanvas, ramp: CoralRamp, pores = 0, seed = 1): PixelCanvas {
  const out = new PixelCanvas(mask.w, mask.h);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < mask.w && y < mask.h && (mask.px[y * mask.w + x] >>> 24) > 0;
  const r = rng(seed);
  for (let y = 0; y < mask.h; y++) for (let x = 0; x < mask.w; x++) {
    if (!on(x, y)) continue;
    let col = ramp[1];
    if (!on(x + 1, y + 1) || !on(x + 1, y + 2) || !on(x, y + 2)) col = ramp[2];
    if (!on(x - 1, y - 1) || !on(x, y - 2) || !on(x - 1, y)) col = ramp[0];
    else if (pores && col === ramp[1] && r() < pores) col = ramp[2];
    out.px[y * mask.w + x] = col;
  }
  out.outline(ramp[3]);
  return out;
}

/** Thick branching coral with rounded knobby tips (concept pink coral). */
export function branchCoral(pc: PixelCanvas, x: number, y: number, size: number, ramp: CoralRamp, seed: number): void {
  const mask = new PixelCanvas(pc.w, pc.h);
  const r = rng(seed);
  const M = ON;
  const branch = (bx: number, by: number, ang: number, len: number, th: number, depth: number) => {
    let cx = bx, cy = by;
    const steps = Math.ceil(len);
    for (let i = 0; i < steps; i++) {
      cx += Math.cos(ang); cy += Math.sin(ang);
      ang += (r() - 0.5) * 0.18;
      // bumpy, slightly irregular thickness
      mask.ellipse(cx, cy, th + (r() < 0.25 ? 0.6 : 0), th, M);
    }
    if (depth > 0) {
      const n = 2 + (r() < 0.35 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const spread = (i - (n - 1) / 2) * 0.75 + (r() - 0.5) * 0.3;
        branch(cx, cy, Math.max(-Math.PI + 0.35, Math.min(-0.35, ang + spread)), len * (0.7 + r() * 0.2), Math.max(1.1, th * 0.78), depth - 1);
      }
    } else {
      // knobby bubble tip
      mask.ellipse(cx, cy - 0.5, th + 0.9, th + 0.9, M);
    }
  };
  const trunks = 2;
  for (let i = 0; i < trunks; i++) {
    branch(x + (i - 0.5) * 2.5 * size, y, -Math.PI / 2 + (i - 0.5) * 0.5, 8 * size, 1.9 * size, 2);
  }
  pc.blit(shadeMask(mask, ramp, 0.06, seed), 0, 0);
}

/** Bushy cluster of round lobes (cauliflower / flower heads), optionally with glowing centers. */
export function lobeBush(pc: PixelCanvas, x: number, y: number, size: number, ramp: CoralRamp, seed: number, glow = false): void {
  const r = rng(seed);
  const lobes: [number, number, number][] = [];
  const rows = 3;
  for (let row = 0; row < rows; row++) {
    const n = rows - row + 1, ry = y - row * 5.2 * size;
    for (let i = 0; i < n; i++) {
      const lx = x + (i - (n - 1) / 2) * 6.5 * size + (r() - 0.5) * 2 * size;
      lobes.push([lx, ry - r() * 2 * size, (3.6 + r() * 1.6) * size]);
    }
  }
  // draw from the top row down so lower lobes overlap the upper ones
  lobes.sort((a, b) => a[1] - b[1]);
  for (const [lx, ly, lr] of lobes) {
    const mask = new PixelCanvas(pc.w, pc.h);
    mask.ellipse(lx, ly, lr, lr * 0.92, ON);
    // bumpy rim: little bubbles around the lobe
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + r();
      mask.ellipse(lx + Math.cos(a) * lr * 0.85, ly + Math.sin(a) * lr * 0.8, lr * 0.38, lr * 0.38, ON);
    }
    const sh = shadeMask(mask, ramp, 0.05, seed + Math.round(lx * 7));
    pc.blit(sh, 0, 0);
    if (glow) { pc.set(Math.round(lx), Math.round(ly), c('l0')); pc.set(Math.round(lx) + 1, Math.round(ly), c('c2')); }
    else pc.set(Math.round(lx - lr * 0.35), Math.round(ly - lr * 0.4), c('n6'));
  }
}

/** Segmented kelp: a wavy stem of stacked rounded segments with leaf blades and glowing tips. */
export function kelp(pc: PixelCanvas, x: number, y: number, height: number, ramp: CoralRamp, seed: number, frame = 0, tips = true): void {
  const r = rng(seed);
  const mask = new PixelCanvas(pc.w, pc.h);
  const tipPts: [number, number][] = [];
  const stems = 2;
  for (let s = 0; s < stems; s++) {
    const bx = x + (s - 0.5) * 7, h = height * (s ? 0.75 : 1) * (0.85 + r() * 0.15), ph = r() * 6;
    let t = 0;
    while (t < h) {
      const k = t / h;
      const sx = bx + Math.sin(t * 0.09 + ph + (frame * Math.PI) / 2) * 3 * k;
      const segR = 2.6 * (1 - k * 0.35);
      mask.ellipse(sx, y - t, segR, 2.9, ON);
      // leaf blades alternating sides, angled upward
      if (t > 3) {
        const side = Math.floor(t / 4) % 2 ? 1 : -1;
        mask.ellipse(sx + side * 3.6, y - t - 1.5, 1.9, 3, ON);
        if (k > 0.55 && Math.floor(t / 4) % 3 === 0) tipPts.push([sx + side * 3.6, y - t - 4.5]);
      }
      t += 4;
    }
    tipPts.push([bx + Math.sin(h * 0.09 + ph + (frame * Math.PI) / 2) * 3, y - h - 2]);
  }
  pc.blit(shadeMask(mask, ramp, 0, seed), 0, 0);
  if (tips) for (const [tx, ty] of tipPts) { pc.set(Math.round(tx), Math.round(ty), c('l0')); pc.set(Math.round(tx), Math.round(ty) + 1, c('l1')); }
}

/** A few short tube corals with lit rims. */
export function tubes(pc: PixelCanvas, x: number, y: number, n: number, ramp: CoralRamp, seed: number): void {
  const r = rng(seed);
  const mask = new PixelCanvas(pc.w, pc.h);
  for (let i = 0; i < n; i++) {
    const bx = x + (i - (n - 1) / 2) * 4.5, h = 6 + r() * 9;
    mask.rect(Math.round(bx - 1.5), Math.round(y - h), 4, Math.round(h), ON);
    mask.ellipse(bx + 0.5, y - h, 2.6, 1.4, ON);
  }
  pc.blit(shadeMask(mask, ramp, 0, seed), 0, 0);
  // dark openings on top of each tube
  const r2 = rng(seed);
  for (let i = 0; i < n; i++) {
    const bx = x + (i - (n - 1) / 2) * 4.5, h = 6 + r2() * 9;
    pc.hline(Math.round(bx - 0.5), Math.round(bx + 1.5), Math.round(y - h), ramp[3]);
  }
}

/** Dark rounded reef rock base (solid, shaded) that seats a clump on the floor. */
export function reefRock(pc: PixelCanvas, x: number, y: number, rx: number, ry: number): void {
  const mask = new PixelCanvas(pc.w, pc.h);
  mask.ellipse(x, y, rx, ry, ON);
  pc.blit(shadeMask(mask, [c('o4'), c('o3'), c('o2'), c('o0')]), 0, 0);
}

/**
 * A mixed clump: kelp behind, branching coral and lobe bushes in the middle, small lobes / tubes in front.
 * `scale` ~1 = desk/wall cluster, 2 = big framing cluster. Mixes pink, purple and green in every clump.
 */
export function coralClump(pc: PixelCanvas, x: number, y: number, scale: number, seed: number, frame = 0): void {
  const r = rng(seed);
  const s = scale;
  kelp(pc, x - 12 * s, y - 2, 44 * s, r() < 0.5 ? RAMPS.green : RAMPS.teal, seed + 1, frame);
  kelp(pc, x + 14 * s, y - 2, 34 * s, RAMPS.green, seed + 2, frame + 1);
  branchCoral(pc, x - 3 * s, y - 3, 1.15 * s, r() < 0.5 ? RAMPS.pink : RAMPS.magenta, seed + 3);
  lobeBush(pc, x + 8 * s, y, 0.85 * s, r() < 0.5 ? RAMPS.purple : RAMPS.violet, seed + 4, r() < 0.4);
  lobeBush(pc, x - 11 * s, y + 1, 0.6 * s, RAMPS.periwinkle, seed + 5);
  if (s >= 1.3 && r() < 0.6) tubes(pc, x + 2 * s, y + 2, 3, RAMPS.teal, seed + 6);
}

// ---- more reef families (pass 6b): brain coral, sea fan, anemone, irregular rocks, organic reef groups ----

/** Rounded brain coral: a shaded dome with meandering grooves. */
export function brainCoral(pc: PixelCanvas, x: number, y: number, rx: number, ramp: CoralRamp, seed: number): void {
  const mask = new PixelCanvas(pc.w, pc.h);
  const ry = rx * 0.72;
  mask.ellipse(x, y - ry * 0.55, rx, ry, ON);
  const sh = shadeMask(mask, ramp, 0, seed);
  const ph = (seed % 7) * 0.9;
  for (let yy = Math.floor(y - ry * 1.6); yy < y; yy++) for (let xx = Math.floor(x - rx); xx < x + rx; xx++) {
    const i = yy * sh.w + xx;
    if (xx < 0 || yy < 0 || xx >= sh.w || yy >= sh.h || !(sh.px[i] >>> 24) || sh.px[i] === ramp[3]) continue;
    const a = (xx - x) / rx, b = (yy - y) / ry;
    if (Math.abs(Math.sin(a * 5 + Math.sin(b * 6 + ph) * 1.8)) < 0.34) sh.px[i] = ramp[2];
  }
  pc.blit(sh, 0, 0);
}

/** Sea fan: a flat lattice fan on a short stalk (a few lit veins). */
export function seaFan(pc: PixelCanvas, x: number, y: number, size: number, ramp: CoralRamp, seed: number, lean = 0): void {
  const r = rng(seed);
  const mask = new PixelCanvas(pc.w, pc.h);
  const R = 22 * size;
  // veins radiating from the base
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + lean + (i - (n - 1) / 2) * 0.26;
    let cx = x, cy = y;
    const len = R * (0.75 + r() * 0.25);
    for (let t = 0; t < len; t++) { cx += Math.cos(a + Math.sin(t * 0.2 + i) * 0.08); cy += Math.sin(a); mask.ellipse(cx, cy, 0.9, 0.9, ON); }
  }
  // cross-links (lattice) between veins
  for (let k = 0.3; k < 1; k += 0.18) {
    for (let a = -Math.PI / 2 + lean - (n / 2) * 0.26; a < -Math.PI / 2 + lean + (n / 2) * 0.26; a += 0.05) {
      if (r() < 0.75) mask.set(Math.round(x + Math.cos(a) * R * k), Math.round(y + Math.sin(a) * R * k), ON);
    }
  }
  mask.rect(Math.round(x - 1), Math.round(y - 3), 3, 4, ON);
  pc.blit(shadeMask(mask, ramp, 0, seed), 0, 0);
}

/** Anemone: a soft body with many swaying tentacles with glowing tips. */
export function anemone(pc: PixelCanvas, x: number, y: number, size: number, ramp: CoralRamp, seed: number, frame = 0): void {
  const r = rng(seed);
  const mask = new PixelCanvas(pc.w, pc.h);
  mask.ellipse(x, y - 2 * size, 5 * size, 3 * size, ON);
  const tips: [number, number][] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const bx = x + (i - (n - 1) / 2) * 1.1 * size, a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.16;
    let cx = bx, cy = y - 3 * size;
    const len = (7 + r() * 4) * size;
    for (let t = 0; t < len; t++) {
      cx += Math.cos(a) + Math.sin(t * 0.3 + i + frame) * 0.15; cy += Math.sin(a);
      mask.ellipse(cx, cy, 0.9, 0.9, ON);
    }
    tips.push([cx, cy]);
  }
  pc.blit(shadeMask(mask, ramp, 0, seed), 0, 0);
  for (const [tx, ty] of tips) pc.set(Math.round(tx), Math.round(ty), c('c2'));
}

/** Irregular reef rock (lumpy, solid, shaded) — the base corals grow on. */
export function rock(pc: PixelCanvas, x: number, y: number, w: number, h: number, seed: number): void {
  const r = rng(seed);
  const mask = new PixelCanvas(pc.w, pc.h);
  const lumps = 3 + Math.floor(w / 10);
  for (let i = 0; i < lumps; i++) {
    const lx = x + (i / (lumps - 1) - 0.5) * w * 0.8 + (r() - 0.5) * 4;
    const lr = h * (0.45 + r() * 0.6);
    mask.ellipse(lx, y - lr * 0.55, Math.min(w * 0.35, lr * (1.0 + r() * 0.6)), lr, ON);
    if (r() < 0.6) mask.ellipse(lx + (r() - 0.5) * lr, y - lr * 1.2, lr * 0.55, lr * 0.5, ON);
  }
  // flat bottom on the ground
  for (let yy = Math.floor(y); yy < pc.h; yy++) for (let xx = 0; xx < pc.w; xx++) mask.set(xx, yy, 0);
  pc.blit(shadeMask(mask, [c('n2'), c('o3'), c('o2'), c('o0')], 0.07, seed), 0, 0);
}

/**
 * An organic reef group grown on a rock: random selection and placement of families (branching, brain,
 * fan, lobes, anemone, kelp, tubes) with varied heights, sizes, orientation and colours — every seed differs.
 */
export function reefGroup(pc: PixelCanvas, x: number, y: number, scale: number, seed: number, frame = 0): void {
  const r = rng(seed);
  const s = scale;
  const w = (30 + r() * 30) * s, rh = (4 + r() * 3) * s;
  rock(pc, x, y, w * 0.8, rh, seed + 1);
  const top = y - rh * 0.9;
  type Piece = [number, () => void];
  const pieces: Piece[] = [];
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const warm = [RAMPS.pink, RAMPS.magenta, RAMPS.orange] as const;
  const cool = [RAMPS.purple, RAMPS.violet, RAMPS.periwinkle] as const;
  const green = [RAMPS.green, RAMPS.teal] as const;
  const n = 5 + Math.floor(r() * 3 * Math.min(2, s));
  for (let i = 0; i < n; i++) {
    const px = x + (r() - 0.5) * w * 0.85, py = top + r() * 3 * s;
    const fam = i === 0 ? 5 : i === 1 ? 0 : Math.floor(r() * 7); // always some height (kelp) and a branching coral
    const k = s * (0.6 + r() * 0.7);
    switch (fam) {
      case 0: pieces.push([py, () => branchCoral(pc, px, py, 1.05 * k, pick(warm), seed + i * 13)]); break;
      case 1: pieces.push([py + 2, () => brainCoral(pc, px, py + 1, 7 * k, pick(cool), seed + i * 13)]); break;
      case 2: pieces.push([py - 1, () => seaFan(pc, px, py, 0.9 * k, pick([...warm, RAMPS.violet]), seed + i * 13, (r() - 0.5) * 0.6)]); break;
      case 3: pieces.push([py + 1, () => lobeBush(pc, px, py, 0.7 * k, pick(cool), seed + i * 13, r() < 0.4)]); break;
      case 4: pieces.push([py + 2, () => anemone(pc, px, py + 1, 0.9 * k, pick([RAMPS.pink, RAMPS.orange, RAMPS.violet]), seed + i * 13, frame)]); break;
      case 5: pieces.push([py - 3, () => kelp(pc, px, py, (28 + r() * 30) * k, pick(green), seed + i * 13, frame)]); break;
      default: pieces.push([py + 2, () => tubes(pc, px, py + 1, 2 + Math.floor(r() * 2), pick([RAMPS.teal, RAMPS.orange]), seed + i * 13)]);
    }
  }
  // back to front
  pieces.sort((a, b) => a[0] - b[0]);
  for (const [, draw] of pieces) draw();
}
