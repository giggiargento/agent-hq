// Node entry for scripts/render-station.mjs: renders the station to raw RGBA buffers.

import { buildStation, flatten } from './compose';
import { drawNavDebug } from './nav';
import { H, type Layer } from './raster';
import { buildLiveLayout } from './live';
import { NAV_MIN } from './nav';
import { GRID_O } from './geom';

const rgbaOf = (l: Layer) => ({ w: l.w, h: l.h, rgba: new Uint8Array(l.px.buffer.slice(0)) });

export function renderStationRGBA(opts: { debug?: boolean } = {}) {
  const s = buildStation();
  return rgbaOf(flatten(s, { debug: opts.debug ? drawNavDebug : undefined }));
}

export function renderLayersRGBA() {
  const s = buildStation();
  return { ocean: rgbaOf(s.ocean), back: rgbaOf(s.back), windows: rgbaOf(s.windows), floor: rgbaOf(s.floor), fore: rgbaOf(s.fore), reef: rgbaOf(s.reef), shade: rgbaOf(s.shade), light: rgbaOf(s.light) };
}

/** Offline check of the live wiring: blocked grid + spots drawn over the live (no baked whales) station. */
export function liveCheckRGBA() {
  const s = buildStation({ actors: false });
  const lay = buildLiveLayout(s);
  const out = flatten(s);
  for (let gy = 0; gy < lay.rows; gy++) for (let gx = 0; gx < lay.cols; gx++) {
    const X = gx + NAV_MIN, Y = gy + NAV_MIN;
    const cx = GRID_O[0] + (X - Y) * 32, cy = GRID_O[1] + (X + Y + 1) * 16;
    const col = lay.blocked[gy * lay.cols + gx] ? H('#FF5630') : H('#22C55E');
    for (let k = -2; k <= 2; k++) { out.set(cx + k, cy, col); out.set(cx, cy + k, col); }
  }
  for (const sp of lay.spots) {
    const x = GRID_O[0] + ((sp.gx + (sp.fu ?? 0.5) + NAV_MIN) - (sp.gy + (sp.fv ?? 0.5) + NAV_MIN)) * 32;
    const y = GRID_O[1] + ((sp.gx + (sp.fu ?? 0.5) + NAV_MIN) + (sp.gy + (sp.fv ?? 0.5) + NAV_MIN)) * 16;
    out.rect(Math.round(x) - 2, Math.round(y) - 2, 5, 5, lay.unreachable.includes(sp.id) ? H('#FF00FF') : H('#2A8BF0'));
  }
  return { ...rgbaOf(out), unreachable: lay.unreachable };
}
