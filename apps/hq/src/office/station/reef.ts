// Layer 8 — foreground reef: hand-placed, one-off clusters that frame every edge (coral grown over the
// top-left overhang, a kelp column on the left, big masses in the bottom corners, growth on the right
// pillar and the top-right). Species: bubbly lobe bushes, staghorn with round tips, kelp with glowing
// tips, glowing anemone orbs, a scallop shell. No sprite is repeated: each call has its own seed/shape.

import { Layer, Mask, H, rng, type Pt } from './raster';
import { M, C } from './materials';
import { W, HGT } from './geom';
import { ball, coralBranch } from './kit';

export interface Glow { x: number; y: number; r: number; color: number; k: number }

/** Bubbly lobed bush: many shaded spheres, back to front (lavender / violet / pink heads). */
export function lobeBush(L: Layer, x: number, y: number, rx: number, ry: number, ramp: number[], seed: number, bubble = 4.5): void {
  const r = rng(seed);
  const pts: [number, number, number][] = [];
  const n = Math.round((rx * ry) / (bubble * bubble) * 1.3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI, d = Math.sqrt(r());
    const px = x + Math.cos(a) * rx * d * (r() < 0.5 ? -1 : 1);
    const py = y - Math.sin(a) * ry * d;
    pts.push([px, py, bubble * (0.7 + r() * 0.6)]);
  }
  pts.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  for (const [px, py, br] of pts) ball(L, px, py, br, br * 0.92, ramp, ramp[0], br > 3.5);
}

/** Tall kelp frond: wavy stem, alternating leaf blades, glowing lime/yellow tip pods. */
export function kelp(L: Layer, x: number, y: number, h: number, ramp: number[], seed: number, lean = 0, tips = true): Glow[] {
  const r = rng(seed);
  const m = new Mask(W, HGT);
  const pts: Pt[] = [];
  const ph = r() * 6;
  for (let s = 0; s <= h; s += 2) pts.push([x + Math.sin(s / 11 + ph) * 3 + lean * (s / h) * (s / h) * h * 0.25, y - s]);
  m.stroke(pts, 2, 1.2);
  const glows: Glow[] = [];
  for (let s = 6; s < h - 4; s += 6 + Math.floor(r() * 3)) {
    const p = pts[Math.floor(s / 2)];
    const side = (s / 6) % 2 ? 1 : -1;
    const len = 5 + r() * 4;
    m.stroke([[p[0], p[1]], [p[0] + side * len * 0.6, p[1] - 2], [p[0] + side * len, p[1] - 5]], 1.8, 1);
    m.ellipse(p[0] + side * len, p[1] - 5, 1.9, 1.6);
  }
  L.bevel(m, [ramp[0], ...ramp.slice(1, 5)], { rim: 1, shadow: 1 });
  if (tips) {
    const e = pts[pts.length - 1];
    ball(L, e[0], e[1] - 2, 3, 3.2, [H('#5A6A10'), H('#B8D23A'), H('#E8FF6A'), H('#FFF6B0')], H('#3A4A10'), false);
    glows.push({ x: e[0], y: e[1] - 2, r: 12, color: H('#D8FF7A'), k: 0.45 });
    for (let s = 12; s < h - 8; s += 14) { const p = pts[Math.floor(s / 2)]; L.set(p[0] + 4, p[1] - 6, H('#E8FF6A')); }
  }
  return glows;
}

/** Glowing anemone orbs on stalks (warm yellow, bottom-right of the reference). */
function orbs(L: Layer, x: number, y: number, n: number, seed: number, glows: Glow[]): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const ox = x + (i - n / 2) * 9 + (r() - 0.5) * 4, oh = 10 + r() * 14;
    const m = new Mask(W, HGT).stroke([[ox, y], [ox + (r() - 0.5) * 4, y - oh]], 1.2, 1);
    L.fill(m, H('#C46A2A'));
    ball(L, ox, y - oh - 3, 4, 4, [H('#8A4A10'), H('#F2A83A'), H('#FFD27A'), H('#FFF6C8')], H('#6A3010'), true);
    glows.push({ x: ox, y: y - oh - 3, r: 14, color: H('#FFD27A'), k: 0.55 });
  }
}

function rockBase(L: Layer, x: number, y: number, rx: number, ry: number): void {
  const m = new Mask(W, HGT).ellipse(x, y, rx, ry);
  L.bevel(m, [C.ink, M.rock[1], M.rock[2], M.rock[3], M.rock[4]], { rim: 2, shadow: 2, base: () => 2 });
}

function shell(L: Layer, x: number, y: number, r: number): void {
  const m = new Mask(W, HGT);
  for (let yy = -r; yy <= 0; yy++) for (let xx = -r; xx <= r; xx++) if (xx * xx + yy * yy <= r * r) m.put(x + xx, y + yy);
  m.ellipse(x, y + 1, r * 0.35, r * 0.25);
  L.fill(m, (px, py) => {
    const a = Math.atan2(py - y, px - x);
    const rib = Math.floor(((a + Math.PI) / Math.PI) * 9);
    const d = Math.hypot(px - x, py - y) / r;
    if (Math.abs(((a + Math.PI) / Math.PI) * 9 - rib - 0.5) > 0.38) return H('#E8906A');
    return d > 0.85 ? H('#FFD9C0') : rib % 2 ? H('#FFC9A8') : H('#FFB38A');
  });
  L.outlineMask(m, H('#8A3A2A'));
}

export function paintReef(): { layer: Layer; glows: Glow[] } {
  const L = new Layer(W, HGT);
  const glows: Glow[] = [];
  const V = M.violet, P = M.pink, LV = M.lavender, G = M.leaf, T = M.teal;

  // ---- top-left: coral grown over the rocky overhang ----
  lobeBush(L, 30, 40, 40, 40, V, 1, 5.5);
  coralBranch(L, 80, 52, 54, V, 2, 1.25);
  lobeBush(L, 104, 34, 30, 30, LV, 3, 4.6);
  coralBranch(L, 12, 64, 48, P, 4, 1.15);
  lobeBush(L, 132, 22, 26, 20, V, 5, 4.4);
  coralBranch(L, 160, 18, 30, P, 7, 1.1);
  lobeBush(L, 58, 18, 28, 18, P, 8, 4.5);
  glows.push(...kelp(L, 46, 10, 18, G, 6, 0.4));
  // vines hanging from the overhang
  for (const [vx, vy, vh] of [[20, 70, 34], [96, 52, 28], [140, 36, 22]] as const) {
    const m = new Mask(W, HGT);
    for (let s = 0; s < vh; s += 3) { m.ellipse(vx + Math.sin(s / 5) * 2, vy + s, 1.6, 1.2); if (s % 6 === 0) m.ellipse(vx + Math.sin(s / 5) * 2 + 3, vy + s + 1, 2, 1); }
    L.bevel(m, [G[0], G[1], G[2], G[3], G[4]], { rim: 1, shadow: 1 });
  }

  // ---- top-right corner + right pillar ----
  lobeBush(L, 616, 20, 30, 22, P, 11, 5);
  coralBranch(L, 590, 42, 36, V, 12);
  lobeBush(L, 634, 60, 14, 16, V, 13, 4);
  glows.push(...kelp(L, 572, 50, 26, G, 14, -0.5));
  coralBranch(L, 630, 232, 40, V, 15, 1.1);
  lobeBush(L, 638, 262, 14, 18, LV, 16, 4);
  coralBranch(L, 628, 190, 24, P, 17);
  // kelp growing in the gap between the boards
  glows.push(...kelp(L, 497, 214, 44, G, 18, 0.1));

  // ---- left column: kelp + violet staghorn + round stump with a candle ----
  glows.push(...kelp(L, 14, 420, 120, G, 21, 0.3));
  glows.push(...kelp(L, 34, 400, 84, G, 22, -0.4));
  coralBranch(L, 18, 392, 50, V, 23, 1.2);
  lobeBush(L, 4, 344, 18, 22, LV, 24, 4);
  {
    // wooden stump table with candle (left edge)
    const m = new Mask(W, HGT).ellipse(20, 410, 24, 8);
    L.fill(m, (x, y) => (y < 408 ? M.wood[4] : M.wood[3]));
    const f = new Mask(W, HGT).rect(-4, 410, 48, 12).sub(m);
    L.fill(f, (x) => (x % 6 === 0 ? M.woodDark[1] : M.woodDark[3]));
    L.outlineMask(new Mask(W, HGT).or(m).or(f), C.ink);
    L.rect(16, 398, 6, 9, H('#FFE9A8')); L.rect(18, 395, 2, 3, H('#FFB347'));
    glows.push({ x: 19, y: 398, r: 20, color: H('#FFB347'), k: 0.6 });
  }

  // ---- bottom-left mass ----
  glows.push(...kelp(L, 8, 560, 110, G, 31, 0.2));
  glows.push(...kelp(L, 30, 590, 96, G, 32, -0.2));
  glows.push(...kelp(L, 58, 640, 80, T, 33, 0.3));
  coralBranch(L, 34, 520, 54, V, 34, 1.3);
  lobeBush(L, 12, 500, 26, 30, LV, 35, 5);
  {
    // glowing log stump lantern
    const m = new Mask(W, HGT).rect(20, 560, 32, 26);
    L.fill(m, (x, y) => (y < 563 ? M.wood[4] : x % 5 === 0 ? M.woodDark[2] : M.wood[2]));
    L.fill(new Mask(W, HGT).rect(24, 566, 24, 14), H('#FFD27A'));
    L.fill(new Mask(W, HGT).rect(30, 568, 12, 10), H('#FFF6C8'));
    L.outlineMask(m, C.ink);
    glows.push({ x: 36, y: 572, r: 34, color: H('#FFB347'), k: 0.8 });
  }
  lobeBush(L, 40, 644, 40, 26, LV, 36, 5.5);
  lobeBush(L, 8, 630, 24, 40, V, 37, 5);
  coralBranch(L, 92, 652, 34, T, 38, 1.2);
  lobeBush(L, 140, 652, 22, 12, V, 39, 4.5);
  glows.push(...kelp(L, 70, 646, 40, G, 40, 0.5));

  // ---- bottom-right mass: pink bubble coral, violet staghorn, glowing orbs, shell ----
  shell(L, 580, 506, 20);
  lobeBush(L, 628, 520, 34, 54, P, 41, 6);
  coralBranch(L, 602, 560, 60, P, 42, 1.2);
  glows.push(...kelp(L, 612, 500, 50, G, 43, -0.4));
  orbs(L, 606, 600, 4, 44, glows);
  coralBranch(L, 548, 648, 64, V, 45, 1.25);
  lobeBush(L, 610, 646, 40, 40, P, 46, 5.5);
  lobeBush(L, 494, 650, 30, 22, LV, 47, 5);
  glows.push(...kelp(L, 416, 648, 46, G, 48, 0.3));
  glows.push(...kelp(L, 426, 650, 32, T, 49, -0.3));
  orbs(L, 584, 642, 3, 50, glows);
  rockBase(L, 640, 640, 30, 14);
  return { layer: L, glows };
}
