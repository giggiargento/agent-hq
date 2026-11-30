// Internal navigation mapping of the station art onto the engine's 64x32 iso grid (same cell size as the
// live office): walkable floor polygon (painted floor minus furniture footprints), seats / desk slots and
// interaction points. Rendered as an overlay with `?view=station&debug=1` (or `--debug` offline).

import { Layer, Mask, H, pointInPoly, type Pt } from './raster';
import { W, HGT, GRID_O, cellCenter, cellToScreen, screenToCell } from './geom';

/** Grid window covered by the station: cells [NAV_MIN, NAV_MIN + NAV_N) on both axes. */
export const NAV_MIN = -7;
export const NAV_N = 22;
import { floorMask } from './floor';
import { WHALES } from './scene';
import { buildStation, type Station } from './compose';

export interface NavPoint { id: string; kind: string; cell: Pt; screen: Pt; open?: 'inbox' | 'knowledge' | 'activity' | 'tasks' | 'usage' }

/** Static blockers not produced by the desk kit (café counter, cabinets, shelves, side table, planters). */
export const EXTRA_BLOCKERS: Pt[][] = [
  [[0, 280], [156, 262], [162, 300], [100, 346], [0, 368]], // café bar
  [[330, 196], [416, 196], [420, 262], [360, 270]], // planters + pedestal + cabinet by the window post
  [[600, 240], [640, 240], [640, 420], [590, 400]], // right bookshelves
  [[226, 470], [262, 470], [262, 520], [226, 520]], // blue cabinet
  [[150, 570], [256, 570], [256, 620], [150, 620]], // side table
  [[150, 360], [214, 360], [214, 390], [150, 390]], // plant cluster in front of D4
];

/** Interaction points (screen px) the live office would expose as click targets. */
export const INTERACT: NavPoint[] = [
  { id: 'board-agent-pod', kind: 'open', cell: [0, 0], screen: [446, 130], open: 'activity' },
  { id: 'board-mission-log', kind: 'open', cell: [0, 0], screen: [554, 165], open: 'tasks' },
  { id: 'bookshelves', kind: 'library_spot', cell: [0, 0], screen: [586, 380], open: 'knowledge' },
  { id: 'coffee-bar', kind: 'coffee_spot', cell: [0, 0], screen: [112, 330] },
  { id: 'approval-shell', kind: 'approval_spot', cell: [0, 0], screen: [560, 500], open: 'inbox' },
];

/** walk[gy - NAV_MIN][gx - NAV_MIN] = walkable */
export interface NavMap { walk: boolean[][]; points: NavPoint[] }

export function buildNav(s: Station = buildStation()): NavMap {
  const floor = floorMask();
  const blockers = [...s.footprints, ...EXTRA_BLOCKERS];
  const walk: boolean[][] = [];
  for (let gy = 0; gy < NAV_N; gy++) {
    walk.push([]);
    for (let gx = 0; gx < NAV_N; gx++) {
      const [cx, cy] = cellCenter(gx + NAV_MIN, gy + NAV_MIN);
      const ok = floor.at(Math.round(cx), Math.round(cy)) && !blockers.some((b) => pointInPoly(cx, cy, b));
      walk[gy].push(ok);
    }
  }
  const points: NavPoint[] = WHALES.map((w) => ({ id: w.id, kind: w.spot, cell: screenToCell(w.x, w.y), screen: [w.x, w.y] as Pt }));
  for (const p of INTERACT) points.push({ ...p, cell: screenToCell(p.screen[0], p.screen[1]) });
  return { walk, points };
}

/** Debug overlay: walkable cells (green), blocked floor cells (red), footprints, spots (blue), lights grid origin. */
export function drawNavDebug(L: Layer, s: Station = buildStation()): void {
  const { walk, points } = buildNav(s);
  const floor = floorMask();
  for (let gy = 0; gy < NAV_N; gy++) for (let gx = 0; gx < NAV_N; gx++) {
    const X = gx + NAV_MIN, Y = gy + NAV_MIN;
    const a = cellToScreen(X, Y), b = cellToScreen(X + 1, Y), c = cellToScreen(X + 1, Y + 1), d = cellToScreen(X, Y + 1);
    const [cx, cy] = cellCenter(X, Y);
    const onFloor = floor.at(Math.round(cx), Math.round(cy));
    if (!onFloor) continue;
    const col = walk[gy][gx] ? H('#22C55E') : H('#FF5630');
    const m = new Mask(W, HGT).poly([a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]]);
    L.fill(m, (x, y) => (walk[gy][gx] ? 0 : ((x + y) % 4 === 0 ? col : 0)));
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]] as const) L.line(p[0], p[1], q[0], q[1], col);
  }
  for (const f of [...s.footprints]) for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length]; L.line(p[0], p[1], q[0], q[1], H('#FFE27A')); }
  for (const p of points) {
    const col = p.kind === 'open' || p.open ? H('#FF6FB0') : H('#2A8BF0');
    L.rect(p.screen[0] - 2, p.screen[1] - 2, 5, 5, col); L.rect(p.screen[0] - 1, p.screen[1] - 1, 3, 3, H('#FFFFFF'));
  }
  L.rect(GRID_O[0] - 1, GRID_O[1] - 1, 3, 3, H('#FF00FF'));
}
