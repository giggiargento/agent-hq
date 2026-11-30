// The Underwater Office scene: builds the room from the data layout, hosts whales and ambient life,
// applies modes/lighting, and turns pointer/keyboard input into contract callbacks.

import Phaser from 'phaser';
import type { BubbleIcon, OfficeAgent, OfficeMode, OfficeOptions } from '../contract';
import { generateAll, ensureWhaleAnims } from '../assets/index';
import { buildFloor, buildWalls, paintAgentPod, paintMissionLog, paintSignCoffee, paintSignHq, paintSignWhale, type CanvasAt } from '../assets/tiles';
import { ensureBubbleTexture } from '../assets/ui';
import { buildFrameReef, buildSeabed } from '../assets/reef';
import { buildLayout, OFFICE, type OfficeLayout, type BuiltLayout, type PropPlacement, type Spot, type SpotKind } from '../world/layout';
import { isoX, isoY } from '../world/iso';
import { Grid } from '../systems/pathfinding';
import { characterDepth, rowDepth, stripDepths } from '../systems/depth';

/** Non-blocking floor furniture that still gets a contact shadow. */
const CONTACT_SHADOW = new Set(['chair-office', 'stool', 'seat-pouf', 'beanbag-purple', 'beanbag-teal', 'beanbag-pink', 'reading-armchair']);
import { intentFor } from '../systems/behavior';
import { Whale, type WhaleHost } from '../actors/Whale';
import { Lighting } from '../lighting';
import { drawText, measure } from '../assets/font';
import { PixelCanvas, rgba } from '../assets/pixel';
import { P } from '../palette';

/** Shared state between the handle (React side) and the scene; read on create, updated live. */
export interface OfficeBridge {
  /** Internal (dev only): alternative room layout, e.g. the art vertical slice. Defaults to OFFICE. */
  layout?: OfficeLayout;
  options: OfficeOptions;
  agents: OfficeAgent[];
  mode: OfficeMode;
  replay: boolean;
  selected: string | null;
  reducedMotion: boolean;
  userZoom: number | null;
  labOpen: boolean;
  queue: (() => void)[];
}

const ROOM_W = 1090, ROOM_H = 700, ROOM_CX = 60, ROOM_CY = 215;

/** Ambient object with manual parallax (factor f) and optional horizontal drift. */
interface Amb { obj: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; f: number; bx: number; by: number; vx: number; phase: number; amp: number; minX: number; maxX: number }
interface Bubble { img: Phaser.GameObjects.Sprite; vy: number; life: number; x0: number; phase: number }

export class OfficeScene extends Phaser.Scene implements WhaleHost {
  // WhaleHost
  world!: Phaser.GameObjects.Layer;
  floorDecor!: Phaser.GameObjects.Layer;
  ui!: Phaser.GameObjects.Layer;
  grid!: Grid;
  reducedMotion = false;
  frozen = false;
  sandbox = false;

  private built!: BuiltLayout;
  private ocean!: Phaser.GameObjects.Layer;
  private wallsBack!: Phaser.GameObjects.Layer;
  private floorLayer!: Phaser.GameObjects.Layer;
  private wallsFront!: Phaser.GameObjects.Layer;
  private fx!: Phaser.GameObjects.Layer;
  private lightLayer!: Phaser.GameObjects.Layer;
  private bioLayer!: Phaser.GameObjects.Layer;
  private hud!: Phaser.GameObjects.Layer;
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  private lighting!: Lighting;

  private readonly whales = new Map<string, Whale>();
  private readonly deskOwner = new Map<string, string>(); // agentId -> spot id
  private readonly claims = new Map<string, string>();    // agentId -> spot id
  private readonly collabOverride = new Map<string, { partner: string; until: number }>();
  private readonly monitors = new Map<string, Phaser.GameObjects.Image>(); // desk id -> monitor
  private readonly propImgs = new Map<string, Phaser.GameObjects.Image[]>();
  private readonly animated: Phaser.GameObjects.Sprite[] = [];
  private readonly amb: Amb[] = [];
  private readonly bubbles: Bubble[] = [];
  private readonly rays: Phaser.GameObjects.Image[] = [];
  private readonly railings: { img: Phaser.GameObjects.Image; x: number; y: number }[] = [];
  private readonly bioAmb: Amb[] = [];
  private walkCells: number[] = [];
  private oceanFar!: Phaser.GameObjects.Image;
  private mailbox: Phaser.GameObjects.Image | null = null;
  private mailBadge!: Phaser.GameObjects.Image;
  private sandboxSign: Phaser.GameObjects.Image | null = null;
  private expansionMarker: Phaser.GameObjects.Image | null = null;
  private expansionActive = false;
  private agentPod: { img: Phaser.GameObjects.Image; sig: string; n: number; len: number } | null = null;
  private replayFrame!: Phaser.GameObjects.Graphics;
  private replayLabel!: Phaser.GameObjects.Image;
  private bubbleSpawn = 0;
  private frameCount = 0;
  private drag = { down: false, moved: false, x: 0, y: 0 };
  private focusIndex = -1;
  private ready = false;
  private onKey?: (e: KeyboardEvent) => void;

  constructor(private readonly bridge: OfficeBridge) { super({ key: 'Office' }); }

  get self(): Phaser.Scene { return this; }

  // ---------------------------------------------------------------- lifecycle

  create(): void {
    generateAll(this);
    ensureWhaleAnims(this, 'whale-base');
    this.built = buildLayout(this.bridge.layout ?? OFFICE);
    const L = this.built.layout;
    this.grid = new Grid(L.cols, L.rows, this.built.blocked);
    for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (!this.built.blocked[y * L.cols + x]) this.walkCells.push(y * L.cols + x);
    // Seats are walkable but slightly costly so paths avoid crossing them.
    for (const s of this.built.spots) this.grid.cost[s.gy * L.cols + s.gx] = 3;

    this.ocean = this.add.layer().setDepth(0);
    this.wallsBack = this.add.layer().setDepth(2);
    this.floorLayer = this.add.layer().setDepth(3);
    this.floorDecor = this.add.layer().setDepth(4);
    this.world = this.add.layer().setDepth(5);
    this.wallsFront = this.add.layer().setDepth(6);
    this.fx = this.add.layer().setDepth(7);
    this.lightLayer = this.add.layer().setDepth(8);
    this.bioLayer = this.add.layer().setDepth(8.5);
    this.ui = this.add.layer().setDepth(9);
    this.hud = this.add.layer().setDepth(10);

    this.lighting = new Lighting(this, this.lightLayer, ROOM_CX, ROOM_CY);
    this.buildOcean();
    this.buildShell();
    const walls = this.buildRoom();
    this.buildFrame();
    this.buildBioMask(walls);
    this.buildHud();

    // cameras
    const cam = this.cameras.main;
    cam.setRoundPixels(true);
    cam.ignore(this.hud);
    this.hudCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.hudCam.inputEnabled = false;
    this.hudCam.ignore([this.interior, this.frameLayer, this.ocean, this.wallsBack, this.floorLayer, this.floorDecor, this.world, this.wallsFront, this.fx, this.lightLayer, this.bioLayer, this.ui]);
    this.fitCamera(true);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);

    this.setupInput();
    this.ready = true;
    this.reducedMotion = this.bridge.reducedMotion;
    this.applyMode(true);
    this.syncAgents();
    this.applySelected();
    const q = this.bridge.queue.splice(0);
    q.forEach((fn) => fn());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  private cleanup(): void {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
    if (this.onKey) this.game.canvas.removeEventListener('keydown', this.onKey);
  }

  isReady(): boolean { return this.ready; }

  // ---------------------------------------------------------------- room construction

  private interior!: Phaser.GameObjects.Layer;
  private porthole: Phaser.GameObjects.Sprite | null = null;
  private frameLayer!: Phaser.GameObjects.Layer;
  private readonly frameImgs: { img: Phaser.GameObjects.Image; sx: number; sy: number; dy: number }[] = [];

  /**
   * Interior shell: everything outside the room is the office's own shadowed interior (ceiling above the
   * walls, dark side bays, under-floor), so the ocean is only ever seen through the windows.
   */
  private buildShell(): void {
    const L = this.built.layout;
    this.interior = this.add.layer().setDepth(1);
    const g = this.add.graphics();
    this.interior.add(g);
    const H = L.wallHeight + 8, BIG = 8000;
    const A = { x: isoX(0, 0), y: isoY(0, 0) }, R = { x: isoX(L.cols, 0), y: isoY(L.cols, 0) }, Lf = { x: isoX(0, L.rows), y: isoY(0, L.rows) };
    g.fillStyle(0x00103d, 1); // ceiling (Whalemate primary darker)
    g.fillPoints([{ x: -BIG, y: -BIG }, { x: BIG, y: -BIG }, { x: BIG, y: R.y - H }, { x: R.x, y: R.y - H }, { x: A.x, y: A.y - H }, { x: Lf.x, y: Lf.y - H }, { x: -BIG, y: Lf.y - H }], true);
    g.fillStyle(0x06155e, 1); // side bays and under-floor
    g.fillRect(-BIG, Lf.y - H, BIG + Lf.x, BIG);
    g.fillRect(R.x, R.y - H, BIG, BIG);
    g.fillPoints([{ x: Lf.x, y: Lf.y }, { x: A.x, y: A.y }, { x: R.x, y: R.y }, { x: R.x, y: BIG }, { x: Lf.x, y: BIG }], true);
    // ceiling beams following the walls (subtle structure above the string lights)
    g.lineStyle(3, 0x091a7a, 1);
    for (const d of [14, 30]) {
      g.beginPath(); g.moveTo(Lf.x, Lf.y - H - d); g.lineTo(A.x, A.y - H - d); g.lineTo(R.x, R.y - H - d); g.strokePath();
    }
    // the office stands on rock foundations on the seabed, surrounded by an organic reef (midground)
    const sb = buildSeabed(L.cols, L.rows, 40);
    if (this.textures.exists('seabed')) this.textures.remove('seabed');
    this.textures.addCanvas('seabed', sb.pc.toCanvas());
    this.interior.add(this.add.image(0, 0, 'seabed').setOrigin(sb.ox / sb.pc.w, sb.oy / sb.pc.h));
  }

  /** Foreground framing fixed to the screen edges: lush corals / seaweed in the corners, softly darker. */
  private buildFrame(): void {
    this.frameLayer = this.add.layer().setDepth(6.5);
    // k = integer on-screen scale; hang = hanging from the top edge (flipped vertically)
    const add = (frame: string, sx: number, sy: number, k: number, flip = false, hang = false) => {
      const [tex, fr] = frame.startsWith('reef-frame') ? [frame, undefined] : ['props', frame];
      if (frame.startsWith('reef-frame') && !this.textures.exists(frame)) this.textures.addCanvas(frame, buildFrameReef(Number(frame.slice(11)) * 97 + 13).toCanvas());
      const img = this.add.image(0, 0, tex, fr).setScrollFactor(0).setOrigin(0.5, hang ? 0 : 1).setTint(0xe8ecff).setFlipX(flip).setFlipY(hang);
      img.setData('k', k);
      this.frameLayer.add(img);
      this.frameImgs.push({ img, sx, sy, dy: 0 });
    };
    // dense, overlapping coral masses framing the screen edges (concept): left column, top-left hanging,
    // right edge and both bottom corners; nothing reaches the walkways in the middle
    add('plant-seaweed-01/1', 0.012, 0.5, 2);
    add('reef-frame-1', 0.0, 0.8, 1);
    add('reef-frame-2', 0.02, 1.08, 1);
    add('plant-seaweed-02/2', 0.99, 0.56, 2, true);
    add('plant-coral-04', 0.99, 0.82, 2, true);
    add('reef-frame-3', 0.985, 1.08, 1, true);
    add('plant-coral-01', 0.2, 1.06, 2);
    add('plant-coral-03', 0.8, 1.06, 2, true);
    // warm bulbs hanging from the top edge (only a short cord, a bulb and its glow)
    if (!this.textures.exists('hang-bulb')) {
      const pc = new PixelCanvas(7, 34);
      pc.vline(3, 0, 25, rgba(P.n1));
      pc.rect(2, 25, 3, 2, rgba(P.n2));
      pc.rect(1, 27, 5, 5, rgba(P.l0)); pc.rect(2, 32, 3, 1, rgba(P.l1)); pc.set(2, 28, rgba(P.n6));
      pc.set(1, 27, 0); pc.set(5, 27, 0);
      this.textures.addCanvas('hang-bulb', pc.toCanvas());
    }
    for (const [sx, len] of [[0.06, 0], [0.24, 14], [0.47, 4], [0.7, 16], [0.9, 6]] as const) {
      const bulb = this.add.image(0, 0, 'hang-bulb').setScrollFactor(0).setOrigin(0.5, 0);
      const glow = this.add.image(0, 0, 'glow').setScrollFactor(0).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc46a).setAlpha(0.45);
      this.frameLayer.add([glow, bulb]);
      this.frameImgs.push({ img: bulb, sx, sy: 0, dy: -len * 2 }, { img: glow, sx, sy: 0, dy: 60 - len * 2 });
    }
  }

  /** Re-anchors the screen-fixed framing after zoom / resize (scrollFactor-0 objects still scale with zoom). */
  private layoutFrame(): void {
    const cam = this.cameras.main, w = cam.width, h = cam.height, z = cam.zoom;
    // constant on-screen size (as at 2x) so the framing never covers more of the room when zooming in
    for (const f of this.frameImgs) f.img.setScale((f.img.texture.key === 'glow' ? 1 : (f.img.getData('k') as number | undefined) ?? 2) / z).setPosition(w / 2 + (f.sx * w - w / 2) / z, h / 2 + (f.sy * h + f.dy - h / 2) / z);
  }

  private readonly labelOrder: Whale[] = [];
  private debugStatic: Phaser.GameObjects.Graphics | null = null;
  private debugDyn: Phaser.GameObjects.Graphics | null = null;

  /**
   * Optional debug view (dev only, off by default): prop pivots (red), footprints (green), support heights of
   * raised items (yellow), blocked cells (red tint), interaction spots + facing (blue), light sources (orange),
   * whale feet pivots, per-frame anchors and hit areas (cyan).
   */
  setDebug(on: boolean): void {
    this.debugStatic?.destroy(); this.debugDyn?.destroy();
    this.debugStatic = this.debugDyn = null;
    if (!on) return;
    const L = this.built.layout;
    const g = this.add.graphics().setDepth(9.7);
    const P2 = (u: number, v: number) => ({ x: isoX(u, v), y: isoY(u, v) });
    g.fillStyle(0xff3355, 0.22);
    for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) {
      if (!this.built.blocked[y * L.cols + x]) continue;
      g.fillPoints([P2(x, y), P2(x + 1, y), P2(x + 1, y + 1), P2(x, y + 1)], true);
    }
    for (const p of this.built.props) {
      const fw = p.fw ?? 1, fd = p.fd ?? 1;
      g.lineStyle(1, 0x22ff88, 0.9);
      g.strokePoints([P2(p.gx, p.gy), P2(p.gx + fw, p.gy), P2(p.gx + fw, p.gy + fd), P2(p.gx, p.gy + fd)], true);
      const pv = P2(p.gx + fw, p.gy + fd);
      g.lineStyle(1, 0xff2244, 1); g.lineBetween(pv.x - 3, pv.y, pv.x + 3, pv.y); g.lineBetween(pv.x, pv.y - 3, pv.x, pv.y + 3);
      if (p.z) { g.lineStyle(1, 0xffe27a, 1); g.lineBetween(pv.x, pv.y, pv.x, pv.y - p.z); g.strokeCircle(pv.x, pv.y - p.z, 2); }
    }
    for (const s of this.built.spots) {
      const c0 = P2(s.gx + 0.5, s.gy + 0.5);
      g.lineStyle(1, 0x5cb3ea, 1); g.strokeCircle(c0.x, c0.y, 4);
      const d = s.face === 'se' ? [1, 0] : s.face === 'sw' ? [0, 1] : s.face === 'ne' ? [0, -1] : [-1, 0];
      const e = P2(s.gx + 0.5 + d[0] * 0.4, s.gy + 0.5 + d[1] * 0.4);
      g.lineBetween(c0.x, c0.y, e.x, e.y);
    }
    g.lineStyle(1, 0xffb347, 1);
    for (const l of L.lamps) { const c0 = P2(l.gx, l.gy); g.strokeCircle(c0.x, c0.y - 16, 5); }
    this.debugStatic = g;
    this.debugDyn = this.add.graphics().setDepth(9.8);
    this.hudCam.ignore([g, this.debugDyn]);
  }

  private drawDebugWhales(): void {
    const g = this.debugDyn!;
    g.clear();
    for (const w of this.whales.values()) {
      const d = w.debugInfo();
      g.lineStyle(1, 0x00e5ff, 1);
      g.lineBetween(d.x - 4, d.y, d.x + 4, d.y); g.lineBetween(d.x, d.y - 4, d.x, d.y + 4);
      const sx = d.flip ? -1 : 1;
      g.strokeRect(d.x + (d.flip ? -(66 - d.px) : 14 - d.px), d.y + 20 - d.py, 52, 54);
      if (d.anchors) for (const k of ['head', 'eyes', 'fin'] as const) {
        const a = d.anchors[k];
        g.fillStyle(k === 'head' ? 0xff0000 : k === 'eyes' ? 0x00ff00 : 0x0066ff, 1);
        g.fillRect(d.x + sx * (a[0] - d.px) - 1, d.y + (a[1] - d.py) - 1, 3, 3);
      }
    }
  }

  /** Soft elliptical contact shadow on the floor (shared 'shadow' frame, scaled to the footprint). */
  private addContactShadow(x: number, y: number, tiles: number): void {
    const s = this.add.image(x, y, 'world-ui', 'shadow').setAlpha(0.32).setScale(tiles * 1.7, tiles * 1.5);
    this.floorDecor.add(s);
  }


  /**
   * Keeps every name tag and bubble readable: bubbles of whales further back are lifted above the
   * bubbles in front, and name tags are pushed just below any bubble, badge or tag they would overlap.
   * Runs every frame without allocations (reused array, insertion sort).
   */
  private layoutLabels(): void {
    const o = this.labelOrder;
    o.length = 0;
    for (const w of this.whales.values()) {
      let i = o.length;
      o.push(w);
      while (i > 0 && o[i - 1].feetY > w.feetY) { o[i] = o[i - 1]; i--; }
      o[i] = w;
    }
    const n = o.length;
    // bubbles: front-most first (largest feetY), the ones behind move up
    for (let i = n - 1; i >= 0; i--) {
      const a = o[i];
      a.bubbleLift = 0;
      if (!a.hasBubble()) continue;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let j = n - 1; j > i; j--) {
          const b = o[j];
          if (!b.hasBubble()) continue;
          const ay1 = a.bubbleY1() - a.bubbleLift, by1 = b.bubbleY1() - b.bubbleLift;
          if (hit(a.bubbleX0(), ay1 - a.bubbleH(), a.bubbleW(), a.bubbleH(), b.bubbleX0(), by1 - b.bubbleH(), b.bubbleW(), b.bubbleH())) {
            a.bubbleLift = Math.min(40, a.bubbleY1() - (by1 - b.bubbleH()) + 1);
            moved = true;
          }
        }
        if (!moved) break;
      }
    }
    // tags: back-most first, pushed below whatever they collide with
    for (let i = 0; i < n; i++) {
      const a = o[i];
      a.tagDrop = 0;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        const tx = a.tagX0(), ty = a.tagY0() + a.tagDrop, tw = a.tagW(), th = a.tagH();
        for (let j = 0; j < n; j++) {
          const b = o[j];
          if (b === a) continue;
          let bottom = -Infinity;
          if (b.hasBubble()) {
            const by1 = b.bubbleY1() - b.bubbleLift;
            if (hit(tx, ty, tw, th, b.bubbleX0(), by1 - b.bubbleH(), b.bubbleW(), b.bubbleH())) bottom = by1;
          }
          if (b.hasBadge()) {
            const s = b.badgeBox();
            if (hit(tx, ty, tw, th, b.badgeX() - s / 2, b.badgeY1() - s, s, s)) bottom = Math.max(bottom, b.badgeY1());
          }
          if (j < i && hit(tx, ty, tw, th, b.tagX0(), b.tagY0() + b.tagDrop, b.tagW(), b.tagH())) bottom = Math.max(bottom, b.tagY0() + b.tagDrop + b.tagH());
          if (bottom > -Infinity) { a.tagDrop = Math.min(30, bottom + 1 - a.tagY0()); moved = true; break; }
        }
        if (!moved) break;
      }
    }
  }

  /** Warm string-light garlands sagging along the top of both back walls (static art + glows). */
  private addStringLights(): void {
    const L = this.built.layout;
    if (!this.textures.exists('bulb')) {
      const pc = new PixelCanvas(3, 5);
      const cap = rgba(P.n2), b0 = rgba(P.l0), b1 = rgba(P.l1), hi = rgba(P.n6);
      pc.set(1, 0, cap); pc.rect(0, 1, 3, 3, b0); pc.set(1, 4, b1); pc.set(2, 3, b1); pc.set(0, 1, hi);
      this.textures.addCanvas('bulb', pc.toCanvas());
    }
    const wire = this.add.graphics();
    this.wallsBack.add(wire);
    wire.lineStyle(1, 0x2c3150, 1);
    const z0 = L.wallHeight - 5, span = 2, sag = 7;
    const runs: [(t: number) => [number, number], number][] = [
      [(t) => [isoX(t, 0.02), isoY(t, 0.02)], L.cols],
      [(t) => [isoX(0.02, t), isoY(0.02, t)], L.rows],
    ];
    for (const [at, len] of runs) {
      let first = true;
      const steps = Math.floor((len - 0.6) / 0.125);
      for (let i = 0; i <= steps; i++) {
        const t = 0.3 + i * 0.125;
        const f = ((i * 0.125) % span) / span;
        const [x, y] = at(t);
        const yy = y - z0 + Math.sin(f * Math.PI) * sag;
        if (first) { wire.beginPath(); wire.moveTo(x, yy); first = false; } else wire.lineTo(x, yy);
        if (i % 4 === 2) {
          const bulb = this.add.image(Math.round(x), Math.round(yy) + 3, 'bulb');
          this.wallsBack.add(bulb);
          this.lighting.addBulb(bulb.x, bulb.y + 1);
        }
      }
      wire.strokePath();
    }
  }

  private addCanvasImage(layer: Phaser.GameObjects.Layer, key: string, ca: CanvasAt, x = 0, y = 0): Phaser.GameObjects.Image {
    if (this.textures.exists(key)) this.textures.remove(key);
    this.textures.addCanvas(key, ca.pc.toCanvas());
    const img = this.add.image(x, y, key).setOrigin(ca.ox / ca.pc.w, ca.oy / ca.pc.h);
    layer.add(img);
    return img;
  }

  private buildRoom(): { right: CanvasAt; left: CanvasAt; floor: CanvasAt } {
    const L = this.built.layout;
    const walls = buildWalls(L.cols, L.rows, L.wallHeight, L.walls);
    this.addCanvasImage(this.wallsBack, 'walls-left', walls.left);
    this.addCanvasImage(this.wallsBack, 'walls-right', walls.right);
    const floor = buildFloor(L.cols, L.rows, (gx, gy) => (gx >= 0 && gy >= 0 && gx < L.cols && gy < L.rows ? this.built.floor[gy * L.cols + gx] : null), 1, 40, false);
    this.addCanvasImage(this.floorLayer, 'floor', floor);
    // animated porthole with fish in the front wall below the walkway (bottom-right, as in the reference)
    if (!this.anims.exists('porthole-fish')) {
      this.anims.create({ key: 'porthole-fish', frames: Array.from({ length: 8 }, (_, i) => ({ key: 'props', frame: `porthole-fish/${i}` })), frameRate: 5, repeat: -1 });
    }
    const pv = L.rows * 0.62;
    this.porthole = this.add.sprite(isoX(L.cols, pv), isoY(L.cols, pv) + 20, 'props', 'porthole-fish/0');
    this.porthole.play('porthole-fish');
    this.animated.push(this.porthole); // paused with reduced motion / stopped like the other animated props
    this.floorLayer.add(this.porthole);

    // wall-mounted screens and signs
    for (const f of L.walls) {
      const len = f.to - f.from;
      const wx = f.side === 'right' ? isoX(f.from, 0) : isoX(0, f.from);
      const wy = f.side === 'right' ? isoY(f.from, 0) : isoY(0, f.from);
      let img: Phaser.GameObjects.Image | null = null;
      if (f.kind === 'screen-mission-log') {
        img = this.addCanvasImage(this.wallsBack, 'screen-mission-log', paintMissionLog(len), wx, wy);
        this.makeClickable(img, () => this.bridge.options.onOpen('tasks'));
        this.lighting.addScreen('mission-log', isoX(f.from + len / 2, 0.4), isoY(f.from + len / 2, 0.4) - 76, 0xffb347, 1.2);
        this.lighting.setScreenOn('mission-log', true);
      } else if (f.kind === 'screen-agent-pod') {
        img = this.addCanvasImage(this.wallsBack, 'screen-agent-pod-0', paintAgentPod(len, []), wx, wy);
        this.agentPod = { img, sig: '', n: 0, len };
        this.makeClickable(img, () => this.bridge.options.onOpen('activity'));
        this.lighting.addScreen('agent-pod', isoX(f.from + len / 2, 0.4), isoY(f.from + len / 2, 0.4) - 76, 0x00b8d9, 1.2);
        this.lighting.setScreenOn('agent-pod', true);
      } else if (f.kind === 'sign-hq') {
        this.addCanvasImage(this.wallsBack, 'sign-hq', paintSignHq(len), wx, wy);
        this.lighting.addScreen('sign-hq', isoX(0.3, f.from + len / 2), isoY(0.3, f.from + len / 2) - 106, 0x00b8d9, 1.1);
        this.lighting.setScreenOn('sign-hq', true);
      } else if (f.kind === 'sign-whale') {
        this.addCanvasImage(this.wallsBack, 'sign-whale', paintSignWhale(len), wx, wy);
        this.lighting.addScreen('sign-whale', isoX(f.from + len / 2, 0.3), isoY(f.from + len / 2, 0.3) - 104, 0x00b8d9, 0.8);
        this.lighting.setScreenOn('sign-whale', true);
      } else if (f.kind === 'sign-coffee') {
        this.addCanvasImage(this.wallsBack, 'sign-coffee', paintSignCoffee(len), wx, wy);
      }
    }

    // props
    for (const p of this.built.props) this.placeProp(p);
    // expansion zone marker
    const ez = L.expansionZone;
    this.expansionMarker = this.add.image(isoX(ez.x1, ez.y1), isoY(ez.x1, ez.y1), 'world-ui', 'expansion-zone').setAlpha(0.8);
    this.floorDecor.add(this.expansionMarker);
    this.setExpansion(false);

    // front railing (walls_front): fades when a whale is behind it
    for (let gx = 0; gx < L.cols; gx++) this.addRailing('railing-l', gx, L.rows - 1);
    // the right edge keeps its railing only where no furniture stands against it (bookshelves, aquarium)
    for (let gy = 0; gy < L.rows; gy++) if (!this.built.blocked[gy * L.cols + L.cols - 1]) this.addRailing('railing-r', L.cols - 1, gy);
    this.addRailing('railing-post', L.cols - 1, L.rows - 1);

    // outside coral clusters
    for (const o of L.outside) {
      // clusters have a 3x3 footprint, centered where the old 2x2 ones were
      const img = this.add.image(isoX(o.gx + 2.5, o.gy + 2.5), isoY(o.gx + 2.5, o.gy + 2.5), 'props', o.sprite);
      if (o.layer === 'back') { img.setDepth(5); this.ocean.add(img); }
      else { img.setDepth(100 + img.y); this.wallsFront.add(img); } // never faded: corals stay solid
    }

    // floor lanterns: visible light sources standing on the floor, each with its warm pool and a small glow
    for (const l of L.lamps) {
      const x = Math.round(isoX(l.gx, l.gy)), y = Math.round(isoY(l.gx, l.gy));
      const lantern = this.add.image(x, y, 'props', 'floor-lantern').setDepth(characterDepth(y) - 1);
      this.world.add(lantern);
      this.addContactShadow(x, y, 0.45);
      this.lighting.addLamp(x, y, this.floorDecor, 1.6);
      this.lighting.addBulb(x, y - 16, 0xffb347, 0.32);
    }
    if (!this.anims.exists('lamp-flicker')) {
      this.anims.create({ key: 'lamp-flicker', frames: [{ key: 'props', frame: 'lamp-hanging/0', duration: 4200 }, { key: 'props', frame: 'lamp-hanging/1', duration: 90 }, { key: 'props', frame: 'lamp-hanging/0', duration: 1600 }, { key: 'props', frame: 'lamp-hanging/1', duration: 70 }], repeat: -1 });
    }
    this.addStringLights();
    // hanging signs
    for (const s of L.hangingSigns) {
      const img = this.add.image(isoX(s.gx, s.gy), isoY(s.gx, s.gy) - s.z, 'props', s.sprite);
      this.fx.add(img);
      if (s.id === 'sign-sandbox') {
        this.sandboxSign = img;
        this.lighting.addScreen('sign-sandbox', img.x, img.y + 18, 0x39c2b0, 0.7);
      }
    }
    // mailbox counter badge
    this.mailBadge = this.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.ui.add(this.mailBadge);
    return { ...walls, floor };
  }

  private addRailing(frame: string, gx: number, gy: number): void {
    const img = this.add.image(isoX(gx + 1, gy + 1), isoY(gx + 1, gy + 1), 'props', frame);
    img.setDepth(img.y);
    this.wallsFront.add(img);
    this.railings.push({ img, x: img.x, y: img.y });
  }

  private placeProp(p: PropPlacement): void {
    const tex = this.textures.get('props');
    if (!tex.has(p.sprite)) return;
    const fw = p.fw ?? 1, fd = p.fd ?? 1;
    const x = isoX(p.gx + fw, p.gy + fd), y = isoY(p.gx + fw, p.gy + fd) - (p.z ?? 0);
    const bias = p.depthBias ?? 0;
    const imgs: Phaser.GameObjects.Image[] = [];
    if (fw * fd === 1) {
      let img: Phaser.GameObjects.Image;
      if (p.anim) {
        const key = `prop-anim:${p.anim.frames.join(',')}`;
        if (!this.anims.exists(key)) this.anims.create({ key, frames: p.anim.frames.map((f) => ({ key: 'props', frame: f })), frameRate: p.anim.fps, repeat: -1 });
        const spr = this.add.sprite(x, y, 'props', p.anim.frames[0]);
        spr.play(key);
        this.animated.push(spr);
        img = spr;
      } else img = this.add.image(x, y, 'props', p.sprite);
      img.setDepth(rowDepth(p.gx + p.gy) + bias);
      imgs.push(img);
      if (p.sprite === 'chair-office') {
        const rear = p.chairBack === 'rear-n' || p.chairBack === 'rear-w';
        const frame = p.chairBack === 'rear-n' ? 'chair-office-back-n' : p.chairBack === 'rear-w' ? 'chair-office-back-w' : 'chair-office-back';
        const back = this.add.image(x, y, 'props', frame).setDepth(rowDepth(p.gx + p.gy) + (rear ? -4 : 3));
        imgs.push(back);
      }
    } else {
      // Slice into one strip per half-tile column, each with its own y-sort depth.
      const depths = stripDepths(p.gx, p.gy, fw, fd);
      const frame = tex.get(p.sprite);
      const W = frame.width;
      for (let col = 0; col < fw + fd; col++) {
        const x0 = col === 0 ? 0 : 2 + col * 32;
        const x1 = col === fw + fd - 1 ? W : 2 + (col + 1) * 32;
        const img = this.add.image(x, y, 'props', p.sprite).setCrop(x0, 0, x1 - x0, frame.height);
        img.setDepth(depths[col] + bias);
        imgs.push(img);
      }
    }
    this.world.add(imgs);
    if (p.id) this.propImgs.set(p.id, imgs);
    if (p.sprite.startsWith('monitor') && p.id) {
      this.monitors.set(p.id.replace('-monitor', ''), imgs[0]);
      // soft screen light on the face of the whale seated behind the desk (the screen faces it)
      this.lighting.addScreen(p.id, isoX(p.gx + 0.45, p.gy - 0.25), isoY(p.gx + 0.45, p.gy - 0.25) - 40);
    }
    if (p.sprite === 'ops-center-console') {
      this.lighting.addScreen('ops', isoX(p.gx - 0.3, p.gy + 1.4), isoY(p.gx - 0.3, p.gy + 1.4) - 40, 0x89b3f8, 0.35);
      this.lighting.setScreenOn('ops', true);
    }
    // small warm amber light points: desk lamps and candle jars
    if (p.sprite === 'deco-lamp' || p.sprite === 'deco-candle') {
      const lamp = p.sprite === 'deco-lamp';
      const lu = lamp ? 0.63 : 0.84, lv = lamp ? 0.37 : 0.51, lz = 19.5 + (lamp ? 15 : 7) + (p.z ?? 0);
      this.lighting.addBulb(isoX(p.gx + lu, p.gy + lv), isoY(p.gx + lu, p.gy + lv) - lz, 0xffb347, lamp ? 0.42 : 0.3);
    }
    // soft contact shadow under every floor-standing object (anchored at its footprint center)
    if (!p.z && p.blocks !== false || CONTACT_SHADOW.has(p.sprite)) {
      const cx = isoX(p.gx + fw / 2, p.gy + fd / 2), cy = isoY(p.gx + fw / 2, p.gy + fd / 2);
      this.addContactShadow(cx, cy, (fw + fd) / 2);
    }
    if (p.id === 'approval-box') this.mailbox = imgs[0];
    if (p.interact) {
      const target = p.interact;
      for (const img of imgs) {
        this.makeClickable(img, () => {
          if (target === 'coffee') this.puffSteam(x, y - 40);
          else this.bridge.options.onOpen(target);
        });
      }
    }
  }

  private makeClickable(img: Phaser.GameObjects.Image, fn: () => void): void {
    img.setInteractive({ pixelPerfect: true, cursor: 'pointer' });
    img.setData('onClick', fn);
  }

  private puffSteam(x: number, y: number): void {
    if (!this.anims.exists('steam')) this.anims.create({ key: 'steam', frames: [0, 1, 2, 3].map((i) => ({ key: 'sealife', frame: `steam/${i}` })), frameRate: 6, repeat: 2 });
    const s = this.add.sprite(x, y, 'sealife', 'steam/0');
    this.fx.add(s);
    s.play('steam');
    s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => s.destroy());
  }

  private setExpansion(on: boolean): void {
    this.expansionActive = on;
    for (const [id, imgs] of this.propImgs) if (id.startsWith('desk-8')) imgs.forEach((i) => i.setVisible(on));
    this.expansionMarker?.setVisible(!on);
  }

  // ---------------------------------------------------------------- ocean & ambient life

  private addAmb(list: Amb[], obj: Amb['obj'], f: number, vx = 0, amp = 0): void {
    list.push({ obj, f, bx: obj.x, by: obj.y, vx, phase: Math.random() * 6, amp, minX: -950, maxX: 1150 });
  }

  private buildOcean(): void {
    this.oceanFar = this.add.image(ROOM_CX, ROOM_CY - 80, 'ocean-far').setDepth(0);
    this.ocean.add(this.oceanFar);
    this.addAmb(this.amb, this.oceanFar, 0.2);

    for (let i = 0; i < 6; i++) {
      const ray = this.add.image(-600 + i * 260 + Math.random() * 80, -420, 'fx-ray').setOrigin(0.5, 0).setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.1 + Math.random() * 0.1).setRotation(-0.25 + Math.random() * 0.1).setDepth(2).setScale(1 + Math.random() * 0.6, 1.3);
      ray.setData('base', ray.alpha);
      this.ocean.add(ray);
      this.rays.push(ray);
      this.addAmb(this.amb, ray, 0.4);
    }
    const mkAnim = (name: string, n: number, fps: number) => {
      const key = `sea:${name}`;
      if (!this.anims.exists(key)) this.anims.create({ key, frames: Array.from({ length: n }, (_, i) => ({ key: 'sealife', frame: `${name}/${i}` })), frameRate: fps, repeat: -1 });
      return key;
    };
    // distant whale
    const whale = this.add.sprite(-500, -170, 'sealife', 'whale-far/0').setDepth(1).setAlpha(0.85);
    whale.play(mkAnim('whale-far', 8, 5));
    this.ocean.add(whale);
    this.addAmb(this.amb, whale, 0.5, 9, 10);
    // fish schools
    const species = ['fish-a', 'fish-b', 'fish-c'];
    for (let s = 0; s < 8; s++) {
      const sp = species[s % 3], dir = s % 2 ? 1 : -1;
      const by = -220 + Math.random() * 400, bx = -700 + Math.random() * 1500, vx = (10 + Math.random() * 14) * dir;
      const n = 4 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        const f = this.add.sprite(bx + (Math.random() - 0.5) * 60, by + (Math.random() - 0.5) * 30, 'sealife', `${sp}/0`).setDepth(3);
        f.play({ key: mkAnim(sp, 4, 6), startFrame: i % 4 });
        f.setFlipX(dir > 0);
        this.ocean.add(f);
        this.addAmb(this.amb, f, 0.65, vx, 2 + Math.random() * 3);
      }
    }
    // rising bubbles pool (ocean + room)
    if (!this.anims.exists('sea:bubble')) this.anims.create({ key: 'sea:bubble', frames: [0, 1, 2, 3, 4].map((i) => ({ key: 'sealife', frame: `bubble/${i}` })), frameRate: 2, repeat: 0 });
    for (let i = 0; i < 26; i++) {
      const img = this.add.sprite(0, 0, 'sealife', 'bubble/0').setVisible(false);
      (i < 14 ? this.ocean : this.fx).add(img.setDepth(4));
      this.bubbles.push({ img, vy: 0, life: 0, x0: 0, phase: 0 });
    }
    // bioluminescent fish (Rest mode only), in a masked layer above the night overlay
    for (let i = 0; i < 18; i++) {
      const y = -220 + Math.random() * 440, x = -700 + Math.random() * 1500, dir = Math.random() < 0.5 ? 1 : -1;
      const f = this.add.sprite(x, y, 'sealife', 'fish-glow/0').setFlipX(dir > 0);
      f.play({ key: mkAnim('fish-glow', 4, 5), startFrame: i % 4 });
      const g = this.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(i % 3 ? 0x8ef0d8 : 0xf08ac8).setScale(0.3).setAlpha(0.8);
      this.bioLayer.add([g, f]);
      const vx = (6 + Math.random() * 10) * dir;
      this.addAmb(this.bioAmb, f, 0.65, vx, 4);
      this.addAmb(this.bioAmb, g, 0.65, vx, 4);
      this.bioAmb[this.bioAmb.length - 1].phase = this.bioAmb[this.bioAmb.length - 2].phase;
    }
    this.bioLayer.setVisible(false);
  }

  /** Bio-glow layer is masked to where the ocean is visible (outside the room + window glass). */
  private buildBioMask(walls: { right: CanvasAt; left: CanvasAt; floor: CanvasAt }): void {
    const x0 = -1000, y0 = -700, w = 2200, h = 1600;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    for (const ca of [walls.right, walls.left, walls.floor]) ctx.drawImage(ca.pc.toCanvas(), -x0 - ca.ox, -y0 - ca.oy);
    if (this.textures.exists('ocean-mask')) this.textures.remove('ocean-mask');
    this.textures.addCanvas('ocean-mask', cv);
    const maskImg = this.make.image({ x: x0, y: y0, key: 'ocean-mask', add: false }).setOrigin(0, 0);
    if (this.game.renderer.type === Phaser.WEBGL) this.bioLayer.setMask(maskImg.createBitmapMask());
  }

  private spawnBubble(): void {
    const b = this.bubbles.find((x) => x.life <= 0);
    if (!b) return;
    const inRoom = this.fx.exists(b.img);
    let x: number, y: number;
    if (inRoom) {
      const p = this.built.props.filter((q) => q.sprite.startsWith('plant') || q.sprite === 'aquarium');
      const q = p[Math.floor(Math.random() * p.length)];
      x = isoX(q.gx + 0.5, q.gy + 0.5) + (Math.random() - 0.5) * 10; y = isoY(q.gx + 0.5, q.gy + 0.5) - 30;
    } else { x = -800 + Math.random() * 1700; y = 300 + Math.random() * 200; }
    b.img.setPosition(x, y).setVisible(true).play('sea:bubble');
    b.x0 = x; b.vy = -(14 + Math.random() * 16); b.life = inRoom ? 3 + Math.random() * 2 : 12 + Math.random() * 8; b.phase = Math.random() * 6;
  }

  private updateAmbient(dt: number, now: number): void {
    const cam = this.cameras.main;
    // manual parallax around the room center: far layers move slower than the room when panning
    const offX = cam.scrollX + cam.width / 2 - ROOM_CX, offY = cam.scrollY + cam.height / 2 - ROOM_CY;
    const still = this.reducedMotion || this.frozen;
    const step = (list: Amb[]) => {
      for (const a of list) {
        if (!still && a.vx) {
          a.bx += a.vx * dt;
          if (a.bx > a.maxX) a.bx = a.minX; else if (a.bx < a.minX) a.bx = a.maxX;
        }
        const k = this.reducedMotion ? 0 : 1 - a.f;
        const bob = still ? 0 : Math.sin(now / 900 + a.phase) * a.amp;
        a.obj.x = Math.round(a.bx + offX * k);
        a.obj.y = Math.round(a.by + bob + offY * k);
      }
    };
    step(this.amb);
    if (this.bioLayer.visible) step(this.bioAmb);
    if (still) return;
    for (const r of this.rays) r.setAlpha((r.getData('base') as number) * (0.75 + Math.sin(now / 2300 + r.x) * 0.25));
    this.bubbleSpawn -= dt;
    if (this.bubbleSpawn <= 0) { this.spawnBubble(); this.bubbleSpawn = 0.35 + Math.random() * 0.6; }
    for (const b of this.bubbles) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.img.y += b.vy * dt;
      b.img.x = b.x0 + Math.sin(now / 400 + b.phase) * 3;
      if (b.life <= 0) b.img.setVisible(false);
    }
  }

  // ---------------------------------------------------------------- HUD (replay frame)

  private buildHud(): void {
    this.replayFrame = this.add.graphics();
    const text = 'REPLAY - NOT LIVE ACTIVITY';
    const pc = new PixelCanvas(measure(text) + 14, 13);
    pc.rect(0, 0, pc.w, pc.h, rgba(P.v1));
    pc.rect(1, 1, pc.w - 2, pc.h - 2, rgba(P.v2));
    drawText(pc, 7, 4, text, rgba(P.n6), rgba(P.v0));
    pc.rect(3, 4, 2, 5, rgba(P.c2));
    if (this.textures.exists('hud-replay')) this.textures.remove('hud-replay');
    this.textures.addCanvas('hud-replay', pc.toCanvas());
    this.replayLabel = this.add.image(0, 0, 'hud-replay').setOrigin(0.5, 0).setScale(2);
    this.hud.add([this.replayFrame, this.replayLabel]);
    this.layoutHud();
  }

  private layoutHud(): void {
    const w = this.scale.width, h = this.scale.height;
    const g = this.replayFrame;
    g.clear();
    const col = 0xc46be0;
    for (let x = 0; x < w; x += 24) { g.fillStyle(col, 0.9); g.fillRect(x, 0, 14, 4); g.fillRect(x, h - 4, 14, 4); }
    for (let y = 0; y < h; y += 24) { g.fillRect(0, y, 4, 14); g.fillRect(w - 4, y, 4, 14); }
    this.replayLabel.setPosition(Math.round(w / 2), 10);
    const on = this.bridge.replay;
    g.setVisible(on); this.replayLabel.setVisible(on);
  }

  // ---------------------------------------------------------------- camera & input

  private onResize(size: Phaser.Structs.Size): void {
    const cam = this.cameras.main;
    const midX = cam.scrollX + cam.width / 2, midY = cam.scrollY + cam.height / 2;
    this.hudCam.setSize(size.width, size.height);
    cam.setSize(size.width, size.height);
    cam.centerOn(midX, midY);
    this.layoutHud();
    this.fitCamera(false);
  }

  /** World rectangle the camera may show: the room interior (back walls + string lights to the front railing). */
  private camBounds(): { x0: number; y0: number; x1: number; y1: number } {
    const L = this.built.layout;
    return {
      x0: isoX(0, L.rows) + 8, x1: isoX(L.cols, 0) - 8,
      y0: isoY(0, 0) - L.wallHeight - 34, y1: isoY(L.cols, L.rows) + 150,
    };
  }

  /** Smallest integer zoom at which the viewport fits inside the interior (never shows the outside). */
  private minZoom(): number {
    const b = this.camBounds(), w = this.scale.width, h = this.scale.height;
    let z = 1;
    while (z < 8 && (w / z > b.x1 - b.x0 || h / z > b.y1 - b.y0)) z++;
    return z;
  }

  private maxZoom(): number { return Math.max(3, this.minZoom() + 1); }

  /** Default zoom: one step closer than the zoom-out limit (immersive, like the concept art). */
  private fitZoom(): number { return Math.min(this.minZoom() + 1, this.maxZoom()); }

  private fitCamera(center: boolean): void {
    const cam = this.cameras.main;
    cam.setZoom(Phaser.Math.Clamp(this.bridge.userZoom ?? this.fitZoom(), this.minZoom(), this.maxZoom()));
    if (center) {
      const L = this.built.layout;
      cam.centerOn(isoX(L.cols / 2, L.rows / 2) + 10, isoY(L.cols / 2, L.rows / 2) - L.wallHeight * 0.25);
    }
    this.clampCamera();
    this.layoutFrame();
    // cover the viewport with the far ocean even on huge screens
    const need = Math.max(this.scale.width / cam.zoom / this.oceanFar.width, this.scale.height / cam.zoom / this.oceanFar.height) * 1.3;
    this.oceanFar.setScale(Math.max(1, Math.ceil(need)));
  }

  private clampCamera(): void {
    const cam = this.cameras.main;
    const mx = cam.scrollX + cam.width / 2, my = cam.scrollY + cam.height / 2;
    const b = this.camBounds(), hw = cam.width / 2 / cam.zoom, hh = cam.height / 2 / cam.zoom;
    const cx = b.x0 + hw > b.x1 - hw ? (b.x0 + b.x1) / 2 : Phaser.Math.Clamp(mx, b.x0 + hw, b.x1 - hw);
    // vertical limits follow the room's diamond: the view may show at most a little ceiling above the
    // highest wall top in view, and at most a little beyond the lowest floor edge in view
    const L = this.built.layout;
    const xa = cx - hw, xb = cx + hw;
    const top = Math.abs(Phaser.Math.Clamp(0, xa, xb)) / 2 - L.wallHeight - 46;
    const fx = isoX(L.cols, L.rows);
    const xf = Phaser.Math.Clamp(fx, xa, xb);
    const bottom = (xf <= fx ? isoY(L.cols, L.rows) - (fx - xf) / 2 : isoY(L.cols, L.rows) - (xf - fx) / 2) + 150;
    const lo = Math.max(b.y0, top) + hh, hi = Math.min(b.y1, bottom) - hh;
    const cy = lo > hi ? (lo + hi) / 2 : Phaser.Math.Clamp(my, lo, hi);
    if (cx !== mx || cy !== my) cam.centerOn(cx, cy);
  }

  setZoom(z: number, px?: number, py?: number): void {
    const cam = this.cameras.main;
    const nz = Phaser.Math.Clamp(Math.round(z), this.minZoom(), this.maxZoom());
    this.bridge.userZoom = nz;
    const sx = px ?? cam.width / 2, sy = py ?? cam.height / 2;
    const midX = cam.scrollX + cam.width / 2, midY = cam.scrollY + cam.height / 2;
    const wx = midX + (sx - cam.width / 2) / cam.zoom, wy = midY + (sy - cam.height / 2) / cam.zoom;
    cam.setZoom(nz);
    cam.centerOn(wx - (sx - cam.width / 2) / nz, wy - (sy - cam.height / 2) / nz);
    this.fitCamera(false);
  }

  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { this.drag = { down: true, moved: false, x: p.x, y: p.y }; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag.down || this.bridge.labOpen) return;
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < 4) return;
      this.drag.moved = true;
      const cam = this.cameras.main;
      cam.scrollX -= dx / cam.zoom; cam.scrollY -= dy / cam.zoom;
      this.drag.x = p.x; this.drag.y = p.y;
      this.clampCamera();
      this.game.canvas.style.cursor = 'grabbing';
    });
    this.input.on('pointerup', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      const wasDrag = this.drag.moved;
      this.drag.down = false; this.drag.moved = false;
      this.game.canvas.style.cursor = '';
      if (wasDrag || this.bridge.labOpen) return;
      const hit = over.find((o) => typeof o.getData('onClick') === 'function');
      if (hit) (hit.getData('onClick') as () => void)();
      else this.bridge.options.onSelectAgent(null);
    });
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.bridge.labOpen || dy === 0) return;
      this.setZoom(this.cameras.main.zoom + (dy < 0 ? 1 : -1), p.x, p.y);
    });
    // Keyboard: only while the canvas has focus (never steals keys from the React app).
    const canvas = this.game.canvas;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Underwater office. Tab cycles through agents, Enter selects, Escape clears.');
    this.onKey = (e: KeyboardEvent) => {
      const ids = this.bridge.agents.map((a) => a.id).filter((id) => this.whales.has(id));
      if (e.key === 'Tab' && ids.length) {
        const next = this.focusIndex + (e.shiftKey ? -1 : 1);
        if (next < 0 || next >= ids.length) { this.focusIndex = -1; return; } // let focus leave the canvas
        e.preventDefault();
        this.focusIndex = next;
        this.bridge.options.onSelectAgent(ids[next]);
        this.centerOnWhale(ids[next]);
      } else if (e.key === 'Escape') {
        this.bridge.options.onSelectAgent(null);
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const cam = this.cameras.main, s = 24 / cam.zoom;
        if (e.key === 'ArrowLeft') cam.scrollX -= s; if (e.key === 'ArrowRight') cam.scrollX += s;
        if (e.key === 'ArrowUp') cam.scrollY -= s; if (e.key === 'ArrowDown') cam.scrollY += s;
        this.clampCamera();
      } else if (e.key === '+' || e.key === '=') this.setZoom(this.cameras.main.zoom + 1);
      else if (e.key === '-') this.setZoom(this.cameras.main.zoom - 1);
    };
    canvas.addEventListener('keydown', this.onKey);
  }

  private centerOnWhale(id: string): void {
    const w = this.whales.get(id);
    if (!w) return;
    const cam = this.cameras.main;
    const view = cam.worldView;
    if (!view.contains(w.feetX, w.feetY - 20)) { cam.centerOn(w.feetX, w.feetY - 20); this.clampCamera(); }
  }

  // ---------------------------------------------------------------- spots (WhaleHost)

  private spotById(id: string): Spot | undefined { return this.built.spots.find((s) => s.id === id); }

  deskSpot(agentId: string): Spot | null {
    const id = this.deskOwner.get(agentId);
    return id ? this.spotById(id) ?? null : null;
  }

  claim(kind: SpotKind, agentId: string): Spot | null {
    const taken = new Set<string>();
    for (const [a, s] of this.claims) if (a !== agentId) taken.add(s);
    for (const [a, s] of this.deskOwner) if (a !== agentId) taken.add(s);
    const free = this.built.spots.filter((s) => s.kind === kind && !taken.has(s.id));
    if (!free.length) return null;
    // idle activities pick randomly; functional spots (meeting, approvals, rest) fill in order
    const pick = kind === 'coffee_spot' || kind === 'library_spot' ? free[Math.floor(Math.random() * free.length)] : free[0];
    this.claims.set(agentId, pick.id);
    return pick;
  }

  release(agentId: string): void { this.claims.delete(agentId); }

  randomWalkCell(): [number, number] {
    const taken = new Set(this.built.spots.map((s) => s.gy * this.grid.cols + s.gx));
    for (let i = 0; i < 20; i++) {
      const c = this.walkCells[Math.floor(Math.random() * this.walkCells.length)];
      if (!taken.has(c)) return [c % this.grid.cols, Math.floor(c / this.grid.cols)];
    }
    const c = this.walkCells[0];
    return [c % this.grid.cols, Math.floor(c / this.grid.cols)];
  }

  onClick(agentId: string): void { this.bridge.options.onSelectAgent(agentId); }

  private assignDesk(agent: OfficeAgent): void {
    if (this.deskOwner.has(agent.id)) return;
    const owned = new Set(this.deskOwner.values());
    const slots = this.built.spots.filter((s) => s.kind === 'desk_slot' && !owned.has(s.id));
    let s = agent.isOrchestrator ? slots.find((x) => x.ops) : undefined;
    if (!s) s = slots.find((x) => !x.ops && !x.expansion);
    if (!s) { s = slots.find((x) => x.expansion); if (s) this.setExpansion(true); }
    if (s) this.deskOwner.set(agent.id, s.id);
  }

  // ---------------------------------------------------------------- contract application

  syncAgents(): void {
    if (!this.ready) return;
    const agents = this.bridge.agents;
    const ids = new Set(agents.map((a) => a.id));
    for (const [id, w] of this.whales) {
      if (!ids.has(id)) { w.destroy(); this.whales.delete(id); this.deskOwner.delete(id); this.claims.delete(id); }
    }
    if (![...this.deskOwner.values()].some((s) => this.spotById(s)?.expansion)) this.setExpansion(false);
    for (const a of agents) {
      this.assignDesk(a);
      let w = this.whales.get(a.id);
      if (!w) {
        const desk = this.deskSpot(a.id);
        w = new Whale(this, a, desk ? [desk.gx, desk.gy] : this.randomWalkCell());
        this.whales.set(a.id, w);
        if (this.frozen) w.setFrozen(true);
      } else w.setAgent(a);
    }
    this.applyIntents();
    this.updateAgentPod();
    this.applySelected();
  }

  private collabPartner(a: OfficeAgent, now: number): OfficeAgent | null {
    const o = this.collabOverride.get(a.id);
    const byId = (id: string) => this.bridge.agents.find((x) => x.id === id) ?? null;
    if (o && o.until > now) return byId(o.partner);
    if (a.state === 'collaborating' && a.collaboratingWith) return byId(a.collaboratingWith);
    return null;
  }

  private applyIntents(): void {
    const mode = this.bridge.mode;
    if (mode === 'stopped') return; // everything freezes where it is
    const now = this.time.now;
    let pending = 0, anyApproval = false;
    for (const a of this.bridge.agents) {
      const w = this.whales.get(a.id);
      pending += Math.max(0, a.pendingApprovals || 0);
      if (a.state === 'needs_approval') anyApproval = true;
      if (!w) continue;
      const intent = intentFor(a, mode, this.collabPartner(a, now));
      w.setIntent(intent);
      const desk = this.deskSpot(a.id)?.desk;
      if (desk) this.setMonitor(desk, mode === 'rest' ? 'off' : intent.monitor);
    }
    const ownedDesks = new Set([...this.deskOwner.values()].map((s) => this.spotById(s)?.desk));
    for (const id of this.monitors.keys()) if (!ownedDesks.has(id)) this.setMonitor(id, 'off');
    if (this.mailbox) {
      this.mailbox.setFrame(pending > 0 || anyApproval ? 'approval-box-pending' : 'approval-box-empty');
      if (pending > 0) {
        this.mailBadge.setTexture(ensureBubbleTexture(this, 'approval', String(pending))).setVisible(true);
        this.mailBadge.setOrigin(9.5 / this.mailBadge.width, 1).setPosition(this.mailbox.x + 2, this.mailbox.y - 52);
      } else this.mailBadge.setVisible(false);
    }
  }

  private setMonitor(desk: string, state: 'off' | 'code' | 'chart' | 'alert'): void {
    const m = this.monitors.get(desk);
    if (!m) return;
    m.setFrame(`monitor-${state}`);
    this.lighting.setScreenOn(`${desk}-monitor`, state !== 'off', state === 'alert' ? 0xff6f91 : state === 'chart' ? 0x9bdcf5 : 0x8ef0d8);
  }

  private updateAgentPod(): void {
    if (!this.agentPod) return;
    const colorOf: Record<string, string> = { idle: P.n3, working: P.w2, thinking: P.v3, collaborating: P.o6, waiting: P.l1, needs_approval: P.c1, completed: P.g1, error: P.l2 };
    const entries = this.bridge.agents.map((a) => ({ name: a.name, color: a.enabled ? colorOf[a.state] ?? P.n3 : P.n2 }));
    const sig = entries.map((e) => e.name + e.color).join('|');
    if (sig === this.agentPod.sig) return;
    this.agentPod.sig = sig;
    const ca = paintAgentPod(this.agentPod.len, entries);
    const oldKey = this.agentPod.img.texture.key;
    const key = `screen-agent-pod-${++this.agentPod.n}`;
    this.textures.addCanvas(key, ca.pc.toCanvas());
    this.agentPod.img.setTexture(key);
    if (oldKey !== key && this.textures.exists(oldKey)) this.textures.remove(oldKey);
  }

  applyMode(initial = false): void {
    if (!this.ready) return;
    const mode = this.bridge.mode;
    this.lighting.setMode(mode, this.reducedMotion || initial);
    const sandbox = mode === 'sandbox';
    if (sandbox !== this.sandbox) {
      this.sandbox = sandbox;
      for (const w of this.whales.values()) w.refreshAvatar();
    }
    this.sandboxSign?.setFrame(sandbox ? 'sign-sandbox-on' : 'sign-sandbox-off');
    this.lighting.setScreenOn('sign-sandbox', sandbox);
    const frozen = mode === 'stopped';
    if (frozen !== this.frozen) {
      this.frozen = frozen;
      for (const w of this.whales.values()) w.setFrozen(frozen);
      for (const s of this.animated) frozen ? s.anims.pause() : s.anims.resume();
    }
    this.bioLayer.setVisible(mode === 'rest');
    this.lighting.setScreenOn('agent-pod', mode !== 'rest');
    this.lighting.setScreenOn('mission-log', mode !== 'rest');
    this.layoutHud();
    if (!frozen) {
      for (const w of this.whales.values()) w.replan();
      this.applyIntents();
    }
  }

  applySelected(): void {
    for (const w of this.whales.values()) w.setSelected(w.id === this.bridge.selected);
    if (this.bridge.selected) {
      const ids = this.bridge.agents.map((a) => a.id);
      this.focusIndex = ids.indexOf(this.bridge.selected);
    } else this.focusIndex = -1;
  }

  applyReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    for (const s of this.animated) on ? s.anims.pause() : (this.frozen ? null : s.anims.resume());
    for (const w of this.whales.values()) w.replan();
    this.applyIntents();
  }

  showBubble(id: string, icon: BubbleIcon, text?: string): void {
    this.whales.get(id)?.showBubble(icon, text, this.time.now);
  }

  collaborate(from: string, to: string, ms = 6000): void {
    const until = this.time.now + ms;
    this.collabOverride.set(from, { partner: to, until });
    this.collabOverride.set(to, { partner: from, until });
    this.applyIntents();
  }

  // ---------------------------------------------------------------- frame loop

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000), now = this.time.now;
    for (const w of this.whales.values()) w.update(dt, now);
    this.layoutLabels();
    if (this.debugDyn) this.drawDebugWhales();
    this.updateAmbient(dt, now);
    this.lighting.update(dt, now, this.reducedMotion);
    // expire collaboration overrides
    if (this.collabOverride.size) {
      let changed = false;
      for (const [id, o] of this.collabOverride) if (o.until <= now) { this.collabOverride.delete(id); changed = true; }
      if (changed) this.applyIntents();
    }
    // fade front railing / corals when a whale is behind them (every few frames)
    if ((this.frameCount++ & 3) === 0) {
      for (const r of this.railings) {
        let near = false;
        for (const w of this.whales.values()) {
          const dx = w.feetX - r.x, dy = r.y - w.feetY;
          if (dy > -6 && dy < 70 && Math.abs(dx) < 46) { near = true; break; }
        }
        const target = near ? 0.35 : 1;
        r.img.alpha += (target - r.img.alpha) * 0.35;
      }
    }
  }
}

/** Axis-aligned box overlap (label layout). */
function hit(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}
