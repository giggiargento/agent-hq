// Furniture kit (station px): chunky wooden desks with drawer pedestals, monitors with glowing code,
// books, lamps, mugs, plants, chairs, stools, bean bags, bookshelves. Everything is volume-shaded
// (lit top-left), outlined selectively and sized against the whale (~56x46 px body).

import { Layer, Mask, H, mix, rng, dither, type Pt } from './raster';
import { Iso, isoBox, type BoxSpec } from './iso';
import { M, C } from './materials';

const w = M.wood, wd = M.woodDark;

/** Sphere-shaded ball (bubbly coral tips, bean bags, bulbs). ramp dark→light. */
export function ball(L: Layer, cx: number, cy: number, rx: number, ry: number, ramp: number[], outline: number | null = ramp[0], spec = true): Mask {
  const m = new Mask(L.w, L.h).ellipse(cx, cy, rx, ry);
  const n = ramp.length;
  L.fill(m, (x, y) => {
    const a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
    const z = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    const I = -0.45 * a - 0.6 * b + 0.66 * z; // light from top-left
    let i = Math.round((I * 0.5 + 0.5) * (n - 1) * 1.1 - 0.3);
    i = Math.max(1, Math.min(n - 1, i));
    if (spec && a < -0.15 && a > -0.55 && b < -0.25 && b > -0.65 && rx > 3) i = n - 1;
    return ramp[i];
  });
  if (outline !== null) L.outlineMask(m, outline, true, ramp[1]);
  return m;
}

/** Contact shadow / ambient occlusion on the floor layer (translucent ink). */
export function shadow(F: Layer, cx: number, cy: number, rx: number, ry: number, a = 0.35): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
    if (d < 1 && F.alpha(x, y)) F.blend(x, y, H('#0A1040'), d < 0.7 ? a : a * 0.55);
  }
}

export interface DeskOpts { pedA?: 'drawers' | 'shelf' | 'none'; pedB?: 'drawers' | 'shelf' | 'none'; ped?: number }

/** Chunky desk: overhanging plank top on two pedestals (drawers / open shelf with books). */
export function desk(L: Layer, iso: Iso, b: BoxSpec, o: DeskOpts = {}): void {
  const { u, v, du, dv, h } = b;
  const ped = o.ped ?? 28, top = 5;
  const alongU = du >= dv;
  const drawerFace = (len: number, zz: number, a: number, hh: number, n: number, x: number, y: number) => {
    // a/z local on a pedestal face: drawers separated by dark grooves, brass handles
    const dh = hh / n;
    const k = Math.floor(zz / dh), fz = zz - k * dh;
    if (a < 1.5 || a > len - 1.5) return wd[1];
    if (fz < 1.1) return wd[0];
    if (fz > dh - 1.2) return w[3];
    const mid = Math.abs(a - len / 2) < 3 && Math.abs(fz - dh * 0.6) < 0.9;
    if (mid) return H('#FFD27A');
    return dither(x, y, 0.12) ? w[1] : w[2];
  };
  const shelfFace = (len: number, zz: number, a: number, hh: number, x: number, y: number, seed: number) => {
    if (a < 2 || a > len - 2 || zz < 2 || zz > hh - 1.5) return w[2];
    const sh = hh / 2;
    const k = Math.floor((zz - 2) / sh), fz = zz - 2 - k * sh;
    if (fz < 1.5) return w[3];
    // books on the shelf
    const bi = Math.floor(a / 3.2);
    const hh2 = 4 + ((bi * 7 + k * 3 + seed) % 5);
    if (fz > 1.5 && fz < 1.5 + hh2) { const col = M.books[(bi * 5 + k * 7 + seed) % M.books.length]; return (a % 3.2) < 0.9 ? mix(col, H('#000000'), 0.35) : col; }
    return dither(x, y, 0.5) ? wd[0] : wd[1];
  };
  const pedestal = (pu: number, pv: number, pdu: number, pdv: number, kind: 'drawers' | 'shelf' | 'none', seed: number) => {
    if (kind === 'none') { // slab leg
      isoBox(L, iso, { u: pu, v: pv, du: alongU ? 4 : pdu, dv: alongU ? pdv : 4, h: h - top }, { left: () => w[2], right: () => w[1], top: () => w[3], outline: C.ink });
      return;
    }
    const len = alongU ? pdu : pdv;
    isoBox(L, iso, { u: pu, v: pv, du: pdu, dv: pdv, h: h - top }, {
      left: (a, zz, x, y) => alongU ? (kind === 'drawers' ? drawerFace(len, zz, a, h - top, 3, x, y) : shelfFace(len, zz, a, h - top, x, y, seed)) : (a < 1.5 ? w[3] : w[2]),
      right: (bb, zz, x, y) => !alongU ? (kind === 'drawers' ? drawerFace(len, zz, bb, h - top, 3, x, y) : shelfFace(len, zz, bb, h - top, x, y, seed)) : (bb > pdv - 1.5 ? wd[0] : w[1]),
      top: () => w[3], outline: C.ink,
    });
  };
  // modesty panel set back a little
  if (alongU) isoBox(L, iso, { u: u + ped, v: v + dv * 0.45, du: du - 2 * ped, dv: 3, h: h - top }, { left: (a, zz) => (zz > h - top - 3 ? wd[2] : wd[1]), right: () => wd[0], outline: null });
  else isoBox(L, iso, { u: u + du * 0.45, v: v + ped, du: 3, dv: dv - 2 * ped, h: h - top }, { right: (bb, zz) => (zz > h - top - 3 ? wd[1] : wd[0]), left: () => wd[1], outline: null });
  if (alongU) {
    pedestal(u + 1, v + 1, ped, dv - 2, o.pedA ?? 'drawers', 1);
    pedestal(u + du - ped - 1, v + 1, ped, dv - 2, o.pedB ?? 'drawers', 2);
  } else {
    pedestal(u + 1, v + 1, du - 2, ped, o.pedA ?? 'drawers', 3);
    pedestal(u + 1, v + dv - ped - 1, du - 2, ped, o.pedB ?? 'drawers', 4);
  }
  // thick plank top
  isoBox(L, iso, { u: u - 2, v: v - 2, du: du + 4, dv: dv + 4, h: top, z: h - top }, {
    top: (a, bb, x, y) => {
      const along = alongU ? bb : a; // planks run along the long axis
      const pl = Math.floor(along / 9);
      if (along % 9 < 0.9) return w[2];
      const grain = ((Math.floor((alongU ? a : bb) / 6) + pl * 3) % 7 === 0) && dither(x, y, 0.5);
      return grain ? w[3] : pl % 2 ? w[4] : w[3];
    },
    left: (a, zz) => (zz > top - 1.5 ? w[4] : w[2]),
    right: (bb, zz) => (zz > top - 1.5 ? w[3] : w[1]),
    outline: C.ink, edge: w[5],
  });
}

/** Monitor on a desk top; face '+v' shows the screen on the left face, '+u' on the right face. */
export function monitor(L: Layer, iso: Iso, u: number, v: number, z: number, face: '+v' | '+u', seed: number, wide = 27): void {
  const r = rng(seed);
  const lines: [number, number, number, number][] = []; // indent, len, color, row
  for (let row = 0; row < 9; row++) lines.push([Math.floor(r() * 3) * 2, 3 + Math.floor(r() * 9), C.code[Math.floor(r() * C.code.length)], row]);
  const screen = (a: number, zz: number, len: number, x: number, y: number) => {
    const sh = 19;
    if (a < 1.2 || a > len - 1.2 || zz < 2.2 || zz > sh - 1) return M.metal[1];
    const row = Math.floor((sh - 1 - zz) / 1.75);
    const fr = (sh - 1 - zz) / 1.75 - row;
    const ln = lines[row];
    if (ln && fr < 0.6) { const ax = a - 2.5; if (ax >= ln[0] && ax < ln[0] + ln[1] && ax < len - 4) return ln[2]; }
    return dither(x, y, 0.15) ? M.screen[2] : M.screen[1];
  };
  // stand
  isoBox(L, iso, { u: u + (face === '+v' ? wide / 2 - 3 : 1), v: v + (face === '+v' ? 1 : wide / 2 - 3), du: face === '+v' ? 6 : 5, dv: face === '+v' ? 5 : 6, h: 1, z }, { top: () => M.metal[2], left: () => M.metal[1], right: () => M.metal[0], outline: C.ink });
  isoBox(L, iso, { u: u + (face === '+v' ? wide / 2 - 1 : 2), v: v + (face === '+v' ? 2 : wide / 2 - 1), du: 2, dv: 2, h: 5, z: z + 1 }, { left: () => M.metal[2], right: () => M.metal[1], top: () => M.metal[2], outline: null });
  const spec: BoxSpec = face === '+v' ? { u, v, du: wide, dv: 3, h: 19, z: z + 5 } : { u, v, du: 3, dv: wide, h: 19, z: z + 5 };
  isoBox(L, iso, spec, {
    left: (a, zz, x, y) => (face === '+v' ? screen(a, zz, wide, x, y) : M.metal[1]),
    right: (bb, zz, x, y) => (face === '+u' ? screen(bb, zz, wide, x, y) : M.metal[0]),
    top: () => M.metal[3], outline: C.ink,
  });
}

/** Row of standing books (or a lying stack) on a surface. */
export function books(L: Layer, iso: Iso, u: number, v: number, z: number, n: number, seed: number, axis: 'u' | 'v' = 'u', tall = 12): void {
  const r = rng(seed);
  let o = 0;
  for (let i = 0; i < n; i++) {
    const t = 3 + Math.floor(r() * 2), hh = tall - 3 + Math.floor(r() * 5);
    const col = M.books[Math.floor(r() * M.books.length)];
    const b: BoxSpec = axis === 'u' ? { u: u + o, v, du: t, dv: 9, h: hh, z } : { u, v: v + o, du: 9, dv: t, h: hh, z };
    isoBox(L, iso, b, {
      left: (a, zz) => (axis === 'u' ? (zz > hh - 2 ? mix(col, H('#FFFFFF'), 0.3) : col) : (zz < hh - 2 && zz > 1 ? M.paper[2] : col)),
      right: (bb, zz) => (axis === 'v' ? (zz > hh - 2 || zz < 2 ? mix(col, H('#FFFFFF'), 0.2) : (zz > hh * 0.4 && zz < hh * 0.55 ? H('#FFE27A') : col)) : (zz < hh - 1 && zz > 1 ? M.paper[1] : mix(col, H('#000000'), 0.3))),
      top: () => M.paper[2], outline: C.ink,
    });
    o += t;
  }
}

export function mug(L: Layer, x: number, y: number, col = H('#E3EFFF'), steam = false): void {
  const m = new Mask(L.w, L.h).rect(x, y - 6, 5, 6);
  L.fill(m, (xx) => (xx === x ? mix(col, H('#FFFFFF'), 0.4) : xx === x + 4 ? mix(col, H('#000000'), 0.25) : col));
  L.rect(x, y - 6, 5, 1, H('#6B4130'));
  L.set(x + 5, y - 5, col); L.set(x + 6, y - 4, col); L.set(x + 5, y - 3, col);
  L.outlineMask(m, C.ink);
  if (steam) for (const [dx, dy] of [[1, -9], [2, -11], [1, -13], [3, -10]] as const) L.blend(x + dx, y + dy, H('#E3EFFF'), 0.6);
}

/** Desk lamp: round base, bent arm, glowing shade (light added in the light layer). */
export function lamp(L: Layer, x: number, y: number, flip = false): Pt {
  const s = flip ? -1 : 1;
  ball(L, x, y - 1, 4, 2, M.metal.slice(0, 4));
  L.line(x, y - 2, x + s * 2, y - 10, M.metal[2]); L.line(x + 1, y - 2, x + 1 + s * 2, y - 10, M.metal[1]);
  L.line(x + s * 2, y - 10, x + s * 7, y - 13, M.metal[2]);
  const m = new Mask(L.w, L.h).poly([x + s * 4, y - 13, x + s * 12, y - 16, x + s * 13, y - 10, x + s * 5, y - 9]);
  L.fill(m, (xx, yy) => (yy < y - 13 ? H('#FFB347') : H('#F27A2E')));
  L.outlineMask(m, H('#5A2A10'));
  L.rect(x + s * 7 - (flip ? 3 : 0), y - 10, 4, 1, H('#FFF6C8'));
  return [x + s * 9, y - 9];
}

/** Candle lantern (glass jar, warm core). Returns the glow center. */
export function lantern(L: Layer, x: number, y: number, h = 12, wdt = 7): Pt {
  const m = new Mask(L.w, L.h).rect(x, y - h, wdt, h);
  L.fill(m, (xx, yy) => (xx === x || xx === x + wdt - 1 ? H('#C98A30') : yy > y - h + 2 && yy < y - 1 ? (Math.abs(xx - x - wdt / 2) < 1.5 && yy > y - h * 0.7 ? H('#FFFFFF') : H('#FFE27A')) : H('#8A5A20')));
  L.rect(x - 1, y - h - 2, wdt + 2, 2, M.woodDark[3]);
  L.outlineMask(m, H('#3B2010'));
  return [x + wdt / 2, y - h / 2];
}

/** Potted plant: pot (terracotta / white / wood) with kelp-like leaves or a little coral. */
export function pottedPlant(L: Layer, x: number, y: number, size: number, kind: 'leafy' | 'kelp' | 'coral-pink' | 'coral-violet' | 'cactus', pot: 'clay' | 'white' | 'wood' | 'blue', seed: number): void {
  const r = rng(seed);
  const pw = Math.round(size * 0.55), ph = Math.round(size * 0.4);
  const potRamp = pot === 'clay' ? [H('#5A2A1A'), H('#9A4E2A'), H('#C46A3A'), H('#E08E58')] : pot === 'white' ? [H('#7690D4'), H('#B9CDF3'), H('#E3EFFF'), H('#FFFFFF')] : pot === 'wood' ? [wd[1], w[1], w[2], w[3]] : [M.chair[0], M.chair[2], M.chair[3], M.chair[4]];
  // plant first (pot overlaps its base)
  const top = y - ph;
  if (kind === 'leafy' || kind === 'kelp' || kind === 'cactus') {
    const ramp = kind === 'cactus' ? M.leaf.slice(1, 5) : kind === 'kelp' ? M.leaf.slice(1, 6) : M.leaf.slice(1, 5);
    const n = kind === 'cactus' ? 3 : 6 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i - (n - 1) / 2) * (kind === 'cactus' ? 0.5 : 0.3) + (r() - 0.5) * 0.2;
      const len = size * (0.5 + r() * 0.5) * (kind === 'kelp' ? 1.3 : 0.9);
      const m = new Mask(L.w, L.h);
      const pts: Pt[] = [];
      for (let s = 0; s <= 6; s++) { const t = s / 6; pts.push([x + Math.cos(ang) * len * t + Math.sin(t * 5 + i) * (kind === 'kelp' ? 1.5 : 0.5), top + Math.sin(ang) * len * t]); }
      m.stroke(pts, kind === 'cactus' ? 3 : 1.6, kind === 'cactus' ? 2.4 : 1.1);
      if (kind === 'cactus') for (let s = 2; s < 6; s += 2) { const p = pts[s]; m.ellipse(p[0] + (s % 4 ? 3 : -3), p[1], 2.4, 1.6); }
      else if (kind === 'leafy') for (let s = 2; s <= 6; s++) { const p = pts[s]; const sd = (s + i) % 2 ? 1 : -1; m.stroke([[p[0], p[1]], [p[0] + sd * 3, p[1] - 1], [p[0] + sd * 5, p[1] - 3]], 1.8, 1); }
      else for (let s = 1; s <= 6; s++) { const p = pts[s]; const sd = (s + i) % 2 ? 1 : -1; m.stroke([[p[0], p[1]], [p[0] + sd * 3, p[1] - 2], [p[0] + sd * 4, p[1] - 4]], 1.5, 0.9); }
      L.bevel(m, [M.leaf[0], ...ramp], { rim: 1, shadow: 1 });
      if (kind !== 'leafy') { const e = pts[pts.length - 1]; L.set(e[0], e[1] - 1, H('#E8FF8A')); L.set(e[0] + 1, e[1] - 1, H('#FFE27A')); }
    }
  } else {
    const ramp = kind === 'coral-pink' ? M.pink : M.violet;
    coralBranch(L, x, top + 1, size * 0.9, ramp, seed);
  }
  const m = new Mask(L.w, L.h).poly([x - pw / 2, top, x + pw / 2, top, x + pw / 2 - 2, y, x - pw / 2 + 2, y]);
  L.fill(m, (xx, yy) => (yy < top + 2 ? potRamp[3] : xx < x - pw / 4 ? potRamp[2] : xx > x + pw / 4 ? potRamp[0 + 1] : potRamp[2]));
  L.rect(Math.round(x - pw / 2 + 1), top, pw - 1, 1, potRamp[0]);
  L.outlineMask(m, C.ink);
}

/** Branching coral with bubbly round tips (staghorn) — used in pots and reef clusters. */
export function coralBranch(L: Layer, x: number, y: number, size: number, ramp: number[], seed: number, spread = 1): void {
  const r = rng(seed);
  const m = new Mask(L.w, L.h);
  const tips: Pt[] = [];
  const grow = (bx: number, by: number, ang: number, len: number, th: number, depth: number) => {
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
    const mx = (bx + ex) / 2 + (r() - 0.5) * len * 0.3, my = (by + ey) / 2;
    m.stroke([[bx, by], [mx, my], [ex, ey]], th, th * 0.8);
    if (depth <= 0 || len < 3) { tips.push([ex, ey]); m.ellipse(ex, ey, th * 1.25 + 0.6, th * 1.25 + 0.6); return; }
    const k = 2 + (r() < 0.4 ? 1 : 0);
    for (let i = 0; i < k; i++) {
      const a = ang + ((i - (k - 1) / 2) * 0.7 + (r() - 0.5) * 0.3) * spread;
      grow(ex, ey, a, len * (0.62 + r() * 0.2), th * 0.82, depth - 1);
    }
  };
  const trunks = 2 + (r() < 0.5 ? 1 : 0);
  for (let i = 0; i < trunks; i++) grow(x + (i - (trunks - 1) / 2) * size * 0.12, y, -Math.PI / 2 + (i - (trunks - 1) / 2) * 0.45 * spread, size * 0.38, Math.max(1.2, size * 0.075), size > 22 ? 3 : 2);
  const n = ramp.length;
  L.bevel(m, [ramp[0], ...ramp.slice(1, n - 1)], { rim: 2, shadow: 2, base: (xx, yy) => ((xx * 5 + yy * 3) % 13 === 0 ? n - 4 : n - 3) });
  for (const [tx, ty] of tips) { L.set(tx - 1, ty - 1, ramp[n - 1]); }
}

/** Office chair (swivel) facing a direction; anchor = floor contact center. */
export function officeChair(L: Layer, x: number, y: number, facing: 'sw' | 'se' | 'nw' | 'ne'): void {
  const c = M.chair;
  // star base
  for (const [dx, dy] of [[-11, 2], [11, 2], [-7, -3], [7, -3], [0, 5]] as const) { L.line(x, y - 1, x + dx, y + dy, C.ink); L.line(x, y - 2, x + dx, y + dy - 1, M.metal[1]); L.rect(x + dx - 1, y + dy, 2, 2, C.ink); }
  L.rect(x - 1, y - 13, 3, 12, M.metal[1]); L.rect(x - 1, y - 13, 1, 12, M.metal[2]);
  const back = facing === 'sw' || facing === 'se';
  const s = facing === 'se' || facing === 'ne' ? -1 : 1; // back side
  const seat = new Mask(L.w, L.h).ellipse(x, y - 16, 13, 6.5);
  const bk = new Mask(L.w, L.h).poly(back ? [x + s * 3, y - 18, x + s * 13, y - 23, x + s * 13, y - 42, x + s * 4, y - 40] : [x - 11, y - 15, x + 11, y - 15, x + 10, y - 38, x - 10, y - 38]);
  bk.ellipse(back ? x + s * 8.5 : x, back ? y - 41 : y - 38, back ? 4.5 : 10, 3);
  const drawSeat = () => { L.bevel(seat, [C.ink, c[1], c[2], c[3], c[4]], { rim: 1, shadow: 2 }); };
  const drawBack = () => {
    L.fill(bk, (xx, yy) => (back && Math.abs(xx - x - s * 8) < 1 ? c[2] : yy < y - 36 ? c[4] : back && (s > 0 ? xx > x + s * 11 : xx < x + s * 11) ? c[2] : c[3]));
    const r2 = new Mask(L.w, L.h).or(bk);
    L.outlineMask(r2, C.ink);
  };
  if (back) { drawSeat(); drawBack(); } else { drawBack(); drawSeat(); }
}

/** Wooden bar stool. */
export function stool(L: Layer, x: number, y: number, h = 26): void {
  for (const dx of [-6, 6, -3, 3]) { L.line(x + dx, y - (Math.abs(dx) === 3 ? 2 : 0), x + Math.sign(dx) * 3, y - h + 3, wd[2]); }
  L.line(x - 5, y - 10, x + 5, y - 10, wd[3]);
  const seat = new Mask(L.w, L.h).ellipse(x, y - h, 9, 4);
  L.fill(seat, (xx, yy) => (yy < y - h ? w[4] : w[3]));
  L.innerEdge(seat, w[5], 'top');
  const side = new Mask(L.w, L.h).ellipse(x, y - h + 2, 9, 4).sub(seat);
  L.fill(side, w[1]);
  L.outlineMask(new Mask(L.w, L.h).or(seat).or(side), C.ink);
}

/** Purple bean bag (soft lobed blob with creases). */
export function beanbag(L: Layer, x: number, y: number, rx: number, ry: number, seed: number): void {
  const r = rng(seed);
  const m = new Mask(L.w, L.h).ellipse(x, y - ry * 0.55, rx, ry * 0.75);
  m.ellipse(x - rx * 0.35, y - ry * 1.0, rx * 0.6, ry * 0.55);
  m.ellipse(x + rx * 0.4, y - ry * 0.25, rx * 0.65, ry * 0.45);
  const b = M.beanbag;
  L.fill(m, (xx, yy) => {
    const a = (xx - x) / rx, bb = (yy - (y - ry * 0.6)) / ry;
    const I = -0.5 * a - 0.7 * bb;
    let i = I > 0.55 ? 4 : I > 0.15 ? 3 : I > -0.3 ? 2 : 1;
    if (Math.abs(yy - (y - ry * 0.55) - a * 4) < 0.8 && Math.abs(a) < 0.6) i = Math.max(1, i - 1); // crease
    if (i === 3 && dither(xx, yy, 0.08 + r() * 0.02)) i = 4;
    return b[i];
  });
  L.outlineMask(m, b[0]);
}

/** Bookshelf unit (open shelves on the visible face). */
export function bookshelf(L: Layer, iso: Iso, bx: BoxSpec, face: '+v' | '+u', seed: number, shelves = 4): void {
  const len = face === '+v' ? bx.du : bx.dv;
  const fill = (a: number, zz: number, x: number, y: number) => {
    if (a < 2.5 || a > len - 2.5 || zz < 2.5 || zz > bx.h - 2.5) return a < 2.5 ? w[3] : w[2];
    const sh = (bx.h - 5) / shelves;
    const k = Math.floor((zz - 2.5) / sh), fz = zz - 2.5 - k * sh;
    if (fz < 1.6) return w[3];
    const bi = Math.floor(a / 3);
    const hh = sh - 3 - ((bi * 3 + k * 5 + seed) % 4);
    if (fz < 1.6 + hh && ((bi + k + seed) % 9) !== 0) { const col = M.books[(bi * 7 + k * 11 + seed) % M.books.length]; return a % 3 < 0.8 ? mix(col, H('#000000'), 0.4) : fz > hh ? mix(col, H('#FFFFFF'), 0.25) : col; }
    return dither(x, y, 0.4) ? wd[0] : wd[1];
  };
  isoBox(L, iso, bx, {
    left: (a, zz, x, y) => (face === '+v' ? fill(a, zz, x, y) : w[2]),
    right: (bb, zz, x, y) => (face === '+u' ? fill(bb, zz, x, y) : w[1]),
    top: () => w[4], outline: C.ink, edge: w[5],
  });
}

/** Keyboard (flat light box) + mouse on a desk top. */
export function keyboard(L: Layer, iso: Iso, u: number, v: number, z: number, axis: 'u' | 'v'): void {
  isoBox(L, iso, axis === 'u' ? { u, v, du: 16, dv: 6, h: 1, z } : { u, v, du: 6, dv: 16, h: 1, z }, {
    top: (a, b) => ((Math.floor(a / 2) + Math.floor(b / 2)) % 2 ? M.white[1] : M.white[2]), left: () => M.white[0], right: () => M.metal[3], outline: M.metal[1],
  });
  const [mx, my] = iso.p(axis === 'u' ? u + 21 : u + 3, axis === 'u' ? v + 3 : v + 21, z);
  L.rect(mx, my - 1, 3, 2, M.white[2]); L.set(mx, my + 1, M.metal[1]);
}
