// PROVISIONAL — procedural pixel-art toolkit used to generate placeholder textures at boot.
// Final art (Aseprite atlases) replaces the generated textures without code changes; this file only
// provides low-level drawing helpers that work directly on a 32-bit pixel buffer.

const colorCache = new Map<string, number>();

/** Converts '#RRGGBB' (+ optional alpha 0..255) into a little-endian ABGR uint32. */
export function rgba(hex: string, a = 255): number {
  const key = hex + a;
  let v = colorCache.get(key);
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    v = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    colorCache.set(key, v);
  }
  return v;
}

/** 4x4 ordered (Bayer) dither thresholds in 0..1. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** True with "probability" t at pixel (x, y) using ordered dithering. */
export function dither(x: number, y: number, t: number): boolean {
  return t > BAYER[((y & 3) << 2) | (x & 3)];
}

/** Deterministic PRNG (mulberry32) so generated art is stable between boots. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PixelCanvas {
  readonly w: number;
  readonly h: number;
  readonly px: Uint32Array;
  private readonly buf: ArrayBuffer;

  constructor(w: number, h: number) {
    this.w = Math.max(1, Math.ceil(w));
    this.h = Math.max(1, Math.ceil(h));
    this.buf = new ArrayBuffer(this.w * this.h * 4);
    this.px = new Uint32Array(this.buf);
  }

  set(x: number, y: number, c: number): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }

  get(x: number, y: number): number {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.px[y * this.w + x];
  }

  /** Alpha of the pixel (0 when outside). */
  alpha(x: number, y: number): number {
    return this.get(x, y) >>> 24;
  }

  rect(x: number, y: number, w: number, h: number, c: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }

  hline(x0: number, x1: number, y: number, c: number): void {
    if (x1 < x0) { const t = x0; x0 = x1; x1 = t; }
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }

  vline(x: number, y0: number, y1: number, c: number): void {
    if (y1 < y0) { const t = y0; y0 = y1; y1 = t; }
    for (let y = y0; y <= y1; y++) this.set(x, y, c);
  }

  /** Bresenham line. */
  line(x0: number, y0: number, x1: number, y1: number, c: number): void {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /** Filled polygon sampled at pixel centers. pts = [x0, y0, x1, y1, ...]. */
  poly(pts: number[], c: number | ((x: number, y: number) => number)): void {
    const n = pts.length / 2;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { minY = Math.min(minY, pts[i * 2 + 1]); maxY = Math.max(maxY, pts[i * 2 + 1]); }
    const xs: number[] = [];
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const cy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < n; i++) {
        const ax = pts[i * 2], ay = pts[i * 2 + 1];
        const bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.ceil(xs[k] - 0.5), xb = Math.floor(xs[k + 1] - 0.5);
        for (let x = xa; x <= xb; x++) this.set(x, y, typeof c === 'number' ? c : c(x, y));
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: number | ((x: number, y: number) => number)): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
        if (a * a + b * b <= 1) this.set(x, y, typeof c === 'number' ? c : c(x, y));
      }
    }
  }

  /** Per-pixel shader over a region: returns a color or 0 to skip. */
  shade(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => number): void {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) {
        const c = fn(x, y);
        if (c) this.px[y * this.w + x] = c;
      }
    }
  }

  /** Adds a 1px outline around opaque pixels (4-neighborhood) on transparent pixels. */
  outline(c: number): void {
    const { w, h, px } = this;
    const mark: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[y * w + x] >>> 24) continue;
        if ((x > 0 && px[y * w + x - 1] >>> 24) || (x < w - 1 && px[y * w + x + 1] >>> 24) ||
            (y > 0 && px[(y - 1) * w + x] >>> 24) || (y < h - 1 && px[(y + 1) * w + x] >>> 24)) mark.push(y * w + x);
      }
    }
    for (const i of mark) px[i] = c;
  }

  /** Copies src onto this canvas (alpha-tested, no blending). */
  blit(src: PixelCanvas, dx: number, dy: number, flipX = false): void {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const c = src.px[y * src.w + (flipX ? src.w - 1 - x : x)];
        if (c >>> 24) this.set(dx + x, dy + y, c);
      }
    }
  }

  /** Replaces exact colors (used by palette swaps). */
  swap(from: number[], to: number[]): void {
    for (let i = 0; i < this.px.length; i++) {
      const k = from.indexOf(this.px[i]);
      if (k >= 0) this.px[i] = to[k];
    }
  }

  toCanvas(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w; cv.height = this.h;
    const ctx = cv.getContext('2d')!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(this.buf), this.w, this.h), 0, 0);
    return cv;
  }
}

/** Magenta marker used by the spec to flag provisional assets. */
export const PROVISIONAL_MARK = rgba('#FF00FF');
