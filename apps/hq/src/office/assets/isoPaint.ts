// PROVISIONAL — isometric painter: fills top faces and vertical planes of boxes by inverse-projecting
// every pixel center, so shapes are exact 2:1 iso at any tile scale (k = tileWidth / 64).

import { PixelCanvas } from './pixel';

export type PlaneFn = (a: number, b: number, x: number, y: number) => number;

export class Iso {
  constructor(public pc: PixelCanvas, public ox: number, public oy: number, public k = 1) {}

  sx(u: number, v: number): number { return this.ox + (u - v) * 32 * this.k; }
  sy(u: number, v: number, z = 0): number { return this.oy + (u + v) * 16 * this.k - z * this.k; }

  private bounds(pts: [number, number, number][]): [number, number, number, number] {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [u, v, z] of pts) {
      const x = this.sx(u, v), y = this.sy(u, v, z);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return [Math.floor(x0) - 1, Math.floor(y0) - 1, Math.ceil(x1) + 1, Math.ceil(y1) + 1];
  }

  /** Horizontal face at height z. fn(u, v) */
  top(u0: number, v0: number, u1: number, v1: number, z: number, fn: PlaneFn | number): void {
    const k = this.k;
    const [x0, y0, x1, y1] = this.bounds([[u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z]]);
    this.pc.shade(x0, y0, x1, y1, (x, y) => {
      const a = (x + 0.5 - this.ox) / (32 * k), b = (y + 0.5 - this.oy + z * k) / (16 * k);
      const u = (a + b) / 2, v = (b - a) / 2;
      if (u < u0 || u > u1 || v < v0 || v > v1) return 0;
      return typeof fn === 'number' ? fn : fn(u, v, x, y);
    });
  }

  /** Vertical plane v = V (faces +v, the front-left face). fn(u, z) */
  faceV(V: number, u0: number, u1: number, z0: number, z1: number, fn: PlaneFn | number): void {
    const k = this.k;
    const [x0, y0, x1, y1] = this.bounds([[u0, V, z0], [u1, V, z0], [u1, V, z1], [u0, V, z1]]);
    this.pc.shade(x0, y0, x1, y1, (x, y) => {
      const u = (x + 0.5 - this.ox) / (32 * k) + V;
      if (u < u0 || u > u1) return 0;
      const z = (this.oy + (u + V) * 16 * k - (y + 0.5)) / k;
      if (z < z0 || z > z1) return 0;
      return typeof fn === 'number' ? fn : fn(u, z, x, y);
    });
  }

  /** Vertical plane u = U (faces +u, the front-right face). fn(v, z) */
  faceU(U: number, v0: number, v1: number, z0: number, z1: number, fn: PlaneFn | number): void {
    const k = this.k;
    const [x0, y0, x1, y1] = this.bounds([[U, v0, z0], [U, v1, z0], [U, v1, z1], [U, v0, z1]]);
    this.pc.shade(x0, y0, x1, y1, (x, y) => {
      const v = U - (x + 0.5 - this.ox) / (32 * k);
      if (v < v0 || v > v1) return 0;
      const z = (this.oy + (U + v) * 16 * k - (y + 0.5)) / k;
      if (z < z0 || z > z1) return 0;
      return typeof fn === 'number' ? fn : fn(v, z, x, y);
    });
  }

  /** Solid box with lit left face, darker right face and a 1px light rim on the top's front edges. */
  box(u0: number, v0: number, u1: number, v1: number, z0: number, z1: number,
      top: number, left: number, right: number, rim?: number): void {
    this.faceV(v1, u0, u1, z0, z1, left);
    this.faceU(u1, v0, v1, z0, z1, right);
    const k = this.k;
    this.top(u0, v0, u1, v1, z1, (u, v) => {
      if (rim !== undefined && ((v1 - v) * 16 * k < 1.1 || (u1 - u) * 16 * k < 1.1)) return rim;
      return top;
    });
  }

  /** Writes text pixels onto plane v=V (reads left-to-right along +u). */
  textV(V: number, u0: number, zTop: number, glyphPx: (fn: (tx: number, ty: number) => void) => void, color: number): void {
    const k = this.k;
    glyphPx((tx, ty) => {
      const u = u0 + (tx + 0.5) / (32 * k);
      const x = Math.floor(this.sx(u, V)), y = Math.floor(this.sy(u, V, zTop - ty));
      this.pc.set(x, y, color);
    });
  }

  /** Writes text pixels onto plane u=U (reads left-to-right along -v). */
  textU(U: number, v0: number, zTop: number, glyphPx: (fn: (tx: number, ty: number) => void) => void, color: number): void {
    const k = this.k;
    glyphPx((tx, ty) => {
      const v = v0 - (tx + 0.5) / (32 * k);
      const x = Math.floor(this.sx(U, v)), y = Math.floor(this.sy(U, v, zTop - ty));
      this.pc.set(x, y, color);
    });
  }
}

/** Canvas sized for a footprint fw x fd with `height` px above the floor; pivot = bottom vertex. */
export function propCanvas(fw: number, fd: number, height: number, k = 1, margin = 2): { pc: PixelCanvas; iso: Iso; pivot: [number, number] } {
  const w = Math.ceil((fw + fd) * 32 * k) + margin * 2;
  const h = Math.ceil((fw + fd) * 16 * k + height * k) + margin * 2;
  const pc = new PixelCanvas(w, h);
  const ox = fd * 32 * k + margin, oy = height * k + margin;
  const iso = new Iso(pc, ox, oy, k);
  return { pc, iso, pivot: [Math.round(iso.sx(fw, fd)), Math.round(iso.sy(fw, fd))] };
}
