// Isometric 2:1 projection helpers (tile 64x32). Grid (u, v) in tiles, z in pixels above the floor.
// World origin (0,0) = top vertex of cell (0,0).

export const TILE_W = 64;
export const TILE_H = 32;

export function isoX(u: number, v: number): number { return (u - v) * (TILE_W / 2); }
export function isoY(u: number, v: number): number { return (u + v) * (TILE_H / 2); }

/** Screen position of a cell center. */
export function cellCenterX(gx: number, gy: number): number { return isoX(gx + 0.5, gy + 0.5); }
export function cellCenterY(gx: number, gy: number): number { return isoY(gx + 0.5, gy + 0.5); }

/** Inverse projection: world pixel -> continuous grid coordinates. */
export function screenToGrid(x: number, y: number): [number, number] {
  const a = x / (TILE_W / 2), b = y / (TILE_H / 2);
  return [(a + b) / 2, (b - a) / 2];
}
