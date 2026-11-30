// Dev-only: coral sprite sheet (species x sizes + mixed clumps), for `office-dev.html?view=corals` and
// offline renders. Pure (no DOM / Phaser).

import { P } from '../palette';
import { PixelCanvas, rgba } from '../assets/pixel';
import { drawText } from '../assets/font';
import { anemone, brainCoral, branchCoral, kelp, lobeBush, RAMPS, reefGroup, rock, seaFan, tubes } from '../assets/corals';

export function buildCoralSheet(): PixelCanvas {
  const W = 560, H = 520;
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
  rock(pc, 280, 200, 36, 9, 5);
  label('ROCK', 268, 205);
  brainCoral(pc, 350, 200, 10, RAMPS.purple, 3); brainCoral(pc, 385, 200, 7, RAMPS.periwinkle, 9);
  label('BRAIN', 345, 205);
  seaFan(pc, 430, 200, 1, RAMPS.magenta, 4, -0.2); seaFan(pc, 465, 200, 0.8, RAMPS.orange, 6, 0.25);
  label('FAN', 435, 205);
  anemone(pc, 510, 200, 1, RAMPS.pink, 2); anemone(pc, 540, 200, 0.8, RAMPS.orange, 8);
  label('ANEMONE', 500, 205);
  // rows 3-4: organic reef groups, every seed differs
  for (let i = 0; i < 8; i++) {
    const gx = 70 + (i % 4) * 130, gy = i < 4 ? 340 : 480;
    reefGroup(pc, gx, gy, i % 3 === 0 ? 1.5 : 1, 1000 + i * 77);
  }
  label('REEF GROUPS (UNIQUE SEEDS)', 4, 505);
  return pc;
}
