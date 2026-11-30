// Station material ramps (dark → light), built on the Whalemate blues + the spec accents.
// Each ramp is 4–5 tones; light comes from the top-left.

import { H } from './raster';

const r = (...hex: string[]) => hex.map(H);

export const M = {
  // deep ocean / water (Whalemate primary + info families)
  sea: r('#00103D', '#091A7A', '#0B2C9A', '#1939B7', '#0A55D8', '#0266F2', '#2A8BF0', '#5AAEF4', '#89B3F8'),
  deep: r('#020A2C', '#00103D', '#06155E', '#091A7A', '#0B2C9A'),
  cyan: r('#003768', '#006C9C', '#00B8D9', '#7DDFF0', '#CAFBFD'),
  // architecture
  stone: r('#14163C', '#23264F', '#30345F', '#3D4272', '#4C5286'), // dark blue stone walls
  stoneHi: r('#2A2E5A', '#3D4272', '#4C5286', '#5C649A', '#6E78AE'), // lit stone, block edges
  frame: r('#060C2E', '#16245E', '#213578', '#2C4592', '#3D5CAE', '#5A7CCA'), // thick window frames
  metal: r('#0B1238', '#1D2A66', '#3A4D96', '#7690D4', '#B9CDF3'),
  rail: r('#060D33', '#1A2770', '#2E44A6', '#5470D0', '#8DA6EC'),
  slate: r('#3A5690', '#4A6CA6', '#5A80B8', '#6890C4', '#78A0CE', '#8EB4DA'), // floor slate
  rock: r('#0C1238', '#1A2252', '#28326A', '#364484', '#46589C'),
  // wood
  wood: r('#3B2422', '#6B4130', '#A8704A', '#C98A58', '#DDA56E', '#EDC08A'),
  woodDark: r('#21141A', '#3B2422', '#56332A', '#6B4130', '#86553A'),
  // fabrics & finishes
  chair: r('#0E1440', '#1C2766', '#2B3A8C', '#3D50AE', '#5C72CC'),
  beanbag: r('#24123E', '#3E1D66', '#5A2A8A', '#7640AE', '#9562CC', '#B58BE2'),
  paper: r('#7690D4', '#B9CDF3', '#E3EFFF', '#FFFFFF'),
  screen: r('#04102E', '#0A1C4A', '#13305E'),
  // light
  warm: r('#7A2E1A', '#F27A2E', '#FFB347', '#FFE27A', '#FFF6C8'),
  neon: r('#0B3A8A', '#1F7BE8', '#5FC8FF', '#BFF2FF', '#FFFFFF'),
  // plants
  leaf: r('#0F3A34', '#1E6B4A', '#2E8A52', '#5DBB63', '#9BDB6A', '#D8F27A'),
  teal: r('#08404A', '#167F7E', '#2EB8A8', '#8FE5D6'),
  pink: r('#5A1A55', '#9A2F8E', '#D04FA8', '#F07AC0', '#FFB0D8', '#FFD9EC'),
  violet: r('#26164E', '#3E2480', '#6A43C0', '#8F6BE0', '#B99CF4', '#DCCBFF'),
  lavender: r('#1E2470', '#3B4AA8', '#6A7FDA', '#9DB0F2', '#CAD6FF'),
  orange: r('#6A2412', '#C2451E', '#F27A2E', '#FFB347', '#FFE27A'),
  books: r('#C2451E', '#F27A2E', '#FFB347', '#2E8A52', '#5DBB63', '#2EB8A8', '#1939B7', '#0266F2', '#6A43C0', '#C46BE0', '#D04FA8', '#E3EFFF'),
  white: r('#B9CDF3', '#E3EFFF', '#FFFFFF'),
};

export const C = {
  ink: H('#030820'),
  ink2: H('#0A1238'),
  white: H('#FFFFFF'),
  glowWarm: H('#FFB347'),
  glowYellow: H('#FFE27A'),
  glowCyan: H('#5FC8FF'),
  glowBlue: H('#2A8BF0'),
  glowPink: H('#FF6FB0'),
  glowGreen: H('#7DFF9A'),
  code: [H('#5DBB63'), H('#7DDFF0'), H('#FFB347'), H('#C46BE0'), H('#89B3F8'), H('#E3EFFF')],
};
