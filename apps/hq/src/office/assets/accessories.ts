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
  ring(cx: number, cy: number, rx: number, ry: number, t: number, c: number, cut = Infinity, from = -Infinity) {
    const f = this.f, th = Math.max(1, t * f);
    const X = this.X(cx), Y = this.Y(cy), RX = rx * f, RY = ry * f;
    this.pc.shade(X - RX - 1, Math.max(Y - RY - 1, this.Y(from)), X + RX + 2, Math.min(Y + RY + 2, this.Y(cut)), (x, y) => {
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

/** Shaded dome (hats): 3 tones lit from the top-left, optionally cut below `cut` (design units). */
function dome(p: Pen, cx: number, cy: number, rx: number, ry: number, cut: number, tones: [number, number, number]): void {
  const X = p.X(cx), Y = p.Y(cy), RX = rx * p.f, RY = ry * p.f;
  p.pc.shade(X - RX - 1, Y - RY - 1, X + RX + 1, Math.min(p.Y(cut), Y + RY + 1), (x, y) => {
    const a = (x + 0.5 - X) / RX, b = (y + 0.5 - Y) / RY;
    if (a * a + b * b > 1) return 0;
    const I = -a * 0.55 - b * 0.6 + Math.sqrt(Math.max(0, 1 - a * a - b * b)) * 0.55;
    return I > 0.62 ? tones[0] : I > 0.12 ? tones[1] : tones[2];
  });
}

// Head items are placed relative to the `head` anchor = top of the dome. Measured head half-widths
// (64-unit design space): y+4 -> 10.7, y+8 -> 13.9, y+12 -> 15.9, y+16 (eye line) -> 17.
function drawHead(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  const se = dir === 'se';
  switch (item) {
    case 'headset': {
      p.ring(-1, 13, 16.6, 13.6, 2.2, c('n1'), 11);
      p.ring(-1, 13, 16.6, 13.6, 0.9, c('n2'), 3);
      const cups: [number, number][] = se ? [[-15.6, 13.5]] : [[-15.6, 13.5], [15.2, 13]];
      for (const [x, y] of cups) {
        p.ell(x, y, 3.3, 4.6, c('n1'));
        p.ell(x + 0.5, y + 0.3, 2.1, 3.3, c('n2'));
        p.px(x - 0.6, y - 2.4, c('n3'));
        p.px(x + 0.8, y + 1.6, c('l1'));
      }
      if (se) { p.line(-14.5, 17.8, -10.5, 21, c('n1')); p.ell(-9.8, 21.2, 1.3, 1.2, c('c1')); }
      p.pc.outline(c('n0'));
      break;
    }
    case 'cap': {
      dome(p, -1, 8, 13.6, 9.6, 8, [c('l1'), c('l2'), c('d2')]);
      p.rect(-14.4, 6, 27, 2, c('d1'));
      if (se) { p.poly([7, 5.5, 17.5, 7.2, 18, 9.2, 7, 8.4], c('d2')); p.line(8, 8.2, 17.5, 9, c('d1')); }
      else p.poly([6, 1.5, 14, -1.5, 15.5, 0.5, 8, 5], c('d2'));
      p.ell(-1, -1.3, 1.4, 1.1, c('l0'));
      p.px(-6, 1, c('l0'));
      p.pc.outline(c('d0'));
      break;
    }
    case 'beanie': {
      dome(p, -1, 8.5, 14.2, 10.8, 8.5, [c('w3'), c('w2'), c('w1')]);
      p.rect(-15, 5.5, 28.5, 3.4, c('w2'));
      for (let x = -14; x <= 12; x += 2.2) p.rect(x, 5.5, 0.9, 3.4, c('w1'));
      p.ell(-1.5, -3.2, 3, 2.8, c('n5'));
      p.px(-2.5, -4.4, c('n6'));
      p.px(-0.5, -2, c('n4'));
      p.pc.outline(c('w0'));
      break;
    }
    case 'captain-hat': {
      dome(p, -1, 6.5, 13.6, 8.2, 6.5, [c('n6'), c('n5'), c('n4')]);
      p.rect(-14.4, 3.8, 27, 3.2, c('n1'));
      p.rect(-14.4, 3.8, 27, 0.9, c('n2'));
      p.ell(2, 2.5, 1.8, 1.6, c('l0'));
      p.px(2, 2.5, c('l1'));
      if (se) p.poly([5, 6.8, 15.5, 8.2, 15.5, 9.8, 5, 8.6], c('n0'));
      p.pc.outline(c('n1'));
      break;
    }
    case 'goggles-up': {
      p.ring(-1, 8.5, 15.8, 3.8, 1.5, c('n1'), Infinity, 8.2);
      const lenses: [number, number][] = se ? [[3.5, 7.5], [12, 8]] : [[13.5, 7.5]];
      for (const [x, y] of lenses) {
        p.ell(x, y, 3.7, 3.4, c('n2'));
        p.ell(x, y, 2.5, 2.2, c('w2'));
        p.ell(x + 0.6, y + 0.6, 1.4, 1.2, c('w1'));
        p.px(x - 1, y - 1, c('w3'));
      }
      if (se) p.rect(7.2, 7.2, 1.2, 1, c('n1'));
      p.pc.outline(c('n0'));
      break;
    }
    default:
  }
  return p.pc;
}

// Eye items are placed relative to the `eyes` anchor = midpoint between the eyes (eyes at x = ±5.5).
// Lenses are always see-through so the eyes and blush stay readable.
function drawEyes(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  if (dir === 'ne') {
    // Back view: only the strap / temple arm is visible.
    if (item === 'glasses' || item === 'round-glasses') p.line(1, -1, 6, -1.5, item === 'glasses' ? c('n0') : c('d0'));
    else {
      const strap = item === 'visor' ? c('w1') : c('n1');
      p.ring(-12, 0, 18.5, 3.5, 1.4, strap, 1);
      if (item === 'visor') { p.rect(5.5, -3, 2, 5, c('w2')); p.px(6, -2.5, c('w3')); }
      else p.ell(6.2, -0.5, 1.6, 2.8, c('n2'));
    }
    return p.pc;
  }
  const eyes: [number, number][] = [[-5.5, 0], [5.5, 0]];
  switch (item) {
    case 'glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 3.9, 3.5, 1, c('n0'));
        p.px(x + 1.9, y - 1.6, c('n5'));
      }
      p.line(-1.5, -0.6, 1.5, -0.6, c('n0'));
      p.line(-9.4, -0.6, -14, -2, c('n0'));
      break;
    case 'round-glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 4, 4, 1, c('d0'));
        p.px(x + 2, y - 1.8, c('l0'));
      }
      p.line(-1.5, -1, 1.5, -1, c('d0'));
      p.line(-9.5, -0.8, -14, -2, c('d0'));
      break;
    case 'goggles':
      p.line(-10, -0.8, -17, -1.6, c('n1'));
      p.line(-10, 0.4, -17, -0.4, c('n1'));
      for (const [x, y] of eyes) {
        p.ring(x, y, 4.7, 4.3, 0.9, c('n0'));
        p.ring(x, y, 3.9, 3.5, 1.1, c('n2'));
        p.px(x - 2.2, y - 1.8, c('w3'));
        p.px(x + 2.2, y + 1.6, c('w2'));
      }
      p.line(-1, -0.5, 1, -0.5, c('n2'));
      break;
    case 'visor': {
      p.line(-12, -0.5, -17, -1.5, c('w0'));
      p.poly([-12.5, -4.8, 12, -5.2, 12.5, -3, -12.5, -2.8], c('w2'));
      p.rect(-11.5, -4.6, 22, 0.8, c('w3'));
      p.rect(-12.5, 3, 25, 1, c('w1'));
      p.rect(-13, -4.5, 1.2, 8.5, c('w1'));
      p.rect(11.8, -4.5, 1.2, 8.5, c('w1'));
      p.px(-9.5, -1.5, c('w3')); p.px(-9, -0.5, c('w3')); p.px(9, 1, c('w3'));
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
