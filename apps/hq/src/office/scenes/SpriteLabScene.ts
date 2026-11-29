// Sprite Lab: the same whale (idle, walk, type + headset/glasses) generated at 32, 48 and 64 px source
// resolution, each beside a desk and floor section at the matching tile scale (32x16, 48x24, 64x32),
// all displayed at the same on-screen size (x6, x4, x3) so the art direction can be compared.

import Phaser from 'phaser';
import { generateLabSizes, whaleKey, accessoriesKey, animKey } from '../assets/index';
import { buildFloor } from '../assets/tiles';
import { PixelCanvas, rgba } from '../assets/pixel';
import { drawText, measure } from '../assets/font';
import { P } from '../palette';

const VW = 1280, VH = 700;

interface LabWhale { body: Phaser.GameObjects.Sprite; acc: { img: Phaser.GameObjects.Image; slot: 'head' | 'eyes' }[]; m: number }

export class SpriteLabScene extends Phaser.Scene {
  private whales: LabWhale[] = [];
  private backdrop!: Phaser.GameObjects.Image;

  constructor() { super({ key: 'SpriteLab' }); }

  private label(text: string, x: number, y: number, scale: number, color: string = P.n5): Phaser.GameObjects.Image {
    const key = `lab-label:${text}:${color}`;
    if (!this.textures.exists(key)) {
      const pc = new PixelCanvas(measure(text) + 2, 7);
      drawText(pc, 0, 0, text, rgba(color), rgba(P.n0));
      this.textures.addCanvas(key, pc.toCanvas());
    }
    return this.add.image(x, y, key).setScale(scale).setOrigin(0.5, 0);
  }

  create(): void {
    generateLabSizes(this);
    this.whales = [];
    this.backdrop = this.add.image(0, 0, 'pixel').setOrigin(0).setScrollFactor(0).setTint(0x0b1030).setAlpha(0.96);
    this.label('SPRITE LAB', VW / 2, 12, 3, P.w3);
    this.label('SAME GENERATOR AT 32 / 48 / 64 PX SOURCE - SHOWN AT EQUAL SIZE', VW / 2, 40, 2, P.n4);

    [32, 48, 64].forEach((S, i) => {
      const k = S / 64, m = 192 / S;
      const cx = 220 + i * 420, oy = 240;
      this.label(`${S}X${S} WHALE`, cx, 66, 2, P.l0);
      this.label(`TILE ${S}X${S / 2} - SHOWN X${m}`, cx, 84, 2, P.n3);
      // floor section 2x2 at tile scale k
      const fl = buildFloor(2, 2, () => 'tile', k, 10, false);
      const fkey = `lab-floor@${S}`;
      if (!this.textures.exists(fkey)) this.textures.addCanvas(fkey, fl.pc.toCanvas());
      this.add.image(cx, oy, fkey).setOrigin(fl.ox / fl.pc.w, fl.oy / fl.pc.h).setScale(m);
      const P2 = (u: number, v: number, z = 0): [number, number] => [cx + (u - v) * 32 * k * m, oy + (u + v) * 16 * k * m - z * k * m];
      const props = S === 64 ? 'props' : `props@${S}`;
      const [dx, dy] = P2(2, 1);
      this.add.image(dx, dy, props, 'desk-basic').setScale(m);
      const [mx, my] = P2(1, 1);
      this.add.image(mx, my, props, 'monitor-code').setScale(m);
      const [chx, chy] = P2(1, 2);
      this.add.image(chx, chy, props, 'chair-office').setScale(m);
      const [wx, wy] = P2(0.5, 1.5);
      this.addWhale(S, wx, wy - 5 * k * m, 'type', 'ne', m);
      this.add.image(chx, chy, props, 'chair-office-back').setScale(m);
      this.addWhale(S, cx - 100, 600, 'idle', 'se', m);
      this.addWhale(S, cx + 100, 600, 'walk', 'se', m);
      this.label('IDLE', cx - 100, 618, 2, P.n4);
      this.label('WALK', cx + 100, 618, 2, P.n4);
      this.label('TYPE', cx, oy + 205, 2, P.n4);
    });
    this.label('TOGGLE SPRITE LAB OFF TO RETURN', VW / 2, 668, 2, P.n3);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fit, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.fit, this));
    this.fit();
  }

  private addWhale(S: number, x: number, y: number, anim: string, dir: 'se' | 'ne', m: number): void {
    const tex = whaleKey('blue', S);
    const body = this.add.sprite(x, y, tex).setScale(m);
    body.play(animKey(tex, anim, dir));
    const acc: LabWhale['acc'] = [];
    for (const [slot, item] of [['eyes', 'glasses'], ['head', 'headset']] as const) {
      acc.push({ img: this.add.image(x, y, accessoriesKey(S), `${slot}-${item}/${dir}`).setScale(m), slot });
    }
    this.whales.push({ body, acc, m });
  }

  private fit(): void {
    const w = this.scale.width, h = this.scale.height;
    const cam = this.cameras.main;
    const z = Math.max(0.5, Math.min(1, Math.floor(Math.min(w / VW, h / VH) * 4) / 4));
    cam.setSize(w, h).setZoom(z).centerOn(VW / 2, VH / 2);
    this.backdrop.setDisplaySize(w / z + 4, h / z + 4).setPosition(-2, -2);
    this.backdrop.setScrollFactor(0);
  }

  update(): void {
    for (const w of this.whales) {
      const f = w.body.frame;
      const a = (f.customData as { anchors?: Record<'head' | 'eyes', number[]> }).anchors;
      if (!a) continue;
      const px = f.pivotX * f.width, py = f.pivotY * f.height;
      for (const { img, slot } of w.acc) img.setPosition(w.body.x + (a[slot][0] - px) * w.m, w.body.y + (a[slot][1] - py) * w.m);
    }
  }
}
