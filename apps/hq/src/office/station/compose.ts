// Builds the whole station as ordered layers (pure buffers, no Phaser):
//  1 ocean · 2 back architecture · 3 windows · 4 floor (+ painted floor decor / contact shadows)
//  5–6 furniture and whales (y-sorted sprites) · 7 foreground architecture · 8 foreground reef
//  9 lighting (shade = alpha, light = additive) · 10 world UI (bubbles, unlit)

import { Layer, type Pt } from './raster';
import { W, HGT } from './geom';
import { paintOcean } from './ocean';
import { paintBack } from './back';
import { paintWindows } from './windows';
import { paintFloor } from './floor';
import { buildScene, type Sprite } from './scene';
import { paintFore } from './fore';
import { paintReef } from './reef';
import { paintLight, paintShade } from './light';

export interface Station {
  w: number; h: number;
  ocean: Layer; back: Layer; windows: Layer; floor: Layer; floorDecor: Layer;
  sprites: Sprite[]; footprints: Pt[][]; fore: Layer; reef: Layer; shade: Layer; light: Layer; lightNight: Layer;
}

const cache = new Map<string, Station>();

/** actors = bake the reference whales + bubbles (approval render); the live office adds real whales instead. */
export function buildStation(opts: { actors?: boolean } = {}): Station {
  const key = opts.actors === false ? 'live' : 'art';
  const hit = cache.get(key);
  if (hit) return hit;
  const scene = buildScene({ actors: opts.actors !== false });
  const reef = paintReef();
  const sprites = scene.sprites.slice().sort((a, b) => (a.kind === 'ui' ? 1 : 0) - (b.kind === 'ui' ? 1 : 0) || a.depth - b.depth);
  const st: Station = {
    w: W, h: HGT,
    ocean: paintOcean(), back: paintBack(), windows: paintWindows(), floor: paintFloor(), floorDecor: scene.floorDecor,
    sprites, footprints: scene.footprints, fore: paintFore(), reef: reef.layer, shade: paintShade(), light: paintLight(scene.lights, reef.glows), lightNight: paintLight(scene.lights, reef.glows, true),
  };
  cache.set(key, st);
  return st;
}

/** Flattens all layers into one opaque image (used by the offline render and as a reference). */
export function flatten(s: Station, opts: { debug?: (L: Layer) => void } = {}): Layer {
  const out = new Layer(s.w, s.h);
  out.rect(0, 0, s.w, s.h, 0xff3d1000);
  for (const l of [s.ocean, s.back, s.windows, s.floor, s.floorDecor]) out.draw(l, 0, 0);
  for (const sp of s.sprites) if (sp.kind !== 'ui') out.draw(sp.pc, sp.x, sp.y);
  out.draw(s.fore, 0, 0);
  out.draw(s.reef, 0, 0);
  out.draw(s.shade, 0, 0);
  out.draw(s.light, 0, 0, 'add');
  for (const sp of s.sprites) if (sp.kind === 'ui') out.draw(sp.pc, sp.x, sp.y);
  opts.debug?.(out);
  return out;
}
