// Iso painting for furniture volumes in station (world) pixels: 2:1 dimetric, 1 unit along u/v = 1 px in x.
// u runs screen down-right, v runs screen down-left, z is up. Visible faces of a box: top, +v face ("left",
// lit) and +u face ("right", shaded). Face painters receive local face coordinates for detailing.

import { Layer, Mask, type Pt } from './raster';

export class Iso {
  constructor(public ox: number, public oy: number) {}
  p(u: number, v: number, z = 0): Pt { return [this.ox + u - v, this.oy + (u + v) / 2 - z]; }
  /** Screen y of the front-most ground corner of a footprint (depth sort key). */
  front(u: number, v: number, du: number, dv: number): number { return this.p(u + du, v + dv)[1]; }
}

export interface BoxSpec { u: number; v: number; du: number; dv: number; h: number; z?: number }
export interface BoxPaint {
  /** top face: local (a, b) in [0,du]x[0,dv] */
  top?: (a: number, b: number, x: number, y: number) => number;
  /** +v face (left, lit): local (a, z) in [0,du]x[0,h] */
  left?: (a: number, z: number, x: number, y: number) => number;
  /** +u face (right, shaded): local (b, z) in [0,dv]x[0,h] */
  right?: (b: number, z: number, x: number, y: number) => number;
  outline?: number | null;
  /** 1px highlight color along the top-front edges */
  edge?: number;
}

export interface BoxMasks { top: Mask; left: Mask; right: Mask; all: Mask }

/** Paints an iso box; returns the face masks (for later detailing). */
export function isoBox(L: Layer, iso: Iso, b: BoxSpec, paint: BoxPaint): BoxMasks {
  const z0 = b.z ?? 0, z1 = z0 + b.h;
  const { u, v, du, dv } = b;
  const P = (uu: number, vv: number, zz: number) => iso.p(uu, vv, zz);
  const fl = (pts: Pt[]) => pts.flatMap((p) => p);
  const top = new Mask(L.w, L.h).poly(fl([P(u, v, z1), P(u + du, v, z1), P(u + du, v + dv, z1), P(u, v + dv, z1)]));
  const left = new Mask(L.w, L.h).poly(fl([P(u, v + dv, z1), P(u + du, v + dv, z1), P(u + du, v + dv, z0), P(u, v + dv, z0)]));
  const right = new Mask(L.w, L.h).poly(fl([P(u + du, v, z1), P(u + du, v + dv, z1), P(u + du, v + dv, z0), P(u + du, v, z0)]));
  left.sub(top); right.sub(top); right.sub(left);
  const ox = iso.ox, oy = iso.oy;
  if (paint.left && b.h > 0) L.fill(left, (x, y) => {
    const V = v + dv;
    const uu = x + 0.5 - ox + V;
    const zz = oy + (uu + V) / 2 - (y + 0.5);
    return paint.left!(uu - u, zz - z0, x, y);
  });
  if (paint.right && b.h > 0) L.fill(right, (x, y) => {
    const U = u + du;
    const vv = U - (x + 0.5 - ox);
    const zz = oy + (U + vv) / 2 - (y + 0.5);
    return paint.right!(vv - v, zz - z0, x, y);
  });
  if (paint.top) L.fill(top, (x, y) => {
    const a = x + 0.5 - ox, c = 2 * (y + 0.5 - oy + z1);
    const uu = (a + c) / 2, vv = (c - a) / 2;
    return paint.top!(uu - u, vv - v, x, y);
  });
  const all = top.clone().or(left).or(right);
  if (paint.edge !== undefined) {
    // highlight the two top front edges
    const a = P(u, v + dv, z1), c = P(u + du, v + dv, z1), d = P(u + du, v, z1);
    L.line(a[0], a[1], c[0], c[1], paint.edge);
    L.line(c[0], c[1], d[0], d[1], paint.edge);
  }
  if (paint.outline !== null && paint.outline !== undefined) L.outlineMask(all, paint.outline);
  return { top, left, right, all };
}

/** Iso ellipse (a circle on the ground plane, or at height z). */
export function isoDisc(iso: Iso, cu: number, cv: number, r: number, z: number, m: Mask): Mask {
  const [cx, cy] = iso.p(cu, cv, z);
  return m.ellipse(cx, cy, r * 1.414, r * 0.707);
}
