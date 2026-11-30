// Layer 1 — ocean background seen through the windows: banded water, god rays, distant ruins and reef
// silhouettes with atmospheric perspective, a big whale silhouette and fish schools.

import { Layer, Mask, H, dither, mix, rng, spline, flat, type Pt } from './raster';
import { M } from './materials';
import { coralBranch, ball } from './kit';
import { W, HGT } from './geom';

/** Small fish sprite (pointing left when dir = -1). */
export function fish(L: Layer, x: number, y: number, body: number, belly: number, dir: 1 | -1, size = 1): void {
  const s = size;
  const len = Math.round(5 * s), hh = Math.max(1, Math.round(1.5 * s));
  for (let i = 0; i < len; i++) {
    const t = i / (len - 1);
    const h = Math.max(1, Math.round(hh * Math.sin(Math.PI * (0.15 + t * 0.85))));
    const X = x + dir * (i - Math.floor(len / 2));
    for (let j = -h + 1; j < h; j++) L.set(X, y + j, j > 0 ? belly : body);
  }
  const tx = x + dir * (Math.ceil(len / 2) + 0);
  L.set(tx, y - 1, body); L.set(tx, y + 1, body); L.set(tx + dir, y - 1, body); L.set(tx + dir, y + 1, body);
}

export function school(L: Layer, x: number, y: number, n: number, seed: number, spread: [number, number], body: number, belly: number, dir: 1 | -1 = -1, size = 1): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) fish(L, Math.round(x + (r() - 0.5) * spread[0]), Math.round(y + (r() - 0.5) * spread[1]), body, belly, dir, size * (0.8 + r() * 0.4));
}

function column(L: Layer, x: number, y0: number, y1: number, w: number, c: number, hi: number): void {
  const dk = mix(c, H('#1E56B4'), 0.45);
  L.rect(x - 2, y0, w + 4, 3, hi); L.rect(x - 2, y0 + 2, w + 4, 1, dk); // capital
  for (let y = y0 + 3; y < y1 - 2; y++) for (let i = 0; i < w; i++) L.set(x + i, y, i < 2 ? hi : i >= w - 2 ? dk : (i % 3 === 0 ? dk : c));
  L.rect(x - 2, y1 - 3, w + 4, 3, c); L.rect(x - 2, y1 - 3, w + 4, 1, hi);
  if (((x * 7) % 3) === 0) L.rect(x, y0 - 6, w, 3, c); // broken top
}

export function paintOcean(): Layer {
  const L = new Layer(W, HGT);
  const sea = M.sea;
  // banded vertical gradient (bright near the surface, deeper toward the seabed)
  const stops: [number, number][] = [[0, H('#5CD0F4')], [36, H('#3CBEEE')], [80, H('#2AAEE6')], [128, H('#229EDE')], [170, H('#1C8AD2')], [214, H('#1A74C2')], [300, sea[2]], [460, M.deep[1]]];
  for (let y = 0; y < HGT; y++) {
    let k = 0;
    while (k < stops.length - 1 && y >= stops[k + 1][0]) k++;
    const [ya, ca] = stops[k];
    const [yb, cb] = stops[Math.min(stops.length - 1, k + 1)];
    for (let x = 0; x < W; x++) {
      const t = yb === ya ? 0 : (y - ya) / (yb - ya);
      // dithered transition in the last 35% of each band; slight tilt so bands follow the light
      const tt = t + (x - 320) * 0.00035;
      L.px[y * W + x] = tt > 0.65 && dither(x, y, (tt - 0.65) / 0.35) ? cb : ca;
    }
  }
  // god rays from the surface (top-right to bottom-left, soft)
  const rays: [number, number, number][] = [[170, 14, 0.10], [232, 10, 0.08], [300, 18, 0.09], [410, 12, 0.08], [470, 8, 0.06]];
  for (const [x0, w, a] of rays) {
    for (let y = 0; y < 230; y++) {
      const cx = x0 - y * 0.42;
      for (let x = Math.floor(cx - w); x <= cx + w; x++) {
        const d = Math.abs(x - cx) / w;
        const f = (1 - d) * (1 - y / 230) * a;
        if (f > 0.01 && dither(x, y, f * 8)) L.addLight(x, y, H('#BFE8FF'), 0.16);
      }
    }
  }
  // far ruins (fog colored, low contrast)
  const fog = H('#62C8F0'), fogHi = H('#9CE2FA');
  column(L, 178, 100, 172, 7, fog, fogHi);
  column(L, 192, 110, 170, 5, fog, fogHi);
  L.rect(174, 96, 26, 4, fog);
  column(L, 300, 112, 182, 8, fog, fogHi);
  column(L, 316, 104, 186, 9, fog, fogHi);
  L.rect(296, 100, 32, 4, fog);
  for (let x = 236; x < 262; x++) for (let y = 128; y < 178; y++) { // broken arch
    const a = (x - 249) / 13, b = (y - 140) / 12;
    if ((a * a + b * b > 0.45 || y > 140) && (a * a + (y < 140 ? b * b : 0) <= 1) && !(Math.abs(x - 249) < 7 && y > 140)) L.set(x, y, fog);
  }
  // distant ridge silhouettes (two depths)
  const ridge = (pts: Pt[], c: number) => { const m = new Mask(W, HGT).poly(flat([...spline(pts, 8), [pts[pts.length - 1][0], 260], [pts[0][0], 260]])); L.fill(m, c); };
  ridge([[110, 168], [140, 150], [170, 160], [210, 146], [250, 160], [290, 150], [330, 164], [370, 150]], H('#44ACE6'));
  ridge([[110, 186], [130, 176], [160, 184], [196, 170], [228, 182], [262, 174], [300, 186], [340, 172], [372, 182]], H('#3494D8'));
  // nearer reef behind the glass: teal rocks + coral silhouettes
  const r = rng(11);
  for (let i = 0; i < 26; i++) {
    const x = 120 + r() * 250, y = 186 + r() * 26;
    const rr = 5 + r() * 10;
    const m = new Mask(W, HGT).ellipse(x, y, rr * 1.4, rr);
    L.bevel(m, [H('#145A9E'), H('#1E74B8'), H('#2A8CCA'), H('#3EA8DC'), H('#66C8EA')], { outline: null, rim: 2, shadow: 2 });
  }
  const tuft = (x: number, y: number, h: number, ramp: number[]) => {
    const m = new Mask(W, HGT);
    const rr = rng(x * 7 + y);
    for (let k = 0; k < 4; k++) {
      const a = -Math.PI / 2 + (rr() - 0.5) * 1.5;
      const pts: Pt[] = [[x, y]];
      for (let s = 1; s <= 4; s++) pts.push([x + Math.cos(a) * h * s / 4 + (rr() - 0.5) * 2, y + Math.sin(a) * h * s / 4]);
      m.stroke(pts, 1.6, 1.2);
      const e = pts[pts.length - 1]; m.ellipse(e[0], e[1], 2, 2);
    }
    L.bevel(m, ramp, { rim: 1, shadow: 1, outline: ramp[0] });
  };
  tuft(150, 200, 12, M.violet.slice(1, 5)); tuft(176, 196, 9, M.pink.slice(1, 5)); tuft(266, 198, 10, M.violet.slice(1, 5));
  tuft(284, 204, 13, M.pink.slice(1, 5)); tuft(214, 202, 8, M.teal); tuft(344, 196, 11, M.violet.slice(1, 5));
  tuft(132, 186, 9, M.pink.slice(1, 5)); tuft(330, 205, 8, M.teal);
  // reef behind the glass: bubbly heads + staghorn in coral colors (slightly hazed)
  {
    const rr = rng(77);
    for (let i = 0; i < 14; i++) {
      const x = 128 + i * 17 + rr() * 8, y = 204 + rr() * 8;
      const ramp = [M.pink, M.violet, M.lavender, M.teal][i % 4];
      if (i % 3 === 0) coralBranch(L, x, y, 14 + rr() * 10, ramp, 300 + i);
      else for (let k = 0; k < 4; k++) ball(L, x + (rr() - 0.5) * 10, y - 3 - rr() * 6, 2.5 + rr() * 2, 2.5 + rr() * 2, ramp.length > 4 ? ramp.slice(0, 5) : ramp, ramp[0], false);
    }
    for (let y = 190; y < 216; y++) for (let x = 120; x < 372; x++) if (L.alpha(x, y) && dither(x, y, 0.25)) L.blend(x, y, H('#2AAEE6'), 0.25);
  }
  // kelp silhouettes swaying up from the reef
  for (const [x, h] of [[140, 60], [158, 44], [355, 70], [228, 36]] as const) {
    const m = new Mask(W, HGT);
    const pts: Pt[] = [];
    for (let y = 0; y <= h; y += 4) pts.push([x + Math.sin(y / 9) * 3, 205 - y]);
    m.stroke(pts, 1.4, 1);
    for (let y = 8; y < h; y += 7) m.ellipse(x + Math.sin(y / 9) * 3 + (y % 14 ? 3 : -3), 205 - y, 2.5, 1.2);
    L.fill(m, H('#2A8C9A'));
  }
  // big whale silhouette swimming left (upper window)
  {
    const m = new Mask(W, HGT);
    const T = (pts: number[][]) => pts.map(([x, y]) => [200 + (x - 190) * 0.72, 46 + (y - 46) * 0.72] as Pt);
    const body = spline(T([[190, 64], [204, 52], [232, 48], [262, 52], [282, 60], [300, 62], [312, 54], [318, 46]]), 8);
    const belly = spline(T([[318, 50], [316, 62], [306, 70], [286, 72], [258, 78], [226, 80], [202, 76], [190, 64]]), 8);
    m.poly(flat([...body, ...belly]));
    m.poly(flat(T([[312, 56], [326, 40], [330, 44], [322, 58], [334, 62], [330, 66], [312, 64]])));
    m.poly(flat(T([[236, 74], [226, 88], [240, 84], [248, 76]])));
    L.fill(m, (x, y) => (y > 62 - (x - 200) * 0.02 ? H('#2E8ED6') : H('#2478C6')));
    L.outlineMask(m, H('#2070BC'));
    L.set(212, 57, sea[7]);
  }
  // fish: a yellow fish, cyan schools (window + second arch)
  fish(L, 236, 140, H('#FFD23F'), H('#FFF0A0'), -1, 1.6);
  fish(L, 336, 126, H('#FFD23F'), H('#FFF0A0'), 1, 1.1);
  school(L, 250, 106, 9, 3, [50, 14], H('#BFF2FF'), H('#FFFFFF'), -1, 0.8);
  school(L, 420, 24, 12, 5, [80, 26], H('#9FD8F4'), H('#E3EFFF'), -1, 1.1);
  school(L, 160, 124, 5, 8, [20, 10], H('#9FD8F4'), H('#E3EFFF'), 1, 0.7);
  // particles / marine snow
  const p = rng(99);
  for (let i = 0; i < 160; i++) { const x = Math.floor(p() * W), y = Math.floor(p() * 260); L.addLight(x, y, H('#E3EFFF'), 0.18 + p() * 0.2); }
  return L;
}
