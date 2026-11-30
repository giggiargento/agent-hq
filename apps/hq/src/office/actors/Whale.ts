// A whale = one real agent. Renders body + accessory layers anchored per frame, walks with A*,
// plays the animation for its intent and shows bubbles / badges / name tag / selection ring.
// It never invents activity: it only executes intents derived from engine state, plus cosmetic
// wandering while idle.

import Phaser from 'phaser';
import type { BubbleIcon, OfficeAgent } from '../contract';
import { WHALE_ANIMS, SPOUT_FPS, SPOUT_FRAMES, spoutFrame, type SpoutKind, type WhaleAnim, type WhaleDir } from '../assets/whale';
import { animKey, ensureWhaleVariant, type BodyVariant } from '../assets/index';
import { ensureBubbleTexture, ensureNameTag, ensureStatusBadge } from '../assets/ui';
import { characterDepth } from '../systems/depth';
import { findPath, type Grid } from '../systems/pathfinding';
import { isoX, isoY } from '../world/iso';
import type { Facing, Spot, SpotKind } from '../world/layout';
import type { Intent } from '../systems/behavior';
import { hexToInt } from '../palette';

export interface WhaleHost {
  self: Phaser.Scene;
  world: Phaser.GameObjects.Layer;
  floorDecor: Phaser.GameObjects.Layer;
  ui: Phaser.GameObjects.Layer;
  grid: Grid;
  reducedMotion: boolean;
  frozen: boolean;
  sandbox: boolean;
  deskSpot(agentId: string): Spot | null;
  claim(kind: SpotKind, agentId: string): Spot | null;
  release(agentId: string): void;
  randomWalkCell(): [number, number];
  onClick(agentId: string): void;
}

const FIN_VISIBLE = new Set<WhaleAnim>(['idle', 'walk', 'talk', 'raise_fin', 'celebrate', 'sad']);
/** Head items that cover the top of the head (the spout is hidden under them). */
const HATS = new Set(['cap', 'beanie', 'captain-hat']);
const SPEED = 2.4; // cells per second
const STROLL_SPEED = 0.9;

type Activity = { kind: SpotKind | 'desk'; anim: WhaleAnim };
const ACTIVITIES: [Activity, number][] = [
  [{ kind: 'coffee_spot', anim: 'sip' }, 0.28],
  [{ kind: 'library_spot', anim: 'read' }, 0.22],
  [{ kind: 'rest_spot', anim: 'idle' }, 0.18],
  [{ kind: 'desk', anim: 'idle' }, 0.32],
];

export class Whale {
  agent: OfficeAgent;
  readonly container: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly body: Phaser.GameObjects.Sprite;
  private readonly spout: Phaser.GameObjects.Sprite;
  private spoutKind: SpoutKind | '' = '';
  private readonly accHead: Phaser.GameObjects.Image;
  private readonly accEyes: Phaser.GameObjects.Image;
  private readonly accFin: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Sprite;
  private readonly hoverRing: Phaser.GameObjects.Sprite;
  private readonly tag: Phaser.GameObjects.Image;
  private readonly bubbleImg: Phaser.GameObjects.Image;
  private readonly badge: Phaser.GameObjects.Image;
  private readonly pauseIcon: Phaser.GameObjects.Image;
  private readonly arrow: Phaser.GameObjects.Image;

  // position in continuous grid coords (cell center = gx + 0.5)
  u = 0; v = 0;
  feetX = 0; feetY = 0;
  private path: number[] = [];
  private pathI = 0;
  private stepFromU = 0; private stepFromV = 0; private stepT = 1;
  private speed = SPEED;
  private facing: Facing = 'se';
  private lift = 0; private liftTarget = 0;
  private texKey = 'whale-base';
  private curAnim: WhaleAnim | null = null;
  private curAnimDir = '';
  private intent: Intent | null = null;
  private intentSig = '';
  private target: { spot: Spot | null; cell: [number, number]; anim: WhaleAnim; face: Facing } | null = null;
  private arrived = false;
  private celebrated = false;
  private wanderTimer = 0;
  private strollTimer = 0;
  private transient: { key: string; until: number } | null = null;
  private bubbleKey = '';
  private selected = false;
  private hovered = false;
  private avatarSig = '';
  private tagSig = '';
  private forcedFin: string | null = null;

  /** Frame scale relative to the 80px design frame (station atlas = 96px). */
  private readonly k: number;
  private fineDone = false;

  constructor(private readonly host: WhaleHost, agent: OfficeAgent, startCell: [number, number]) {
    const s = host.self;
    this.k = (s.textures.getFrame('whale-base', 'whale-base/idle_se/00')?.width ?? 80) / 80;
    this.agent = agent;
    this.u = startCell[0] + 0.5; this.v = startCell[1] + 0.5;
    this.shadow = s.add.image(0, 0, 'world-ui', 'shadow').setAlpha(0.35);
    this.body = s.add.sprite(0, 0, 'whale-base', 'whale-base/idle_se/00');
    this.spout = s.add.sprite(0, 0, 'whale-base', spoutFrame('idle', 0)).setVisible(false);
    for (const k of ['idle', 'big', 'tiny'] as const) {
      const key = `whale-spout-${k}`;
      if (!s.anims.exists(key)) {
        s.anims.create({ key, frames: Array.from({ length: SPOUT_FRAMES }, (_, i) => ({ key: 'whale-base', frame: spoutFrame(k, i) })), frameRate: SPOUT_FPS[k], repeat: -1 });
      }
    }
    this.accEyes = s.add.image(0, 0, 'accessories', 'eyes-glasses/se').setVisible(false);
    this.accHead = s.add.image(0, 0, 'accessories', 'head-headset/se').setVisible(false);
    this.accFin = s.add.image(0, 0, 'accessories', 'fin-mug/se').setVisible(false);
    this.container = s.add.container(0, 0, [this.shadow, this.body, this.spout, this.accEyes, this.accHead, this.accFin]);
    host.world.add(this.container);

    this.ring = s.add.sprite(0, 0, 'world-ui', 'selection-ring/0').setVisible(false);
    this.hoverRing = s.add.sprite(0, 0, 'world-ui', 'selection-ring/0').setVisible(false).setAlpha(0.45);
    host.floorDecor.add([this.hoverRing, this.ring]);
    if (!s.anims.exists('selection-ring')) {
      s.anims.create({ key: 'selection-ring', frames: [0, 1, 2, 3].map((i) => ({ key: 'world-ui', frame: `selection-ring/${i}` })), frameRate: 6, repeat: -1 });
    }
    this.ring.play('selection-ring');

    this.tag = s.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 0);
    this.bubbleImg = s.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.badge = s.add.image(0, 0, '__DEFAULT').setVisible(false).setOrigin(0.5, 1);
    this.pauseIcon = s.add.image(0, 0, 'world-ui', 'icon-pause').setVisible(false).setOrigin(0.5, 1);
    this.arrow = s.add.image(0, 0, 'world-ui', 'selection-arrow').setVisible(false);
    host.ui.add([this.tag, this.bubbleImg, this.badge, this.pauseIcon, this.arrow]);

    this.body.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(14 * this.k, 20 * this.k, 52 * this.k, 54 * this.k), // 80x80 frame: body + tail (scaled)
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      cursor: 'pointer',
    });
    this.body.setData('onClick', () => host.onClick(this.agent.id));
    this.body.on('pointerover', () => { this.hovered = true; });
    this.body.on('pointerout', () => { this.hovered = false; });
    this.body.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.onAnimComplete());

    this.setAgent(agent);
    this.syncPosition();
  }

  get id(): string { return this.agent.id; }

  /** Debug overlay data: world position of the feet pivot, the per-frame anchors and the hit rectangle. */
  debugInfo(): { x: number; y: number; anchors: { head: number[]; eyes: number[]; fin: number[] } | null; px: number; py: number; flip: boolean } {
    const f = this.body.frame;
    const anchors = (f.customData as { anchors?: { head: number[]; eyes: number[]; fin: number[] } }).anchors ?? null;
    return { x: this.container.x, y: this.container.y, anchors, px: f.pivotX * f.width, py: f.pivotY * f.height, flip: this.container.scaleX < 0 };
  }

  // ---- label layout (driven by the scene so neighbours' tags and bubbles never overlap) ----
  /** px the name tag is pushed down / the bubble is pushed up to avoid neighbours. */
  tagDrop = 0;
  bubbleLift = 0;
  /** Unshifted label boxes in world px. */
  tagX0(): number { return this.feetX - this.tag.width / 2; }
  tagY0(): number { return this.feetY + 6; }
  tagW(): number { return this.tag.width; }
  tagH(): number { return this.tag.height; }
  hasBubble(): boolean { return this.bubbleKey !== '' && !this.host.frozen; }
  bubbleX0(): number { return this.feetX + 4 - 9.5; }
  bubbleY1(): number { return this.feetY - Math.round(this.lift) - this.headTop() - 2; }
  /** Height of the visible head top above the feet: spout when shown, otherwise the hat / dome. */
  private headTop(): number { return Math.round((this.spout.visible ? 68 : 60) * this.k * (this.k > 1 ? 0.92 : 1)); }
  bubbleW(): number { return this.bubbleImg.width; }
  bubbleH(): number { return this.bubbleImg.height; }
  hasBadge(): boolean { return this.badge.visible; }
  badgeBox(): number { return this.badge.width; }
  badgeY1(): number { return this.badge.y; }
  badgeX(): number { return this.badge.x; }

  setAgent(agent: OfficeAgent): void {
    this.agent = agent;
    const a = agent.avatar ?? {};
    const sig = `${a.body}|${a.head}|${a.eyes}|${a.fin}|${this.host.sandbox}`;
    if (sig !== this.avatarSig) {
      this.avatarSig = sig;
      this.texKey = ensureWhaleVariant(this.host.self, (a.body ?? 'blue') as BodyVariant);
      this.curAnim = null; // force re-play with the new texture
      if (this.intent) this.playAnim(this.curAnimOr('idle'), this.facing);
    }
    const tsig = `${agent.name}|${agent.color}`;
    if (tsig !== this.tagSig) {
      this.tagSig = tsig;
      this.tag.setTexture(ensureNameTag(this.host.self, agent.name, agent.color));
      const tint = hexToInt(agent.color.startsWith('#') ? agent.color : '#5CB3EA');
      this.ring.setTint(tint);
      this.arrow.setTint(tint);
    }
    // Never translucent: a disabled agent sleeps at its desk fully opaque, only very slightly desaturated.
    this.container.setAlpha(1);
    if (agent.enabled) this.body.clearTint(); else this.body.setTint(0xe2e8f4);
  }

  private curAnimOr(a: WhaleAnim): WhaleAnim { return this.curAnim ?? a; }

  /** Applies a new intent (no-op when nothing relevant changed). */
  setIntent(intent: Intent): void {
    const sig = `${intent.place}|${intent.anim}|${intent.faceOut}|${intent.bubble}|${intent.bubbleText}|${intent.badge?.color}|${intent.dim}`;
    const prev = this.intent;
    this.intent = intent;
    this.refreshBubble();
    if (sig === this.intentSig) return;
    const placeChanged = !prev || prev.place !== intent.place;
    this.intentSig = sig;
    if (intent.anim !== 'celebrate') this.celebrated = false;
    if (placeChanged || !this.target) this.chooseDestination();
    else if (this.arrived) this.playArrivalAnim();
  }

  /** Forces a re-plan (mode changes, reduced motion, released spots). */
  replan(): void { if (this.intent) this.chooseDestination(); }

  private chooseDestination(): void {
    const intent = this.intent!;
    const h = this.host;
    h.release(this.agent.id);
    this.speed = SPEED;
    this.forcedFin = null;
    let spot: Spot | null = null;
    switch (intent.place) {
      case 'meeting': spot = h.claim('meeting_seat', this.agent.id); break;
      case 'approval': spot = h.claim('approval_spot', this.agent.id); break;
      case 'rest': spot = h.claim('rest_spot', this.agent.id); break;
      case 'wander':
        if (h.reducedMotion) spot = h.deskSpot(this.agent.id);
        else { this.wanderTimer = 0.4 + Math.random() * 2; this.goToActivity({ kind: 'desk', anim: 'idle' }); return; }
        break;
      case 'stroll': break;
      default: spot = h.deskSpot(this.agent.id);
    }
    if (intent.place === 'rest' && !spot) { this.startStroll(); return; }
    if (intent.place === 'stroll') { this.startStroll(); return; }
    if (!spot) spot = h.deskSpot(this.agent.id);
    const face: Facing = intent.faceOut ? (spot && (spot.face === 'nw' || spot.face === 'sw') ? 'sw' : 'se') : (spot?.face ?? 'se');
    const cell: [number, number] = spot ? [spot.gx, spot.gy] : h.randomWalkCell();
    this.goTo(spot, cell, intent.anim, face);
  }

  private startStroll(): void {
    this.speed = STROLL_SPEED;
    this.strollTimer = 1 + Math.random() * 3;
    this.goTo(null, this.host.randomWalkCell(), 'idle', Math.random() < 0.5 ? 'se' : 'sw');
  }

  private goToActivity(act: Activity): void {
    const h = this.host;
    h.release(this.agent.id);
    let spot: Spot | null = act.kind === 'desk' ? h.deskSpot(this.agent.id) : h.claim(act.kind, this.agent.id);
    let anim = act.anim;
    if (!spot) { spot = h.deskSpot(this.agent.id); anim = 'idle'; }
    this.forcedFin = anim === 'sip' ? 'mug' : anim === 'read' ? 'book' : null;
    const face: Facing = spot?.face ?? (act.kind === 'desk' ? 'sw' : 'se');
    this.goTo(spot, spot ? [spot.gx, spot.gy] : h.randomWalkCell(), anim, face);
  }

  private goTo(spot: Spot | null, cell: [number, number], anim: WhaleAnim, face: Facing): void {
    this.target = { spot, cell, anim, face };
    this.arrived = false;
    this.fineDone = false;
    const sx = Math.floor(this.u), sy = Math.floor(this.v);
    const path = findPath(this.host.grid, Math.max(0, Math.min(this.host.grid.cols - 1, sx)), Math.max(0, Math.min(this.host.grid.rows - 1, sy)), cell[0], cell[1]);
    this.path = path ?? [];
    this.pathI = 0;
    this.stepT = 1;
    this.liftTarget = 0;
    if (!path) { // unreachable: teleport (never leave a whale stuck)
      this.u = cell[0] + (spot?.fu ?? 0.5); this.v = cell[1] + (spot?.fv ?? 0.5); this.fineDone = true;
    }
    if (this.path.length === 0) this.arrive();
    else this.playAnim('walk', this.facing);
  }

  private arrive(): void {
    // spots with an exact position inside their cell: one last short step onto it
    const sp = this.target?.spot;
    if (!this.fineDone && sp && (sp.fu !== undefined || sp.fv !== undefined)) {
      this.fineDone = true;
      const tu = sp.gx + (sp.fu ?? 0.5), tv = sp.gy + (sp.fv ?? 0.5);
      const d = Math.hypot(tu - this.u, tv - this.v);
      if (d > 0.02 && !this.host.reducedMotion) {
        this.stepFromU = this.u; this.stepFromV = this.v; this.stepToU = tu; this.stepToV = tv;
        this.stepLen = d; this.stepT = 0; this.pathI = this.path.length;
        return;
      }
      this.u = tu; this.v = tv;
    }
    this.arrived = true;
    this.liftTarget = this.target?.spot?.lift ?? 0;
    this.playArrivalAnim();
  }

  private playArrivalAnim(): void {
    const t = this.target, intent = this.intent;
    if (!t || !intent) return;
    let anim = t.anim, face = t.face;
    // The engine intent wins at its own destination (e.g. state changed while seated).
    if (intent.place !== 'wander' && intent.place !== 'stroll' && intent.place !== 'rest') {
      anim = intent.anim;
      if (intent.faceOut) face = face === 'nw' || face === 'sw' ? 'sw' : 'se';
    }
    if (intent.place === 'rest' && t.spot) anim = 'sleep';
    if (anim === 'celebrate' && this.celebrated) anim = 'idle';
    this.facing = face;
    this.playAnim(anim, face);
  }

  private onAnimComplete(): void {
    if (this.curAnim === 'celebrate') { this.celebrated = true; this.playAnim('idle', this.facing); }
  }

  private playAnim(anim: WhaleAnim, facing: Facing): void {
    const def = WHALE_ANIMS[anim];
    const wantDir: WhaleDir = facing === 'ne' || facing === 'nw' ? 'ne' : 'se';
    const dir: WhaleDir = def.dirs.includes(wantDir) ? wantDir : def.dirs[0];
    const flip = facing === 'sw' || facing === 'nw';
    this.container.scaleX = flip ? -1 : 1;
    const key = animKey(this.texKey, anim, dir);
    if (this.curAnim === anim && this.curAnimDir === dir && this.body.anims.currentAnim?.key === key) return;
    this.curAnim = anim; this.curAnimDir = dir;
    this.body.play({ key, startFrame: def.loop ? Math.floor(Math.random() * def.frames) : 0 });
    if (this.host.frozen) this.body.anims.pause();
    this.updateAccessoryFrames(dir);
  }

  private updateAccessoryFrames(dir: WhaleDir): void {
    const a = this.agent.avatar ?? {};
    const acc = this.host.self.textures.get('accessories');
    const set = (img: Phaser.GameObjects.Image, slot: string, item: string | undefined) => {
      const name = `${slot}-${item}/${dir}`;
      if (!item || item === 'none' || !acc.has(name)) { img.setVisible(false); return; }
      img.setFrame(name).setVisible(true);
    };
    set(this.accHead, 'head', a.head);
    set(this.accEyes, 'eyes', this.host.sandbox ? 'visor' : a.eyes);
    const anim = this.curAnim ?? 'idle';
    const finItem = this.forcedFin && (anim === 'sip' || anim === 'read') ? this.forcedFin : FIN_VISIBLE.has(anim) ? a.fin : undefined;
    set(this.accFin, 'fin', finItem);
    this.updateSpout(anim, a.head);
  }

  /** Signature water spout: hidden under hats, tiny while sleeping, a big splash when celebrating. */
  private updateSpout(anim: WhaleAnim, head: string | undefined): void {
    const hidden = !!head && HATS.has(head);
    this.spout.setVisible(!hidden);
    if (hidden) return;
    const kind: SpoutKind = anim === 'sleep' ? 'tiny' : anim === 'celebrate' ? 'big' : 'idle';
    if (kind === this.spoutKind) return;
    this.spoutKind = kind;
    if (this.host.reducedMotion) { this.spout.anims.stop(); this.spout.setFrame(spoutFrame(kind, 0)); return; }
    this.spout.play(`whale-spout-${kind}`);
    if (this.host.frozen) this.spout.anims.pause();
  }

  /** Refresh accessories after sandbox toggles. */
  refreshAvatar(): void { this.spoutKind = ''; this.avatarSig = ''; this.setAgent(this.agent); this.updateAccessoryFrames(this.curAnimDir as WhaleDir || 'se'); }

  showBubble(icon: BubbleIcon, text: string | undefined, now: number): void {
    this.transient = { key: ensureBubbleTexture(this.host.self, icon, text), until: now + 3500 };
    this.refreshBubble();
    if (!this.host.reducedMotion) {
      this.bubbleImg.setScale(0.6);
      this.host.self.tweens.add({ targets: this.bubbleImg, scale: 1, duration: 180, ease: 'Back.Out' });
    }
  }

  private refreshBubble(): void {
    const intent = this.intent;
    let key = '';
    if (this.transient) key = this.transient.key;
    else if (intent?.bubble) {
      key = ensureBubbleTexture(this.host.self, intent.bubble, intent.bubbleText);
    }
    if (key !== this.bubbleKey) {
      this.bubbleKey = key;
      if (key) {
        this.bubbleImg.setTexture(key);
        const w = this.bubbleImg.width;
        this.bubbleImg.setOrigin(9.5 / w, 1);
      }
    }
    this.bubbleImg.setVisible(!!key);
    if (intent?.badge) {
      this.badge.setTexture(ensureStatusBadge(this.host.self, intent.badge.color, intent.badge.glyph)).setVisible(true);
    } else this.badge.setVisible(false);
  }

  setSelected(on: boolean): void { this.selected = on; }

  setFrozen(on: boolean): void {
    if (on) { this.body.anims.pause(); this.spout.anims.pause(); } else { this.body.anims.resume(); this.spout.anims.resume(); }
    this.pauseIcon.setVisible(on);
  }

  /** Per-frame update. No allocations. */
  update(dt: number, now: number): void {
    const h = this.host;
    if (this.transient && now > this.transient.until) { this.transient = null; this.refreshBubble(); }
    if (!h.frozen) {
      this.stepMovement(dt);
      // idle wandering / slow strolling (cosmetic, only while idle or resting without a free spot)
      if (this.arrived && this.intent) {
        if (this.intent.place === 'wander' && !h.reducedMotion) {
          this.wanderTimer -= dt;
          if (this.wanderTimer <= 0) {
            this.wanderTimer = 6 + Math.random() * 9;
            let r = Math.random(), pick = ACTIVITIES[0][0];
            for (const [act, w] of ACTIVITIES) { if ((r -= w) <= 0) { pick = act; break; } }
            this.goToActivity(pick);
          }
        } else if (this.speed === STROLL_SPEED && !this.target?.spot) {
          this.strollTimer -= dt;
          if (this.strollTimer <= 0) {
            if (this.intent.place === 'rest') { this.chooseDestination(); }
            else this.startStroll();
            this.strollTimer = 3 + Math.random() * 4;
          }
        }
      }
      this.lift += (this.liftTarget - this.lift) * Math.min(1, dt * 10);
    }
    this.syncPosition();
    this.bubbleImg.visible = this.bubbleKey !== '' && !h.frozen;
    // rings
    this.ring.setVisible(this.selected);
    if (this.selected) this.ring.setAlpha(0.75 + Math.sin(now / 180) * 0.25);
    this.hoverRing.setVisible(this.hovered && !this.selected);
    this.arrow.setVisible(this.selected);
    if (this.selected) {
      const top = this.bubbleImg.visible ? this.bubbleImg.y - 26 : this.feetY - Math.round(this.lift) - this.headTop() - 12;
      this.arrow.setPosition(this.feetX, top + (h.reducedMotion ? 0 : Math.round(Math.sin(now / 220) * 2)));
    }
  }

  private stepMovement(dt: number): void {
    if (this.arrived || this.pathI > this.path.length) return;
    if (this.stepT >= 1) {
      if (this.pathI >= this.path.length) { this.arrive(); return; }
      const cols = this.host.grid.cols;
      const next = this.path[this.pathI++];
      this.stepFromU = this.u; this.stepFromV = this.v;
      const tu = (next % cols) + 0.5, tv = ((next / cols) | 0) + 0.5;
      const du = tu - this.u, dv = tv - this.v;
      const sx = du - dv, sy = du + dv;
      this.facing = sy > 0.01 ? (sx >= 0 ? 'se' : 'sw') : sy < -0.01 ? (sx >= 0 ? 'ne' : 'nw') : (sx > 0 ? 'se' : 'sw');
      this.playAnim('walk', this.facing);
      this.stepT = 0;
      this.stepToU = tu; this.stepToV = tv;
      this.stepLen = Math.hypot(du, dv) || 1;
    }
    this.stepT = Math.min(1, this.stepT + (dt * this.speed) / this.stepLen);
    this.u = this.stepFromU + (this.stepToU - this.stepFromU) * this.stepT;
    this.v = this.stepFromV + (this.stepToV - this.stepFromV) * this.stepT;
    if (this.stepT >= 1 && this.pathI >= this.path.length) this.arrive();
  }
  private stepToU = 0; private stepToV = 0; private stepLen = 1;

  private syncPosition(): void {
    const fx = Math.round(isoX(this.u, this.v)), fy = Math.round(isoY(this.u, this.v));
    this.feetX = fx; this.feetY = fy;
    const lift = Math.round(this.lift);
    this.container.setPosition(fx, fy - lift);
    this.container.setDepth(characterDepth(fy));
    this.shadow.setPosition(0, lift);
    // accessories follow the per-frame anchors
    const anchors = (this.body.frame.customData as { anchors?: { head: number[]; eyes: number[]; fin: number[] } }).anchors;
    if (anchors) {
      const px = this.body.frame.pivotX * this.body.frame.width, py = this.body.frame.pivotY * this.body.frame.height;
      this.accHead.setPosition(anchors.head[0] - px, anchors.head[1] - py);
      this.accEyes.setPosition(anchors.eyes[0] - px, anchors.eyes[1] - py);
      this.accFin.setPosition(anchors.fin[0] - px, anchors.fin[1] - py);
      this.spout.setPosition(anchors.head[0] - px, anchors.head[1] - py + 1);
    }
    this.ring.setPosition(fx, fy);
    this.hoverRing.setPosition(fx, fy);
    this.tag.setPosition(fx, fy + 6 + this.tagDrop);
    const headY = fy - lift - this.headTop(); // just above the actual head top (spout or hat)
    this.bubbleImg.setPosition(fx + 4, headY - 2 - this.bubbleLift);
    this.badge.setPosition(fx + 18, headY + 18);
    this.pauseIcon.setPosition(fx, headY - 2);
  }

  destroy(): void {
    this.host.release(this.agent.id);
    this.container.destroy();
    this.ring.destroy(); this.hoverRing.destroy();
    this.tag.destroy(); this.arrow.destroy(); this.bubbleImg.destroy(); this.badge.destroy(); this.pauseIcon.destroy();
  }
}
