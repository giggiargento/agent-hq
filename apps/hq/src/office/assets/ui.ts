// PROVISIONAL — world UI: 16x16 bubble icons (`world-ui` atlas: `icon-{name}`), selection ring (4f),
// contact shadow, status badges, pause icon, expansion-zone marker; plus cached runtime composites
// for bubbles with text and name tags (drawn with the pixel font).

import Phaser from 'phaser';
import { P } from '../palette';
import { PixelCanvas, rgba } from './pixel';
import { drawText, measure } from './font';
import { registerImage, type FrameSpec } from './atlas';
import { propCanvas } from './isoPaint';
import type { BubbleIcon } from '../contract';

const c = (k: keyof typeof P) => rgba(P[k]);

export const ICONS: BubbleIcon[] = ['think', 'code', 'linear', 'calendar', 'figma', 'doc', 'search', 'delegate', 'wait', 'alert', 'check', 'zzz', 'approval', 'chat', 'meeting', 'tool'];

function thick(pc: PixelCanvas, pts: number[], col: number): void {
  for (let i = 0; i + 3 < pts.length; i += 2) {
    pc.line(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], col);
    pc.line(pts[i] + 1, pts[i + 1], pts[i + 2] + 1, pts[i + 3], col);
  }
}

function icon(name: BubbleIcon): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  switch (name) {
    case 'think':
      pc.ellipse(8, 6.5, 5, 5, c('l0'));
      pc.ellipse(9, 7.5, 3, 3, c('l1'));
      pc.ellipse(8, 6.5, 3.2, 3.2, c('l0'));
      pc.set(6, 4, c('n6')); pc.set(6, 5, c('n6')); pc.set(7, 4, c('n6'));
      pc.rect(6, 11, 5, 1, c('n3')); pc.rect(6, 12, 5, 1, c('n2')); pc.rect(6, 13, 5, 1, c('n3')); pc.rect(7, 14, 3, 1, c('n2'));
      break;
    case 'code':
      thick(pc, [5, 4, 1, 8, 5, 12], c('p2'));
      thick(pc, [10, 4, 14, 8, 10, 12], c('p2'));
      pc.line(9, 3, 6, 13, c('p5'));
      break;
    case 'linear':
      // purple disc with three diagonal light stripes
      pc.ellipse(8, 8, 6.5, 6.5, (x, y) => ((x + y) % 4 === 0 && x + y > 6 && x + y < 22 ? c('n5') : c('v2')));
      break;
    case 'calendar':
      pc.rect(2, 3, 12, 11, c('n5'));
      pc.rect(2, 3, 12, 3, c('c1'));
      pc.set(5, 2, c('n1')); pc.set(10, 2, c('n1')); pc.set(5, 3, c('n1')); pc.set(10, 3, c('n1'));
      for (let y = 8; y <= 12; y += 2) for (let x = 4; x <= 12; x += 2) pc.set(x, y, c('n3'));
      pc.rect(8, 10, 2, 2, c('c1'));
      break;
    case 'figma':
      pc.ellipse(6, 3.5, 2.5, 2.5, c('l2')); pc.ellipse(10, 3.5, 2.5, 2.5, c('c1'));
      pc.ellipse(6, 8, 2.5, 2.5, c('v3')); pc.ellipse(10, 8, 2.5, 2.5, c('o6'));
      pc.ellipse(6, 12.5, 2.5, 2.5, c('g1'));
      pc.rect(6, 1, 2, 14, 0);
      for (let y = 1; y < 15; y++) { const l = pc.get(5, y); if (l) pc.set(6, y, l); const r = pc.get(9, y) || pc.get(8, y); if (r && y < 11) pc.set(7, y, r); }
      break;
    case 'doc':
      pc.poly([3, 1, 10, 1, 13, 4, 13, 15, 3, 15], c('n5'));
      pc.poly([10, 1, 13, 4, 10, 4], c('n3'));
      for (let y = 6; y <= 12; y += 2) pc.hline(5, y === 12 ? 8 : 11, y, c('o4'));
      break;
    case 'search':
      pc.ellipse(6.5, 6.5, 5, 5, c('o4'));
      pc.ellipse(6.5, 6.5, 3.2, 3.2, c('o7'));
      pc.set(5, 5, c('n6'));
      thick(pc, [10, 10, 13, 13], c('n1'));
      pc.line(10, 11, 13, 14, c('n1'));
      break;
    case 'delegate':
      pc.ellipse(3.5, 8, 2.5, 2.5, c('l1'));
      thick(pc, [6, 8, 12, 8], c('o4'));
      thick(pc, [9, 4, 13, 8, 9, 12], c('o4'));
      break;
    case 'wait':
      pc.rect(3, 1, 10, 2, c('d1')); pc.rect(3, 13, 10, 2, c('d1'));
      pc.poly([4, 3, 12, 3, 8, 8], c('o7')); pc.poly([4, 13, 12, 13, 8, 8], c('o7'));
      pc.poly([5.5, 4, 10.5, 4, 8, 6.5], c('l1')); pc.poly([5, 13, 11, 13, 8, 10.5], c('l1'));
      pc.vline(8, 7, 11, c('l1'));
      break;
    case 'alert':
      pc.poly([8, 1, 15, 14, 1, 14], c('l2'));
      pc.poly([8, 3.5, 13.2, 13, 2.8, 13], c('l1'));
      pc.rect(7, 5, 2, 5, c('n0')); pc.rect(7, 11, 2, 1, c('n0'));
      break;
    case 'check':
      thick(pc, [2, 8, 6, 12, 13, 3], c('g1'));
      pc.line(2, 9, 6, 13, c('g0')); pc.line(6, 13, 14, 3, c('g0'));
      break;
    case 'zzz': {
      const z = (x: number, y: number, s: number) => { pc.hline(x, x + s, y, c('o5')); pc.line(x + s, y, x, y + s, c('o5')); pc.hline(x, x + s, y + s, c('o5')); };
      z(1, 8, 5); z(8, 4, 4); z(12, 1, 2);
      break;
    }
    case 'approval':
      pc.rect(6, 1, 4, 9, c('c1')); pc.rect(6, 1, 1, 9, c('c2'));
      pc.rect(6, 12, 4, 3, c('c1'));
      break;
    case 'chat':
      pc.ellipse(8, 7, 7, 5.5, c('w2'));
      pc.poly([3, 10, 6, 11, 2, 15], c('w2'));
      pc.rect(4, 7, 2, 2, c('n6')); pc.rect(7, 7, 2, 2, c('n6')); pc.rect(10, 7, 2, 2, c('n6'));
      break;
    case 'meeting':
      for (const [x, col] of [[5, c('o5')], [11, c('w2')]] as const) {
        pc.ellipse(x, 8, 4, 4.5, col);
        pc.ellipse(x + 0.5, 10.5, 2.5, 2, c('n5'));
        pc.set(x - 1, 7, c('n0')); pc.set(x + 2, 7, c('n0'));
      }
      break;
    default: // tool (wrench)
      thick(pc, [3, 13, 10, 6], c('n3'));
      pc.ellipse(11, 5, 3.5, 3.5, c('n3'));
      pc.rect(11, 2, 3, 3, 0); pc.set(12, 5, 0);
      pc.set(3, 13, c('n2'));
  }
  pc.outline(c('n1'));
  return pc;
}

export function buildUiFrames(): FrameSpec[] {
  const out: FrameSpec[] = [];
  for (const n of ICONS) out.push({ name: `icon-${n}`, pc: icon(n) });
  // Selection ring 4 frames (white, tinted at runtime), iso ellipse rx 20 ry 10.
  for (let f = 0; f < 4; f++) {
    const pc = new PixelCanvas(46, 24);
    pc.shade(0, 0, 46, 24, (x, y) => {
      const a = (x + 0.5 - 23) / 21, b = (y + 0.5 - 12) / 10.5;
      const a2 = (x + 0.5 - 23) / 18.5, b2 = (y + 0.5 - 12) / 8.2;
      if (a * a + b * b > 1 || a2 * a2 + b2 * b2 < 1) return 0;
      const ang = Math.atan2(b, a) + (f * Math.PI) / 8;
      return Math.sin(ang * 4) > 0.2 ? c('n6') : c('n4');
    });
    out.push({ name: `selection-ring/${f}`, pc, pivot: [23, 12] });
  }
  const sh = new PixelCanvas(34, 12);
  sh.ellipse(17, 6, 16, 5.5, c('n0'));
  out.push({ name: 'shadow', pc: sh, pivot: [17, 6] });
  // Selection marker (white chevron, tinted with the agent color at runtime).
  const arrow = new PixelCanvas(11, 8);
  arrow.poly([0, 0, 11, 0, 5.5, 6.5], c('n6'));
  arrow.outline(c('n0'));
  out.push({ name: 'selection-arrow', pc: arrow, pivot: [6, 8] });
  const pause = new PixelCanvas(13, 13);
  pause.ellipse(6.5, 6.5, 6.5, 6.5, c('n1'));
  pause.rect(4, 3, 2, 7, c('n5')); pause.rect(7, 3, 2, 7, c('n5'));
  pause.outline(c('n0'));
  out.push({ name: 'icon-pause', pc: pause });
  // Expansion-zone marker: dashed outline of a 2x2 area with a "+".
  {
    const { pc, iso, pivot } = propCanvas(2, 2, 2, 1);
    iso.top(0, 0, 2, 2, 0, (u, v) => {
      const edge = Math.min(u, v, 2 - u, 2 - v) * 16;
      if (edge < 1.2) return Math.floor((u + v) * 6) % 2 ? c('o6') : 0;
      const pu = Math.abs(u - 1), pv = Math.abs(v - 1);
      if ((pu < 0.04 && pv < 0.28) || (pv < 0.04 && pu < 0.28)) return c('o6');
      return 0;
    });
    out.push({ name: 'expansion-zone', pc, pivot });
  }
  return out;
}

// ---- runtime composites (cached textures) ----

/** Speech bubble with an icon and optional text. Pivot: bottom of the tail. */
export function ensureBubbleTexture(scene: Phaser.Scene, iconName: BubbleIcon, text?: string): string {
  const key = `bubble:${iconName}:${text ?? ''}`;
  if (scene.textures.exists(key)) return key;
  const tw = text ? measure(text) : 0;
  const w = 4 + 16 + (text ? 3 + tw + 1 : 0) + 4, h = 22;
  const pc = new PixelCanvas(w, h + 4);
  // white rounded speech bubble with a dark outline (concept art)
  const fill = c('n6'), line = c('n0');
  pc.rect(2, 1, w - 4, h - 2, fill); pc.rect(1, 2, w - 2, h - 4, fill);
  pc.hline(3, w - 4, 0, line); pc.hline(3, w - 4, h - 1, line);
  pc.vline(0, 3, h - 4, line); pc.vline(w - 1, 3, h - 4, line);
  pc.set(1, 2, line); pc.set(2, 1, line); pc.set(w - 2, 2, line); pc.set(w - 3, 1, line);
  pc.set(1, h - 3, line); pc.set(2, h - 2, line); pc.set(w - 2, h - 3, line); pc.set(w - 3, h - 2, line);
  pc.hline(3, w - 4, h - 2, c('n5'));
  // tail
  const tx = 8;
  pc.rect(tx, h - 1, 4, 1, fill); pc.rect(tx + 1, h, 2, 1, fill); pc.set(tx + 1, h + 1, fill);
  pc.set(tx - 1, h - 1, line); pc.set(tx, h, line); pc.set(tx + 1, h + 2, line); pc.set(tx + 2, h + 1, line);
  pc.set(tx + 3, h, line); pc.set(tx + 4, h - 1, line);
  pc.blit(icon(iconName), 3, 3);
  if (text) drawText(pc, 4 + 16 + 2, 8, text, c('n1'));
  registerImage(scene, key, pc, false);
  return key;
}

export function ensureNameTag(scene: Phaser.Scene, name: string, color: string): string {
  const key = `tag:${name}:${color}`;
  if (scene.textures.exists(key)) return key;
  const tw = measure(name);
  const w = tw + 12, h = 9;
  const pc = new PixelCanvas(w, h);
  pc.rect(1, 0, w - 2, h, c('n0'));
  pc.rect(0, 1, w, h - 2, c('n0'));
  pc.rect(2, 3, 3, 3, rgba(color));
  drawText(pc, 7, 2, name, c('n5'));
  registerImage(scene, key, pc, false);
  return key;
}

/** Small round status badge (used in Rest mode instead of a full bubble). */
export function ensureStatusBadge(scene: Phaser.Scene, color: string, glyph: '!' | '.' | 'x' | 'z' | '?'): string {
  const key = `badge:${color}:${glyph}`;
  if (scene.textures.exists(key)) return key;
  const pc = new PixelCanvas(11, 11);
  pc.ellipse(5.5, 5.5, 5, 5, rgba(color));
  const w = c('n6');
  if (glyph === '!') { pc.vline(5, 2, 6, w); pc.set(5, 8, w); }
  else if (glyph === 'x') { pc.line(3, 3, 7, 7, w); pc.line(7, 3, 3, 7, w); }
  else if (glyph === 'z') { pc.hline(3, 7, 3, w); pc.line(7, 3, 3, 7, w); pc.hline(3, 7, 7, w); }
  else if (glyph === '?') { pc.hline(4, 6, 2, w); pc.set(7, 3, w); pc.set(6, 4, w); pc.set(5, 5, w); pc.set(5, 7, w); }
  else { pc.rect(4, 4, 3, 3, w); }
  pc.outline(c('n0'));
  registerImage(scene, key, pc, false);
  return key;
}
