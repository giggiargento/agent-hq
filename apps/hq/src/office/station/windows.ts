// Layer 3 — the panoramic windows: thick bevelled arch frame, curved mullions and transoms that bend with
// the cylindrical glass wall, rivets, glass sheen; plus the warm bulbs hanging in front of the glass.

import { Layer, Mask, H, dither, yAt } from './raster';
import { M, C } from './materials';
import { W, HGT, ARCH, WIN_LEFT, WIN_RIGHT, FRAME_T, ARCH2, sillY } from './geom';
import { inWindow, OVERHANG } from './back';

/** Hanging bulbs: [x, y (bulb top), cord top y]. Exported for the light layer. */
export const BULBS: [number, number, number][] = [
  [196, 6, 0], [250, 22, 0], [196, 56, 26], [150, 116, 44], [284, 2, 0],
  [454, 8, 0], [534, 20, 0], [588, 6, 0], [612, 146, 92],
];

const mullionV = (y: number, x0: number, bend: number) => x0 + Math.pow(Math.max(0, 1 - y / 214), 2) * bend;

export function paintWindows(): Layer {
  const L = new Layer(W, HGT);
  const fr = M.frame;
  const inner = (x: number, y: number) => {
    if (x < WIN_LEFT + FRAME_T || x > WIN_RIGHT - FRAME_T - 6 || y > sillY(x) - 3) return false;
    const a = (x + 0.5 - ARCH.cx) / (ARCH.rx - FRAME_T), b = (y + 0.5 - ARCH.cy) / (ARCH.ry - FRAME_T);
    return a * a + b * b <= 1 || y > ARCH.cy;
  };
  const frame = new Mask(W, HGT).fn(WIN_LEFT - 2, 0, WIN_RIGHT, 240, (x, y) => inWindow(x, y) && !inner(x, y));
  // mullions & transoms (bars)
  const bars = new Mask(W, HGT);
  for (let y = 0; y < 230; y++) {
    for (const [x0, bend, w] of [[166, 30, 6], [270, 8, 6]] as const) {
      const x = mullionV(y, x0, bend);
      for (let k = 0; k < w; k++) if (inner(Math.round(x + k), y)) bars.put(Math.round(x + k), y);
    }
  }
  for (let x = WIN_LEFT; x < WIN_RIGHT; x++) {
    const t1 = 98 - (x - 120) * 0.035 - Math.sin(((x - 120) / 250) * Math.PI) * 4;
    const t2 = 162 - (x - 120) * 0.05 - Math.sin(((x - 120) / 250) * Math.PI) * 3;
    for (let k = 0; k < 5; k++) {
      if (inner(x, Math.round(t1 + k))) bars.put(x, Math.round(t1 + k));
      if (x > 160 && inner(x, Math.round(t2 + k))) bars.put(x, Math.round(t2 + k));
    }
  }
  // glass sheen (very light diagonal streaks) on the panes only
  for (let y = 0; y < 230; y++) for (let x = WIN_LEFT; x < WIN_RIGHT; x++) {
    if (!inner(x, y) || bars.at(x, y)) continue;
    const d = (x + y * 0.55) % 90;
    if (d < 7) L.blend(x, y, H('#E3EFFF'), d < 2 ? 0.18 : 0.09);
    else if (d > 20 && d < 23) L.blend(x, y, H('#E3EFFF'), 0.07);
    const edge = !inner(x - 3, y) || !inner(x, y - 3) || bars.at(x - 2, y) || bars.at(x, y - 2);
    if (edge) L.blend(x, y, H('#00103D'), 0.28);
  }
  const all = frame.clone().or(bars);
  L.bevel(all, [C.ink, fr[1], fr[2], fr[3], fr[4], fr[5]], { rim: 1, shadow: 2, base: (x, y) => (frame.at(x, y) ? 3 : 2) });
  // inner lip of the frame (glass gasket) + rivets
  L.outlineMask(new Mask(W, HGT).fn(WIN_LEFT, 0, WIN_RIGHT, 240, (x, y) => inner(x, y) && !bars.at(x, y)), fr[1]);
  for (let y = 10; y < 214; y += 12) {
    const a = Math.sqrt(Math.max(0, 1 - Math.pow((y - ARCH.cy) / ARCH.ry, 2)));
    const xl = y > ARCH.cy ? WIN_LEFT : ARCH.cx - ARCH.rx * a;
    if (xl > WIN_LEFT - 3) { L.set(Math.round(xl + 4), y, fr[5]); L.set(Math.round(xl + 5), y + 1, C.ink); }
    L.set(WIN_RIGHT - 8, y, fr[5]); L.set(WIN_RIGHT - 7, y + 1, C.ink);
  }
  // right post: a thick structural column between the window and the curved right wall
  {
    const post = new Mask(W, HGT).fn(WIN_RIGHT - 12, 0, WIN_RIGHT + 4, 232, (x, y) => y < 228 - (x - WIN_RIGHT) * 0.2);
    L.bevel(post, [C.ink, fr[1], fr[2], fr[3], fr[4], fr[5]], { rim: 2, shadow: 3, base: (x) => (x < WIN_RIGHT - 8 ? 4 : 2) });
    for (let y = 20; y < 220; y += 40) { L.rect(WIN_RIGHT - 11, y, 15, 2, fr[1]); L.rect(WIN_RIGHT - 11, y, 15, 1, fr[4]); }
  }
  // second arch frame (under the mezzanine)
  {
    const m = new Mask(W, HGT).fn(WIN_RIGHT - 4, 0, 560, 130, (x, y) => y >= yAt(ARCH2, x) && y < yAt(ARCH2, x) + 8 && x > WIN_RIGHT - 4);
    L.bevel(m, [C.ink, fr[1], fr[2], fr[3], fr[4], fr[5]], { rim: 1, shadow: 2, base: () => 3 });
  }
  // sill trim
  for (let x = WIN_LEFT; x < WIN_RIGHT; x++) { const y = Math.round(sillY(x)); L.set(x, y, fr[5]); L.set(x, y + 1, fr[3]); }

  // hanging bulbs with cords (in front of the glass)
  for (const [bx, by, cy0] of BULBS) {
    const top = cy0 || (bx < 240 ? Math.max(0, yAt(OVERHANG, bx)) : 0);
    for (let y = Math.round(top); y < by; y++) L.set(bx + ((y >> 3) & 1 ? 0 : 0), y, (y & 1) ? H('#1A2050') : H('#2A3270'));
    L.rect(bx - 2, by, 5, 3, M.metal[2]); L.rect(bx - 2, by, 1, 3, M.metal[3]); L.rect(bx + 2, by, 1, 3, M.metal[1]);
    const g = new Mask(W, HGT).ellipse(bx + 0.5, by + 7, 4.2, 4.6);
    L.fill(g, (x, y) => (Math.hypot(x - bx, y - by - 6) < 1.8 ? H('#FFFFFF') : y < by + 6 && x < bx ? H('#FFF6C8') : dither(x, y, 0.5) && y > by + 8 ? H('#FFB347') : H('#FFE27A')));
    L.outlineMask(g, H('#7A4A1A'));
  }
  return L;
}
