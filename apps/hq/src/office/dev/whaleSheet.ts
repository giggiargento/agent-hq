// Dev-only: composes a "whale sheet" (every body color x accessories x key animation frames) into a
// single PixelCanvas, so the character art can be inspected pixel by pixel. Pure (no DOM / Phaser):
// used by the dev harness (`office-dev.html?view=whales`) and by offline PNG renders.

import { BODY_RAMP, BODY_VARIANTS, P } from '../palette';
import { PixelCanvas, rgba } from '../assets/pixel';
import { buildWhaleFrames, WHALE_SIZE } from '../assets/whale';
import { buildAccessoryFrames } from '../assets/accessories';
import { drawText } from '../assets/font';
import type { FrameSpec } from '../assets/atlas';

type Body = keyof typeof BODY_VARIANTS;
interface Combo { head?: string; eyes?: string; fin?: string }

const ROWS: [Body, Combo][] = [
  ['blue', { head: 'headset', eyes: 'glasses' }],
  ['teal', { head: 'goggles-up' }],
  ['lilac', { head: 'cap', fin: 'mug' }],
  ['navy', { head: 'captain-hat', fin: 'clipboard' }],
  ['coral', { eyes: 'goggles' }],
  ['blue', { head: 'beanie', eyes: 'round-glasses', fin: 'laptop' }],
];

const COLS: [string, number][] = [
  ['idle_se', 0], ['idle_se', 2], ['walk_se', 0], ['walk_se', 3], ['talk_se', 0], ['celebrate_se', 0], ['celebrate_se', 3],
  ['raise_fin_se', 1], ['sad_se', 1], ['sleep_se', 0], ['sip_se', 2], ['type_se', 1], ['think_se', 3], ['wait_se', 1],
  ['type_ne', 0], ['think_ne', 2], ['idle_ne', 0], ['walk_ne', 3],
];

const FIN_ANIMS = new Set(['idle', 'walk', 'talk', 'raise_fin', 'celebrate', 'sad']);
const HATS = new Set(['cap', 'beanie', 'captain-hat']);

export function buildWhaleSheet(S = WHALE_SIZE): PixelCanvas {
  const frames = new Map<string, FrameSpec>();
  for (const f of buildWhaleFrames(S)) frames.set(f.name, f);
  const acc = new Map<string, FrameSpec>();
  for (const f of buildAccessoryFrames(S)) acc.set(f.name, f);

  const cell = S + 4, labelH = 10;
  const extraRows = 2;
  const sheet = new PixelCanvas(COLS.length * cell + 4, (ROWS.length + extraRows) * (cell + labelH) + 14);
  const bgA = rgba(P.n1), bgB = rgba('#30365A');
  for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) sheet.px[y * sheet.w + x] = ((x >> 3) + (y >> 3)) & 1 ? bgA : bgB;
  drawText(sheet, 4, 2, `WHALE SHEET ${S}X${S}`, rgba(P.l0), rgba(P.n0));

  const from = BODY_RAMP.map((h) => rgba(h));
  const place = (name: string, body: Body, combo: Combo, ox: number, oy: number) => {
    const fr = frames.get(name);
    if (!fr) return;
    const pc = new PixelCanvas(fr.pc.w, fr.pc.h);
    pc.px.set(fr.pc.px);
    if (body !== 'blue') pc.swap(from, BODY_VARIANTS[body].map((h) => rgba(h)));
    // shadow ellipse under the pivot
    const piv = fr.pivot ?? [S / 2, S];
    sheet.ellipse(ox + piv[0], oy + piv[1], S * 0.24, S * 0.06, rgba(P.n0, 255));
    sheet.blit(pc, ox, oy);
    const anchors = (fr.data as { anchors: Record<string, [number, number]> }).anchors;
    const dir = name.includes('_ne/') ? 'ne' : 'se';
    const anim = name.slice(name.indexOf('/') + 1, name.lastIndexOf('_'));
    const put = (slot: 'eyes' | 'head' | 'fin', item?: string) => {
      if (!item) return;
      if (slot === 'fin' && !FIN_ANIMS.has(anim)) return;
      const a = acc.get(`${slot}-${item}/${dir}`);
      if (!a) return;
      const [px, py] = a.pivot ?? [0, 0];
      sheet.blit(a.pc, ox + anchors[slot][0] - px, oy + anchors[slot][1] - py);
    };
    // signature spout (hidden under hats)
    if (!combo.head || !HATS.has(combo.head)) {
      const kind = anim === 'sleep' ? 'tiny' : anim === 'celebrate' ? 'big' : 'idle';
      const sp = frames.get(`whale-base/spout_${kind}/0${(ox / cell | 0) % 4}`);
      if (sp) sheet.blit(sp.pc, ox + anchors.head[0] - sp.pivot![0], oy + anchors.head[1] - sp.pivot![1]);
    }
    put('eyes', combo.eyes); put('head', combo.head); put('fin', combo.fin);
  };

  ROWS.forEach(([body, combo], r) => {
    const oy = 14 + r * (cell + labelH);
    COLS.forEach(([anim, i], c) => {
      const name = `whale-base/${anim}/${String(i).padStart(2, '0')}`;
      place(name, body, combo, 2 + c * cell, oy + labelH);
      if (r === 0) drawText(sheet, 3 + c * cell, oy, `${anim.replace('_', ' ')} ${i}`.slice(0, Math.floor(cell / 5)), rgba(P.n4));
    });
  });
  // Accessory catalogue (blue body): every head / eyes / fin item, front and back.
  const items: Combo[] = [
    { head: 'headset' }, { head: 'cap' }, { head: 'beanie' }, { head: 'captain-hat' }, { head: 'goggles-up' },
    { eyes: 'glasses' }, { eyes: 'round-glasses' }, { eyes: 'goggles' }, { eyes: 'visor' },
    { fin: 'mug' }, { fin: 'clipboard' }, { fin: 'laptop' }, { fin: 'book' }, {},
  ];
  for (let k = 0; k < 2; k++) {
    const oy = 14 + (ROWS.length + k) * (cell + labelH);
    items.forEach((combo, c) => {
      const name = k === 0 ? 'whale-base/idle_se/00' : 'whale-base/idle_ne/00';
      place(name, 'blue', combo, 2 + c * cell, oy + labelH);
      const lbl = combo.head ?? combo.eyes ?? combo.fin ?? 'none';
      drawText(sheet, 3 + c * cell, oy, lbl.slice(0, Math.floor(cell / 5)), rgba(P.n4));
    });
  }
  return sheet;
}

/** Nearest-neighbour upscale (for inspection). */
export function upscale(src: PixelCanvas, k: number): PixelCanvas {
  const out = new PixelCanvas(src.w * k, src.h * k);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.px[y * out.w + x] = src.px[((y / k) | 0) * src.w + ((x / k) | 0)];
  return out;
}
