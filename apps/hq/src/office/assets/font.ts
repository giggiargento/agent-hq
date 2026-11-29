// PROVISIONAL — tiny 5px-tall pixel font drawn by code for in-world labels (name tags, signs, screens).
// Keeps text crisp at integer zoom without depending on web-font loading.

import { PixelCanvas } from './pixel';

const G: Record<string, string> = {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.',
  E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..', G: '.##|#..|#.#|#.#|.##', H: '#.#|#.#|###|#.#|#.#',
  I: '###|.#.|.#.|.#.|###', J: '..#|..#|..#|#.#|.#.', K: '#.#|#.#|##.|#.#|#.#', L: '#..|#..|#..|#..|###',
  M: '#...#|##.##|#.#.#|#...#|#...#', N: '#..#|##.#|#.##|#..#|#..#', O: '.#.|#.#|#.#|#.#|.#.',
  P: '##.|#.#|##.|#..|#..', Q: '.#.|#.#|#.#|##.|.##', R: '##.|#.#|##.|#.#|#.#', S: '.##|#..|.#.|..#|##.',
  T: '###|.#.|.#.|.#.|.#.', U: '#.#|#.#|#.#|#.#|###', V: '#.#|#.#|#.#|#.#|.#.', W: '#...#|#...#|#.#.#|##.##|#...#',
  X: '#.#|#.#|.#.|#.#|#.#', Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
  '0': '###|#.#|#.#|#.#|###', '1': '.#.|##.|.#.|.#.|###', '2': '##.|..#|.#.|#..|###', '3': '##.|..#|.#.|..#|##.',
  '4': '#.#|#.#|###|..#|..#', '5': '###|#..|##.|..#|##.', '6': '.##|#..|###|#.#|###', '7': '###|..#|.#.|.#.|.#.',
  '8': '###|#.#|###|#.#|###', '9': '###|#.#|###|..#|##.',
  ' ': '..|..|..|..|..', '!': '#|#|#|.|#', '?': '##.|..#|.#.|...|.#.', '.': '.|.|.|.|#', ',': '..|..|..|.#|#.',
  ':': '.|#|.|#|.', '-': '...|...|###|...|...', '+': '...|.#.|###|.#.|...', '/': '..#|..#|.#.|#..|#..',
  '(': '.#|#.|#.|#.|.#', ')': '#.|.#|.#|.#|#.', '&': '.#.|#.#|.#.|#.#|.##', "'": '#|#|.|.|.', '_': '...|...|...|...|###',
  '#': '.#.#.|#####|.#.#.|#####|.#.#.', '>': '#..|.#.|..#|.#.|#..', '<': '..#|.#.|#..|.#.|..#', '=': '...|###|...|###|...',
  '%': '#.#|..#|.#.|#..|#.#', '@': '.##.|#.##|#.##|#...|.##.', '*': '...|#.#|.#.|#.#|...',
};

const parsed = new Map<string, boolean[][]>();
function glyph(ch: string): boolean[][] {
  let g = parsed.get(ch);
  if (!g) {
    const src = G[ch] ?? G['?'];
    g = src.split('|').map((row) => [...row].map((c) => c === '#'));
    parsed.set(ch, g);
  }
  return g;
}

export const FONT_H = 5;

function norm(text: string): string {
  return text.toUpperCase().replace(/[ÁÀÄ]/g, 'A').replace(/[ÉÈË]/g, 'E').replace(/[ÍÌÏ]/g, 'I')
    .replace(/[ÓÒÖ]/g, 'O').replace(/[ÚÙÜ]/g, 'U').replace(/Ñ/g, 'N').replace(/×/g, 'X');
}

export function measure(text: string): number {
  let w = 0;
  for (const ch of norm(text)) w += glyph(ch)[0].length + 1;
  return Math.max(0, w - 1);
}

/** Draws text with its top-left at (x, y). Optional 1px drop shadow below-right. Returns width. */
export function drawText(pc: PixelCanvas, x: number, y: number, text: string, color: number, shadow = 0): number {
  let cx = x;
  for (const ch of norm(text)) {
    const g = glyph(ch);
    for (let j = 0; j < g.length; j++) {
      for (let i = 0; i < g[j].length; i++) {
        if (!g[j][i]) continue;
        if (shadow) pc.set(cx + i + 1, y + j + 1, shadow);
        pc.set(cx + i, y + j, color);
      }
    }
    cx += g[0].length + 1;
  }
  return cx - x - 1;
}

/** Calls fn for every lit pixel of the text (used to draw text on skewed iso wall planes). */
export function forEachTextPixel(text: string, fn: (x: number, y: number) => void): number {
  let cx = 0;
  for (const ch of norm(text)) {
    const g = glyph(ch);
    for (let j = 0; j < g.length; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i]) fn(cx + i, j);
    cx += g[0].length + 1;
  }
  return cx - 1;
}

export function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars - 1) + '.' : text;
}
