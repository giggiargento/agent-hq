// PROVISIONAL — accessory atlas (PIXEL-ART-SPEC §6). One frame per accessory and drawn direction:
// `{slot}-{item}/{se|ne}`, pivot = the anchor point (head / eyes / fin) the frame attaches to.
// Shapes are described in design units (64px whale) and rasterized at the requested size.

import { P } from '../palette';
import { PixelCanvas, rgba } from './pixel';
import type { FrameSpec } from './atlas';
import type { WhaleDir } from './whale';

export const HEAD_ITEMS = ['headset', 'cap', 'beanie', 'captain-hat', 'goggles-up'] as const;
export const EYES_ITEMS = ['glasses', 'round-glasses', 'goggles', 'visor'] as const;
export const FIN_ITEMS = ['mug', 'clipboard', 'laptop', 'book'] as const;

const BOX = 40; // design units, pivot at the center

class Pen {
  readonly pc: PixelCanvas;
  readonly f: number;
  readonly o: number;
  constructor(S: number) {
    this.f = S / 64;
    const size = Math.round(BOX * this.f);
    this.pc = new PixelCanvas(size, size);
    this.o = Math.round((BOX / 2) * this.f);
  }
  X(x: number) { return this.o + x * this.f; }
  Y(y: number) { return this.o + y * this.f; }
  ell(cx: number, cy: number, rx: number, ry: number, c: number | ((x: number, y: number) => number)) {
    this.pc.ellipse(this.X(cx), this.Y(cy), Math.max(0.7, rx * this.f), Math.max(0.7, ry * this.f), c);
  }
  /** Ring between two ellipses, optionally restricted to y <= cut (design units). */
  ring(cx: number, cy: number, rx: number, ry: number, t: number, c: number, cut = Infinity) {
    const f = this.f, th = Math.max(1, t * f);
    const X = this.X(cx), Y = this.Y(cy), RX = rx * f, RY = ry * f;
    this.pc.shade(X - RX - 1, Y - RY - 1, X + RX + 2, Math.min(Y + RY + 2, this.Y(cut)), (x, y) => {
      const a = (x + 0.5 - X) / RX, b = (y + 0.5 - Y) / RY;
      const a2 = (x + 0.5 - X) / Math.max(0.5, RX - th), b2 = (y + 0.5 - Y) / Math.max(0.5, RY - th);
      return a * a + b * b <= 1 && a2 * a2 + b2 * b2 > 1 ? c : 0;
    });
  }
  rect(x: number, y: number, w: number, h: number, c: number) {
    const x0 = Math.round(this.X(x)), y0 = Math.round(this.Y(y));
    const x1 = Math.round(this.X(x + w)), y1 = Math.round(this.Y(y + h));
    this.pc.rect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0), c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: number) {
    this.pc.line(this.X(x0), this.Y(y0), this.X(x1), this.Y(y1), c);
  }
  px(x: number, y: number, c: number) { this.pc.set(this.X(x), this.Y(y), c); }
  poly(pts: number[], c: number) { this.pc.poly(pts.map((v, i) => (i % 2 ? this.Y(v) : this.X(v))), c); }
}

const c = (k: keyof typeof P) => rgba(P[k]);

function drawHead(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  const se = dir === 'se';
  switch (item) {
    case 'headset': {
      p.ring(-1, 9, 17, 13, 2.2, c('n1'), 9);
      p.ring(-1, 9, 17, 13, 1, c('n2'), 2);
      const cups: [number, number, number][] = se ? [[-16.5, 11, 1]] : [[-16.5, 11, 1], [15.5, 11, 0.8]];
      for (const [x, y, s] of cups) {
        p.ell(x, y, 3.6 * s, 5 * s, c('n1'));
        p.ell(x + 0.6, y, 2.4 * s, 3.6 * s, c('n2'));
        p.px(x - 0.5, y - 2.5, c('n3'));
        p.px(x + 1.5, y + 1.5, c('l1'));
      }
      if (se) { p.line(-15, 15.5, -8, 20, c('n1')); p.ell(-7, 20, 1.4, 1.4, c('c1')); }
      p.pc.outline(c('n0'));
      break;
    }
    case 'cap': {
      const dome = (x: number, y: number) => {
        const lx = (x - p.X(-2)) / (12 * p.f);
        return lx < -0.35 ? c('l1') : lx > 0.45 ? c('d2') : c('l2');
      };
      p.pc.shade(p.X(-14), p.Y(-6), p.X(11), p.Y(4.5), (x, y) => {
        const a = (x + 0.5 - p.X(-2)) / (12 * p.f), b = (y + 0.5 - p.Y(4)) / (9 * p.f);
        return a * a + b * b <= 1 ? dome(x, y) : 0;
      });
      if (se) p.poly([6, 1.5, 17, 3.5, 17, 6, 6, 5], c('d2'));
      else p.poly([6, 0, 13, -1.5, 13, 1, 6, 3], c('d2'));
      p.rect(-14, 3, 22, 1.6, c('d1'));
      p.px(-2, -5, c('l0'));
      p.pc.outline(c('d0'));
      break;
    }
    case 'beanie': {
      p.pc.shade(p.X(-15), p.Y(-6), p.X(12), p.Y(6), (x, y) => {
        const a = (x + 0.5 - p.X(-2)) / (13 * p.f), b = (y + 0.5 - p.Y(5)) / (10 * p.f);
        if (a * a + b * b > 1) return 0;
        return a < -0.4 ? c('w3') : a > 0.4 ? c('w1') : c('w2');
      });
      for (let x = -14; x <= 10; x += 2) p.rect(x, 2, 1, 3.5, c('w1'));
      p.ell(-3, -6, 3, 3, c('n5'));
      p.px(-4, -7, c('n6'));
      p.pc.outline(c('w0'));
      break;
    }
    case 'captain-hat': {
      p.pc.shade(p.X(-14), p.Y(-6), p.X(11), p.Y(4), (x, y) => {
        const a = (x + 0.5 - p.X(-2)) / (12 * p.f), b = (y + 0.5 - p.Y(3)) / (8 * p.f);
        if (a * a + b * b > 1) return 0;
        return a > 0.45 ? c('n4') : c('n5');
      });
      p.rect(-14, 0.5, 24, 3, c('n1'));
      p.rect(-3, 0.5, 3, 2, c('l0'));
      if (se) p.poly([5, 3, 15, 4.5, 15, 6.5, 5, 5.5], c('n0'));
      p.pc.outline(c('n1'));
      break;
    }
    case 'goggles-up': {
      p.ring(-1, 8, 17.5, 5, 1.5, c('n1'), 9);
      const lenses: [number, number][] = se ? [[-3, 4], [6.5, 4.5]] : [[-6, 4], [3, 4]];
      for (const [x, y] of lenses) {
        p.ell(x, y, 4.2, 4, c('n2'));
        p.ell(x, y, 2.8, 2.7, c('w2'));
        p.px(x - 1, y - 1, c('w3'));
      }
      p.pc.outline(c('n0'));
      break;
    }
    default:
  }
  return p.pc;
}

function drawEyes(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  if (dir === 'ne') {
    // Back view: only the strap / temple arm is visible.
    if (item === 'glasses' || item === 'round-glasses') p.line(3, 0, 9, -1, c('n0'));
    else {
      const strap = item === 'visor' ? c('w1') : c('n1');
      p.ring(-12, 2, 21, 4, 1.6, strap, 2.5);
      if (item === 'visor') { p.rect(7, -2.5, 2.5, 5, c('w2')); p.px(8, -2, c('w3')); }
      else p.ell(8.5, 0.5, 1.8, 3, c('n2'));
    }
    return p.pc;
  }
  const eyes: [number, number][] = [[-5.5, 0], [5.5, 0]];
  switch (item) {
    case 'glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 4.4, 3.8, 1, c('n0'));
        p.px(x - 2.5, y - 2, c('n6'));
      }
      p.line(-1.3, -0.5, 1.3, -0.5, c('n0'));
      p.line(-10, -1, -14, -2, c('n0'));
      break;
    case 'round-glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 4.2, 4.2, 1, c('d0'));
        p.px(x - 2, y - 2.2, c('n6'));
      }
      p.line(-1.3, -1, 1.3, -1, c('d0'));
      p.line(-9.5, -1, -14, -2, c('d0'));
      break;
    case 'goggles':
      p.line(-10, -0.5, -17, -1, c('n1'));
      p.line(-10, 0.5, -17, 0, c('n1'));
      for (const [x, y] of eyes) {
        p.ell(x, y, 4.8, 4.4, c('n2'));
        p.ell(x, y, 3.4, 3.1, c('w1'));
        p.ell(x - 0.6, y - 0.6, 2, 1.8, c('w2'));
        p.px(x - 1.5, y - 1.5, c('w3'));
      }
      p.pc.outline(c('n0'));
      break;
    case 'visor': {
      p.line(-12, 0, -17, -1, c('w0'));
      p.poly([-12, -3, 11, -3.5, 12.5, -1, 11, 3.5, -12, 3, -13, 0], c('w2'));
      p.rect(-11, -2.5, 21, 1, c('w3'));
      p.rect(-11, 2, 21, 1, c('w1'));
      p.px(-8, -1, c('n6'));
      p.pc.outline(c('w0'));
      break;
    }
    default:
  }
  return p.pc;
}

function drawFin(item: string, _dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  switch (item) {
    case 'mug':
      p.rect(-2, -8, 7, 8, c('n5'));
      p.rect(3, -8, 2, 8, c('n4'));
      p.rect(-2, -5, 7, 2, c('c1'));
      p.rect(-1, -8, 5, 1, c('d1'));
      p.ring(6, -4.5, 2.4, 2.5, 1, c('n4'));
      p.pc.outline(c('n2'));
      break;
    case 'clipboard':
      p.rect(-4, -13, 10, 13, c('d2'));
      p.rect(-3, -11, 8, 10, c('n5'));
      for (let y = -9; y <= -3; y += 2) p.rect(-2, y, 5, 1, c('n3'));
      p.rect(-1, -14, 4, 2, c('n3'));
      p.pc.outline(c('d0'));
      break;
    case 'laptop':
      p.poly([-6, -11, 5, -13, 5, -3, -6, -1], c('n2'));
      p.poly([-5, -10, 4, -11.8, 4, -4, -5, -2], c('n1'));
      p.line(-4, -8, 1, -9, c('w2'));
      p.line(-4, -6, 3, -7.2, c('l1'));
      p.line(-4, -4, 0, -4.8, c('w3'));
      p.poly([-6, -1, 5, -3, 9, -1, -2, 1.5], c('n3'));
      p.pc.outline(c('n0'));
      break;
    case 'book':
      p.rect(-4, -11, 9, 11, c('v2'));
      p.rect(-4, -11, 2, 11, c('v3'));
      p.rect(4, -10, 1, 9, c('n5'));
      p.rect(0, -7, 4, 2, c('l1'));
      p.pc.outline(c('v0'));
      break;
    default:
  }
  return p.pc;
}

/** Builds the accessories atlas at size S (frames: `head-headset/se`, `eyes-visor/ne`, `fin-mug/se`, ...). */
export function buildAccessoryFrames(S: number): FrameSpec[] {
  const out: FrameSpec[] = [];
  const piv = Math.round((BOX / 2) * (S / 64));
  for (const dir of ['se', 'ne'] as const) {
    for (const it of HEAD_ITEMS) out.push({ name: `head-${it}/${dir}`, pc: drawHead(it, dir, S), pivot: [piv, piv] });
    for (const it of EYES_ITEMS) out.push({ name: `eyes-${it}/${dir}`, pc: drawEyes(it, dir, S), pivot: [piv, piv] });
    for (const it of FIN_ITEMS) out.push({ name: `fin-${it}/${dir}`, pc: drawFin(it, dir, S), pivot: [piv, piv] });
  }
  return out;
}
