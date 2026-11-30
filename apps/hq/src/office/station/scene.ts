// Hand-placed station layout: café (left), window ledge, organic desk clusters, right-wall boards with
// shelves, lounge with purple bean bags and the side table at the railing. Every piece becomes a sprite
// with a depth key (floor y of its front-most point) so whales y-sort against furniture.

import { Layer, H, type Pt } from './raster';
import { Iso } from './iso';
import { M, C } from './materials';
import { W, HGT } from './geom';
import { ball, beanbag, bookshelf, books, coralBranch, desk, keyboard, lamp, lantern, monitor, mug, officeChair, pottedPlant, shadow, stool } from './kit';
import { bubble, whaleSprite, type BubbleKind } from './actors';
import type { AvatarSpec } from '../contract';
import type { WhaleAnim, WhaleDir } from '../assets/whale';
import { isoBox } from './iso';
import { Mask, mix, spline, flat } from './raster';

export interface Sprite { name: string; pc: Layer; x: number; y: number; depth: number; kind: 'prop' | 'whale' | 'ui' }
export interface LightSpot { x: number; y: number; r: number; color: number; k: number; floor?: boolean }

export interface WhalePlacement {
  id: string; x: number; y: number; lift?: number; anim: WhaleAnim; dir: WhaleDir; flip?: boolean; frame?: number;
  avatar: AvatarSpec; bubble?: BubbleKind; depthBias?: number; spot: string;
}

/** The ten whales of the reference, at their work / idle spots (feet position in station px). */
export const WHALES: WhalePlacement[] = [
  { id: 'barista', x: 74, y: 292, lift: 22, anim: 'idle', dir: 'se', avatar: { head: 'cap', fin: 'mug' }, spot: 'coffee_spot', depthBias: -40 },
  { id: 'research', x: 348, y: 262, lift: 28, anim: 'type', dir: 'se', flip: true, avatar: { head: 'headset', eyes: 'none' }, bubble: undefined, spot: 'desk_slot:D1' },
  { id: 'design', x: 536, y: 292, lift: 19, anim: 'type', dir: 'se', flip: true, frame: 1, avatar: { head: 'goggles-up' }, bubble: 'check', spot: 'desk_slot:D3' },
  { id: 'frontend', x: 206, y: 330, lift: 19, anim: 'type', dir: 'se', avatar: { head: 'headset' }, bubble: 'code', spot: 'desk_slot:D4' },
  { id: 'strategy', x: 420, y: 370, lift: 19, anim: 'think', dir: 'se', avatar: { head: 'beanie', body: 'lilac' }, spot: 'desk_slot:D5' },
  { id: 'prodops', x: 88, y: 462, lift: 12, anim: 'type', dir: 'se', frame: 2, avatar: { head: 'cap', body: 'coral' }, bubble: 'chart', spot: 'desk_slot:D6' },
  { id: 'orch', x: 290, y: 448, lift: 19, anim: 'type', dir: 'se', frame: 1, avatar: { head: 'headset', body: 'navy' }, bubble: 'search', spot: 'desk_slot:D7' },
  { id: 'helper', x: 404, y: 488, lift: 10, anim: 'type', dir: 'se', flip: true, avatar: { head: 'cap', body: 'teal' }, spot: 'desk_slot:D7b', depthBias: 70 },
  { id: 'qa', x: 548, y: 470, anim: 'idle', dir: 'se', flip: true, frame: 0, avatar: { eyes: 'round-glasses', fin: 'clipboard' }, bubble: 'idea', spot: 'stand' },
  { id: 'reader', x: 110, y: 594, lift: 16, anim: 'read', dir: 'se', avatar: { head: 'beanie', eyes: 'round-glasses', fin: 'book' }, bubble: 'spark', spot: 'rest_spot' },
];

export interface SceneOut { sprites: Sprite[]; lights: LightSpot[]; floorDecor: Layer; footprints: Pt[][] }

export function buildScene(opts: { actors?: boolean } = {}): SceneOut {
  const withActors = opts.actors ?? true;
  const sprites: Sprite[] = [];
  const lights: LightSpot[] = [];
  const floorDecor = new Layer(W, HGT);
  const footprints: Pt[][] = [];
  const foot = (iso: Iso, du: number, dv: number, u = 0, v = 0) => footprints.push([iso.p(u, v), iso.p(u + du, v), iso.p(u + du, v + dv), iso.p(u, v + dv)]);
  const blob = (x: number, y: number, rx: number, ry: number) => footprints.push(Array.from({ length: 10 }, (_, i) => [x + Math.cos((i / 10) * Math.PI * 2) * rx, y + Math.sin((i / 10) * Math.PI * 2) * ry] as Pt));
  const piece = (name: string, depth: number, fn: (L: Layer) => void) => {
    const L = new Layer(W, HGT);
    fn(L);
    const t = L.trim();
    if (t) sprites.push({ name, pc: t.pc, x: t.x, y: t.y, depth, kind: 'prop' });
  };
  const glow = (p: Pt, r: number, color: number, k: number, floor = false) => lights.push({ x: p[0], y: p[1], r, color, k, floor });

  // ======================= CAFÉ (left) =======================
  // curved bar counter: light wood ring top, dark plank front, round end
  piece('cafe-counter', 330, (L) => {
    const back = spline([[0, 284], [40, 276], [90, 268], [132, 264], [152, 268]], 8);
    const front = spline([[156, 282], [140, 290], [100, 296], [50, 304], [0, 314]], 8);
    const top = new Mask(W, HGT).poly(flat([...back, ...front]));
    top.ellipse(150, 274, 9, 9);
    const faceTop = spline([[0, 314], [50, 304], [100, 296], [140, 290], [158, 280]], 8);
    const face = new Mask(W, HGT).poly(flat([...faceTop, [160, 296], [160, 320], [140, 334], [100, 344], [50, 354], [0, 366]]));
    face.sub(top);
    L.fill(face, (x, y) => {
      const plank = Math.floor(x / 9);
      if (x % 9 === 0) return M.woodDark[0];
      const yTop = 314 - x * 0.2;
      if (y - yTop < 3) return M.wood[2];
      return plank % 2 ? M.woodDark[3] : M.woodDark[2];
    });
    L.fill(top, (x, y) => (y < 270 + (x < 140 ? (140 - x) * 0.11 : 0) ? M.wood[5] : (x + y) % 23 === 0 ? M.wood[3] : M.wood[4]));
    L.innerEdge(top, M.wood[2], 'bottom');
    L.outlineMask(new Mask(W, HGT).or(top).or(face), C.ink);
    // kick plate
    for (let x = 0; x < 158; x++) { const y = Math.round(366 - x * 0.2 - (x > 120 ? (x - 120) * 0.5 : 0)); L.set(x, y - 1, M.wood[1]); L.set(x, y - 2, M.woodDark[1]); }
    // mugs on the counter
    for (const [mx, my] of [[100, 288], [116, 286], [130, 282], [84, 292]] as const) mug(L, mx, my, H('#F8F4EA'), mx === 116);
    mug(L, 60, 298, H('#FFB347'));
  });
  // espresso machine (left end of the counter)
  piece('espresso', 331, (L) => {
    const iso = new Iso(26, 260);
    isoBox(L, iso, { u: 0, v: 0, du: 26, dv: 18, h: 30, z: 0 }, {
      top: () => M.metal[4], left: (a, z) => (z > 26 ? M.metal[3] : z < 8 && a > 6 && a < 20 ? M.metal[0] : M.metal[3]), right: () => M.metal[2], outline: C.ink, edge: H('#FFFFFF'),
    });
    const [x, y] = iso.p(13, 18, 26);
    L.rect(x - 10, y + 2, 4, 3, H('#FF6F91')); L.rect(x - 4, y + 3, 3, 2, H('#5DBB63'));
    L.rect(x - 8, y + 12, 6, 4, H('#6B4130')); L.rect(x - 8, y + 11, 6, 1, M.metal[4]);
    mug(L, x - 9, y + 25, H('#F8F4EA'), true);
  });
  // drip coffee machine with carafe (back of the counter)
  piece('coffee-machine', 262, (L) => {
    const iso = new Iso(120, 236);
    isoBox(L, iso, { u: 0, v: 0, du: 20, dv: 16, h: 32 }, { top: () => M.metal[3], left: (a, z) => (z > 10 && z < 22 && a > 4 && a < 16 ? M.metal[0] : M.white[0]), right: () => M.metal[2], outline: C.ink, edge: H('#FFFFFF') });
    const [x, y] = iso.p(10, 16, 10);
    const g = new Mask(W, HGT).ellipse(x - 4, y - 2, 4, 5);
    L.fill(g, (xx, yy) => (yy > y - 2 ? H('#6B4130') : H('#BFE8FF')));
    L.outlineMask(g, C.ink);
    L.rect(x - 12, y - 18, 3, 2, H('#7DFF9A'));
  });
  // barista menu lights / jars behind: tall kelp planter by the counter
  piece('cafe-planter', 290, (L) => {
    pottedPlant(L, 150, 288, 40, 'kelp', 'wood', 21);
  });
  // stools in front of the counter
  for (const [sx, sy] of [[74, 364], [110, 354], [146, 342]] as const) {
    piece(`stool-${sx}`, sy, (L) => stool(L, sx, sy));
    shadow(floorDecor, sx, sy, 9, 4, 0.3); blob(sx, sy, 9, 4 + 3);
  }
  glow([70, 250], 40, C.glowWarm, 0.25);

  // ======================= WINDOW LEDGE ITEMS =======================
  piece('ledge-items', 200, (L) => {
    const by = (x: number) => Math.round(214 - (x - 120) * 0.075 + 5);
    glow(lantern(L, 160, by(160), 13, 8), 16, C.glowWarm, 0.6);
    const iso = new Iso(0, 0);
    void iso;
    // books standing on the ledge
    let x = 212;
    for (const [w, h, c] of [[5, 22, '#E3EFFF'], [6, 26, '#0266F2'], [5, 20, '#2EB8A8'], [7, 24, '#1939B7']] as const) {
      const y = by(x);
      L.rect(x, y - h, w, h, H(c)); L.rect(x, y - h, 1, h, mix(H(c), H('#FFFFFF'), 0.4)); L.rect(x, y - h + 4, w, 2, H('#FFB347'));
      L.vline(x + w, y - h, y, C.ink); L.hline(x, x + w, y - h - 1, C.ink);
      x += w + 1;
    }
    glow(lantern(L, 206, by(206), 10, 6), 12, C.glowWarm, 0.5);
    pottedPlant(L, 272, by(272), 22, 'cactus', 'clay', 5);
    pottedPlant(L, 306, by(306), 18, 'coral-violet', 'wood', 9);
    glow(lantern(L, 246, by(246), 9, 6), 12, C.glowWarm, 0.45);
  });
  // big coral planter against the right window post (pink coral + kelp)
  piece('post-planter', 214, (L) => {
    pottedPlant(L, 348, 184, 44, 'coral-pink', 'clay', 33);
    pottedPlant(L, 332, 188, 50, 'kelp', 'clay', 34);
  });

  // ======================= DESK D1 (back centre, along the window) =======================
  {
    const iso = new Iso(262, 234);
    const du = 94, dv = 46, h = 38;
    piece('D1', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'drawers', pedB: 'drawers' });
      books(L, iso, 8, 4, h, 4, 3);
      monitor(L, iso, 30, 10, h, '+v', 11);
      keyboard(L, iso, 34, 24, h, 'u');
      mug(L, ...iso.p(70, 26, h) as [number, number], H('#89B3F8'));
      const lp = lamp(L, ...iso.p(84, 8, h) as [number, number], true);
      glow(lp, 22, C.glowWarm, 0.55);
    });
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 70, 24, 0.3);
    glow(iso.p(41, 12, h + 12), 20, C.glowCyan, 0.35);
    piece('D1-chair', 318, (L) => officeChair(L, 290, 318, 'ne'));
    shadow(floorDecor, 290, 318, 11, 4, 0.3); blob(290, 318, 11, 4 + 3);
  }
  // pedestal cube with purple coral (between D1 and D2)
  piece('pedestal', 246, (L) => {
    const iso = new Iso(394, 214);
    isoBox(L, iso, { u: 0, v: 0, du: 22, dv: 22, h: 26 }, { top: () => M.wood[4], left: (a, z) => (z > 23 ? M.wood[3] : M.wood[2]), right: () => M.wood[1], outline: C.ink, edge: M.wood[5] });
    coralBranch(L, 394, 216, 34, M.violet, 41);
  });
  // small cabinet + laptop between D1 and the pedestal
  piece('cabinet', 280, (L) => {
    const iso = new Iso(372, 242);
    desk(L, iso, { u: 0, v: 0, du: 38, dv: 26, h: 26 }, { pedA: 'drawers', pedB: 'none', ped: 18 });
    monitor(L, iso, 4, 6, 26, '+u', 17, 18);
    glow(iso.p(6, 14, 36), 14, C.glowCyan, 0.3);
  });

  // ======================= DESK D2 (against the right wall) =======================
  {
    const iso = new Iso(458, 222);
    const du = 78, dv = 37, h = 36;
    piece('D2', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'drawers', pedB: 'drawers', ped: 24 });
      // little TV/photo screen + plant + fishbowl
      isoBox(L, iso, { u: 6, v: 6, du: 16, dv: 4, h: 12, z: h }, { left: (a, z) => (a > 1.5 && a < 14.5 && z > 1.5 && z < 10.5 ? (z > 6 ? H('#5AAEF4') : H('#FF8FB0')) : M.metal[1]), right: () => M.metal[0], top: () => M.metal[2], outline: C.ink });
      pottedPlant(L, ...iso.p(32, 14, h) as [number, number], 22, 'leafy', 'blue', 7);
      const [fx, fy] = iso.p(56, 16, h);
      const bowl = ball(L, fx, fy - 8, 9, 8, [H('#3A6FB8'), H('#7DB8F0'), H('#A8D8F8'), H('#CAFBFD'), H('#FFFFFF')], H('#1D2A66'), true);
      void bowl;
      coralBranch(L, fx - 1, fy - 3, 10, M.pink, 77);
      L.rect(fx - 6, fy - 1, 12, 2, H('#FFE27A'));
    });
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 56, 18, 0.3);
  }

  // ======================= DESK D3 (right, long side toward the camera) =======================
  {
    const iso = new Iso(574, 268);
    const du = 49, dv = 95, h = 38;
    piece('D3', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'drawers', pedB: 'shelf' });
      monitor(L, iso, 16, 66, h, '+u', 23);
      keyboard(L, iso, 26, 64, h, 'v');
      books(L, iso, 8, 28, h, 4, 8, 'v', 13);
      const lp = lamp(L, ...iso.p(14, 10, h) as [number, number], false);
      glow(lp, 22, C.glowWarm, 0.55);
      lantern(L, ...iso.p(30, 90, h) as [number, number], 10, 6);
    });
    glow(iso.p(18, 78, h + 12), 20, C.glowCyan, 0.35);
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 60, 22, 0.3);
  }

  // ======================= DESK D4 (centre-left) =======================
  {
    const iso = new Iso(284, 300);
    const du = 52, dv = 99, h = 38;
    piece('D4', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'drawers', pedB: 'drawers' });
      monitor(L, iso, 14, 44, h, '+u', 31);
      keyboard(L, iso, 26, 46, h, 'v');
      const lp = lamp(L, ...iso.p(16, 12, h) as [number, number], false);
      glow(lp, 24, C.glowWarm, 0.6);
      mug(L, ...iso.p(30, 80, h) as [number, number], H('#E3EFFF'));
      books(L, iso, 6, 84, h, 3, 4, 'v', 12);
    });
    glow(iso.p(16, 56, h + 12), 20, C.glowCyan, 0.35);
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 60, 22, 0.3);
    piece('D4-chair', 372, (L) => officeChair(L, 276, 372, 'nw'));
    shadow(floorDecor, 276, 372, 11, 4, 0.3); blob(276, 372, 11, 4 + 3);
  }
  // plant cluster in front of D4 (white pot kelp + violet coral pot + lantern)
  piece('D4-plants', 380, (L) => {
    pottedPlant(L, 178, 380, 30, 'kelp', 'white', 51);
    pottedPlant(L, 204, 382, 22, 'coral-violet', 'blue', 52);
    glow(lantern(L, 162, 372, 10, 6), 14, C.glowWarm, 0.5);
  });

  // ======================= DESK D5 (centre) with integrated bookshelf =======================
  {
    const iso = new Iso(468, 356);
    const du = 54, dv = 101, h = 38;
    piece('D5', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'shelf', pedB: 'drawers', ped: 36 });
      monitor(L, iso, 16, 40, h, '+u', 37);
      monitor(L, iso, 18, 16, h, '+u', 38, 18);
      keyboard(L, iso, 28, 44, h, 'v');
      books(L, iso, 10, 76, h, 5, 12, 'v', 13);
      lantern(L, ...iso.p(34, 96, h) as [number, number], 10, 6);
      mug(L, ...iso.p(34, 66, h) as [number, number], H('#7DDFF0'));
    });
    glow(iso.p(18, 52, h + 12), 22, C.glowCyan, 0.35);
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 62, 22, 0.3);
    piece('D5-chair', 410, (L) => officeChair(L, 496, 410, 'nw'));
    shadow(floorDecor, 496, 410, 11, 4, 0.3); blob(496, 410, 11, 4 + 3);
    piece('D5-coral', 432, (L) => pottedPlant(L, 432, 432, 24, 'coral-violet', 'wood', 61));
  }

  // ======================= DESK D6 (left, by the bean bag) =======================
  {
    const iso = new Iso(116, 452);
    const du = 90, dv = 46, h = 38;
    piece('D6', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'drawers', pedB: 'drawers' });
      monitor(L, iso, 34, 8, h, '+v', 43);
      books(L, iso, 6, 14, h, 4, 15, 'u', 12);
      keyboard(L, iso, 36, 24, h, 'u');
      mug(L, ...iso.p(66, 28, h) as [number, number], H('#FFE27A'), true);
      lantern(L, ...iso.p(20, 30, h) as [number, number], 9, 5);
      pottedPlant(L, ...iso.p(78, 10, h) as [number, number], 16, 'coral-pink', 'white', 44);
    });
    glow(iso.p(45, 10, h + 12), 20, C.glowCyan, 0.35);
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 60, 20, 0.3);
    piece('D6-chair', 494, (L) => officeChair(L, 172, 494, 'ne'));
    shadow(floorDecor, 172, 494, 11, 4, 0.3); blob(172, 494, 11, 4 + 3);
  }
  piece('beanbag-1', 450, (L) => beanbag(L, 78, 478, 34, 26, 3));
  shadow(floorDecor, 78, 476, 34, 9, 0.35); blob(78, 476, 34, 9 + 3);

  // ======================= DESK D7 (centre-front, L-shaped with bookcase) =======================
  {
    const iso = new Iso(262, 452);
    const du = 125, dv = 51, h = 38;
    piece('D7', iso.front(0, 0, du, dv), (L) => {
      desk(L, iso, { u: 0, v: 0, du, dv, h }, { pedA: 'shelf', pedB: 'drawers', ped: 44 });
      books(L, iso, 20, 10, h, 6, 19, 'u', 15);
      monitor(L, iso, 66, 10, h, '+v', 47);
      keyboard(L, iso, 70, 26, h, 'u');
      const lp = lamp(L, ...iso.p(104, 30, h) as [number, number], true);
      glow(lp, 22, C.glowWarm, 0.55);
      // little parcel box
      isoBox(L, iso, { u: 4, v: 4, du: 12, dv: 12, h: 8, z: h }, { top: () => M.wood[4], left: () => M.wood[3], right: () => M.wood[2], outline: C.ink });
    });
    glow(iso.p(77, 12, h + 12), 22, C.glowCyan, 0.35);
    foot(iso, du, dv);
    shadow(floorDecor, ...iso.p(du / 2, dv / 2) as [number, number], 86, 24, 0.3);
    // tall lantern at the bookcase corner + blue cabinet + plant
    piece('D7-lantern', 546, (L) => glow(lantern(L, 296, 544, 24, 10), 26, C.glowWarm, 0.6));
    piece('D7-cabinet', 516, (L) => {
      const i2 = new Iso(236, 474);
      isoBox(L, i2, { u: 0, v: 0, du: 20, dv: 22, h: 34 }, { top: () => M.chair[4], left: (a, z) => (Math.abs(z - 17) < 0.7 ? M.chair[1] : M.chair[3]), right: () => M.chair[2], outline: C.ink, edge: M.lavender[4] });
      pottedPlant(L, ...i2.p(10, 11, 34) as [number, number], 26, 'leafy', 'clay', 71);
    });
    piece('D7b-chair', 506, (L) => officeChair(L, 406, 506, 'nw'));
  }

  // ======================= RIGHT: bookshelves along the wall =======================
  piece('shelf-R1', 330, (L) => bookshelf(L, new Iso(640, 242), { u: 0, v: 0, du: 22, dv: 70, h: 60 }, '+u', 5, 4));
  piece('shelf-R2', 420, (L) => bookshelf(L, new Iso(660, 320), { u: 0, v: 0, du: 22, dv: 70, h: 56 }, '+u', 9, 4));

  // ======================= LOUNGE: reader bean bag + side table at the railing =======================
  piece('beanbag-2', 586, (L) => beanbag(L, 114, 608, 48, 34, 7));
  shadow(floorDecor, 114, 604, 48, 12, 0.35); blob(114, 604, 48, 12 + 3);
  piece('side-table', 616, (L) => {
    const top = new Mask(W, HGT).poly(flat(spline([[150, 600], [180, 588], [222, 580], [250, 576], [254, 584], [226, 592], [186, 600], [156, 610]], 6)));
    L.fill(top, (x, y) => ((x + y) % 19 === 0 ? M.wood[3] : y < 590 - (x - 150) * 0.1 ? M.wood[5] : M.wood[4]));
    const face = new Mask(W, HGT).poly([152, 608, 186, 600, 226, 592, 254, 584, 254, 590, 226, 598, 186, 606, 152, 614]);
    L.fill(face, M.wood[2]);
    L.outlineMask(new Mask(W, HGT).or(top).or(face), C.ink);
    // posts down to the floor
    L.rect(160, 612, 3, 22, M.woodDark[2]); L.rect(246, 590, 3, 14, M.woodDark[2]);
    glow(lantern(L, 176, 598, 11, 8), 18, C.glowWarm, 0.6);
    const iso = new Iso(194, 560);
    isoBox(L, iso, { u: 0, v: 14, du: 10, dv: 14, h: 16, z: -20 }, { left: () => M.white[1], right: () => M.white[0], top: () => M.white[2], outline: C.ink });
    isoBox(L, iso, { u: 10, v: 12, du: 6, dv: 14, h: 13, z: -20 }, { left: () => M.white[2], right: () => M.metal[3], top: () => M.white[2], outline: C.ink });
    pottedPlant(L, 228, 584, 26, 'leafy', 'clay', 81);
    mug(L, 196, 600, H('#C46BE0'));
  });
  // starfish on the floor
  {
    const sx = 222, sy = 548;
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
      floorDecor.fill(new Mask(W, HGT).stroke([[sx, sy], [sx + Math.cos(a) * 9, sy + Math.sin(a) * 5]], 2.2, 0.8), H('#FF8FB0'));
    }
    floorDecor.fill(new Mask(W, HGT).ellipse(sx, sy, 3, 2), H('#FFB3C7'));
    floorDecor.outlineMask(new Mask(W, HGT).fn(sx - 12, sy - 8, sx + 12, sy + 8, (x, y) => (floorDecor.get(x, y) >>> 0) === (H('#FF8FB0') >>> 0) || (floorDecor.get(x, y) >>> 0) === (H('#FFB3C7') >>> 0)), H('#A83A6A'));
  }

  // ======================= WHALES + BUBBLES =======================
  for (const wp of withActors ? WHALES : []) {
    const ws = whaleSprite(wp.anim, wp.dir, wp.frame ?? 0, wp.avatar, !!wp.flip);
    const lift = wp.lift ?? 0;
    sprites.push({ name: `whale-${wp.id}`, pc: ws.pc, x: wp.x - ws.pivot[0], y: wp.y - lift - ws.pivot[1], depth: wp.y + (wp.depthBias ?? 0), kind: 'whale' });
    if (wp.id !== 'barista' && !wp.lift && !wp.y) void 0;
    if (wp.bubble) {
      const b = bubble(wp.bubble);
      const bx = wp.x - 4 + (wp.flip ? -26 : 6), by = wp.y - lift - 54;
      sprites.push({ name: `bubble-${wp.id}`, pc: b.pc, x: bx - b.pivot[0], y: by - b.pivot[1], depth: 10000, kind: 'ui' });
    }
    if (!wp.lift) shadow(floorDecor, wp.x, wp.y, 18, 5, 0.3);
  }
  return { sprites, lights, floorDecor, footprints };
}
