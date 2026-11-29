// PROVISIONAL — ocean backdrop (far layer), sea life (fish x3 species, distant whale, glow fish),
// bubbles, sparkles, zzz, steam, light rays and soft light glows used by the lighting layer.

import { P } from '../palette';
import { PixelCanvas, dither, rgba, rng } from './pixel';
import type { FrameSpec } from './atlas';

const c = (k: keyof typeof P) => rgba(P[k]);

/** Far ocean: clean wavy depth bands (no dithering), layered ruins, kelp forest silhouettes. */
export function buildOceanFar(w = 1800, h = 1100): PixelCanvas {
  const pc = new PixelCanvas(w, h);
  const bands = [c('o4'), c('o3'), c('o2'), c('o1'), c('o0')];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // organic reef-like band edges instead of straight horizons
      const wave = Math.sin(x * 0.0055 + y * 0.003) * 34 + Math.sin(x * 0.019 + 1.3) * 10 + Math.sin(x * 0.061) * 3;
      const t = Math.max(0, Math.min(0.999, (y + wave) / h)) * (bands.length - 1);
      pc.px[y * w + x] = bands[Math.floor(t)];
    }
  }
  const r = rng(42);
  // caustic speckles near the top
  for (let i = 0; i < 90; i++) {
    // soft caustic streaks (short horizontal dashes) near the surface
    const x = Math.floor(r() * w), y = Math.floor(r() * h * 0.22), len = 3 + Math.floor(r() * 7);
    pc.hline(x, x + len, y, y < h * 0.1 ? c('o5') : c('o4'));
  }
  // distant ruins: columns and arches, lighter than the deep water (aerial perspective)
  const ruinCol = c('o2'), ruinHi = c('o3');
  const base = Math.floor(h * 0.78);
  for (let i = 0; i < 22; i++) {
    const x = Math.floor(r() * w), cw = 10 + Math.floor(r() * 16), ch = 40 + Math.floor(r() * 120);
    const broken = r() < 0.5;
    for (let y = base - ch; y < h; y++) {
      for (let xx = x; xx < x + cw; xx++) {
        if (broken && y < base - ch + 10 && (xx - x) > (y - (base - ch)) * 1.5) continue;
        pc.set(xx, y, xx < x + 2 ? ruinHi : ruinCol);
      }
    }
    if (r() < 0.5) {
      const span = 30 + Math.floor(r() * 30);
      for (let a = 0; a <= 180; a += 1) {
        const ax = x + cw / 2 + span / 2 - Math.cos((a * Math.PI) / 180) * (span / 2);
        const ay = base - ch - Math.sin((a * Math.PI) / 180) * (span / 3);
        pc.rect(Math.floor(ax), Math.floor(ay), 3, 4, ruinCol);
      }
    }
  }
  // seabed hills + kelp silhouettes
  for (let x = 0; x < w; x++) {
    const hy = base + 30 + Math.sin(x * 0.006) * 24 + Math.sin(x * 0.021) * 9;
    for (let y = Math.floor(hy); y < h; y++) pc.set(x, y, y < hy + 2 ? c('o2') : c('o1'));
  }
  for (let i = 0; i < 70; i++) {
    const x = r() * w, len = 40 + r() * 110, ph = r() * 6;
    const y0 = base + 34 + Math.sin(x * 0.006) * 24;
    const near = i % 3 === 0, col = near ? c('w0') : c('o2'), thick = near ? 3 : 2;
    for (let t = 0; t < len; t++) {
      const kx = Math.floor(x + Math.sin(t * 0.06 + ph) * 4);
      pc.hline(kx, kx + thick - 1, Math.floor(y0 - t), col);
      if (near && t % 14 === 7) pc.hline(kx + thick, kx + thick + 3, Math.floor(y0 - t), col);
      if (near && t % 14 === 0) pc.hline(kx - 3, kx - 1, Math.floor(y0 - t), col);
    }
  }
  return pc;
}

/** Tapered vertical light ray (drawn with additive blending). */
export function buildRay(w = 70, h = 640): PixelCanvas {
  const pc = new PixelCanvas(w, h);
  for (let y = 0; y < h; y++) {
    const t = y / h, half = (w / 2) * (0.35 + t * 0.65), fade = (1 - t) * 0.55;
    for (let x = 0; x < w; x++) {
      const d = Math.abs(x + 0.5 - w / 2) / half;
      if (d > 1) continue;
      if (dither(x, y, fade * (1 - d * d))) pc.set(x, y, c('o7'));
    }
  }
  return pc;
}

/** Smooth radial glow (lighting, not pixel art), white so it can be tinted. */
export function buildGlow(size = 128, squash = 1): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = Math.round(size * squash);
  const ctx = cv.getContext('2d')!;
  ctx.save();
  ctx.scale(1, squash);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  return cv;
}

function fish(body: number, belly: number, fin: number, out: number, len: number, hgt: number, frame: number): PixelCanvas {
  const pc = new PixelCanvas(len + 6, hgt + 4);
  const cx = len * 0.45 + 1, cy = (hgt + 4) / 2;
  pc.ellipse(cx, cy, len * 0.42, hgt / 2, (x, y) => (y > cy + 0.5 ? belly : body));
  const wag = [0, 1, 0, -1][frame];
  pc.poly([cx + len * 0.35, cy, len + 4, cy - hgt / 2 - wag, len + 4, cy + hgt / 2 - wag], fin);
  pc.set(Math.round(cx - len * 0.22), Math.round(cy - 1), c('n0'));
  pc.outline(out);
  return pc;
}

export function buildSeaLifeFrames(): FrameSpec[] {
  const out: FrameSpec[] = [];
  for (let f = 0; f < 4; f++) {
    out.push({ name: `fish-a/${f}`, pc: fish(c('l0'), c('l1'), c('l2'), c('o2'), 8, 5, f) });
    out.push({ name: `fish-b/${f}`, pc: fish(c('w2'), c('w3'), c('w1'), c('o2'), 11, 4, f) });
    out.push({ name: `fish-c/${f}`, pc: fish(c('c0'), c('c2'), c('v3'), c('v1'), 7, 6, f) });
    out.push({ name: `fish-glow/${f}`, pc: fish(c('w3'), c('n6'), c('w2'), c('w1'), 8, 4, f) });
  }
  // Distant whale silhouette, 8 frames (tail beat).
  for (let f = 0; f < 8; f++) {
    const pc = new PixelCanvas(110, 46);
    const beat = Math.sin((f / 8) * Math.PI * 2);
    pc.ellipse(46, 22, 36, 13, (x, y) => (y > 26 ? c('o4') : c('o3')));
    pc.ellipse(80, 22 + beat * 2, 12, 6, c('o3'));
    pc.poly([88, 22 + beat * 3, 106, 12 + beat * 6, 101, 22 + beat * 3, 106, 32 + beat * 6], c('o3'));
    pc.poly([40, 30, 52, 30, 44, 40 + beat * 2], c('o3'));
    pc.set(22, 19, c('o1'));
    for (let x = 18; x < 60; x += 4) pc.set(x, 30, c('o5'));
    out.push({ name: `whale-far/${f}`, pc });
  }
  // Bubbles 6 frames (grow, then pop).
  const sizes = [1, 2, 2.5, 3, 3.5, 2];
  sizes.forEach((r, f) => {
    const pc = new PixelCanvas(10, 10);
    if (f < 5) {
      pc.ellipse(5, 5, r, r, c('o7'));
      if (r > 1.5) pc.ellipse(5, 5, r - 1, r - 1, 0); // hollow ring
      pc.set(4, 4, c('n6'));
    } else {
      pc.set(2, 2, c('o7')); pc.set(7, 2, c('o7')); pc.set(2, 7, c('o7')); pc.set(7, 7, c('o7'));
    }
    out.push({ name: `bubble/${f}`, pc });
  });
  // Sparkle 4f
  for (let f = 0; f < 4; f++) {
    const pc = new PixelCanvas(9, 9), r = [1, 3, 4, 2][f];
    pc.hline(4 - r, 4 + r, 4, c('l0')); pc.vline(4, 4 - r, 4 + r, c('l0'));
    pc.set(4, 4, c('n6'));
    out.push({ name: `sparkle/${f}`, pc });
  }
  // zzz 4f
  for (let f = 0; f < 4; f++) {
    const pc = new PixelCanvas(12, 14);
    const z = (x: number, y: number, s: number) => { pc.hline(x, x + s, y, c('n5')); pc.line(x + s, y, x, y + s, c('n5')); pc.hline(x, x + s, y + s, c('n5')); };
    z(1, 9 - (f % 2), 3);
    if (f >= 1) z(6, 4 - (f % 2), 2);
    if (f >= 2) z(9, 0, 2);
    out.push({ name: `zzz/${f}`, pc });
  }
  // steam 4f
  for (let f = 0; f < 4; f++) {
    const pc = new PixelCanvas(10, 18);
    for (let t = 0; t < 14; t++) {
      if ((t + f * 3) % 7 > 4) continue;
      pc.set(Math.round(5 + Math.sin(t * 0.6 + f) * 2), 16 - t, t > 9 ? c('n4') : c('n5'));
    }
    out.push({ name: `steam/${f}`, pc });
  }
  return out;
}
