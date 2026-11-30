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
