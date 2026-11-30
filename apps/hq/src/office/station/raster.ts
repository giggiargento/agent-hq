// Station art toolkit: a raster layer with real alpha compositing, 1-bit masks rasterised from curves
// (polygons, ellipses, cubic beziers, thick strokes) and generic pixel-art shading (bevel light from the
// top-left, selective dark outline, ordered dither). Pure buffers: runs in the browser and in Node.

import { PixelCanvas, rgba, rng, dither } from '../assets/pixel';
import { forEachTextPixel } from '../assets/font';

export { rgba, rng, dither };
export type Pt = [number, number];

export const H = (hex: string): number => rgba(hex);

export function unpack(c: number): [number, number, number, number] {
  return [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
}
export function pack(r: number, g: number, b: number, a = 255): number {
  return ((Math.max(0, Math.min(255, a)) << 24) | (Math.max(0, Math.min(255, b)) << 16) |
    (Math.max(0, Math.min(255, g)) << 8) | Math.max(0, Math.min(255, r))) >>> 0;
}
/** Linear mix of two opaque colors (t = 0 → a). */
export function mix(a: number, b: number, t: number): number {
  const [r1, g1, b1] = unpack(a), [r2, g2, b2] = unpack(b);
  return pack(Math.round(r1 + (r2 - r1) * t), Math.round(g1 + (g2 - g1) * t), Math.round(b1 + (b2 - b1) * t));
}
export function withAlpha(c: number, a: number): number { return ((c & 0xffffff) | (Math.round(a) << 24)) >>> 0; }

/** Picks a ramp tone from a 0..1 value with an ordered-dither transition band of width `soft`. */
export function rampAt(ramp: number[], t: number, x: number, y: number, soft = 0): number {
  const n = ramp.length;
  const v = Math.max(0, Math.min(0.9999, t)) * n;
  let i = Math.floor(v);
  if (soft > 0) {
    const fr = v - i;
    if (fr > 1 - soft && i < n - 1 && dither(x, y, (fr - (1 - soft)) / soft)) i++;
  }
  return ramp[i];
}

export class Layer extends PixelCanvas {
  /** Alpha-blends color c over the pixel with opacity a (0..1). */
  blend(x: number, y: number, c: number, a = 1): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = y * this.w + x;
    if (a >= 1) { this.px[i] = (c | 0xff000000) >>> 0; return; }
    const d = this.px[i];
    const da = (d >>> 24) / 255;
    const [sr, sg, sb] = unpack(c), [dr, dg, db] = unpack(d);
    const oa = a + da * (1 - a);
    if (oa <= 0) return;
    const f = (s: number, dd: number) => Math.round((s * a + dd * da * (1 - a)) / oa);
    this.px[i] = pack(f(sr, dr), f(sg, dg), f(sb, db), Math.round(oa * 255));
  }

  /** Additive light: adds c * a to an opaque pixel. */
  addLight(x: number, y: number, c: number, a: number): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = y * this.w + x;
    const [r, g, b, al] = unpack(this.px[i]);
    const [lr, lg, lb] = unpack(c);
    this.px[i] = pack(r + lr * a, g + lg * a, b + lb * a, al);
  }

  /** Composites src at (dx, dy): 'over' = alpha blend, 'add' = additive (src alpha = intensity). */
  draw(src: PixelCanvas, dx: number, dy: number, mode: 'over' | 'add' = 'over', flipX = false): void {
    for (let y = 0; y < src.h; y++) {
      const ty = dy + y;
      if (ty < 0 || ty >= this.h) continue;
      for (let x = 0; x < src.w; x++) {
        const c = src.px[y * src.w + (flipX ? src.w - 1 - x : x)];
        const a = c >>> 24;
        if (!a) continue;
        if (mode === 'add') this.addLight(dx + x, ty, c, a / 255);
        else this.blend(dx + x, ty, c, a / 255);
      }
    }
  }

  /** Fills every mask pixel with fn(x, y) (0 = skip). */
  fill(m: Mask, fn: number | ((x: number, y: number) => number)): void {
    const [x0, y0, x1, y1] = m.bounds();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!m.at(x, y)) continue;
      const c = typeof fn === 'number' ? fn : fn(x, y);
      if (c) this.set(x, y, c);
    }
  }

  /** Bevel shading of a mask: ramp = [deep, dark, mid, light, highlight?]; light from the top-left. */
  bevel(m: Mask, ramp: number[], opts: { rim?: number; shadow?: number; outline?: number | null; base?: (x: number, y: number) => number } = {}): void {
    const rim = opts.rim ?? 2, sh = opts.shadow ?? 2;
    const [x0, y0, x1, y1] = m.bounds();
    const n = ramp.length;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!m.at(x, y)) continue;
      let i = opts.base ? opts.base(x, y) : n - 2;
      let lit = false;
      for (let k = 1; k <= rim; k++) if (!m.at(x - k, y - k) || !m.at(x, y - k)) { lit = true; break; }
      let dark = false;
      for (let k = 1; k <= sh; k++) if (!m.at(x + k, y + k) || !m.at(x, y + k) || !m.at(x + k, y)) { dark = true; break; }
      if (lit && !dark) i = Math.min(n - 1, i + 1);
      else if (dark) i = Math.max(1, i - 1);
      this.set(x, y, ramp[i]);
    }
    if (opts.outline !== null) this.outlineMask(m, opts.outline ?? ramp[0], true);
  }

  /** Draws an outline just outside a mask; `selective` lightens the top-left side (no outline where lit). */
  outlineMask(m: Mask, c: number, selective = false, lit?: number): void {
    const [x0, y0, x1, y1] = m.bounds();
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (m.at(x, y)) continue;
      const r = m.at(x - 1, y), l = m.at(x + 1, y), d = m.at(x, y - 1), u = m.at(x, y + 1);
      if (!(r || l || d || u)) continue;
      if (selective && (l || u) && !(r || d)) { if (lit !== undefined) this.set(x, y, lit); else this.set(x, y, c); continue; }
      this.set(x, y, c);
    }
  }

  /** Inner 1px line along the mask edge (inside). */
  innerEdge(m: Mask, c: number, sides: 'all' | 'top' | 'bottom' = 'all'): void {
    const [x0, y0, x1, y1] = m.bounds();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!m.at(x, y)) continue;
      const t = !m.at(x, y - 1), b = !m.at(x, y + 1), l = !m.at(x - 1, y), r = !m.at(x + 1, y);
      if (sides === 'top' ? t : sides === 'bottom' ? b : t || b || l || r) this.set(x, y, c);
    }
  }

  /** Stepped radial glow (additive), ellipse with radii rx, ry: `steps` quantised rings + dithered edges. */
  glow(cx: number, cy: number, rx: number, ry: number, c: number, strength: number, steps = 4): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
      const d = Math.sqrt(a * a + b * b);
      if (d >= 1) continue;
      const f = 1 - d;
      let q = Math.ceil(f * steps) / steps;
      const fr = f * steps - Math.floor(f * steps);
      if (fr < 0.35 && !dither(x, y, fr / 0.35 + 0.15)) q -= 1 / steps;
      if (q <= 0) continue;
      this.addLight(x, y, c, strength * q * q);
    }
  }

  /** Writes a soft light into a light layer (stored as color + alpha intensity, composited additively). */
  light(cx: number, cy: number, rx: number, ry: number, c: number, strength: number, steps = 5): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
      const a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
      const d = Math.sqrt(a * a + b * b);
      if (d >= 1) continue;
      const f = 1 - d;
      let q = Math.ceil(f * steps) / steps;
      const fr = f * steps - Math.floor(f * steps);
      if (fr < 0.4 && !dither(x, y, fr / 0.4 + 0.1)) q -= 1 / steps;
      if (q <= 0) continue;
      const v = strength * q * q * 255;
      const i = y * this.w + x;
      const old = this.px[i];
      const oa = old >>> 24;
      if (!oa) { this.px[i] = withAlpha(c, Math.min(255, v)); continue; }
      // accumulate: weighted color, summed intensity
      const [r1, g1, b1] = unpack(old), [r2, g2, b2] = unpack(c);
      const t = v / (oa + v);
      this.px[i] = pack(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t, Math.min(255, oa + v));
    }
  }

  /** Text with the station pixel font: scale = pixel size, shear = y offset per x pixel (wall planes). */
  text(x: number, y: number, s: string, c: number, opts: { scale?: number; sy?: number; shear?: number; shadow?: number; bold?: boolean } = {}): number {
    const k = opts.scale ?? 1, ky = opts.sy ?? k, sh = opts.shear ?? 0;
    const bw = k + (opts.bold ? 1 : 0);
    const plot = (X: number, Y: number, col: number, d: number) => {
      for (let j = 0; j < ky; j++) for (let i = 0; i < bw; i++) this.set(X + i + d, Y + j + d + Math.round((X + i - x) * sh), col);
    };
    if (opts.shadow) forEachTextPixel(s, (px, py) => plot(x + px * (k + (opts.bold ? 1 : 0)), y + py * ky, opts.shadow!, 1));
    return forEachTextPixel(s, (px, py) => plot(x + px * (k + (opts.bold ? 1 : 0)), y + py * ky, c, 0)) * (k + (opts.bold ? 1 : 0));
  }

  /** Returns a copy trimmed to the opaque bounding box and its offset (for sprite pieces). */
  trim(): { pc: Layer; x: number; y: number } | null {
    let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.px[y * this.w + x] >>> 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const out = new Layer(x1 - x0 + 1, y1 - y0 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.px[(y - y0) * out.w + (x - x0)] = this.px[y * this.w + x];
    return { pc: out, x: x0, y: y0 };
  }
}

/** 1-bit mask in canvas coordinates. */
export class Mask {
  readonly w: number;
  readonly h: number;
  readonly m: Uint8Array;
  /** Conservative bounding box of the set pixels (a superset: kept up to date by every write, no scans). */
  private bb: [number, number, number, number] = [0, 0, -1, -1];
  constructor(w: number, h: number) { this.w = w; this.h = h; this.m = new Uint8Array(w * h); }
  private touch(x0: number, y0: number, x1: number, y1: number): void {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.w - 1, Math.ceil(x1)); y1 = Math.min(this.h - 1, Math.ceil(y1));
    if (x1 < x0 || y1 < y0) return;
    const b = this.bb;
    if (b[2] < b[0]) { this.bb = [x0, y0, x1, y1]; return; }
    this.bb = [Math.min(b[0], x0), Math.min(b[1], y0), Math.max(b[2], x1), Math.max(b[3], y1)];
  }

  at(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.m[y * this.w + x] === 1; }
  put(x: number, y: number, v = true): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.m[y * this.w + x] = v ? 1 : 0;
    if (v) this.touch(x, y, x, y);
  }
  bounds(): [number, number, number, number] { return this.bb; }
  count(): number { let n = 0; for (const v of this.m) n += v; return n; }

  poly(pts: number[], v = true): this {
    const n = pts.length / 2;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { minY = Math.min(minY, pts[i * 2 + 1]); maxY = Math.max(maxY, pts[i * 2 + 1]); }
    const xs: number[] = [];
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(this.h - 1, Math.ceil(maxY)); y++) {
      const cy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < n; i++) {
        const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(this.w - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = xa; x <= xb; x++) this.m[y * this.w + x] = v ? 1 : 0;
        if (v && xb >= xa) this.touch(xa, y, xb, y);
      }
    }
    return this;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, v = true): this {
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(this.h - 1, Math.ceil(cy + ry)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(this.w - 1, Math.ceil(cx + rx)); x++) {
        const a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
        if (a * a + b * b <= 1) this.m[y * this.w + x] = v ? 1 : 0;
      }
    }
    if (v) this.touch(cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1);
    return this;
  }
  rect(x: number, y: number, w: number, h: number, v = true): this {
    for (let j = Math.max(0, Math.floor(y)); j < Math.min(this.h, Math.floor(y + h)); j++)
      for (let i = Math.max(0, Math.floor(x)); i < Math.min(this.w, Math.floor(x + w)); i++) this.m[j * this.w + i] = v ? 1 : 0;
    if (v) this.touch(x, y, x + w, y + h);
    return this;
  }
  /** Thick polyline (round caps): radius may vary along the line [r0 → r1]. */
  stroke(pts: Pt[], r0: number, r1 = r0, v = true): this {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(L * 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const r = r0 + (r1 - r0) * ((acc + L * t) / (total || 1));
        this.ellipse(ax + (bx - ax) * t, ay + (by - ay) * t, Math.max(0.5, r), Math.max(0.5, r), v);
      }
      acc += L;
    }
    return this;
  }
  fn(x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number) => boolean): this {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.w - 1, Math.ceil(x1)); x++) if (f(x, y)) this.m[y * this.w + x] = 1;
    this.touch(x0, y0, x1, y1);
    return this;
  }
  or(o: Mask): this {
    const [x0, y0, x1, y1] = o.bb;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (o.m[y * this.w + x]) this.m[y * this.w + x] = 1;
    this.touch(x0, y0, x1, y1);
    return this;
  }
  and(o: Mask): this { for (let i = 0; i < this.m.length; i++) if (!o.m[i]) this.m[i] = 0; return this; }
  sub(o: Mask): this {
    const [x0, y0, x1, y1] = o.bb;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (o.m[y * this.w + x]) this.m[y * this.w + x] = 0;
    return this;
  }
  clone(): Mask { const c = new Mask(this.w, this.h); c.m.set(this.m); c.bb = [...this.bb] as [number, number, number, number]; return c; }
  /** Grows the mask by r pixels (4-neighbourhood). */
  grow(r = 1): this {
    for (let k = 0; k < r; k++) {
      const src = this.m.slice();
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (src[y * this.w + x]) continue;
        if ((x > 0 && src[y * this.w + x - 1]) || (x < this.w - 1 && src[y * this.w + x + 1]) ||
          (y > 0 && src[(y - 1) * this.w + x]) || (y < this.h - 1 && src[(y + 1) * this.w + x])) this.m[y * this.w + x] = 1;
      }
    }
    const b = this.bb;
    if (b[2] >= b[0]) this.touch(b[0] - r, b[1] - r, b[2] + r, b[3] + r);
    return this;
  }
}

/** Samples a cubic bezier into points. */
export function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

/** Smooth closed/open path through points (Catmull-Rom → points). */
export function spline(pts: Pt[], n = 10, closed = false): Pt[] {
  const out: Pt[] = [];
  const P = (i: number): Pt => closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))];
  const segs = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < n; s++) {
      const t = s / n, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

export const flat = (pts: Pt[]): number[] => pts.flatMap((p) => [p[0], p[1]]);

/** Point on a polyline at parameter t (0..1, by length). */
export function along(pts: Pt[], t: number): Pt {
  let total = 0;
  const L: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(l); total += l; }
  let d = t * total;
  for (let i = 0; i < L.length; i++) {
    if (d <= L[i] || i === L.length - 1) {
      const f = L[i] ? Math.min(1, d / L[i]) : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    d -= L[i];
  }
  return pts[pts.length - 1];
}

const yCache = new WeakMap<Pt[], Float64Array>();
const Y_MIN = -128, Y_N = 1024;

/** Y of a polyline (monotonic in x) at a given x (memoised per integer x). */
export function yAt(pts: Pt[], x: number): number {
  if (Number.isInteger(x) && x >= Y_MIN && x < Y_MIN + Y_N) {
    let c = yCache.get(pts);
    if (!c) { c = new Float64Array(Y_N).fill(NaN); yCache.set(pts, c); }
    const v = c[x - Y_MIN];
    if (v === v) return v;
    const r = yAtRaw(pts, x);
    c[x - Y_MIN] = r;
    return r;
  }
  return yAtRaw(pts, x);
}

function yAtRaw(pts: Pt[], x: number): number {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    if ((x >= ax && x <= bx) || (x >= bx && x <= ax)) return bx === ax ? ay : ay + ((x - ax) / (bx - ax)) * (by - ay);
  }
  return x < pts[0][0] ? pts[0][1] : pts[pts.length - 1][1];
}

export function pointInPoly(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
