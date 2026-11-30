// Surround panels for wide / tall windows: the station is square, the app window is not. Eight 640x640
// panels around the station continue the rock shell, coral and the lower-level water, fading into
// darkness away from the station, so the camera never shows an empty void.

import { Layer, Mask, H, rng, dither } from './raster';
import { M, C } from './materials';
import { lobeBush, kelp } from './reef';
import { coralBranch } from './kit';
import { W, HGT } from './geom';

export type PanelPos = [-1 | 0 | 1, -1 | 0 | 1];

function rockFill(L: Layer, seed: number): void {
  const r = M.rock;
  L.fill(new Mask(W, HGT).rect(0, 0, W, HGT), (x, y) => {
    const course = Math.floor((y + Math.sin(x / 70 + seed) * 10) / 22);
    const bx = Math.floor((x + course * 19) / 46);
    const fy = (y + Math.sin(x / 70 + seed) * 10) - course * 22, fx = (x + course * 19) - bx * 46;
    if (fy < 1.2 || fx < 1.2) return r[0];
    const h = ((bx * 73856093) ^ (course * 19349663) ^ seed) >>> 0;
    return r[1 + (h % 3 === 0 ? 1 : 0) + (fy < 3 ? 1 : 0)];
  });
}

/** Darkens with distance from the station edge (d in px from the shared edge). */
function fade(L: Layer, dist: (x: number, y: number) => number): void {
  const ink = H('#00103D');
  for (let y = 0; y < HGT; y++) for (let x = 0; x < W; x++) {
    const d = dist(x, y);
    const a = Math.min(0.9, Math.max(0, (d + 40) / 240));
    const q = Math.round(a * 8) / 8;
    if (q > 0 && (q >= 0.25 || dither(x, y, q * 4))) L.blend(x, y, ink, Math.max(0.12, q));
  }
}

export function paintPanel([px, py]: PanelPos, seed: number): Layer {
  const L = new Layer(W, HGT);
  const r = rng(seed);
  {
    rockFill(L, seed);
    // coral and kelp growing on the shell next to the station edge
    const nearX = px === -1 ? W - 40 : px === 1 ? 40 : -1;
    const nearY = py === -1 ? HGT - 30 : py === 1 ? 50 : -1;
    for (let i = 0; i < 10; i++) {
      const x = nearX >= 0 ? nearX + (r() - 0.5) * 90 : r() * W;
      const y = nearY >= 0 ? nearY + (r() - 0.5) * 60 : 60 + r() * (HGT - 40);
      const k = i % 4;
      if (k === 0) lobeBush(L, x, y, 22 + r() * 22, 20 + r() * 24, [M.violet, M.lavender, M.pink][i % 3], seed + i * 13, 5);
      else if (k === 1) coralBranch(L, x, y, 34 + r() * 30, [M.pink, M.violet][i % 2], seed + i * 17, 1.2);
      else if (k === 2) kelp(L, x, y, 50 + r() * 60, i % 2 ? M.leaf : M.teal, seed + i * 19, r() - 0.5);
      else lobeBush(L, x, y, 16 + r() * 12, 14 + r() * 10, M.lavender, seed + i * 23, 4);
    }
  }
  fade(L, (x, y) => {
    const dx = px === -1 ? W - x : px === 1 ? x : 0;
    const dy = py === -1 ? HGT - y : py === 1 ? y + 90 : 0;
    return Math.max(dx, dy);
  });
  return L;
}
