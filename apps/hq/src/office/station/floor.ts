// Layer 4 — floor surface: glossy blue slate in 64x32 iso tiles aligned with the nav grid, bounded by the
// curved walls and the lobed front edge (no rectangular platform silhouette).

import { Layer, Mask, H, dither, yAt, mix } from './raster';
import { M } from './materials';
import { W, HGT, LWALL_BASE, RWALL_BASE, FLOOR_EDGE, WIN_LEFT, WIN_RIGHT, sillY, GRID_O } from './geom';

export function floorTop(x: number): number {
  if (x < WIN_LEFT + 6) return yAt(LWALL_BASE, x);
  if (x <= WIN_RIGHT) return sillY(x) + 30;
  return yAt(RWALL_BASE, x);
}

export function floorMask(): Mask {
  return new Mask(W, HGT).fn(0, 150, W - 1, HGT - 1, (x, y) => y > floorTop(x) && y < yAt(FLOOR_EDGE, x));
}

export function paintFloor(): Layer {
  const L = new Layer(W, HGT);
  const s = M.slate;
  const m = floorMask();
  L.fill(m, (x, y) => {
    const a = (x + 0.5 - GRID_O[0]) / 32, b = (y + 0.5 - GRID_O[1]) / 16;
    const gu = (a + b) / 2, gv = (b - a) / 2;
    const cu = Math.floor(gu), cv = Math.floor(gv);
    const fu = gu - cu, fv = gv - cv;
    const h = ((cu * 92837111) ^ (cv * 689287499)) >>> 0;
    let i = 2 + (h % 3 === 0 ? 1 : 0) - (h % 7 === 0 ? 1 : 0);
    // seams (1px), lit top-left edges of each slab, darker bottom-right edges
    const eu = fu * 64, ev = fv * 64; // in px along the edges (approx)
    if (eu < 1.2 || ev < 1.2) return s[0];
    if (eu < 2.6 || ev < 2.6) i = Math.min(5, i + 2);
    else if (eu > 61 || ev > 61) i = Math.max(1, i - 1);
    // subtle stone speckle
    if (((x * 7 + y * 13) ^ h) % 23 === 0) i = Math.max(1, i - 1);
    // darker toward the far walls (depth), lighter in the middle
    const back = y - floorTop(x);
    if (back < 14 && dither(x, y, 1 - back / 14)) i = Math.max(0, i - 1);
    return s[i];
  });
  // glossy sheen: soft cool reflection band of the windows on the polished floor
  for (let y = 0; y < HGT; y++) for (let x = 0; x < W; x++) {
    if (!m.at(x, y)) continue;
    const t = y - floorTop(x);
    if (x > WIN_LEFT && x < WIN_RIGHT && t < 70) {
      const k = (1 - t / 70) * 0.22;
      if (((x + Math.floor(y / 2)) % 9) < 6) L.blend(x, y, mix(M.cyan[3], H('#89B3F8'), 0.5), k);
    }
  }
  return L;
}
