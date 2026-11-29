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

// Head items are placed relative to the `head` anchor = top of the round (mascot) head. The sphere center
// is 1.5 units left (SE) / right (NE) of the anchor; head half-widths below the top: +4 -> 11.6,
// +8 -> 15.5, +12 -> 17.7, +16 -> 19.3 (eye line at +19). Hats hide the spout (see Whale.ts).
function drawHead(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  const se = dir === 'se';
  const o = se ? -1.5 : 1.5;
  switch (item) {
    case 'headset': {
      p.ring(o, 15, 20.2, 15.6, 2.2, c('n1'), 12);
      p.ring(o, 15, 20.2, 15.6, 0.9, c('n2'), 4);
      const cups: [number, number][] = se ? [[o - 19.6, 15.5]] : [[o - 19.6, 15.5], [o + 19.4, 15]];
      for (const [x, y] of cups) {
        p.ell(x, y, 3.4, 4.8, c('n1'));
        p.ell(x + 0.5, y + 0.3, 2.2, 3.4, c('n2'));
        p.px(x - 0.6, y - 2.5, c('n3'));
        p.px(x + 0.8, y + 1.7, c('l1'));
      }
      if (se) { p.line(o - 18.5, 20, o - 14, 23, c('n1')); p.ell(o - 13.3, 23.2, 1.3, 1.2, c('c1')); }
      p.pc.outline(c('n0'));
      break;
    }
    case 'cap': {
      dome(p, o, 9.5, 16.8, 10.8, 9.5, [c('l1'), c('l2'), c('d2')]);
      p.rect(o - 17.6, 7.5, 35.2, 2, c('d1'));
      if (se) { p.poly([9, 7, 21.5, 9, 22, 11, 9, 10], c('d2')); p.line(10, 9.8, 21.5, 10.6, c('d1')); }
      else p.poly([8, 2.5, 17, -1, 18.5, 1, 10, 6], c('d2'));
      p.ell(o, -1.6, 1.5, 1.2, c('l0'));
      p.px(o - 6, 1.5, c('l0'));
      p.pc.outline(c('d0'));
      break;
    }
    case 'beanie': {
      dome(p, o, 10, 17.4, 12, 10, [c('i3'), c('i2'), c('i1')]);
      p.rect(o - 18, 7, 36, 3.6, c('i2'));
      for (let x = o - 17; x <= o + 16; x += 2.2) p.rect(x, 7, 0.9, 3.6, c('i1'));
      p.ell(o - 0.5, -3.2, 3.2, 3, c('n5'));
      p.px(o - 1.5, -4.4, c('n6'));
      p.px(o + 0.5, -2, c('n4'));
      p.pc.outline(c('i0'));
      break;
    }
    case 'captain-hat': {
      dome(p, o, 8, 16.8, 9.4, 8, [c('n6'), c('n5'), c('n4')]);
      p.rect(o - 17.6, 4.8, 35.2, 3.4, c('p1'));
      p.rect(o - 17.6, 4.8, 35.2, 0.9, c('p3'));
      p.ell(o + 3, 3.2, 1.9, 1.7, c('l0'));
      p.px(o + 3, 3.2, c('l1'));
      if (se) p.poly([7, 8.2, 19, 9.6, 19, 11.2, 7, 10], c('n0'));
      p.pc.outline(c('p1'));
      break;
    }
    case 'goggles-up': {
      p.ring(o, 10, 18.2, 4.2, 1.5, c('n1'), Infinity, 9.6);
      const lenses: [number, number][] = se ? [[0.5, 9], [12.5, 9.5]] : [[16.5, 9]];
      for (const [x, y] of lenses) {
        p.ell(x, y, 3.9, 3.6, c('n2'));
        p.ell(x, y, 2.7, 2.4, c('i2'));
        p.ell(x + 0.6, y + 0.6, 1.5, 1.3, c('i1'));
        p.px(x - 1, y - 1, c('i4'));
      }
      if (se) p.rect(4.4, 8.7, 4.2, 1, c('n1'));
      p.pc.outline(c('n0'));
      break;
    }
    default:
  }
  return p.pc;
}

// Eye items are placed relative to the `eyes` anchor = midpoint between the eyes (eyes at x = ±7).
// Lenses are always see-through so the big mascot eyes stay readable.
function drawEyes(item: string, dir: WhaleDir, S: number): PixelCanvas {
  const p = new Pen(S);
  if (dir === 'ne') {
    // Back view: only the strap / temple arm is visible.
    if (item === 'glasses' || item === 'round-glasses') p.line(1, -1, 6, -1.5, item === 'glasses' ? c('n0') : c('d0'));
    else {
      const strap = item === 'visor' ? c('i1') : c('n1');
      p.ring(-12, 0, 19.5, 3.5, 1.4, strap, 1);
      if (item === 'visor') { p.rect(6.5, -3, 2, 5, c('i2')); p.px(7, -2.5, c('i4')); }
      else p.ell(7.2, -0.5, 1.6, 2.8, c('n2'));
    }
    return p.pc;
  }
  const eyes: [number, number][] = [[-7, 0], [7, 0]];
  switch (item) {
    case 'glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 5, 4.6, 1, c('n0'));
        p.px(x + 2.6, y - 2.4, c('n5'));
      }
      p.line(-2, -0.8, 2, -0.8, c('n0'));
      p.line(-12, -0.8, -17, -2.2, c('n0'));
      break;
    case 'round-glasses':
      for (const [x, y] of eyes) {
        p.ring(x, y, 5.2, 5.2, 1, c('d0'));
        p.px(x + 2.8, y - 2.6, c('l0'));
      }
      p.line(-1.8, -1.2, 1.8, -1.2, c('d0'));
      p.line(-12.2, -1, -17, -2.2, c('d0'));
      break;
    case 'goggles':
      p.line(-12.5, -0.8, -19, -1.8, c('n1'));
      p.line(-12.5, 0.4, -19, -0.6, c('n1'));
      for (const [x, y] of eyes) {
        p.ring(x, y, 5.8, 5.4, 0.9, c('n0'));
        p.ring(x, y, 5, 4.6, 1.1, c('n2'));
        p.px(x - 3, y - 2.6, c('i4'));
        p.px(x + 3, y + 2.4, c('i3'));
      }
      p.line(-1.4, -0.5, 1.4, -0.5, c('n2'));
      break;
    case 'visor': {
      p.line(-14.5, -0.5, -19, -1.5, c('i0'));
      p.poly([-15, -6, 14.5, -6.4, 15, -4, -15, -3.8], c('i2'));
      p.rect(-14, -5.8, 27, 0.8, c('i4'));
      p.rect(-15, 4.4, 30, 1, c('i1'));
      p.rect(-15.6, -5.6, 1.2, 10.5, c('i1'));
      p.rect(14.4, -5.6, 1.2, 10.5, c('i1'));
      p.px(-12, -2, c('i4')); p.px(-11.5, -1, c('i4')); p.px(11, 1.5, c('i4'));
      p.pc.outline(c('i0'));
      break;
    }
    default:
  }
  return p.pc;
}

function drawFin(item: string, dir: WhaleDir, S: number): PixelCanvas {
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
      if (dir === 'se') {
        // facing the camera the whale looks at the screen: we see the lid's back with a glowing logo
        p.poly([-5, -10, 4, -11.8, 4, -4, -5, -2], c('n3'));
        p.ell(-0.5, -6.8, 1.4, 1.4, c('p6'));
        p.line(-6, -11, 5, -13, c('w3'));
      } else {
        p.poly([-5, -10, 4, -11.8, 4, -4, -5, -2], c('n1'));
        p.line(-4, -8, 1, -9, c('w2'));
        p.line(-4, -6, 3, -7.2, c('l1'));
        p.line(-4, -4, 0, -4.8, c('w3'));
      }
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
