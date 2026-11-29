// Y-sort rules for the `world` layer. Characters sort by their feet; multi-tile props are sliced
// into one vertical strip per half-tile column, each with the depth of the front-most cell it covers,
// so a whale standing beside a long counter is never drawn behind it.

import { TILE_H } from '../world/iso';

/** Depth of a character whose feet are at world y (wins ties against props on the same row). */
export function characterDepth(feetY: number): number { return feetY + 2; }

/** Depth of the front-most row of cells (gx + gy = row): its cell-center y. */
export function rowDepth(row: number): number { return (row + 1) * (TILE_H / 2); }

/**
 * For a footprint fw x fd at (gx, gy), returns the depth of each screen column (fw + fd columns,
 * left to right). Column c covers cells with (i - j) in {c - fd, c - fd + 1}.
 */
export function stripDepths(gx: number, gy: number, fw: number, fd: number): number[] {
  const out: number[] = [];
  for (let col = 0; col < fw + fd; col++) {
    let maxRow = -Infinity;
    for (let i = 0; i < fw; i++) for (let j = 0; j < fd; j++) {
      const d = i - j;
      if (d === col - fd || d === col - fd + 1) maxRow = Math.max(maxRow, gx + i + gy + j);
    }
    out.push(rowDepth(maxRow));
  }
  return out;
}
