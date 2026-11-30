// Live wiring data for the station: maps the painted station (station px) onto the engine's 0-based
// 64x32 iso grid (world px = isoX/isoY of the live office), builds the A* blocked map from the painted
// floor minus furniture footprints, and defines the spots (desks, café, bean bags, library, mailbox,
// meeting) and click targets. Pure data (no Phaser), so it can be checked offline.

import type { Pt } from './raster';
import { pointInPoly } from './raster';
import { GRID_O } from './geom';
import { buildNav, NAV_MIN, NAV_N } from './nav';
import type { Station } from './compose';
import type { Facing, OpenTarget, Spot, SpotKind } from '../world/layout';

/** world = station + OFFSET (station cell (NAV_MIN, NAV_MIN) becomes engine cell (0, 0)). */
export const OFFSET: Pt = [-GRID_O[0], -GRID_O[1] - 2 * NAV_MIN * 16];
export const toWorld = (p: Pt): Pt => [p[0] + OFFSET[0], p[1] + OFFSET[1]];

/** Continuous engine grid coords (u, v) of a station point. */
export function stationToGrid(x: number, y: number): Pt {
  const a = (x - GRID_O[0]) / 32, b = (y - GRID_O[1]) / 16;
  return [(a + b) / 2 - NAV_MIN, (b - a) / 2 - NAV_MIN];
}

interface SpotDef { id: string; kind: SpotKind; x: number; y: number; face: Facing; lift: number; ops?: boolean; expansion?: boolean }

/** Station-px positions (feet) of every live spot. Desk slots match the approved composition. */
export const SPOT_DEFS: SpotDef[] = [
  // desks (whales sit behind / beside their desk, raised by the seat)
  { id: 'slot-D7', kind: 'desk_slot', x: 290, y: 448, face: 'se', lift: 19, ops: true },
  { id: 'slot-D4', kind: 'desk_slot', x: 206, y: 330, face: 'se', lift: 19 },
  { id: 'slot-D1', kind: 'desk_slot', x: 348, y: 262, face: 'sw', lift: 22 },
  { id: 'slot-D5', kind: 'desk_slot', x: 420, y: 370, face: 'se', lift: 19 },
  { id: 'slot-D3', kind: 'desk_slot', x: 536, y: 292, face: 'sw', lift: 19 },
  { id: 'slot-D6', kind: 'desk_slot', x: 88, y: 462, face: 'se', lift: 12 },
  { id: 'slot-D7b', kind: 'desk_slot', x: 404, y: 488, face: 'sw', lift: 10 },
  { id: 'slot-D2', kind: 'desk_slot', x: 472, y: 282, face: 'ne', lift: 0, expansion: true },
  // café: barista behind the bar + three stools
  { id: 'coffee-1', kind: 'coffee_spot', x: 74, y: 364, face: 'nw', lift: 22 },
  { id: 'coffee-2', kind: 'coffee_spot', x: 110, y: 354, face: 'nw', lift: 22 },
  { id: 'coffee-3', kind: 'coffee_spot', x: 146, y: 342, face: 'nw', lift: 22 },
  // lounge: bean bags + a sunny patch of floor
  { id: 'rest-1', kind: 'rest_spot', x: 110, y: 594, face: 'se', lift: 16 },
  { id: 'rest-2', kind: 'rest_spot', x: 82, y: 470, face: 'se', lift: 12 },
  { id: 'rest-3', kind: 'rest_spot', x: 186, y: 534, face: 'se', lift: 0 },
  { id: 'rest-4', kind: 'rest_spot', x: 246, y: 522, face: 'sw', lift: 0 },
  // library (bookshelves on the right)
  { id: 'library-1', kind: 'library_spot', x: 572, y: 392, face: 'ne', lift: 0 },
  { id: 'library-2', kind: 'library_spot', x: 566, y: 336, face: 'ne', lift: 0 },
  // mailbox (approvals) by the shell
  { id: 'approval-1', kind: 'approval_spot', x: 512, y: 482, face: 'sw', lift: 0 },
  { id: 'approval-2', kind: 'approval_spot', x: 556, y: 470, face: 'sw', lift: 0 },
  // meeting: open floor between the desk groups
  { id: 'meet-1', kind: 'meeting_seat', x: 330, y: 398, face: 'se', lift: 0 },
  { id: 'meet-2', kind: 'meeting_seat', x: 376, y: 410, face: 'sw', lift: 0 },
  { id: 'meet-3', kind: 'meeting_seat', x: 340, y: 430, face: 'ne', lift: 0 },
  { id: 'meet-4', kind: 'meeting_seat', x: 386, y: 440, face: 'nw', lift: 0 },
];

/** Mailbox (approval box) position, station px (feet). */
export const MAILBOX: Pt = [462, 508];

export interface ClickZone { id: string; target: OpenTarget | 'coffee'; poly: Pt[] }

/** Click targets in station px. */
export const ZONES: ClickZone[] = [
  { id: 'agent-pod', target: 'activity', poly: [[398, 78], [494, 101], [494, 206], [398, 183]] },
  { id: 'mission-log', target: 'tasks', poly: [[502, 108], [604, 136], [604, 242], [502, 214]] },
  { id: 'bookshelves', target: 'knowledge', poly: [[590, 230], [640, 226], [640, 430], [586, 410]] },
  { id: 'mailbox', target: 'inbox', poly: [[448, 466], [478, 466], [478, 512], [448, 512]] },
  { id: 'cafe', target: 'coffee', poly: [[0, 248], [160, 222], [166, 300], [100, 346], [0, 368]] },
];

export interface LiveLayout { cols: number; rows: number; blocked: Uint8Array; spots: Spot[]; unreachable: string[] }

export function buildLiveLayout(st: Station): LiveLayout {
  const nav = buildNav(st);
  const cols = NAV_N, rows = NAV_N;
  const blocked = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) blocked[y * cols + x] = nav.walk[y][x] ? 0 : 1;
  // the mailbox stands on the floor
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const cx = GRID_O[0] + (x + NAV_MIN - (y + NAV_MIN)) * 32, cy = GRID_O[1] + (x + y + 2 * NAV_MIN + 1) * 16;
    if (pointInPoly(cx, cy, [[MAILBOX[0] - 14, MAILBOX[1] - 10], [MAILBOX[0] + 14, MAILBOX[1] - 10], [MAILBOX[0] + 14, MAILBOX[1] + 4], [MAILBOX[0] - 14, MAILBOX[1] + 4]])) blocked[y * cols + x] = 1;
  }
  const spots: Spot[] = SPOT_DEFS.map((d) => {
    const [u, v] = stationToGrid(d.x, d.y);
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(u))), gy = Math.max(0, Math.min(rows - 1, Math.floor(v)));
    // a seat is always enterable (it sits inside the furniture it belongs to)
    blocked[gy * cols + gx] = 0;
    return { id: d.id, kind: d.kind, gx, gy, fu: u - gx, fv: v - gy, face: d.face, lift: d.lift, desk: d.kind === 'desk_slot' ? d.id.slice(5) : undefined, ops: d.ops, expansion: d.expansion };
  });
  // reachability check from the largest walkable component (diagnostics; whales teleport if unreachable)
  const comp = new Int32Array(cols * rows).fill(-1);
  let best = -1, bestN = 0, id = 0;
  for (let i = 0; i < cols * rows; i++) {
    if (blocked[i] || comp[i] >= 0) continue;
    const q = [i]; comp[i] = id; let n = 0;
    while (q.length) {
      const c = q.pop()!; n++;
      const x = c % cols, y = (c / cols) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (!blocked[j] && comp[j] < 0) { comp[j] = id; q.push(j); }
      }
    }
    if (n > bestN) { bestN = n; best = id; }
    id++;
  }
  const unreachable = spots.filter((s) => comp[s.gy * cols + s.gx] !== best).map((s) => s.id);
  return { cols, rows, blocked, spots, unreachable };
}
