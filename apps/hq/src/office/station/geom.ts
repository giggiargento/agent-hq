// Station geometry: the hand-measured skeleton of the composition (station pixels, 640x640 = the world).
// Measured on docs/art/concept-reference.webp scaled by 640/1254 (see docs/art/STATION-ANALYSIS.md).

import type { Pt } from './raster';
import { spline } from './raster';

export const W = 640;
export const HGT = 640;

// ---- big arched panoramic window (curved glass wall at the back) ----
/** outer arch: ellipse centre / radii (the arch top leaves the frame), clipped at x <= WIN_RIGHT */
export const ARCH = { cx: 322, cy: 250, rx: 202, ry: 262 };
export const WIN_LEFT = 120;
export const WIN_RIGHT = 368; // outer edge of the right post
export const FRAME_T = 11; // frame thickness
/** glass bottom (sill line) y at a given x: the window wall turns slightly away to the right */
export const sillY = (x: number): number => 214 - (x - 120) * 0.075;

// ---- second arch (between the window and the right wall, under the mezzanine) ----
export const ARCH2: Pt[] = spline([[368, 112], [376, 74], [400, 44], [436, 22], [482, 8], [520, 0]], 8);

// ---- right wall (curved, stone) ----
/** top boundary of the right wall (mezzanine slab underside) */
export const RWALL_TOP: Pt[] = spline([[368, 118], [384, 84], [412, 64], [452, 54], [500, 50], [560, 56], [640, 74]], 8);
/** wall base (meets the floor) */
export const RWALL_BASE: Pt[] = [[368, 226], [420, 236], [500, 252], [580, 266], [640, 276]];

// ---- left wall (café) ----
export const LWALL_BASE: Pt[] = [[0, 262], [70, 248], [128, 232]];

// ---- floor edge (curb where the railing posts stand) and the railing hand-rail ----
export const FLOOR_EDGE: Pt[] = spline([[96, 660], [150, 632], [206, 610], [264, 598], [300, 588], [346, 580], [392, 568], [432, 548], [472, 528], [512, 520], [556, 515], [600, 510], [650, 502]], 8);
export const RAIL_H = 24;

/** walkable floor outline (station px); furniture footprints are subtracted by the nav map */
export const FLOOR_POLY: Pt[] = [
  [0, 262], [128, 232], [160, 228], [368, 206], [368, 226], [500, 252], [640, 276],
  ...FLOOR_EDGE.slice().reverse().filter((p) => p[0] <= 640 && p[0] >= 0),
  [0, 680],
];

// ---- nav grid (64x32 iso cells, same as the live office) ----
/** Screen position of grid point (0, 0) (top vertex of cell 0,0). Chosen so seams line up with the painted slate. */
export const GRID_O: Pt = [312, 168];
export function cellToScreen(gx: number, gy: number): Pt { return [GRID_O[0] + (gx - gy) * 32, GRID_O[1] + (gx + gy) * 16]; }
export function cellCenter(gx: number, gy: number): Pt { return cellToScreen(gx + 0.5, gy + 0.5); }
export function screenToCell(x: number, y: number): Pt {
  const a = (x - GRID_O[0]) / 32, b = (y - GRID_O[1]) / 16;
  return [Math.floor((a + b) / 2), Math.floor((b - a) / 2)];
}
