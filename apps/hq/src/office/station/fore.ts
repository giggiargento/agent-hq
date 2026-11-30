// Layer 7 — foreground architecture: the lobed floor curb with its light rim, the curved railing, and the
// lower level seen below it (rock-and-stone wall, a big riveted porthole and open bays full of fish).

import { Layer, Mask, H, dither, yAt, rng, spline, flat, mix, type Pt } from './raster';
import { M, C } from './materials';
import { W, HGT, FLOOR_EDGE, RAIL_H } from './geom';
import { school } from './ocean';

export const PORTHOLE = { cx: 474, cy: 594, rx: 40, ry: 46 };

function waterBay(L: Layer, m: Mask, seed: number, bright = false): void {
  const [x0, y0, , y1] = m.bounds();
  L.fill(m, (x, y) => {
    const t = (y - y0) / Math.max(1, y1 - y0);
    const ramp = bright ? [M.cyan[3], M.cyan[2], H('#1A8FD8'), H('#0A55D8')] : [H('#0A3FA8'), H('#0B2C9A'), M.deep[3], M.deep[2]];
    const i = Math.min(3, Math.floor(t * 4 + (dither(x, y, (t * 4) % 1) ? 1 : 0) * 0));
    return ramp[i];
  });
  // light shafts
  for (let y = y0; y <= y1; y++) for (let x = x0; x < x0 + 200; x++) if (m.at(x, y) && ((x + y * 0.5) % 26) < 4) L.addLight(x, y, H('#BFE8FF'), bright ? 0.12 : 0.07);
  void seed;
}

export function paintFore(): Layer {
  const L = new Layer(W, HGT);
  const FE = FLOOR_EDGE;
  // ---- lower level wall (everything below the curb) ----
  const lower = new Mask(W, HGT).fn(0, 400, W - 1, HGT - 1, (x, y) => y >= yAt(FE, x) + 7);
  L.fill(lower, (x, y) => {
    // big curved stone courses following the edge, darker with depth
    const d = y - yAt(FE, x) - 7;
    const course = Math.floor(d / 12);
    const fy = d - course * 12;
    const bx = Math.floor((x + course * 11) / 30);
    const fx = (x + course * 11) - bx * 30;
    if (fy < 1 || fx < 1) return M.rock[0];
    let i = 3 - Math.min(2, Math.floor(d / 26));
    if (fy < 2) i = Math.min(4, i + 1);
    if (((bx * 31 + course * 17) % 5) === 0) i = Math.max(1, i - 1);
    return M.rock[i];
  });
  // open bays (water with fish schools) — left and right
  const bayL = new Mask(W, HGT).poly(flat([...spline([[300, 640], [302, 618], [318, 606], [350, 600], [392, 598], [420, 604], [432, 640]], 6)]));
  bayL.and(lower);
  waterBay(L, bayL, 1);
  school(L, 362, 622, 10, 21, [80, 26], H('#9FD8F4'), H('#E3EFFF'), 1, 1.1);
  L.outlineMask(bayL, M.rock[4]);
  const bayR = new Mask(W, HGT).poly(flat([...spline([[520, 586], [526, 556], [548, 542], [600, 534], [640, 530], [640, 590], [600, 594], [560, 594]], 6)]));
  bayR.and(lower);
  waterBay(L, bayR, 2);
  school(L, 578, 562, 9, 23, [70, 22], H('#9FD8F4'), H('#E3EFFF'), 1, 1.1);
  L.outlineMask(bayR, M.rock[4]);
  // small porthole bottom-left
  {
    const m = new Mask(W, HGT).ellipse(288, 650, 26, 22);
    m.and(lower);
    L.fill(m, M.frame[2]);
    const g = new Mask(W, HGT).ellipse(288, 652, 19, 16); g.and(lower);
    waterBay(L, g, 3, true);
    L.outlineMask(m, C.ink);
  }
  // big porthole: thick riveted ring, bright water with coral and fish inside
  {
    const { cx, cy, rx, ry } = PORTHOLE;
    const ring = new Mask(W, HGT).ellipse(cx, cy, rx, ry);
    const glass = new Mask(W, HGT).ellipse(cx + 1, cy + 1, rx - 8, ry - 8);
    ring.sub(glass);
    L.bevel(ring, [C.ink, M.frame[1], M.frame[2], M.frame[3], M.frame[4], M.frame[5]], { rim: 2, shadow: 3, base: () => 3 });
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * (rx - 4)), y = Math.round(cy + Math.sin(a) * (ry - 4));
      L.set(x, y, M.frame[5]); L.set(x + 1, y + 1, C.ink);
    }
    waterBay(L, glass, 4, true);
    // inner scene: sandy floor, pink + yellow coral, fish
    const sand = new Mask(W, HGT).ellipse(cx, cy + ry - 4, rx, 14).and(glass);
    L.fill(sand, (x, y) => (dither(x, y, 0.3) ? H('#2EB8A8') : H('#167F7E')));
    const r = rng(5);
    for (let i = 0; i < 4; i++) {
      const bx = cx - 18 + i * 12, by = cy + 30;
      const cm = new Mask(W, HGT);
      for (let k = 0; k < 3; k++) cm.stroke([[bx, by], [bx + (k - 1) * 4 + (r() - 0.5) * 3, by - 7 - r() * 6]], 1.3, 1);
      cm.and(glass);
      L.fill(cm, i % 2 ? H('#FF8FC8') : H('#FFD27A'));
    }
    for (const [fx, fy] of [[cx - 10, cy - 14], [cx + 8, cy - 4], [cx - 2, cy + 6]] as const) { L.set(fx, fy, H('#FFD23F')); L.set(fx + 1, fy, H('#FFD23F')); L.set(fx + 2, fy, H('#FFE27A')); L.set(fx - 1, fy - 1, H('#FFD23F')); L.set(fx - 1, fy + 1, H('#FFD23F')); }
    // glass glint
    for (let k = 0; k < 10; k++) { L.blend(cx - 22 + k, cy - 22 - Math.round(k * 0.6), H('#FFFFFF'), 0.5); L.blend(cx - 22 + k, cy - 21 - Math.round(k * 0.6), H('#FFFFFF'), 0.3); }
  }
  // ---- curb: lit rim on top + dark face ----
  for (let x = 0; x < W; x++) {
    const y = Math.round(yAt(FE, x));
    L.set(x, y - 1, M.rail[4]);
    L.set(x, y, M.rail[3]);
    L.set(x, y + 1, M.rail[2]);
    for (let k = 2; k < 7; k++) L.set(x, y + k, k < 4 ? M.rail[1] : M.rock[1]);
    L.set(x, y + 7, C.ink);
  }
  // lower-level lanterns hanging under the curb
  for (const [lx, ly] of [[434, 576], [522, 554], [258, 622]] as const) {
    const y0 = Math.round(yAt(FE, lx)) + 7;
    for (let y = y0; y < ly; y++) L.set(lx, y, M.rock[0]);
    L.rect(lx - 2, ly, 5, 7, H('#FFE27A')); L.rect(lx - 1, ly + 1, 2, 4, H('#FFFFFF')); L.rect(lx - 3, ly - 1, 7, 1, M.metal[1]); L.rect(lx - 3, ly + 7, 7, 1, M.metal[1]);
  }
  // ---- railing: posts, mid rail and a thick rounded hand-rail following the lobed edge ----
  const rail: Pt[] = FE.map(([x, y]) => [x, y - RAIL_H]);
  const mid: Pt[] = FE.map(([x, y]) => [x, y - RAIL_H * 0.45]);
  for (let x = 160; x < 600; x += 34) {
    const yb = yAt(FE, x), yt = yb - RAIL_H;
    for (let y = Math.round(yt); y < yb; y++) { L.set(x, y, M.rail[3]); L.set(x + 1, y, M.rail[2]); L.set(x + 2, y, M.rail[1]); L.set(x - 1, y, C.ink); L.set(x + 3, y, C.ink); }
    L.rect(x - 1, Math.round(yb) - 2, 5, 2, M.rail[1]);
  }
  const mm = new Mask(W, HGT).stroke(mid.filter((p) => p[0] > 150 && p[0] < 600), 0.9);
  L.fill(mm, M.rail[2]); L.outlineMask(mm, C.ink);
  const hm = new Mask(W, HGT).stroke(rail.filter((p) => p[0] > 100 && p[0] < 604), 2.2);
  L.bevel(hm, [C.ink, M.rail[1], M.rail[2], M.rail[3], M.rail[4]], { rim: 1, shadow: 1, base: () => 2 });
  // curled end of the rail at the right (by the shell)
  const end = new Mask(W, HGT).stroke(spline([[598, yAt(rail, 598)], [606, yAt(rail, 598) + 2], [608, yAt(rail, 598) + 10], [604, yAt(rail, 598) + 18]], 6), 2);
  L.bevel(end, [C.ink, M.rail[1], M.rail[2], M.rail[3], M.rail[4]], { rim: 1, shadow: 1, base: () => 2 });
  void mix;
  return L;
}
