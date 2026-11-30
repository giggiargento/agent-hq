// Node entry for scripts/render-station.mjs: renders the station to raw RGBA buffers.

import { buildStation, flatten } from './compose';
import { drawNavDebug } from './nav';
import type { Layer } from './raster';

const rgbaOf = (l: Layer) => ({ w: l.w, h: l.h, rgba: new Uint8Array(l.px.buffer.slice(0)) });

export function renderStationRGBA(opts: { debug?: boolean } = {}) {
  const s = buildStation();
  return rgbaOf(flatten(s, { debug: opts.debug ? drawNavDebug : undefined }));
}

export function renderLayersRGBA() {
  const s = buildStation();
  return { ocean: rgbaOf(s.ocean), back: rgbaOf(s.back), windows: rgbaOf(s.windows), floor: rgbaOf(s.floor), fore: rgbaOf(s.fore), reef: rgbaOf(s.reef), shade: rgbaOf(s.shade), light: rgbaOf(s.light) };
}
