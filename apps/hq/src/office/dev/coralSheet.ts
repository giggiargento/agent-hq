// Dev-only: coral sprite sheet (species x sizes + mixed clumps), for `office-dev.html?view=corals` and
// offline renders. Pure (no DOM / Phaser).

import { P } from '../palette';
import { PixelCanvas, rgba } from '../assets/pixel';
import { drawText } from '../assets/font';
import { branchCoral, coralClump, kelp, lobeBush, RAMPS, reefRock, tubes } from '../assets/corals';

export function buildCoralSheet(): PixelCanvas {
  const W = 560, H = 420;
  const pc = new PixelCanvas(W, H);
  const bgA = rgba(P.f1), bgB = rgba(P.f3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pc.px[y * W + x] = ((x >> 4) + (y >> 4)) & 1 ? bgA : bgB;
  drawText(pc, 4, 3, 'CORAL SHEET', rgba(P.l0), rgba(P.n0));
  const label = (t: string, x: number, y: number) => drawText(pc, x, y, t, rgba(P.n6), rgba(P.n0));
  // row 1: branching coral, 3 sizes x 2 ramps
  let x = 30;
  for (const [s, ramp] of [[0.7, RAMPS.pink], [1, RAMPS.pink], [1.4, RAMPS.magenta], [1, RAMPS.violet]] as const) {
    branchCoral(pc, x, 95, s, ramp, Math.round(x));
    x += 62;
  }
  label('BRANCH', 30, 100);
  // lobe bushes
  for (const [s, ramp, glow] of [[0.6, RAMPS.purple, false], [0.9, RAMPS.violet, true], [1.2, RAMPS.periwinkle, false]] as const) {
    lobeBush(pc, x, 95, s, ramp, Math.round(x), glow);
    x += 50;
  }
  label('LOBES', 280, 100);
  // row 2: kelp, tubes, rock
  x = 30;
  for (const [h, ramp] of [[30, RAMPS.green], [46, RAMPS.teal], [60, RAMPS.green]] as const) {
    kelp(pc, x, 200, h, ramp, Math.round(x));
    x += 45;
  }
  label('KELP', 30, 205);
  tubes(pc, 190, 200, 3, RAMPS.orange, 3); tubes(pc, 220, 200, 3, RAMPS.teal, 4);
  label('TUBES', 180, 205);
  reefRock(pc, 280, 196, 18, 8);
  label('ROCK', 268, 205);
  // row 3: mixed clumps at scale 1, 1.5, 2
  x = 60;
  for (const s of [1, 1.5, 2]) {
    reefRock(pc, x, 400, 16 * s, 5 * s);
    coralClump(pc, x, 396, s, Math.round(x * 3));
    x += 70 + 60 * s;
  }
  label('CLUMPS X1 X1.5 X2', 4, 410);
  return pc;
}
