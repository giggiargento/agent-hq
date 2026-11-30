// Dev-only Phaser view of the station composition (`office-dev.html?view=station`). It does not replace
// the live OfficeScene: it shows the layer stack as textures (one image per layer, y-sorted furniture
// and whale sprites in between), whales animated with the existing animation tables, an additive light
// layer with a gentle flicker, mode tints and the nav-grid debug overlay (`&debug=1` or the G key).

import Phaser from 'phaser';
import { buildStation } from './compose';
import { Layer } from './raster';
import { W, HGT } from './geom';
import { WHALES, type WhalePlacement } from './scene';
import { whaleSprite } from './actors';
import { WHALE_ANIMS } from '../assets/whale';
import { drawNavDebug } from './nav';
import type { OfficeMode } from '../contract';

const MODE_TINT: Record<OfficeMode, { color: number; alpha: number; blend: Phaser.BlendModes } | null> = {
  working: null,
  sandbox: { color: 0x7a5cff, alpha: 0.16, blend: Phaser.BlendModes.NORMAL },
  rest: { color: 0x0a1040, alpha: 0.45, blend: Phaser.BlendModes.MULTIPLY },
  stopped: { color: 0x3a3a50, alpha: 0.55, blend: Phaser.BlendModes.NORMAL },
};

export class StationScene extends Phaser.Scene {
  private tint?: Phaser.GameObjects.Rectangle;
  private debugImg?: Phaser.GameObjects.Image;
  private light?: Phaser.GameObjects.Image;

  constructor(private readonly opts: { debug: boolean }) { super('station'); }

  private tex(key: string, pc: Layer): string {
    if (!this.textures.exists(key)) this.textures.addCanvas(key, pc.toCanvas());
    return key;
  }

  create(): void {
    const s = buildStation();
    const add = (key: string, pc: Layer, depth: number) => this.add.image(0, 0, this.tex(key, pc)).setOrigin(0).setDepth(depth);
    add('st-ocean', s.ocean, 0);
    add('st-back', s.back, 1);
    add('st-windows', s.windows, 2);
    add('st-floor', s.floor, 3);
    add('st-floor-decor', s.floorDecor, 4);
    // furniture: y-sorted sprites (depth = floor y of the front-most point); whales are animated below
    s.sprites.forEach((sp, i) => {
      if (sp.kind === 'whale') return;
      const img = this.add.image(sp.x, sp.y, this.tex(`st-sp-${i}-${sp.name}`, sp.pc)).setOrigin(0);
      img.setDepth(sp.kind === 'ui' ? 4000 : 100 + sp.depth / 10);
      if (sp.kind === 'ui') this.tweens.add({ targets: img, y: sp.y - 2, duration: 900 + i * 37, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    });
    for (const wp of WHALES) this.addWhale(wp);
    add('st-fore', s.fore, 2000);
    add('st-reef', s.reef, 2100);
    add('st-shade', s.shade, 2200);
    this.light = add('st-light', s.light, 2300).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: this.light, alpha: 0.86, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tint = this.add.rectangle(0, 0, W, HGT, 0, 0).setOrigin(0).setDepth(2400).setVisible(false);
    const dbg = new Layer(W, HGT);
    drawNavDebug(dbg);
    this.debugImg = add('st-debug', dbg, 5000).setVisible(this.opts.debug);
    this.fit();
    this.scale.on('resize', () => this.fit());
    this.input.keyboard?.on('keydown-G', () => this.setDebug(!this.debugImg?.visible));
  }

  private addWhale(wp: WhalePlacement): void {
    const def = WHALE_ANIMS[wp.anim];
    const keys: string[] = [];
    let pivot: [number, number] = [0, 0];
    for (let f = 0; f < def.poses.length; f++) {
      const ws = whaleSprite(wp.anim, wp.dir, f, wp.avatar, !!wp.flip);
      pivot = ws.pivot;
      keys.push(this.tex(`st-whale-${wp.id}-${f}`, ws.pc));
    }
    const lift = wp.lift ?? 0;
    const img = this.add.image(wp.x - pivot[0], wp.y - lift - pivot[1], keys[(wp.frame ?? 0) % keys.length]).setOrigin(0);
    img.setDepth(100 + (wp.y + (wp.depthBias ?? 0)) / 10);
    let f = wp.frame ?? 0;
    this.time.addEvent({ delay: 1000 / def.fps, loop: true, callback: () => { f = (f + 1) % keys.length; img.setTexture(keys[f]); } });
  }

  private fit(): void {
    const cam = this.cameras.main;
    const z = Math.max(1, Math.floor(Math.min(this.scale.width / W, this.scale.height / HGT)));
    cam.setZoom(z);
    cam.centerOn(W / 2, HGT / 2);
    cam.setBackgroundColor('#00103D');
  }

  setDebug(on: boolean): void { this.debugImg?.setVisible(on); }

  setMode(mode: OfficeMode): void {
    const t = MODE_TINT[mode];
    if (!this.tint) return;
    if (!t) { this.tint.setVisible(false); this.light?.setAlpha(1); return; }
    this.tint.setVisible(true).setFillStyle(t.color, t.alpha).setBlendMode(t.blend);
    this.light?.setAlpha(mode === 'rest' ? 1 : 0.7);
  }
}

/** Mounts the dev station view into a container (full size). */
export function mountStationView(container: HTMLElement, debug: boolean): { game: Phaser.Game; scene: StationScene } {
  const scene = new StationScene({ debug });
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: container, pixelArt: true, backgroundColor: '#00103D',
    scale: { mode: Phaser.Scale.RESIZE, width: container.clientWidth || 1280, height: container.clientHeight || 1280 },
    scene: [scene],
  });
  return { game, scene };
}
