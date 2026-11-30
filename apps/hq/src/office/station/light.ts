// Layer 9 — lighting and ambient: a translucent "shade" layer (ambient occlusion of the room corners and
// ceiling, alpha-blended) and an additive light layer with glows only from visible sources (bulbs,
// lamps, lanterns, screens, neon, boards, porthole) plus their warm pools / reflections on the polished floor.

import { Layer, H, dither } from './raster';
import { W, HGT, FLOOR_EDGE } from './geom';
import { BULBS } from './windows';
import { PORTHOLE } from './fore';
import { yAt } from './raster';
import type { LightSpot } from './scene';
import type { Glow } from './reef';

export function paintShade(): Layer {
  const L = new Layer(W, HGT);
  const ink = H('#00103D');
  for (let y = 0; y < HGT; y++) for (let x = 0; x < W; x++) {
    // vignette (corners), slightly stronger at the top
    const dx = (x - 320) / 320, dy = (y - 330) / 330;
    let a = Math.max(0, Math.hypot(dx * 0.9, dy * 0.95) - 0.86) * 0.8;
    // lower level is darker than the room
    if (y > yAt(FLOOR_EDGE, x) + 8) a = Math.max(a, 0.18);
    if (a <= 0.02) continue;
    a = Math.min(0.55, a);
    const q = Math.round(a * 10) / 10;
    if (q > 0 && (q >= 0.2 || dither(x, y, q * 4))) L.blend(x, y, ink, Math.max(0.1, q));
  }
  return L;
}

/** night = lamps on (stronger), screens / boards / window light off. */
export function paintLight(spots: LightSpot[], glows: Glow[], night = false): Layer {
  const L = new Layer(W, HGT);
  const warm = H('#FFB347'), yellow = H('#FFE27A'), cyan = H('#5FC8FF'), blue = H('#2A8BF0');
  // bulbs: bright halo + a warm pool far below on whatever surface
  for (const [bx, by] of BULBS) { L.light(bx, by + 7, 18, 18, yellow, 0.75); L.light(bx, by + 7, 38, 34, warm, 0.28); }
  // window light falling into the room (cool) and the boards / neon whale
  if (!night) {
    L.light(250, 240, 150, 50, cyan, 0.18, 6);
    L.light(446, 140, 62, 72, blue, 0.32);
    L.light(554, 170, 64, 72, blue, 0.32);
  }
  L.light(508, 82, 40, 26, cyan, night ? 0.4 : 0.6);
  L.light(68, 130, 70, 40, H('#89B3F8'), 0.3);
  L.light(100, 190, 30, 50, warm, 0.22);
  // porthole + bays
  L.light(PORTHOLE.cx, PORTHOLE.cy, 70, 60, cyan, 0.35);
  for (const [lx, ly] of [[434, 580], [522, 558], [258, 626]] as const) L.light(lx, ly, 16, 16, yellow, 0.6);
  for (const s of spots) {
    if (night && s.color === H('#5FC8FF')) continue; // monitors off at night
    const warmish = s.color === H('#FFB347');
    const kk = night && warmish ? 1.35 : 1;
    L.light(s.x, s.y, s.r * (warmish ? 1.3 : 1) * (night ? 1.15 : 1), s.r * (warmish ? 1.2 : 0.9) * (night ? 1.15 : 1), s.color, s.k * (warmish ? 1.1 : 0.8) * kk);
    if (warmish && s.k > 0.4) L.light(s.x, s.y + s.r * 1.3, s.r * 2.2, s.r * 0.8, warm, 0.24); // pool on the desk / floor
  }
  for (const g of glows) L.light(g.x, g.y, g.r, g.r, g.color, g.k * 0.7);
  return L;
}
