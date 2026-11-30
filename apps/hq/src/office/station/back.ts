// Layer 2 — back architecture: rocky coral-grown overhang (top-left), café stone wall with the neon
// sign, COFFEE & CODE board and shelves, the curved stone right wall with the AGENT POD / MISSION LOG
// boards and the neon whale, the mezzanine walkway and the window ledge. Window glass is left
// transparent so the ocean layer shows through.

import { Layer, Mask, H, mix, rng, spline, flat, yAt, dither, type Pt } from './raster';
import { M, C } from './materials';
import { W, HGT, ARCH, WIN_LEFT, WIN_RIGHT, ARCH2, RWALL_TOP, RWALL_BASE, LWALL_BASE, sillY } from './geom';

export const OVERHANG: Pt[] = spline([[0, 84], [24, 72], [52, 62], [84, 54], [112, 50], [138, 40], [166, 24], [196, 10], [226, 0]], 8);

/** Inside the big window opening (glass + frame). */
export function inWindow(x: number, y: number): boolean {
  if (x < WIN_LEFT || x > WIN_RIGHT || y > sillY(x) + 2) return false;
  const a = (x + 0.5 - ARCH.cx) / ARCH.rx, b = (y + 0.5 - ARCH.cy) / ARCH.ry;
  return a * a + b * b <= 1 || y > ARCH.cy;
}
/** Inside the second arched opening (above the mezzanine slab, right of the window). */
export function inArch2(x: number, y: number): boolean {
  return x > WIN_RIGHT && y < yAt(ARCH2, x);
}

/** Stone block wall shading on a mask; rows follow `rowY(x)` (curved walls), blocks alternate. */
function stoneWall(L: Layer, m: Mask, rowY: (x: number) => number, rowH: number, blockW: number, seed: number, lightFn: (x: number, y: number) => number): void {
  const st = M.stone, hi = M.stoneHi;
  L.fill(m, (x, y) => {
    const t = y - rowY(x);
    const row = Math.floor(t / rowH);
    const s = x + (row & 1) * (blockW / 2) + (row * 7) % 5;
    const bi = Math.floor(s / blockW);
    const ty = t - row * rowH, sx = s - bi * blockW;
    const h = ((bi * 73856093) ^ (row * 19349663) ^ seed) >>> 0;
    const lv = lightFn(x, y);
    let i = 1 + (h % 3 === 0 ? 1 : 0) + (lv > 0.5 ? 1 : 0) + (lv > 0.82 ? 1 : 0);
    if (ty < 1 || sx < 1) return st[0]; // mortar
    if (ty < 2 && sx > 1) i = Math.min(4, i + 1); // lit block top
    if (sx < 2 && ty > 1) i = Math.min(4, i + 1);
    if (ty >= rowH - 1 || sx >= blockW - 1) i = Math.max(1, i - 1);
    // a few chipped corners / speckles
    if ((h >> 5) % 11 === 0 && ty > rowH - 4 && sx > blockW - 5 && dither(x, y, 0.5)) i = Math.max(1, i - 1);
    return (i >= 3 ? hi : st)[Math.min(4, i)];
  });
}

/** Neon text panel helper (dark navy board, neon rim, sheared to a wall plane). */
function wallBoard(L: Layer, x0: number, y0: number, w: number, h: number, shear: number, rim: number): Mask {
  const m = new Mask(W, HGT).poly([x0, y0, x0 + w, y0 + w * shear, x0 + w, y0 + w * shear + h, x0, y0 + h]);
  const inner = new Mask(W, HGT).poly([x0 + 3, y0 + 3 + 3 * shear, x0 + w - 3, y0 + (w - 3) * shear + 3, x0 + w - 3, y0 + (w - 3) * shear + h - 3, x0 + 3, y0 + 3 * shear + h - 3]);
  L.fill(m, M.frame[1]);
  L.outlineMask(m, C.ink);
  L.fill(inner, (x, y) => ((y - Math.round((x - x0) * shear)) % 3 === 0 ? H('#081A5E') : H('#06155E')));
  L.innerEdge(inner, rim);
  // top-left rim catch light
  for (let x = x0 + 1; x < x0 + w - 1; x++) L.set(x, Math.round(y0 + 1 + (x - x0) * shear), M.frame[4]);
  return inner;
}

/** AGENT POD board on the right wall (station px). The live office repaints it with real names / state colours. */
export const AGENT_POD_BOX = { x: 398, y: 76, w: 98, h: 132 };
export function paintAgentPodBoard(L: Layer, entries: { name: string; color: string }[]): void {
  const s1 = 0.24;
  wallBoard(L, 400, 80, 92, 102, s1, H('#1F7BE8'));
  const tx = (x: number, y: number, str: string, c: number, o: Parameters<Layer['text']>[4] = {}) => L.text(x, Math.round(80 + (x - 400) * s1) + y, str, c, { shear: s1, ...o });
  tx(410, 10, 'AGENT POD', H('#BFF2FF'), { scale: 1, sy: 2, bold: true, shadow: H('#0921CA') });
  const n = Math.min(8, entries.length);
  const step = n > 7 ? 9 : 10;
  for (let i = 0; i < n; i++) {
    const y = 28 + i * step;
    const dx = 410, dy = Math.round(80 + (dx - 400) * s1) + y;
    const col = H(entries[i].color);
    L.rect(dx, dy, 3, 3, col); L.set(dx, dy, mix(col, H('#FFFFFF'), 0.5));
    tx(417, y - 1, entries[i].name.toUpperCase().slice(0, 16), H('#E3EFFF'));
  }
  if (entries.length > n) tx(417, 28 + n * step - 1, `+${entries.length - n} MORE`, H('#89B3F8'));
}

export function paintBack(): Layer {
  const L = new Layer(W, HGT);
  // base: dark interior everywhere
  L.rect(0, 0, W, HGT, M.stone[1]);

  // ---------- right wall: curved stone (rows bend with the wall) ----------
  {
    const m = new Mask(W, HGT).fn(WIN_RIGHT - 2, 40, W - 1, 300, (x, y) => y >= yAt(RWALL_TOP, x) && y <= yAt(RWALL_BASE, x) + 2);
    const rowY = (x: number) => 0.17 * (x - 368) - 0.00018 * (x - 368) * (x - 368);
    stoneWall(L, m, rowY, 13, 26, 7, (x, y) => {
      // light from the window side + lamp pools near the boards
      const d = Math.max(0, 1 - (x - 368) / 160) * 0.7;
      const top = y < yAt(RWALL_TOP, x) + 18 ? -0.3 : 0;
      return d + top + (y > 200 ? 0.1 : 0);
    });
    // baseboard
    for (let x = WIN_RIGHT; x < W; x++) { const yb = Math.round(yAt(RWALL_BASE, x)); L.set(x, yb, M.frame[4]); L.set(x, yb - 1, M.frame[2]); L.set(x, yb - 2, M.frame[2]); }
  }
  // right stone pillar (rounded column) at the far right
  {
    const m = new Mask(W, HGT).fn(598, 60, 639, 300, (x, y) => y > 58 + (x - 598) * 0.2 && y < 284);
    L.fill(m, (x, y) => {
      const t = (x - 598) / 42; // cylinder: lit left edge, dark core, rim
      const band = Math.floor((y - (x - 598) * 0.2) / 15);
      const seam = Math.floor(y - (x - 598) * 0.2) % 15 === 0;
      let i = t < 0.12 ? 3 : t < 0.35 ? 2 : t < 0.8 ? 1 : 2;
      if (seam) i = 0;
      if (band % 2 && Math.floor(x / 14) % 2 === 0 && !seam && i > 0) i = Math.max(0, i - 1);
      return M.rock[i + 1] ?? M.rock[4];
    });
    L.outlineMask(m, C.ink);
  }

  // ---------- mezzanine walkway above the right wall ----------
  {
    const slab = new Mask(W, HGT).fn(WIN_RIGHT, 0, W - 1, 130, (x, y) => y < yAt(RWALL_TOP, x) && y >= yAt(RWALL_TOP, x) - 11 && !inArch2(x, y));
    L.fill(slab, (x, y) => { const d = yAt(RWALL_TOP, x) - y; return d > 9 ? M.frame[5] : d > 7 ? M.frame[3] : M.frame[2]; });
    const deck = new Mask(W, HGT).fn(WIN_RIGHT, 0, W - 1, 120, (x, y) => y < yAt(RWALL_TOP, x) - 11 && !inArch2(x, y));
    L.fill(deck, (x, y) => ((x + 2 * y) % 18 === 0 || (x - 2 * y + 400) % 18 === 0 ? M.slate[0] : M.slate[1]));
    // deck shadow under the far wall
    L.fill(deck, (x, y) => (y < yAt(RWALL_TOP, x) - 30 ? M.stone[3] : 0));
    // mezzanine railing along the slab edge (posts + rounded hand-rail), like the lower railing
    const edge = (x: number) => yAt(RWALL_TOP, x) - 11;
    for (let x = 396; x < W; x += 18) {
      const yb = edge(x), yt = yb - 16;
      if (inArch2(x, yt)) continue;
      for (let y = Math.round(yt); y < yb; y++) { L.set(x, y, M.rail[3]); L.set(x + 1, y, M.rail[1]); L.set(x - 1, y, C.ink); L.set(x + 2, y, C.ink); }
    }
    const hr = new Mask(W, HGT).stroke(spline([[392, edge(392) - 16], [440, edge(440) - 16], [500, edge(500) - 16], [570, edge(570) - 16], [640, edge(640) - 16]], 8), 1.6);
    for (let i = 0; i < hr.m.length; i++) if (hr.m[i] && inArch2(i % W, Math.floor(i / W))) hr.m[i] = 0;
    L.bevel(hr, [C.ink, M.rail[1], M.rail[2], M.rail[3], M.rail[4]], { rim: 1, shadow: 1, base: () => 2 });
    const mr = new Mask(W, HGT).stroke(spline([[392, edge(392) - 8], [500, edge(500) - 8], [640, edge(640) - 8]], 8), 0.7);
    for (let i = 0; i < mr.m.length; i++) if (mr.m[i] && inArch2(i % W, Math.floor(i / W))) mr.m[i] = 0;
    L.fill(mr, M.rail[2]);
  }

  // carve the glass openings (ocean shows through); frames are painted by the windows layer
  for (let y = 0; y < 260; y++) for (let x = 0; x < W; x++) if (inWindow(x, y) || inArch2(x, y)) L.px[y * W + x] = 0;

  // ---------- café wall (left), under the overhang ----------
  {
    const m = new Mask(W, HGT).fn(0, 30, WIN_LEFT + 2, 300, (x, y) => y <= yAt(LWALL_BASE, x) + 1);
    stoneWall(L, m, (x) => -0.3 * x, 13, 24, 3, (x, y) => (x > 90 ? 0.35 : 0.15) + (y > 150 ? 0.1 : 0));
    for (let x = 0; x < WIN_LEFT; x++) { const yb = Math.round(yAt(LWALL_BASE, x)); L.set(x, yb, M.frame[3]); L.set(x, yb - 1, M.frame[2]); }
  }

  // ---------- window wall below the sill + ledge counter along the glass ----------
  {
    const low = new Mask(W, HGT).fn(WIN_LEFT, 150, WIN_RIGHT, 260, (x, y) => y > sillY(x) && y < sillY(x) + 30);
    L.fill(low, (x, y) => ((y - sillY(x)) < 2 ? M.frame[4] : (x % 22 === 0 ? M.stone[0] : M.stone[2])));
    // wooden ledge: top face + front face, runs along the curved glass
    const top = new Mask(W, HGT).fn(WIN_LEFT + 4, 150, WIN_RIGHT + 4, 260, (x, y) => y >= sillY(x) + 2 && y < sillY(x) + 9);
    const face = new Mask(W, HGT).fn(WIN_LEFT + 4, 150, WIN_RIGHT + 4, 260, (x, y) => y >= sillY(x) + 9 && y < sillY(x) + 16);
    L.fill(top, (x, y) => { const d = y - sillY(x); return d < 3.2 ? M.wood[4] : (x % 31 === 0 ? M.wood[2] : M.wood[3]); });
    L.fill(face, (x, y) => { const d = y - sillY(x); return d < 10 ? M.wood[2] : M.wood[1]; });
    for (let x = WIN_LEFT + 4; x < WIN_RIGHT + 4; x++) L.set(x, Math.round(sillY(x) + 16), C.ink);
  }

  // ---------- rocky overhang over the café (coral grows on it in the reef layer) ----------
  {
    const m = new Mask(W, HGT).fn(0, 0, 240, 100, (x, y) => y <= yAt(OVERHANG, x));
    // dangling roots / branch arching over the top of the window
    const branch = spline([[150, 30], [190, 14], [236, 8], [272, 2], [300, 0]], 8);
    m.stroke(branch, 6, 3);
    m.stroke(spline([[180, 18], [200, 30], [214, 36]], 6), 2.5, 1.2);
    m.stroke(spline([[60, 60], [64, 78], [60, 92]], 6), 2.5, 1);
    L.bevel(m, [C.ink, M.rock[1], M.rock[2], M.rock[3], M.rock[4]], { rim: 2, shadow: 3, base: (x, y) => ((x * 3 + y * 5) % 17 < 3 ? 1 : 2) });
    // light rim along the underside (curved-architecture rim light)
    for (let x = 0; x < 230; x++) { const y = Math.round(yAt(OVERHANG, x)); if (L.alpha(x, y) && !inWindow(x, y + 2)) L.set(x, y, M.rock[4]); }
  }

  // ---------- café: shelves on the wall ----------
  const sh = -0.3;
  const shelf = (b: number) => {
    for (let x = 0; x < 80; x++) {
      const y = Math.round(b + x * sh);
      L.set(x, y, M.wood[4]); L.set(x, y + 1, M.wood[2]); L.set(x, y + 2, M.wood[1]); L.set(x, y + 3, C.ink);
    }
    for (const bx of [8, 66]) { const y = Math.round(b + bx * sh) + 3; L.rect(bx, y, 2, 4, M.woodDark[2]); }
  };
  shelf(198); shelf(242);
  // jars + neon plant on the upper shelf
  const jar = (x: number, b: number, h: number, fillC: number) => {
    const y = Math.round(b + x * sh);
    const m = new Mask(W, HGT).rect(x, y - h, 8, h);
    L.fill(m, (xx, yy) => (yy > y - h + 3 ? (xx < x + 2 ? mix(fillC, H('#FFFFFF'), 0.35) : fillC) : M.white[0]));
    L.rect(x + 1, y - h - 2, 6, 2, M.wood[1]);
    L.outlineMask(m, C.ink);
    L.set(x + 1, y - h + 1, C.white);
  };
  jar(6, 198, 12, H('#C46BE0')); jar(18, 198, 10, H('#5DBB63')); jar(52, 198, 11, H('#FFB347'));
  // glowing neon bush (lime) on the shelf
  {
    const m = new Mask(W, HGT);
    const bx = 38, by = Math.round(198 + bx * sh);
    m.stroke([[bx, by], [bx, by - 10]], 1);
    for (const [dx, dy] of [[-6, -14], [6, -15], [-3, -20], [4, -22], [-8, -8], [8, -9]] as const) m.stroke([[bx, by - 8], [bx + dx, by + dy]], 1);
    L.fill(m, H('#C8F25A'));
    L.rect(bx - 4, by - 4, 9, 4, M.wood[2]);
  }
  // books + candles on the lower shelf
  {
    const r = rng(4);
    let x = 2;
    while (x < 34) {
      const w = 3 + Math.floor(r() * 2), h = 9 + Math.floor(r() * 5);
      const y = Math.round(242 + x * sh);
      const col = M.books[Math.floor(r() * M.books.length)];
      L.rect(x, y - h, w, h, col); L.rect(x, y - h, 1, h, mix(col, H('#FFFFFF'), 0.3)); L.rect(x, y - h + 2, w, 1, mix(col, H('#000000'), 0.3));
      L.vline(x + w, y - h, y - 1, C.ink);
      x += w + 1;
    }
    for (const cx of [42, 54, 64]) { // candle jars
      const y = Math.round(242 + cx * sh);
      L.rect(cx, y - 9, 6, 9, H('#FFE9A8')); L.rect(cx, y - 9, 1, 9, H('#FFF6D8')); L.rect(cx + 5, y - 9, 1, 9, H('#E8B868'));
      L.rect(cx + 2, y - 11, 2, 2, H('#FFB347'));
    }
  }

  // ---------- WHALEMATE AGENT HQ neon sign (hangs from the overhang) ----------
  {
    const x0 = 8, y0 = 108, w = 120, h = 52, s = -0.31;
    for (const cx of [36, 112]) { const top = yAt(OVERHANG, cx) - 2; const by = y0 + (cx - x0) * s; for (let y = Math.round(top); y < by; y++) L.set(cx, y, (y & 1) ? M.metal[1] : M.metal[2]); }
    const inner = wallBoard(L, x0, y0, w, h, s, H('#89B3F8'));
    void inner;
    // mascot icon
    const ix = 26, iy = Math.round(y0 + (ix - x0) * s) + 30;
    const wm = new Mask(W, HGT).ellipse(ix, iy, 10, 7);
    wm.poly([ix - 8, iy - 2, ix - 17, iy - 9, ix - 14, iy - 2]).poly([ix - 8, iy, ix - 18, iy - 2, ix - 14, iy + 3]);
    L.fill(wm, (x, y) => (y > iy + 1 && x > ix - 6 ? H('#FFFFFF') : x < ix - 4 && y < iy - 3 ? H('#B0C4F6') : H('#89B3F8')));
    L.outlineMask(wm, H('#E3EFFF'));
    L.set(ix + 3, iy - 2, C.ink); L.set(ix + 6, iy - 2, C.ink); L.set(ix + 4, iy + 1, H('#FF8FB0'));
    for (const [dx, dy] of [[0, -9], [-2, -11], [2, -11]] as const) L.set(ix + dx, iy + dy, H('#BFF2FF'));
    L.text(44, Math.round(y0 + (44 - x0) * s) + 14, 'WHALEMATE', H('#FFFFFF'), { scale: 1, sy: 2, bold: true, shear: s, shadow: H('#0921CA') });
    L.text(50, Math.round(y0 + (50 - x0) * s) + 30, 'AGENT HQ', H('#FFFFFF'), { scale: 1, sy: 2, bold: true, shear: s, shadow: H('#0921CA') });
  }

  // ---------- COFFEE & CODE chalkboard (wood frame) ----------
  {
    const x0 = 80, y0 = 150, w = 42, h = 78, s = -0.3;
    const m = new Mask(W, HGT).poly([x0, y0, x0 + w, y0 + w * s, x0 + w, y0 + w * s + h, x0, y0 + h]);
    const inner = new Mask(W, HGT).poly([x0 + 3, y0 + 3 + 3 * s, x0 + w - 3, y0 + (w - 3) * s + 3, x0 + w - 3, y0 + (w - 3) * s + h - 3, x0 + 3, y0 + 3 * s + h - 3]);
    L.fill(m, (x) => (x < x0 + 2 ? M.wood[3] : M.wood[2]));
    L.outlineMask(m, C.ink);
    L.fill(inner, H('#141C44'));
    L.innerEdge(inner, H('#0B1238'), 'top');
    const t = (yy: number, str: string) => { const tw = str.length * 5 - 1; const tx = Math.round(x0 + (w - tw) / 2); L.text(tx, Math.round(y0 + (tx - x0) * s) + yy, str, H('#E3EFFF'), { scale: 1, sy: 2, bold: true, shear: s }); };
    t(10, 'COFFEE'); t(24, '&'); t(37, 'CODE');
    // cup icon
    const cx = x0 + 15, cy = Math.round(y0 + 15 * s) + 60;
    L.rect(cx, cy, 10, 7, H('#E3EFFF')); L.rect(cx + 1, cy + 1, 8, 1, H('#A8704A'));
    L.rect(cx + 10, cy + 1, 2, 1, H('#E3EFFF')); L.rect(cx + 11, cy + 2, 1, 3, H('#E3EFFF')); L.rect(cx + 10, cy + 4, 2, 1, H('#E3EFFF'));
    L.rect(cx - 2, cy + 7, 14, 1, H('#B9CDF3'));
    for (const dx of [3, 6]) { L.set(cx + dx, cy - 2, H('#B9CDF3')); L.set(cx + dx + 1, cy - 4, H('#B9CDF3')); L.set(cx + dx, cy - 6, H('#B9CDF3')); }
  }

  // ---------- AGENT POD + MISSION LOG boards and the neon whale (right wall) ----------
  {
    paintAgentPodBoard(L, ['ORCHESTRATOR', 'RESEARCH', 'STRATEGY', 'DESIGN SYSTEM', 'FRONTEND', 'PRODOPS', 'QA'].map((name) => ({ name, color: '#5DBB63' })));
    const s2 = 0.27;
    wallBoard(L, 504, 110, 98, 104, s2, H('#1F7BE8'));
    const tx2 = (x: number, y: number, str: string, c: number, o: Parameters<Layer['text']>[4] = {}) => L.text(x, Math.round(110 + (x - 504) * s2) + y, str, c, { shear: s2, ...o });
    tx2(512, 10, 'MISSION LOG', H('#BFF2FF'), { scale: 1, sy: 2, bold: true, shadow: H('#0921CA') });
    ['REVIEW LINEAR', 'ANALYZE INTERVIEWS', 'AUDIT COMPONENTS', 'PREPARE HANDOFF', 'NEXT SPRINT PLAN'].forEach((t, i) => {
      const y = 30 + i * 13;
      const bx = 512, by = Math.round(110 + (bx - 504) * s2) + y;
      const box = new Mask(W, HGT).rect(bx, by, 6, 6);
      L.fill(box, H('#0B1238')); L.innerEdge(box, H('#5DBB63'));
      L.set(bx + 1, by + 3, H('#B8F27A')); L.set(bx + 2, by + 4, H('#B8F27A')); L.set(bx + 3, by + 3, H('#B8F27A')); L.set(bx + 4, by + 2, H('#B8F27A')); L.set(bx + 5, by + 1, H('#B8F27A'));
      tx2(522, y, t, H('#E3EFFF'));
    });
    // neon whale (mascot drawn as a glowing tube outline): round body, raised fluke, spout, eye, smile
    const tube = new Mask(W, HGT);
    const body = spline([[478, 92], [476, 80], [486, 70], [502, 68], [516, 74], [522, 84], [526, 90], [536, 82], [542, 70]], 8);
    tube.stroke(body, 1);
    tube.stroke(spline([[478, 92], [490, 100], [508, 100], [522, 96], [530, 90]], 8), 1);
    tube.stroke(spline([[542, 70], [536, 62], [530, 60]], 6), 1); // upper fluke lobe
    tube.stroke(spline([[542, 70], [550, 66], [554, 60]], 6), 1); // lower fluke lobe
    tube.stroke(spline([[482, 92], [494, 94], [506, 92]], 6), 0.6); // belly line
    L.fill(tube, H('#7DDFF0'));
    L.fill(new Mask(W, HGT).stroke(spline([[486, 72], [496, 68], [506, 68]], 6), 0.6), H('#E3FFFF'));
    L.rect(487, 81, 2, 3, H('#CAFBFD')); // eye
    for (let x = 489; x < 495; x++) L.set(x, Math.round(88 + Math.sin(((x - 489) / 6) * Math.PI) * 1.5), H('#CAFBFD'));
    for (const [x, y] of [[496, 64], [496, 62], [494, 60], [498, 60], [492, 58], [500, 58]] as const) L.set(x, y, H('#7DDFF0'));
  }
  return L;
}
