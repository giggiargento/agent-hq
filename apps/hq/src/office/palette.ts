// Official palette of the Underwater Office (PIXEL-ART-SPEC §2) plus the reserved body ramp.
// The cool tones are built on the Whalemate Design System blues (primary / secondary / info families);
// warm accents (lamps, wood, corals, blush) keep the scene cozy. Body variants are produced by ramp swap.

export const P = {
  // Deep ocean — Whalemate primary/secondary blues (o1, o4 derived in-betweens)
  o0: '#00103D', o1: '#06155E', o2: '#091A7A', o3: '#1939B7', o4: '#2453D6', o5: '#0266F2', o6: '#89B3F8', o7: '#E3EFFF',
  // Water (Whalemate info / cyan family) & algae
  w0: '#003768', w1: '#006C9C', w2: '#00B8D9', w3: '#7DDFF0', g0: '#2E7D4F', g1: '#5DBB63',
  // Coral & violet
  v0: '#3A1F5C', v1: '#5A2A7A', v2: '#8A3FB0', v3: '#C46BE0', c0: '#F08AC8', c1: '#FF6F91', c2: '#FFB3C7',
  // Warm light
  l0: '#FFE27A', l1: '#FFB347', l2: '#F27A2E',
  // Wood
  d0: '#3B2422', d1: '#6B4130', d2: '#A8704A', d3: '#D39A68',
  // Neutrals
  // Neutrals: cool blue-greys derived from the Whalemate blues (n5 = primary lighter)
  n0: '#0B1238', n1: '#1D2A66', n2: '#3A4D96', n3: '#7690D4', n4: '#B9CDF3', n5: '#E3EFFF', n6: '#FFFFFF',
  // Floor: Whalemate-blue stone, low-contrast 1px seam (f0), base (f1), gentle light/dark tile variants (f2/f3)
  f0: '#4D5D93', f1: '#5869A1', f2: '#5F70A8', f3: '#53649B',
  // Whalemate Design System blues (backbone of the cool tones) and info (cyan) family
  p0: '#00103D', p1: '#091A7A', p2: '#0921CA', p3: '#1939B7', p4: '#002DF0', p5: '#0266F2', p6: '#89B3F8', p7: '#E3EFFF',
  i0: '#003768', i1: '#006C9C', i2: '#00B8D9', i3: '#7DDFF0', i4: '#CAFBFD',
  // Reserved body ramp (mascot periwinkle, shared by every whale): outline, dark, mid, light, belly, belly shade
  bOut: '#2A3A8E', b1: '#6280DA', b2: '#7F9BE8', b3: '#B0C4F6', bBelly: '#F8FAFF', bShade: '#DCE4F8',
} as const;

export type PaletteKey = keyof typeof P;

/** Body ramp order used by the palette swap: [outline, dark, mid, light, belly, belly shade]. */
export const BODY_RAMP: readonly string[] = [P.bOut, P.b1, P.b2, P.b3, P.bBelly, P.bShade];

/** Body variants (art/palette/body-variants.json equivalent). Each maps the 6 reserved ramp colors with the
 * same value structure as the mascot blue (deep outline, saturated dark, mid, light, pearl belly, cool belly shade). */
export const BODY_VARIANTS: Record<'blue' | 'teal' | 'lilac' | 'navy' | 'coral', readonly string[]> = {
  blue: BODY_RAMP,
  // All whales share the mascot periwinkle; variants are only tiny shade shifts (agents differ by accessories).
  teal: ['#283D8A', '#5F84D8', '#7CA0E6', '#AEC8F5', '#F8FBFF', '#DAE6F7'],
  lilac: ['#2E388E', '#6A7EDC', '#8799EA', '#B6C2F7', '#FAF9FF', '#E0E2F9'],
  navy: ['#22337E', '#5675D2', '#7591E2', '#A8BCF3', '#F6F9FF', '#D6E0F6'],
  coral: ['#2C3A8C', '#6582DB', '#829DE9', '#B3C6F6', '#FBFAFF', '#DFE5F8'],
};

/** UI colors (outside the art palette): selection, alert, success. */
export const UI = { primary: '#002DF0', alert: '#FF5630', success: '#22C55E' } as const;

export function hexToInt(hex: string): number {
  return parseInt(hex.slice(1), 16);
}
