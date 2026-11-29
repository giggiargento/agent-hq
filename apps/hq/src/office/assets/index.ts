// PROVISIONAL — boot-time generation of every texture the office needs, registered under the names
// defined by PIXEL-ART-SPEC §8. When final atlases exist they can be preloaded under the same keys;
// `generateAll` skips any key that is already present, so real art always wins.

import Phaser from 'phaser';
import { registerAtlas, registerImage, paletteSwapTexture } from './atlas';
import { buildWhaleFrames, WHALE_ANIMS, WHALE_ANIM_NAMES, WHALE_SIZE, whaleFrame } from './whale';
import { buildAccessoryFrames } from './accessories';
import { buildPropFrames, deskFrames } from './props';
import { buildOceanFar, buildRay, buildGlow, buildSeaLifeFrames } from './ocean';
import { buildUiFrames } from './ui';
import { BODY_RAMP, BODY_VARIANTS } from '../palette';

export type BodyVariant = keyof typeof BODY_VARIANTS;

/** Texture key of the whale atlas for a body variant and source size (WHALE_SIZE = game, others = Sprite Lab). */
export function whaleKey(body: BodyVariant = 'blue', size = WHALE_SIZE): string {
  const base = size === WHALE_SIZE ? 'whale-base' : `whale-base@${size}`;
  return body === 'blue' ? base : `${base}~${body}`;
}
export function accessoriesKey(size = WHALE_SIZE): string { return size === WHALE_SIZE ? 'accessories' : `accessories@${size}`; }

export function generateAll(scene: Phaser.Scene): void {
  const t = scene.textures;
  if (!t.exists('whale-base')) registerAtlas(scene, 'whale-base', buildWhaleFrames(WHALE_SIZE));
  if (!t.exists('accessories')) registerAtlas(scene, 'accessories', buildAccessoryFrames(WHALE_SIZE));
  if (!t.exists('props')) registerAtlas(scene, 'props', buildPropFrames());
  if (!t.exists('sealife')) registerAtlas(scene, 'sealife', buildSeaLifeFrames(), 1024);
  if (!t.exists('world-ui')) registerAtlas(scene, 'world-ui', buildUiFrames(), 1024);
  if (!t.exists('ocean-far')) registerImage(scene, 'ocean-far', buildOceanFar());
  if (!t.exists('fx-ray')) registerImage(scene, 'fx-ray', buildRay());
  if (!t.exists('glow')) t.addCanvas('glow', buildGlow(128, 1));
  if (!t.exists('glow-floor')) t.addCanvas('glow-floor', buildGlow(128, 0.5));
  if (!t.exists('pixel')) {
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 4;
    const ctx = cv.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 4, 4);
    t.addCanvas('pixel', cv);
  }
}

/** Sprite Lab textures: same generators at 32/48/64 px (not scaled copies); the game size is WHALE_SIZE. */
export function generateLabSizes(scene: Phaser.Scene): void {
  for (const S of [32, 48, 64]) {
    if (!scene.textures.exists(whaleKey('blue', S))) registerAtlas(scene, whaleKey('blue', S), buildWhaleFrames(S));
    if (!scene.textures.exists(accessoriesKey(S))) registerAtlas(scene, accessoriesKey(S), buildAccessoryFrames(S));
    if (S !== 64 && !scene.textures.exists(`props@${S}`)) registerAtlas(scene, `props@${S}`, deskFrames(S / 64));
    ensureWhaleAnims(scene, whaleKey('blue', S));
  }
  ensureWhaleAnims(scene, 'whale-base');
}

/** Creates (once) the body-variant texture and its animations; returns the texture key. */
export function ensureWhaleVariant(scene: Phaser.Scene, body: BodyVariant): string {
  const key = whaleKey(body);
  if (body !== 'blue') paletteSwapTexture(scene, 'whale-base', key, [...BODY_RAMP], [...BODY_VARIANTS[body]]);
  ensureWhaleAnims(scene, key);
  return key;
}

export function animKey(texKey: string, anim: string, dir: string): string { return `${texKey}:${anim}_${dir}`; }

export function ensureWhaleAnims(scene: Phaser.Scene, texKey: string): void {
  if (scene.anims.exists(animKey(texKey, 'idle', 'se'))) return;
  for (const anim of WHALE_ANIM_NAMES) {
    const def = WHALE_ANIMS[anim];
    for (const dir of def.dirs) {
      scene.anims.create({
        key: animKey(texKey, anim, dir),
        frames: def.poses.map((_, i) => ({ key: texKey, frame: whaleFrame(anim, dir, i) })),
        frameRate: def.fps,
        repeat: def.loop ? -1 : 0,
      });
    }
  }
}
