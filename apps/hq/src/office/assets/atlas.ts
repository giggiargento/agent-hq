// PROVISIONAL — packs generated frames into a single canvas texture and registers named frames in
// Phaser's texture manager exactly as a JSON-Hash atlas would (frame names, pivots, custom data).
// A real atlas loaded with `this.load.atlas(key, png, json)` exposes the same frames, so swapping
// generated art for final PNGs needs no code change.

import Phaser from 'phaser';
import { PixelCanvas, PROVISIONAL_MARK, rgba } from './pixel';

export interface FrameSpec {
  name: string;
  pc: PixelCanvas;
  /** Pivot in frame pixels (becomes the sprite origin). */
  pivot?: [number, number];
  /** Arbitrary per-frame data (e.g. accessory anchors), stored in frame.customData. */
  data?: Record<string, unknown>;
}

/** Registers (or replaces) an atlas texture built from frames. The magenta corner pixel marks it as provisional. */
export function registerAtlas(scene: Phaser.Scene, key: string, frames: FrameSpec[], maxW = 2048): void {
  const pad = 1;
  let x = 2, y = 1, rowH = 0, width = 0;
  const pos: [number, number][] = [];
  for (const f of frames) {
    if (x + f.pc.w + pad > maxW) { x = 1; y += rowH + pad; rowH = 0; }
    pos.push([x, y]);
    x += f.pc.w + pad;
    rowH = Math.max(rowH, f.pc.h);
    width = Math.max(width, x);
  }
  const height = y + rowH + pad;
  const sheet = new PixelCanvas(width, height);
  frames.forEach((f, i) => sheet.blit(f.pc, pos[i][0], pos[i][1]));
  sheet.set(0, 0, PROVISIONAL_MARK);

  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.addCanvas(key, sheet.toCanvas());
  if (!tex) return;
  frames.forEach((f, i) => {
    const fr = tex.add(f.name, 0, pos[i][0], pos[i][1], f.pc.w, f.pc.h);
    if (!fr) return;
    if (f.pivot) {
      fr.customPivot = true;
      fr.pivotX = f.pivot[0] / f.pc.w;
      fr.pivotY = f.pivot[1] / f.pc.h;
    }
    if (f.data) fr.customData = { ...f.data };
  });
}

/** Registers a single-image texture (no frames besides __BASE). */
export function registerImage(scene: Phaser.Scene, key: string, pc: PixelCanvas, mark = true): void {
  if (mark) pc.set(pc.w - 1, 0, pc.get(pc.w - 1, 0) || PROVISIONAL_MARK);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, pc.toCanvas());
}

/**
 * Creates a palette-swapped copy of an atlas texture (works for generated canvases and loaded PNG
 * atlases alike): exact `from` colors are replaced by `to`, all frames, pivots and data are copied.
 */
export function paletteSwapTexture(scene: Phaser.Scene, srcKey: string, dstKey: string, from: string[], to: string[]): void {
  if (scene.textures.exists(dstKey)) return;
  const src = scene.textures.get(srcKey);
  const img = src.getSourceImage() as HTMLCanvasElement | HTMLImageElement;
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, cv.width, cv.height);
  const px = new Uint32Array(data.data.buffer);
  const f = from.map((h) => rgba(h)), t = to.map((h) => rgba(h));
  for (let i = 0; i < px.length; i++) {
    const k = f.indexOf(px[i]);
    if (k >= 0) px[i] = t[k];
  }
  ctx.putImageData(data, 0, 0);
  const tex = scene.textures.addCanvas(dstKey, cv);
  if (!tex) return;
  for (const name of src.getFrameNames()) {
    const sf = src.get(name);
    const df = tex.add(name, 0, sf.cutX, sf.cutY, sf.cutWidth, sf.cutHeight);
    if (!df) continue;
    df.customPivot = sf.customPivot;
    df.pivotX = sf.pivotX;
    df.pivotY = sf.pivotY;
    df.customData = sf.customData;
  }
}
