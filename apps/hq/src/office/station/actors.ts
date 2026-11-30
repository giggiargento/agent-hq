// Characters for the station composition: the existing mascot whale generator (periwinkle body, white
// belly, pink cheeks, glossy eyes) rendered with rounder, more horizontal proportions, plus the existing
// accessories anchored per frame; and speech bubbles with hand-made 14px icons.

import { Layer, Mask, H } from './raster';
import { drawWhaleFrame, whalePivot, WHALE_ANIMS, buildSpoutFrames, spoutFrame, type Pose, type WhaleAnim, type WhaleDir } from '../assets/whale';
import { buildAccessoryFrames } from '../assets/accessories';
import { BODY_RAMP, BODY_VARIANTS } from '../palette';
import { rgba } from '../assets/pixel';
import type { FrameSpec } from '../assets/atlas';
import type { AvatarSpec } from '../contract';

export const WHALE_S = 96;
/** Station proportions: rounder, horizontal body (reference) — applied on top of every animation pose. */
export const STATION_SHAPE = { sx: 1.13, sy: 0.9 };

let accCache: Map<string, FrameSpec> | null = null;
let spoutCache: Map<string, FrameSpec> | null = null;
const acc = (name: string) => {
  if (!accCache) accCache = new Map(buildAccessoryFrames(WHALE_S).map((f) => [f.name, f]));
  return accCache.get(name);
};
const spout = (name: string) => {
  if (!spoutCache) spoutCache = new Map(buildSpoutFrames(WHALE_S).map((f) => [f.name, f]));
  return spoutCache.get(name);
};

const BASE: Pose = { dy: 0, sx: 1, sy: 1, tilt: 0, tail: 0, fin: 0, eyes: 'open', mouth: 'smile' };
const HATS = new Set(['cap', 'beanie', 'captain-hat']);

export interface WhaleSprite { pc: Layer; pivot: [number, number] }

/** One composited whale frame (body + spout + eyes + head + fin items), optionally mirrored (SW / NW). */
export function whaleSprite(anim: WhaleAnim, dir: WhaleDir, frame: number, avatar: AvatarSpec, flip: boolean): WhaleSprite {
  const def = WHALE_ANIMS[anim];
  const delta = def.poses[frame % def.poses.length];
  const pose: Pose = { ...BASE, ...delta };
  pose.sx *= STATION_SHAPE.sx; pose.sy *= STATION_SHAPE.sy;
  const { pc, anchors } = drawWhaleFrame(WHALE_S, dir, pose);
  if (avatar.body && avatar.body !== 'blue') pc.swap(BODY_RAMP.map((c) => rgba(c)), BODY_VARIANTS[avatar.body].map((c) => rgba(c)));
  // composite into a larger canvas (room for the spout / hats above the frame)
  const PAD = 30;
  const out = new Layer(WHALE_S + PAD * 2, WHALE_S + PAD);
  const put = (f: FrameSpec | undefined, ax: number, ay: number) => { if (f) out.draw(f.pc, Math.round(PAD + ax - (f.pivot?.[0] ?? 0)), Math.round(PAD + ay - (f.pivot?.[1] ?? 0))); };
  out.draw(pc, PAD, PAD);
  const head = avatar.head && avatar.head !== 'none' ? avatar.head : null;
  if (!head || !HATS.has(head)) put(spout(spoutFrame(anim === 'celebrate' ? 'big' : anim === 'sleep' ? 'tiny' : 'idle', frame % 4)), anchors.head[0], anchors.head[1] + 1);
  if (avatar.eyes && avatar.eyes !== 'none') put(acc(`eyes-${avatar.eyes}/${dir}`), anchors.eyes[0], anchors.eyes[1]);
  if (head) put(acc(`head-${head}/${dir}`), anchors.head[0], anchors.head[1]);
  if (avatar.fin && avatar.fin !== 'none') put(acc(`fin-${avatar.fin}/${dir}`), anchors.fin[0], anchors.fin[1]);
  const [px, py] = whalePivot(WHALE_S);
  if (flip) {
    const f = new Layer(out.w, out.h);
    f.draw(out, 0, 0, 'over', true);
    return { pc: f, pivot: [out.w - 1 - (px + PAD), py + PAD] };
  }
  return { pc: out, pivot: [px + PAD, py + PAD] };
}

export type BubbleKind = 'code' | 'check' | 'chart' | 'search' | 'idea' | 'spark' | 'coffee';

/** Speech bubble (white, dark outline, tail bottom-left). Pivot = tail tip. */
export function bubble(kind: BubbleKind): { pc: Layer; pivot: [number, number] } {
  const w = 24, h = 20;
  const L = new Layer(w + 2, h + 6);
  const m = new Mask(L.w, L.h).rect(2, 1, w - 2, h - 2).rect(1, 2, w, h - 4);
  m.poly([6, h - 2, 12, h - 2, 6, h + 4]);
  L.fill(m, (x, y) => (y >= h - 3 && y < h - 1 && x > 3 ? H('#E3EFFF') : H('#FFFFFF')));
  L.outlineMask(m, H('#0B1238'));
  const ink = H('#1939B7'), cy = 10, cx = 13;
  const P = (x: number, y: number, c = ink) => L.set(x, y, c);
  switch (kind) {
    case 'code':
      for (const [x, y] of [[8, 10], [9, 9], [10, 8], [9, 11], [10, 12], [18, 10], [17, 9], [16, 8], [17, 11], [16, 12]] as const) { P(x, y); P(x, y + 1); }
      for (let i = 0; i < 6; i++) P(14 - Math.floor(i / 2), 7 + i, H('#0266F2'));
      break;
    case 'check':
      L.rect(7, 5, 12, 11, H('#0B1238')); L.rect(8, 6, 10, 9, H('#FFFFFF'));
      for (const [x, y] of [[9, 10], [10, 11], [11, 12], [12, 11], [13, 10], [14, 9], [15, 8], [16, 7]] as const) { P(x, y, H('#22A84A')); P(x, y - 1, H('#5DBB63')); }
      break;
    case 'chart':
      L.rect(8, 12, 3, 4, H('#0266F2')); L.rect(12, 9, 3, 7, H('#0266F2')); L.rect(16, 5, 3, 11, H('#002DF0'));
      L.rect(7, 16, 13, 1, H('#0B1238'));
      break;
    case 'search': {
      const g = new Mask(L.w, L.h).ellipse(cx - 1, cy - 1, 5, 5).sub(new Mask(L.w, L.h).ellipse(cx - 1, cy - 1, 3, 3));
      L.fill(g, ink);
      for (let i = 0; i < 4; i++) { P(cx + 3 + i, cy + 3 + i); P(cx + 4 + i, cy + 3 + i); }
      break;
    }
    case 'idea': {
      const g = new Mask(L.w, L.h).ellipse(cx, cy - 2, 5, 5);
      L.fill(g, (x, y) => (x < cx - 1 && y < cy - 3 ? H('#FFF6C8') : H('#FFE27A')));
      L.outlineMask(g, H('#F27A2E'));
      L.rect(cx - 2, cy + 3, 5, 3, H('#7690D4')); L.rect(cx - 2, cy + 4, 5, 1, H('#3A4D96'));
      break;
    }
    case 'spark':
      for (let i = -5; i <= 5; i++) { const t = 5 - Math.abs(i); P(cx + i, cy, H('#FFB347')); P(cx, cy + i, H('#FFB347')); if (t > 3) { P(cx + i, cy - 1, H('#FFE27A')); P(cx - 1, cy + i, H('#FFE27A')); } }
      P(cx, cy, H('#FFF6C8'));
      break;
    default: // coffee
      L.rect(8, 8, 8, 7, H('#A8704A')); L.rect(16, 9, 2, 4, H('#A8704A'));
  }
  return { pc: L, pivot: [6, h + 4] };
}
