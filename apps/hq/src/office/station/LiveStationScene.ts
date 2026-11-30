// The live Underwater Office on the rebuilt station art. Same contract and behaviour as the legacy
// OfficeScene (Whale actors, intents, A*, bubbles, tags, selection, modes, replay, click targets), but the
// world is the layered station composition: baked layers as images, furniture as depth-sorted strips
// (front edge of every column), foreground layers in chunks that turn see-through over whales.

import Phaser from 'phaser';
import type { BubbleIcon, OfficeAgent } from '../contract';
import type { OfficeBridge } from '../scenes/OfficeScene';
import { generateAll, ensureWhaleAnims } from '../assets/index';
import { registerAtlas } from '../assets/atlas';
import { buildWhaleFrames } from '../assets/whale';
import { buildAccessoryFrames } from '../assets/accessories';
import { ensureBubbleTexture } from '../assets/ui';
import { Grid } from '../systems/pathfinding';
import { intentFor } from '../systems/behavior';
import { Whale, type WhaleHost } from '../actors/Whale';
import { Lighting } from '../lighting';
import { drawText, measure } from '../assets/font';
import { PixelCanvas, rgba } from '../assets/pixel';
import { P } from '../palette';
import type { Spot, SpotKind } from '../world/layout';
import { buildStation, type Station } from './compose';
import { buildLiveLayout, OFFSET, ZONES, MAILBOX, toWorld, type LiveLayout } from './live';
import { WHALE_S, STATION_SHAPE } from './actors';
import { Layer } from './raster';
import { W, HGT } from './geom';
import { paintAgentPodBoard, AGENT_POD_BOX } from './back';
import { paintPanel, type PanelPos } from './surround';
import { drawNavDebug } from './nav';

/** Screen px reserved by the React HUD (top bar / bottom dock) when framing the station. */
const HUD_TOP = 64, HUD_BOTTOM = 96;
const CHUNK = 40;

interface FadeChunk { img: Phaser.GameObjects.Image; x0: number; y0: number; x1: number; y1: number; min: number }

export class LiveStationScene extends Phaser.Scene implements WhaleHost {
  world!: Phaser.GameObjects.Layer;
  floorDecor!: Phaser.GameObjects.Layer;
  ui!: Phaser.GameObjects.Layer;
  grid!: Grid;
  reducedMotion = false;
  frozen = false;
  sandbox = false;

  private st!: Station;
  private lay!: LiveLayout;
  private hud!: Phaser.GameObjects.Layer;
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  private lighting!: Lighting;
  private lightDay!: Phaser.GameObjects.Image;
  private lightNight!: Phaser.GameObjects.Image;
  private readonly whales = new Map<string, Whale>();
  private readonly deskOwner = new Map<string, string>();
  private readonly claims = new Map<string, string>();
  private readonly collabOverride = new Map<string, { partner: string; until: number }>();
  private readonly chunks: FadeChunk[] = [];
  private readonly labelOrder: Whale[] = [];
  private walkCells: number[] = [];
  private mailbox!: Phaser.GameObjects.Image;
  private mailBadge!: Phaser.GameObjects.Image;
  private sandboxSign!: Phaser.GameObjects.Image;
  private agentPod: { img: Phaser.GameObjects.Image; sig: string; n: number } | null = null;
  private replayFrame!: Phaser.GameObjects.Graphics;
  private replayLabel!: Phaser.GameObjects.Image;
  private debugImg: Phaser.GameObjects.Image | null = null;
  private drag = { down: false, moved: false, x: 0, y: 0 };
  private focusIndex = -1;
  private frameCount = 0;
  private ready = false;
  private onKey?: (e: KeyboardEvent) => void;
  private lightMix = 0; // 0 = day light layer, 1 = night light layer

  constructor(private readonly bridge: OfficeBridge) { super({ key: 'Office' }); }

  get self(): Phaser.Scene { return this; }
  isReady(): boolean { return this.ready; }

  // ---------------------------------------------------------------- lifecycle

  create(): void {
    // whale atlas at the station size and proportions (registered before the generic generator)
    if (!this.textures.exists('whale-base')) registerAtlas(this, 'whale-base', buildWhaleFrames(WHALE_S, STATION_SHAPE));
    if (!this.textures.exists('accessories')) registerAtlas(this, 'accessories', buildAccessoryFrames(WHALE_S));
    generateAll(this);
    ensureWhaleAnims(this, 'whale-base');

    this.st = buildStation({ actors: false });
    this.lay = buildLiveLayout(this.st);
    this.grid = new Grid(this.lay.cols, this.lay.rows, this.lay.blocked);
    for (let i = 0; i < this.lay.cols * this.lay.rows; i++) if (!this.lay.blocked[i]) this.walkCells.push(i);
    for (const s of this.lay.spots) this.grid.cost[s.gy * this.lay.cols + s.gx] = 3;

    const bg = this.add.layer().setDepth(0);
    this.floorDecor = this.add.layer().setDepth(4);
    this.world = this.add.layer().setDepth(5);
    const front = this.add.layer().setDepth(6);
    const lightLayer = this.add.layer().setDepth(8);
    const baked = this.add.layer().setDepth(8.5);
    this.ui = this.add.layer().setDepth(9);
    this.hud = this.add.layer().setDepth(10);

    const [ox, oy] = OFFSET;
    const img = (layer: Phaser.GameObjects.Layer, key: string, pc: PixelCanvas, x = ox, y = oy) => {
      if (this.textures.exists(key)) this.textures.remove(key);
      this.textures.addCanvas(key, pc.toCanvas());
      const i = this.add.image(x, y, key).setOrigin(0);
      layer.add(i);
      return i;
    };
    // surround panels (wide / tall windows), then the station back-to-front
    let seed = 1;
    for (const py of [-1, 0, 1] as const) for (const px of [-1, 0, 1] as const) {
      if (!px && !py) continue;
      img(bg, `st-panel-${px}-${py}`, paintPanel([px, py] as PanelPos, 100 + seed++), ox + px * W, oy + py * HGT);
    }
    img(bg, 'st-ocean', this.st.ocean); img(bg, 'st-back', this.st.back); img(bg, 'st-windows', this.st.windows); img(bg, 'st-floor', this.st.floor);
    img(this.floorDecor, 'st-floor-decor', this.st.floorDecor);
    this.addFurniture();
    this.addChunks(front, 'st-fore', this.st.fore, 0.3);
    this.addChunks(front, 'st-reef', this.st.reef, 0.3);
    this.addChunks(front, 'st-shade', this.st.shade, 0.15);

    this.lighting = new Lighting(this, lightLayer, ox + W / 2, oy + HGT / 2);
    this.lightDay = img(baked, 'st-light', this.st.light).setBlendMode(Phaser.BlendModes.ADD);
    this.lightNight = img(baked, 'st-light-night', this.st.lightNight).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);

    this.addAgentPod();
    this.addMailboxAndSign();
    this.addZones();
    this.buildHud();

    const cam = this.cameras.main;
    cam.setRoundPixels(true);
    cam.setBackgroundColor('#00103D');
    cam.ignore(this.hud);
    this.hudCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.hudCam.inputEnabled = false;
    this.hudCam.ignore([bg, this.floorDecor, this.world, front, lightLayer, baked, this.ui]);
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

  // ---------------------------------------------------------------- world construction

  /**
   * Furniture sprites become vertical strips; each strip sorts on the front edge of its columns (lowest
   * opaque pixel), capped by the piece's own depth key, so whales walking beside a long desk are never
   * drawn behind it. Seats (chairs, stools) sort a little higher so a seated whale is drawn on top.
   */
  private addFurniture(): void {
    const [ox, oy] = OFFSET;
    this.st.sprites.forEach((sp, n) => {
      if (sp.kind !== 'prop') return;
      const key = `st-prop-${n}-${sp.name}`;
      if (this.textures.exists(key)) this.textures.remove(key);
      this.textures.addCanvas(key, sp.pc.toCanvas());
      const pc = sp.pc;
      const bottom: number[] = [];
      for (let x = 0; x < pc.w; x++) {
        let b = -1;
        for (let y = pc.h - 1; y >= 0; y--) if (pc.px[y * pc.w + x] >>> 24) { b = y; break; }
        bottom.push(b);
      }
      const seat = /chair|stool/.test(sp.name);
      const depthOf = (x0: number, x1: number) => {
        let b = -1;
        for (let x = x0; x < x1; x++) b = Math.max(b, bottom[x]);
        const yb = sp.y + Math.max(0, b);
        return Math.min(yb, sp.depth) + oy - (seat ? 10 : 0);
      };
      const strip = pc.w > 24 && !seat ? 8 : pc.w;
      for (let x0 = 0; x0 < pc.w; x0 += strip) {
        const x1 = Math.min(pc.w, x0 + strip);
        if (bottom.slice(x0, x1).every((b) => b < 0)) continue;
        const i = this.add.image(sp.x + ox, sp.y + oy, key).setOrigin(0).setCrop(x0, 0, x1 - x0, pc.h).setDepth(depthOf(x0, x1));
        this.world.add(i);
      }
    });
  }

  /** Splits a full-canvas foreground layer into chunks that fade over nearby / selected whales. */
  private addChunks(layer: Phaser.GameObjects.Layer, key: string, pc: Layer, min: number): void {
    if (this.textures.exists(key)) this.textures.remove(key);
    this.textures.addCanvas(key, pc.toCanvas());
    const [ox, oy] = OFFSET;
    for (let cy = 0; cy < HGT; cy += CHUNK) for (let cx = 0; cx < W; cx += CHUNK) {
      let any = false;
      for (let y = cy; y < cy + CHUNK && !any; y++) for (let x = cx; x < cx + CHUNK; x++) if (pc.px[y * W + x] >>> 24) { any = true; break; }
      if (!any) continue;
      const i = this.add.image(ox, oy, key).setOrigin(0).setCrop(cx, cy, CHUNK, CHUNK);
      layer.add(i);
      this.chunks.push({ img: i, x0: cx + ox, y0: cy + oy, x1: cx + ox + CHUNK, y1: cy + oy + CHUNK, min });
    }
  }

  private addAgentPod(): void {
    const key = 'st-agent-pod-0';
    const pc = this.paintPod([]);
    this.textures.addCanvas(key, pc.toCanvas());
    const [x, y] = toWorld([AGENT_POD_BOX.x, AGENT_POD_BOX.y]);
    const i = this.add.image(x, y, key).setOrigin(0).setDepth(-1);
    this.floorDecor.add(i); // above the baked board, below everything in the room
    this.agentPod = { img: i, sig: '', n: 0 };
  }

  private paintPod(entries: { name: string; color: string }[]): PixelCanvas {
    const L = new Layer(W, HGT);
    paintAgentPodBoard(L, entries);
    const b = AGENT_POD_BOX;
    const out = new PixelCanvas(b.w, b.h);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) out.px[y * b.w + x] = L.px[(b.y + y) * W + b.x + x];
    return out;
  }

  private addMailboxAndSign(): void {
    const [mx, my] = toWorld(MAILBOX);
    this.mailbox = this.add.image(mx, my, 'props', 'approval-box-empty');
    const f = this.mailbox.frame;
    this.mailbox.setOrigin(f.customPivot ? f.pivotX : 0.5, f.customPivot ? f.pivotY : 1).setDepth(my);
    this.world.add(this.mailbox);
    this.mailBadge = this.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.ui.add(this.mailBadge);
    // SANDBOX sign hanging from the branch over the window
    const [sx, sy] = toWorld([300, 30]);
    this.sandboxSign = this.add.image(sx, sy, 'props', 'sign-sandbox-off');
    const sf = this.sandboxSign.frame;
    if (sf.customPivot) this.sandboxSign.setOrigin(sf.pivotX, sf.pivotY);
    this.ui.add(this.sandboxSign);
    this.lighting.addScreen('sign-sandbox', sx, sy + 18, 0x39c2b0, 0.7);
  }

  private addZones(): void {
    for (const z of ZONES) {
      const pts = z.poly.map((p) => toWorld(p));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      const zone = this.add.zone(x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0).setOrigin(0);
      const poly = new Phaser.Geom.Polygon(pts.map(([x, y]) => new Phaser.Geom.Point(x - x0, y - y0)));
      zone.setInteractive({ hitArea: poly, hitAreaCallback: Phaser.Geom.Polygon.Contains, cursor: 'pointer' });
      zone.setData('onClick', () => {
        if (z.target === 'coffee') this.puffSteam(...toWorld([120, 262]));
        else this.bridge.options.onOpen(z.target);
      });
      this.floorDecor.add(zone);
    }
  }

  private puffSteam(x: number, y: number): void {
    if (!this.anims.exists('steam')) this.anims.create({ key: 'steam', frames: [0, 1, 2, 3].map((i) => ({ key: 'sealife', frame: `steam/${i}` })), frameRate: 6, repeat: 2 });
    const s = this.add.sprite(x, y, 'sealife', 'steam/0');
    this.ui.add(s);
    s.play('steam');
    s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => s.destroy());
  }

  // ---------------------------------------------------------------- debug

  setDebug(on: boolean): void {
    this.debugImg?.destroy();
    this.debugImg = null;
    if (!on) return;
    const L = new Layer(W, HGT);
    drawNavDebug(L, this.st);
    if (this.textures.exists('st-debug')) this.textures.remove('st-debug');
    this.textures.addCanvas('st-debug', L.toCanvas());
    this.debugImg = this.add.image(OFFSET[0], OFFSET[1], 'st-debug').setOrigin(0).setDepth(9.7);
    this.hudCam.ignore(this.debugImg);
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
    this.replayLabel.setPosition(Math.round(w / 2), HUD_TOP + 6);
    const on = this.bridge.replay;
    g.setVisible(on); this.replayLabel.setVisible(on);
  }

  // ---------------------------------------------------------------- camera & input

  private onResize(size: Phaser.Structs.Size): void {
    this.hudCam.setSize(size.width, size.height);
    this.cameras.main.setSize(size.width, size.height);
    this.layoutHud();
    this.fitCamera(this.bridge.userZoom === null);
  }

  /** Zoom at which the whole station fits between the HUD bars (may be fractional). */
  private fitZoom(): number {
    const w = this.scale.width, h = Math.max(200, this.scale.height - HUD_TOP - HUD_BOTTOM);
    return Math.max(0.5, Math.floor(Math.min(w / W, h / HGT) * 20) / 20);
  }
  private maxZoom(): number { return Math.max(3, Math.ceil(this.fitZoom()) + 1); }

  private fitCamera(center: boolean): void {
    const cam = this.cameras.main;
    const z = Phaser.Math.Clamp(this.bridge.userZoom ?? this.fitZoom(), this.fitZoom(), this.maxZoom());
    cam.setZoom(z);
    if (center) cam.centerOn(OFFSET[0] + W / 2, OFFSET[1] + HGT / 2 - (HUD_TOP - HUD_BOTTOM) / 2 / z);
    this.clampCamera();
  }

  /** Keeps the station in view: the centre may move only as far as the zoomed view still covers the room. */
  private clampCamera(): void {
    const cam = this.cameras.main;
    const z = cam.zoom, hw = cam.width / 2 / z, hh = cam.height / 2 / z;
    const mx = cam.scrollX + cam.width / 2, my = cam.scrollY + cam.height / 2;
    const top = HUD_TOP / z, bot = HUD_BOTTOM / z;
    const x0 = OFFSET[0], y0 = OFFSET[1], x1 = x0 + W, y1 = y0 + HGT;
    const cx = x1 - x0 <= hw * 2 ? (x0 + x1) / 2 : Phaser.Math.Clamp(mx, x0 + hw, x1 - hw);
    const cy = y1 - y0 <= hh * 2 - top - bot ? (y0 + y1) / 2 - (top - bot) / 2 : Phaser.Math.Clamp(my, y0 + hh - top, y1 - hh + bot);
    if (cx !== mx || cy !== my) cam.centerOn(cx, cy);
  }

  setZoom(z: number, px?: number, py?: number): void {
    const cam = this.cameras.main;
    const fit = this.fitZoom();
    let nz = Math.round(z);
    if (nz <= fit) nz = fit;
    nz = Phaser.Math.Clamp(nz, fit, this.maxZoom());
    this.bridge.userZoom = nz <= fit ? null : nz;
    const sx = px ?? cam.width / 2, sy = py ?? cam.height / 2;
    const midX = cam.scrollX + cam.width / 2, midY = cam.scrollY + cam.height / 2;
    const wx = midX + (sx - cam.width / 2) / cam.zoom, wy = midY + (sy - cam.height / 2) / cam.zoom;
    cam.setZoom(nz);
    cam.centerOn(wx - (sx - cam.width / 2) / nz, wy - (sy - cam.height / 2) / nz);
    this.clampCamera();
  }

  private stepZoom(dir: 1 | -1, px?: number, py?: number): void {
    const z = this.cameras.main.zoom;
    const next = dir > 0 ? Math.floor(z + 1e-6) + 1 : Math.ceil(z - 1e-6) - 1;
    this.setZoom(next, px, py);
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
      this.stepZoom(dy < 0 ? 1 : -1, p.x, p.y);
    });
    const canvas = this.game.canvas;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Underwater office. Tab cycles through agents, Enter selects, Escape clears.');
    this.onKey = (e: KeyboardEvent) => {
      const ids = this.bridge.agents.map((a) => a.id).filter((id) => this.whales.has(id));
      if (e.key === 'Tab' && ids.length) {
        const next = this.focusIndex + (e.shiftKey ? -1 : 1);
        if (next < 0 || next >= ids.length) { this.focusIndex = -1; return; }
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
      } else if (e.key === '+' || e.key === '=') this.stepZoom(1);
      else if (e.key === '-') this.stepZoom(-1);
    };
    canvas.addEventListener('keydown', this.onKey);
  }

  private centerOnWhale(id: string): void {
    const w = this.whales.get(id);
    if (!w) return;
    const cam = this.cameras.main;
    if (!cam.worldView.contains(w.feetX, w.feetY - 20)) { cam.centerOn(w.feetX, w.feetY - 20); this.clampCamera(); }
  }

  // ---------------------------------------------------------------- spots (WhaleHost)

  private spotById(id: string): Spot | undefined { return this.lay.spots.find((s) => s.id === id); }

  deskSpot(agentId: string): Spot | null {
    const id = this.deskOwner.get(agentId);
    return id ? this.spotById(id) ?? null : null;
  }

  claim(kind: SpotKind, agentId: string): Spot | null {
    const taken = new Set<string>();
    for (const [a, s] of this.claims) if (a !== agentId) taken.add(s);
    for (const [a, s] of this.deskOwner) if (a !== agentId) taken.add(s);
    const free = this.lay.spots.filter((s) => s.kind === kind && !taken.has(s.id));
    if (!free.length) return null;
    const pick = kind === 'coffee_spot' || kind === 'library_spot' ? free[Math.floor(Math.random() * free.length)] : free[0];
    this.claims.set(agentId, pick.id);
    return pick;
  }

  release(agentId: string): void { this.claims.delete(agentId); }

  randomWalkCell(): [number, number] {
    const taken = new Set(this.lay.spots.map((s) => s.gy * this.grid.cols + s.gx));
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
    const slots = this.lay.spots.filter((s) => s.kind === 'desk_slot' && !owned.has(s.id));
    let s = agent.isOrchestrator ? slots.find((x) => x.ops) : undefined;
    if (!s) s = slots.find((x) => !x.ops && !x.expansion);
    if (!s) s = slots.find((x) => x.expansion);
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
    if (mode === 'stopped') return;
    const now = this.time.now;
    let pending = 0, anyApproval = false;
    for (const a of this.bridge.agents) {
      const w = this.whales.get(a.id);
      pending += Math.max(0, a.pendingApprovals || 0);
      if (a.state === 'needs_approval') anyApproval = true;
      if (!w) continue;
      w.setIntent(intentFor(a, mode, this.collabPartner(a, now)));
    }
    this.mailbox.setFrame(pending > 0 || anyApproval ? 'approval-box-pending' : 'approval-box-empty');
    if (pending > 0) {
      this.mailBadge.setTexture(ensureBubbleTexture(this, 'approval', String(pending))).setVisible(true);
      this.mailBadge.setOrigin(9.5 / this.mailBadge.width, 1).setPosition(this.mailbox.x + 2, this.mailbox.y - 52);
    } else this.mailBadge.setVisible(false);
  }

  private updateAgentPod(): void {
    if (!this.agentPod) return;
    const colorOf: Record<string, string> = { idle: P.n3, working: P.w2, thinking: P.v3, collaborating: P.o6, waiting: P.l1, needs_approval: P.c1, completed: P.g1, error: P.l2 };
    const entries = this.bridge.agents.map((a) => ({ name: a.name, color: a.enabled ? colorOf[a.state] ?? P.n3 : P.n2 }));
    const sig = entries.map((e) => e.name + e.color).join('|');
    if (sig === this.agentPod.sig) return;
    this.agentPod.sig = sig;
    const oldKey = this.agentPod.img.texture.key;
    const key = `st-agent-pod-${++this.agentPod.n}`;
    this.textures.addCanvas(key, this.paintPod(entries).toCanvas());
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
    this.sandboxSign.setFrame(sandbox ? 'sign-sandbox-on' : 'sign-sandbox-off');
    this.lighting.setScreenOn('sign-sandbox', sandbox);
    const frozen = mode === 'stopped';
    if (frozen !== this.frozen) {
      this.frozen = frozen;
      for (const w of this.whales.values()) w.setFrozen(frozen);
    }
    if (initial || this.reducedMotion) this.lightMix = mode === 'rest' ? 1 : 0;
    this.layoutHud();
    if (!frozen) {
      for (const w of this.whales.values()) w.replan();
      this.applyIntents();
    }
  }

  applySelected(): void {
    for (const w of this.whales.values()) w.setSelected(w.id === this.bridge.selected);
    if (this.bridge.selected) this.focusIndex = this.bridge.agents.map((a) => a.id).indexOf(this.bridge.selected);
    else this.focusIndex = -1;
  }

  applyReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    for (const w of this.whales.values()) w.replan();
    this.applyIntents();
  }

  showBubble(id: string, icon: BubbleIcon, text?: string): void { this.whales.get(id)?.showBubble(icon, text, this.time.now); }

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
    this.lighting.update(dt, now, this.reducedMotion);
    // day / night baked light: crossfade (rest = lamps on, screens off), dimmed when stopped
    const mode = this.bridge.mode;
    const target = mode === 'rest' ? 1 : 0;
    this.lightMix += (target - this.lightMix) * Math.min(1, dt * 1.5);
    const k = mode === 'stopped' ? 0.35 : 1;
    const flick = this.reducedMotion || this.frozen ? 0 : Math.sin(now / 900) * 0.04;
    this.lightDay.setAlpha((1 - this.lightMix) * k * (0.96 + flick));
    this.lightNight.setAlpha(this.lightMix * (0.96 + flick));
    if (this.collabOverride.size) {
      let changed = false;
      for (const [id, o] of this.collabOverride) if (o.until <= now) { this.collabOverride.delete(id); changed = true; }
      if (changed) this.applyIntents();
    }
    // foreground chunks become see-through over whales near them and over the selected whale
    if ((this.frameCount++ & 3) === 0) {
      for (const c of this.chunks) {
        let near = false;
        for (const w of this.whales.values()) {
          const sel = w.id === this.bridge.selected;
          const x0 = w.feetX - (sel ? 34 : 26), x1 = w.feetX + (sel ? 34 : 26), y0 = w.feetY - 72, y1 = w.feetY + (sel ? 14 : 4);
          if (x0 < c.x1 && c.x0 < x1 && y0 < c.y1 && c.y0 < y1) { near = true; break; }
        }
        const t = near ? c.min : 1;
        c.img.alpha += (t - c.img.alpha) * 0.4;
      }
    }
  }

  /** Same label de-overlap rules as the legacy office (bubbles lift, tags drop). */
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
}

function hit(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}
