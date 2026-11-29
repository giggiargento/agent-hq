// Official 36-color palette of the Underwater Office (PIXEL-ART-SPEC §2) plus the reserved body ramp.
// Every procedural asset must draw with these colors only (body variants are produced by ramp swap).

export const P = {
  // Deep ocean
  o0: '#0B1030', o1: '#121A4A', o2: '#1B2B6B', o3: '#23408F', o4: '#2F5FB8', o5: '#3E86D6', o6: '#5CB3EA', o7: '#9BDCF5',
  // Water & algae
  w0: '#0F5E6B', w1: '#1A8C8C', w2: '#39C2B0', w3: '#8EF0D8', g0: '#2E7D4F', g1: '#5DBB63',
  // Coral & violet
  v0: '#3A1F5C', v1: '#5A2A7A', v2: '#8A3FB0', v3: '#C46BE0', c0: '#F08AC8', c1: '#FF6F91', c2: '#FFB3C7',
  // Warm light
  l0: '#FFE27A', l1: '#FFB347', l2: '#F27A2E',
  // Wood
  d0: '#3B2422', d1: '#6B4130', d2: '#A8704A', d3: '#D39A68',
  // Neutrals
  n0: '#14162A', n1: '#2C3150', n2: '#4A5275', n3: '#7A84A8', n4: '#B4BEDC', n5: '#E4ECF7', n6: '#FFFFFF',
  // Floor (low-contrast tile seams and tile variation)
  f0: '#424A6C', f1: '#4F587C', f2: '#465079',
  // Reserved body ramp: outline, dark, mid, light, belly
  bOut: '#1B2450', b1: '#3F6FD8', b2: '#6E9BF0', b3: '#A9C6FF', bBelly: '#F2F6FF',
} as const;

export type PaletteKey = keyof typeof P;

/** Body ramp order used by the palette swap: [outline, dark, mid, light, belly]. */
export const BODY_RAMP: readonly string[] = [P.bOut, P.b1, P.b2, P.b3, P.bBelly];

/** Body variants (art/palette/body-variants.json equivalent). Each maps the 5 reserved ramp colors. */
export const BODY_VARIANTS: Record<'blue' | 'teal' | 'lilac' | 'navy' | 'coral', readonly string[]> = {
  blue: BODY_RAMP,
  teal: ['#0B3B44', '#1A8C8C', '#39C2B0', '#8EF0D8', '#F2FFFB'],
  lilac: ['#3A1F5C', '#8A3FB0', '#B07AE0', '#DDB8F5', '#FBF4FF'],
  navy: ['#0B1030', '#23408F', '#2F5FB8', '#5C8FE0', '#E4ECF7'],
  coral: ['#5A2034', '#E0577A', '#FF8AA4', '#FFC4D2', '#FFF4F6'],
};

/** UI colors (outside the art palette): selection, alert, success. */
export const UI = { primary: '#002DF0', alert: '#FF5630', success: '#22C55E' } as const;

export function hexToInt(hex: string): number {
  return parseInt(hex.slice(1), 16);
}
