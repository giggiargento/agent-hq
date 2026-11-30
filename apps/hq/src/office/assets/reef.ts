// Exterior reef / seabed around the office (midground layer, in world coordinates). The office's front wall
// rests on rock foundations that meet an uneven seabed; organic reef groups (unique seeds, varied scale and
// density) grow on the rocks and the ground. Water above the seabed is a calm Whalemate-blue banded
// gradient with distant ridge silhouettes and soft light shafts (each glow has a visible source: the surface).
// Every reef group is rasterized in its own small canvas and blitted (fast, no full-size masks).

import { P } from '../palette';
import { PixelCanvas, rgba, rng } from './pixel';
import { reefGroup, kelp, RAMPS, rock } from './corals';

const c = (k: keyof typeof P) => rgba(P[k]);

export interface SeabedBuild { pc: PixelCanvas; ox: number; oy: number }

/** Draws a reef group centred at (x, y) of `pc` through a small local canvas. */
export function stampReef(pc: PixelCanvas, x: number, y: number, scale: number, seed: number): void {
  const W = Math.ceil(120 * scale), H = Math.ceil(110 * scale);
  const local = new PixelCanvas(W, H);
  reefGroup(local, W / 2, H - 4, scale, seed);
  pc.blit(local, Math.round(x - W / 2), Math.round(y - (H - 4)));
}

/**
 * Seabed canvas for a room of cols x rows tiles with a front wall `slab` px high.
 * Returns the canvas and the canvas pixel of world (0, 0).
 */
export function buildSeabed(cols: number, rows: number, slab: number): SeabedBuild {
  const ix = (u: number, v: number) => (u - v) * 32, iy = (u: number, v: number) => (u + v) * 16;
  const Lx = ix(0, rows), Ly = iy(0, rows), Fx = ix(cols, rows), Fy = iy(cols, rows), Rx = ix(cols, 0), Ry = iy(cols, 0);
  const x0 = Lx - 160, x1 = Rx + 160, y0 = Math.min(Ly, Ry) - 20, y1 = Fy + slab + 320;
  const W = Math.ceil(x1 - x0), H = Math.ceil(y1 - y0);
  const pc = new PixelCanvas(W, H);
  const ox = -x0, oy = -y0;
  // bottom of the front wall at world x (flat beyond the room's sides)
  const slabBottom = (x: number) => {
    if (x <= Lx) return Ly + slab;
    if (x <= Fx) return Ly + ((x - Lx) / (Fx - Lx)) * (Fy - Ly) + slab;
    if (x <= Rx) return Fy + ((x - Fx) / (Rx - Fx)) * (Ry - Fy) + slab;
    return Ry + slab;
  };
  const r = rng(77);
  // water: few clean bands getting deeper downward
  const bands = [c('o3'), c('o2'), c('o1'), c('o0')];
  for (let y = 0; y < H; y++) {
    const t = y / H;
    pc.hline(0, W - 1, y, bands[t < 0.22 ? 0 : t < 0.48 ? 1 : t < 0.75 ? 2 : 3]);
  }
  // distant ridges (background silhouettes), one band darker
  for (let k = 0; k < 2; k++) {
    const base = H * (0.62 + k * 0.14), col = k ? c('o0') : c('o1');
    for (let x = 0; x < W; x++) {
      const h = base - 26 * (1 - k * 0.4) * (0.5 + 0.5 * Math.sin(x * 0.011 + k * 2)) - 8 * Math.sin(x * 0.037 + k);
      pc.vline(x, Math.floor(h), H - 1, col);
    }
  }
  // soft light shafts from the surface (alpha stripes, sourced from the top)
  for (let i = 0; i < 5; i++) {
    const sx = r() * W, wdt = 18 + r() * 22;
    for (let y = 0; y < H * 0.7; y++) {
      const a = Math.round(40 * (1 - y / (H * 0.7)));
      for (let x = 0; x < wdt; x++) pc.set(Math.round(sx + x + y * 0.35), y, rgba(P.o6, a));
    }
  }
  // seabed ground: uneven line below the foundations, rock texture below
  const ground = (wx: number) => slabBottom(wx) + 70 + Math.sin(wx * 0.02) * 10 + Math.sin(wx * 0.067) * 4;
  for (let x = 0; x < W; x++) {
    const gy = Math.floor(ground(x + x0) - y0);
    for (let y = gy; y < H; y++) {
      const d = y - gy;
      pc.set(x, y, d < 2 ? c('n2') : d < 6 ? c('n1') : (x * 7 + y * 13) % 23 === 0 ? c('n1') : c('o0'));
    }
  }
  // foundations: rock pillars under the front wall down to the seabed (the office rests on them)
  // one continuous rocky mass between the front wall and the seabed (organic boulders, lit top-left)
  for (let x = 0; x < W; x++) {
    const wx = x + x0, top = Math.floor(slabBottom(wx) - y0), bot = Math.floor(ground(wx) - y0);
    for (let y = top; y < bot; y++) {
      const v = Math.sin(wx * 0.07 + Math.sin(y * 0.09) * 2) + Math.sin(y * 0.13 - wx * 0.031) * 0.8;
      const edge = Math.abs(v - 0.55) < 0.09;
      pc.set(x, y, edge ? c('o0') : v > 0.9 ? c('o3') : v > 0.1 ? c('o2') : c('o1'));
    }
  }
  for (let wx = x0 + 10; wx < x1 - 10; wx += 34 + r() * 26) {
    const bot = ground(wx) - y0;
    const local = new PixelCanvas(110, 60);
    rock(local, 55, 56, 50 + r() * 40, 10 + r() * 10, Math.round(wx));
    pc.blit(local, Math.round(wx - x0 - 55), Math.round(bot - 56 + 4));
  }
  // reef groups: midground row on the foundations, foreground row on the seabed (bigger, varied density)
  let seed = 500;
  for (let wx = x0 + 30; wx < x1 - 10; wx += 38 + r() * 44) {
    stampReef(pc, wx - x0, slabBottom(wx) - y0 + 10 + r() * 8, 0.8 + r() * 0.5, seed++ * 31);
  }
  for (let wx = x0 + 10; wx < x1; wx += 50 + r() * 60) {
    if (r() < 0.2) { kelp(pc, wx - x0, ground(wx) - y0 + 2, 50 + r() * 40, RAMPS.green, seed++ * 17, 0, true); continue; }
    stampReef(pc, wx - x0, ground(wx) - y0 + 4, 1.1 + r() * 0.8, seed++ * 37);
  }
  // drifting particles
  for (let i = 0; i < 140; i++) pc.set(Math.floor(r() * W), Math.floor(r() * H * 0.8), rgba(P.o6, 90));
  return { pc, ox, oy };
}

/** A unique, dense foreground framing reef texture (screen edges). */
export function buildFrameReef(seed: number, scale = 1.6): PixelCanvas {
  const W = Math.ceil(170 * scale), H = Math.ceil(150 * scale);
  const pc = new PixelCanvas(W, H);
  const r = rng(seed);
  kelp(pc, W * 0.2, H - 6, H * 0.75, RAMPS.green, seed + 1, 0, true);
  kelp(pc, W * 0.8, H - 6, H * 0.6, RAMPS.teal, seed + 2, 1, true);
  stampReef(pc, W * 0.32, H - 6, scale * (0.9 + r() * 0.3), seed + 3);
  stampReef(pc, W * 0.7, H - 4, scale * (0.8 + r() * 0.3), seed + 4);
  stampReef(pc, W * 0.5, H - 2, scale * (0.7 + r() * 0.3), seed + 5);
  return pc;
}
