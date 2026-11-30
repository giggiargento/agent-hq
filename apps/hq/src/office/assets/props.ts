// PROVISIONAL — `props` atlas: furniture, plants, decor (PIXEL-ART-SPEC §10). Frames are named per spec
// (`desk-basic`, `chair-office`, `monitor-code`, `plant-coral-02`, `plant-seaweed-01/2`, ...). Pivot is the
// bottom vertex of the footprint; customData holds { fw, fd }. Desk/chair/monitor are parametrized by
// tile scale k for the Sprite Lab.

import { P } from '../palette';
import { PixelCanvas, dither, rgba, rng } from './pixel';
import { Iso, propCanvas } from './isoPaint';
import { drawText, measure } from './font';
import type { FrameSpec } from './atlas';

const c = (k: keyof typeof P) => rgba(P[k]);

function prop(name: string, fw: number, fd: number, H: number, k: number, draw: (iso: Iso, pc: PixelCanvas) => void, outline?: number): FrameSpec {
  const { pc, iso, pivot } = propCanvas(fw, fd, H, k);
  draw(iso, pc);
  if (outline !== undefined) pc.outline(outline);
  return { name, pc, pivot, data: { fw, fd } };
}

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DESK_Z = 19.5;

// ---------- desk area (scalable) ----------

export function deskFrames(k: number): FrameSpec[] {
  const out: FrameSpec[] = [];
  out.push(prop('desk-basic', 2, 1, 26, k, (iso) => {
    iso.box(1.3, 0.14, 1.9, 0.86, 0, 16, c('d2'), c('d2'), c('d1'));
    iso.faceV(0.86, 1.32, 1.88, 7.6, 8.6, c('d1'));
    iso.faceV(0.86, 1.52, 1.66, 11.2, 12.4, c('l1'));
    iso.faceV(0.86, 1.52, 1.66, 3.4, 4.6, c('l1'));
    iso.box(0.1, 0.72, 0.2, 0.84, 0, 16, c('d1'), c('d1'), c('d0'));
    iso.box(0.1, 0.14, 0.2, 0.26, 0, 16, c('d1'), c('d1'), c('d0'));
    iso.box(0.04, 0.08, 1.96, 0.92, 16, DESK_Z, c('d3'), c('d2'), c('d1'));
    iso.top(0.04, 0.08, 1.96, 0.92, DESK_Z, (u, v, x, y) => {
      if ((0.92 - v) * 16 * k < 1.1 || (1.96 - u) * 16 * k < 1.1) return c('d3');
      // two long planks with a soft seam; a few clean grain streaks
      if (Math.abs(v - 0.5) * 16 * k < 0.6) return c('d2');
      const streak = hash(Math.floor(v * 14), 3) < 0.25 && (u * 7 + hash(Math.floor(v * 14), 9) * 3) % 2 < 0.9;
      return streak ? c('d2') : c('d3');
    });
  }, c('d0')));

  out.push(prop('chair-office', 1, 1, 14, k, (iso) => {
    iso.top(0.15, 0.15, 0.85, 0.85, 0.5, (u, v) => (Math.abs(u - v) < 0.07 || Math.abs(u + v - 1) < 0.07 ? c('n1') : 0));
    iso.box(0.45, 0.45, 0.55, 0.55, 0, 7, c('n2'), c('n2'), c('n1'));
    iso.box(0.2, 0.2, 0.8, 0.8, 7, 10.5, c('o4'), c('o3'), c('o2'), c('o5'));
  }, c('n0')));

  out.push(prop('chair-office-back', 1, 1, 28, k, (iso) => {
    iso.box(0.46, 0.66, 0.54, 0.74, 8, 14, c('n2'), c('n2'), c('n1'));
    iso.box(0.2, 0.74, 0.8, 0.86, 12, 25, c('o4'), c('o3'), c('o2'), c('o5'));
  }, c('n0')));

  // Rear backrests (drawn behind a whale that faces the camera): on the -v edge (whale faces SW)
  // and on the -u edge (whale faces SE).
  out.push(prop('chair-office-back-n', 1, 1, 30, k, (iso) => {
    iso.box(0.46, 0.22, 0.54, 0.3, 8, 14, c('n2'), c('n2'), c('n1'));
    iso.box(0.18, 0.1, 0.82, 0.22, 12, 27, c('o4'), c('o3'), c('o2'), c('o5'));
    iso.faceV(0.22, 0.24, 0.76, 24, 25, c('o5'));
  }, c('n0')));
  out.push(prop('chair-office-back-w', 1, 1, 30, k, (iso) => {
    iso.box(0.22, 0.46, 0.3, 0.54, 8, 14, c('n2'), c('n2'), c('n1'));
    iso.box(0.1, 0.18, 0.22, 0.82, 12, 27, c('o4'), c('o3'), c('o2'), c('o5'));
  }, c('n0')));

  // Monitors stand at the LEFT end of the desk, angled toward the whale sitting behind it (screen on the +u
  // face): the whale looks at it diagonally and the camera sees the glowing code screen too (concept art).
  // Keyboard + mouse are on the whale's side of the desk.
  for (const state of ['off', 'code', 'chart', 'alert'] as const) {
    out.push(prop(`monitor-${state}`, 1, 1, 50, k, (iso) => {
      const zt = DESK_Z;
      // keyboard + mouse on the whale's side
      iso.box(0.4, 0.08, 0.86, 0.24, zt, zt + 1.2, c('n3'), c('n2'), c('n1'), c('n4'));
      iso.top(0.43, 0.1, 0.83, 0.22, zt + 1.2, (u, v) => ((Math.floor(u * 40) + Math.floor(v * 30)) % 2 ? c('n4') : c('n3')));
      iso.box(0.9, 0.3, 0.97, 0.4, zt, zt + 1.4, c('n4'), c('n3'), c('n2'));
      // stand
      iso.box(0.1, 0.36, 0.3, 0.56, zt, zt + 1, c('n2'), c('n2'), c('n1'));
      iso.box(0.14, 0.43, 0.2, 0.49, zt + 1, zt + 7, c('n2'), c('n2'), c('n1'));
      // casing (thin along u), screen on the +u face
      iso.box(0.14, 0.12, 0.24, 0.8, zt + 6, zt + 25, c('n1'), c('n1'), c('n0'));
      const r = rng(state.length * 31 + 7);
      const rows: [number, number, number][] = [];
      for (let i = 0; i < 9; i++) rows.push([0.06 + r() * 0.12, 0.2 + r() * 0.55, Math.floor(r() * 5)]);
      const codeCols = [c('g1'), c('w3'), c('w2'), c('l0'), c('g1')];
      const bars = [0.55, 0.8, 0.35, 0.95, 0.6];
      iso.faceU(0.24, 0.16, 0.76, zt + 8, zt + 23.5, (v, z) => {
        const fv = (v - 0.16) / 0.6, zz = zt + 23.5 - z;
        switch (state) {
          case 'off':
            return Math.abs(fv * 18 - zz * 0.7 - 3) < 0.8 ? c('n1') : c('n0');
          case 'code': {
            const row = Math.floor(zz / 1.7), fr = zz / 1.7 - row;
            const R = rows[row % rows.length];
            if (fr < 0.55 && fv > R[0] && fv < R[0] + R[1]) return codeCols[R[2]];
            return c('w0');
          }
          case 'chart': {
            if (zz > 13.5) return c('n3');
            const slot = Math.floor((fv - 0.08) / 0.17);
            if (slot >= 0 && slot < 5 && (fv - 0.08) % 0.17 < 0.11 && (15 - zz) / 15 < bars[slot]) return [c('w2'), c('l1'), c('g1'), c('w3'), c('o6')][slot];
            return c('o1');
          }
          default: {
            const cu = (fv - 0.5) * 18, tri = Math.abs(cu) < (zz - 1.5) * 0.75 && zz > 1.5 && zz < 13;
            if (tri) return Math.abs(cu) < 0.9 && (zz < 9.5 || zz > 10.8) ? c('n0') : c('l1');
            return c('v0');
          }
        }
      });
    }, c('n0')));
  }

  out.push(prop('deco-lamp', 1, 1, 46, k, (iso) => {
    const zt = DESK_Z;
    iso.box(0.55, 0.25, 0.75, 0.45, zt, zt + 1.5, c('n2'), c('n2'), c('n1'));
    iso.box(0.63, 0.33, 0.67, 0.37, zt + 1.5, zt + 14, c('n3'), c('n3'), c('n2'));
    iso.box(0.5, 0.25, 0.76, 0.5, zt + 13, zt + 18, c('l1'), c('l2'), c('d1'), c('l0'));
    iso.faceV(0.5, 0.55, 0.7, zt + 12.5, zt + 13.4, c('l0'));
  }, c('d0')));

  out.push(prop('deco-books', 1, 1, 34, k, (iso) => {
    const zt = DESK_Z;
    iso.box(0.45, 0.2, 0.85, 0.5, zt, zt + 2.5, c('v3'), c('v2'), c('v1'));
    iso.box(0.48, 0.22, 0.82, 0.48, zt + 2.5, zt + 5, c('w2'), c('w1'), c('w0'));
    iso.box(0.5, 0.24, 0.8, 0.46, zt + 5, zt + 7.5, c('c0'), c('c1'), c('v2'));
    iso.box(0.25, 0.25, 0.32, 0.5, zt, zt + 11, c('l1'), c('l2'), c('d1'));
    iso.box(0.33, 0.25, 0.39, 0.5, zt, zt + 9, c('o5'), c('o4'), c('o3'));
  }, c('n0')));

  out.push(prop('deco-plant', 1, 1, 46, k, (iso, pc) => {
    const zt = DESK_Z;
    iso.box(0.5, 0.2, 0.75, 0.45, zt, zt + 6, c('d1'), c('d2'), c('d1'));
    iso.top(0.5, 0.2, 0.75, 0.45, zt + 6, c('d0'));
    const cx = iso.sx(0.625, 0.325), cy = iso.sy(0.625, 0.325, zt + 9);
    const r = rng(11);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.2, L = (6 + r() * 5) * k;
      const ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L * 0.9;
      pc.ellipse(ex, ey, 2.6 * k, 1.6 * k, (x) => (x < ex ? c('g1') : c('g0')));
      pc.line(cx, cy + 2 * k, ex, ey, c('g0'));
    }
  }, c('o1')));

  // candle jar: warm amber light point (its glow is added by the scene)
  out.push(prop('deco-candle', 1, 1, 34, k, (iso) => {
    const zt = DESK_Z;
    iso.box(0.78, 0.45, 0.9, 0.57, zt, zt + 5, c('l1'), c('l2'), c('d1'), c('l0'));
    iso.box(0.81, 0.48, 0.87, 0.54, zt + 5, zt + 6, c('n5'), c('n4'), c('n3'));
    iso.box(0.835, 0.505, 0.845, 0.515, zt + 6, zt + 8.5, c('l0'), c('l0'), c('l1'));
  }, c('d0')));

  out.push(prop('deco-papers', 1, 1, 34, k, (iso) => {
    const zt = DESK_Z;
    iso.box(0.14, 0.56, 0.46, 0.84, zt, zt + 0.8, c('n6'), c('n5'), c('n4'));
    iso.top(0.18, 0.6, 0.42, 0.8, zt + 0.8, (u, v) => (Math.floor(v * 40) % 3 === 0 && u < 0.38 ? c('n4') : c('n6')));
    iso.box(0.2, 0.5, 0.34, 0.62, zt + 0.8, zt + 1.4, c('l0'), c('l1'), c('l2'));
    // pencil cup
    iso.box(0.5, 0.6, 0.6, 0.7, zt, zt + 5, c('o4'), c('o5'), c('o3'));
    iso.box(0.53, 0.63, 0.55, 0.65, zt + 5, zt + 8, c('l1'), c('l1'), c('l2'));
    iso.box(0.56, 0.62, 0.58, 0.64, zt + 5, zt + 7, c('c1'), c('c1'), c('v2'));
  }, c('n2')));

  out.push(prop('deco-succulent', 1, 1, 40, k, (iso, pc) => {
    const zt = DESK_Z;
    iso.box(0.16, 0.2, 0.32, 0.36, zt, zt + 4, c('c2'), c('n5'), c('n4'), c('n6'));
    const cx = iso.sx(0.24, 0.28), cy = iso.sy(0.24, 0.28, zt + 5);
    for (const [dx, dy, r] of [[-2.5, 0, 1.8], [2.5, 0, 1.8], [0, -2.5, 2], [0, 0.5, 2.2]] as const) {
      pc.ellipse(cx + dx * k, cy + dy * k, r * k, r * k * 0.9, (x, y) => (x < cx + dx * k && y < cy + dy * k ? c('w3') : c('w2')));
    }
    pc.set(Math.round(cx), Math.round(cy - 4 * k), c('c1'));
  }, c('w0')));

  out.push(prop('deco-fishbowl', 1, 1, 44, k, (iso, pc) => {
    const zt = DESK_Z;
    const cx = iso.sx(0.32, 0.32), cy = iso.sy(0.32, 0.32, zt + 6);
    const R = 6 * k;
    pc.ellipse(cx, cy, R, R * 0.95, (x, y) => (y < cy - R * 0.45 ? c('o7') : (x - cx) * 0.4 + (y - cy) > R * 0.4 ? c('w1') : c('w2')));
    pc.ellipse(cx, cy - R * 0.5, R * 0.75, R * 0.22, c('w3'));
    pc.ellipse(cx + 1.5 * k, cy + 1 * k, 1.6 * k, 1 * k, c('l1'));
    pc.set(Math.round(cx + 3.5 * k), Math.round(cy + 1 * k), c('l2'));
    pc.set(Math.round(cx - R * 0.55), Math.round(cy - R * 0.15), c('n6'));
    pc.ellipse(cx - 1 * k, cy + R * 0.7, 2 * k, 0.8 * k, c('c0'));
  }, c('o3')));

  out.push(prop('deco-plush', 1, 1, 36, k, (iso, pc) => {
    const zt = DESK_Z;
    const cx = iso.sx(0.42, 0.66), cy = iso.sy(0.42, 0.66, zt + 3);
    pc.ellipse(cx, cy, 3.6 * k, 3.2 * k, (x, y) => (y > cy + 0.5 ? c('n6') : x < cx - 1 ? c('o6') : c('o5')));
    pc.ellipse(cx - 4 * k, cy - 2 * k, 1.4 * k, 1.1 * k, c('o5'));
    pc.set(Math.round(cx + 1 * k), Math.round(cy - 0.5 * k), c('n0'));
    pc.set(Math.round(cx + 2.2 * k), Math.round(cy + 0.6 * k), c('c1'));
  }, c('o3')));

  out.push(prop('deco-mug', 1, 1, 34, k, (iso) => {
    const zt = DESK_Z;
    iso.box(0.62, 0.62, 0.78, 0.78, zt, zt + 5, c('d0'), c('n5'), c('n4'));
    iso.faceV(0.78, 0.62, 0.78, zt + 2, zt + 3, c('c1'));
    iso.faceU(0.8, 0.66, 0.74, zt + 1.5, zt + 3.5, c('n4'));
  }, c('n2')));

  return out;
}

// ---------- furniture ----------

function furniture(): FrameSpec[] {
  const out: FrameSpec[] = [];
  const k = 1;

  out.push(prop('ops-center-console', 3, 2, 62, k, (iso) => {
    // The Orchestrator sits at the console's LEFT end (-u side) facing it: its monitors stand at that end
    // facing -u (we see their backs and sides), the keyboard is on its side, and the long top is a
    // glowing touch-table map (horizontal, visible to everyone).
    iso.box(0.15, 0.6, 2.85, 1.75, 0, 17, c('n2'), c('n1'), c('n0'), c('n3'));
    iso.faceV(1.75, 0.15, 2.85, 12, 13.2, c('w2'));
    iso.faceV(1.75, 0.15, 2.85, 2, 11, (u) => ((u * 2) % 1 < 0.03 ? c('n0') : c('n1')));
    iso.faceU(2.85, 0.6, 1.75, 12, 13.2, c('w1'));
    iso.top(0.2, 0.65, 2.8, 1.7, 17, (u, v) => {
      // keyboard on the Orchestrator's side
      if (u > 0.22 && u < 0.5 && v > 0.85 && v < 1.5) return (Math.floor(u * 40) + Math.floor(v * 40)) % 2 ? c('n3') : c('n1');
      // touch-table map
      if (u > 1.0 && u < 2.7 && v > 0.75 && v < 1.6) {
        const fu = (u - 1) / 1.7, fv = (v - 0.75) / 0.85;
        if (fu < 0.02 || fu > 0.98 || fv < 0.04 || fv > 0.96) return c('w1');
        if ((fu * 10) % 1 < 0.07 || (fv * 6) % 1 < 0.08) return c('o2');
        if (Math.hypot(fu - 0.45, fv - 0.5) < 0.1) return c('o6');
        if (hash(Math.floor(fu * 24), Math.floor(fv * 12)) < 0.06) return c('l0');
        return c('o1');
      }
      if (Math.abs(u - 2.75) < 0.04 && Math.abs(v - 1.0) < 0.05) return c('l0');
      if (Math.abs(u - 2.75) < 0.04 && Math.abs(v - 1.3) < 0.05) return c('c1');
      return 0;
    });
    // two monitors at the left end, screens facing -u (toward the Orchestrator)
    for (const [v0, v1, zTop, glow] of [[0.72, 1.12, 44, c('w3')], [1.22, 1.66, 48, c('o6')]] as const) {
      const vm = (v0 + v1) / 2;
      iso.box(0.66, vm - 0.04, 0.74, vm + 0.04, 17, 22, c('n2'), c('n2'), c('n1'));
      iso.box(0.58, v0, 0.68, v1, 20, zTop, c('n1'), c('n1'), c('n2'));
      // back panel (+u face) with vents and a logo dot; light leaking over the top edge
      iso.faceU(0.68, v0 + 0.02, v1 - 0.02, 20, zTop, (v, z) => {
        const lv = (v - v0) / (v1 - v0), lz = (z - 20) / (zTop - 20);
        if (lz > 0.94) return glow;
        if (Math.abs(lv - 0.5) < 0.07 && Math.abs(lz - 0.6) < 0.06) return c('p5');
        if (lz > 0.15 && lz < 0.32 && Math.floor(lv * 14) % 2 === 0) return c('n1');
        return c('n2');
      });
      iso.faceV(v1, 0.58, 0.61, 21, zTop - 1, glow); // thin screen edge seen from the side
    }
  }, c('n0')));

  out.push(prop('meeting-table', 2, 2, 26, k, (iso) => {
    const R = 0.82;
    iso.top(0.6, 0.6, 1.4, 1.4, 0.5, (u, v) => (Math.hypot(u - 1, v - 1) < 0.35 ? c('n2') : 0));
    iso.box(0.9, 0.9, 1.1, 1.1, 0, 13, c('n2'), c('n2'), c('n1'));
    for (let z = 12.5; z < 15.5; z += 0.5) iso.top(0, 0, 2, 2, z, (u, v) => (Math.hypot(u - 1, v - 1) < R ? c('d1') : 0));
    iso.top(0, 0, 2, 2, 15.5, (u, v) => {
      const d = Math.hypot(u - 1, v - 1);
      if (d > R) return 0;
      if (d > R - 0.06) return u + v > 2 ? c('d2') : c('d3');
      if (d < 0.22) return d < 0.08 ? c('w3') : c('w1');
      return c('d3');
    });
  }, c('d0')));

  out.push(prop('seat-pouf', 1, 1, 16, k, (iso) => {
    for (let z = 0; z < 8; z += 0.5) iso.top(0, 0, 1, 1, z, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.3 ? (u > v ? c('v1') : c('v2')) : 0));
    iso.top(0, 0, 1, 1, 8, (u, v) => {
      const d = Math.hypot(u - 0.5, v - 0.5);
      if (d > 0.3) return 0;
      return d < 0.12 && u < 0.5 ? c('c2') : c('c0');
    });
  }, c('v0')));

  const beanbag = (name: string, cols: [number, number, number], out_: number) =>
    prop(name, 1, 1, 26, k, (iso, pc) => {
      const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5);
      pc.shade(0, 0, pc.w, pc.h, (x, y) => {
        const px = x + 0.5, py = y + 0.5;
        const a = (px - cx) / 22, b = (py - (cy - 8)) / 12.5;
        const a2 = (px - (cx - 5)) / 14, b2 = (py - (cy - 16)) / 9;
        const inMain = a * a + b * b <= 1, inBack = a2 * a2 + b2 * b2 <= 1;
        if (!inMain && !inBack) return 0;
        const [nx, ny] = inBack && !(inMain && b > -0.3) ? [a2, b2] : [a, b];
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const I = -0.5 * nx - 0.65 * ny + 0.57 * nz;
        // seat dent
        const ds = ((px - (cx + 4)) / 10) ** 2 + ((py - (cy - 10)) / 4.5) ** 2;
        if (ds < 1 && inMain) return ds < 0.55 ? cols[2] : cols[1];
        // stitched seam across the bag
        if (inMain && Math.abs(a + b * 0.35 - 0.05) < 0.035 && b < 0.6) return cols[2];
        // soft specular highlight
        const hs = ((px - (cx - 12)) / 4.5) ** 2 + ((py - (cy - 15)) / 2.2) ** 2;
        if (hs < 1) return c('n5');
        if (I > 0.6) return cols[0];
        if (I > 0.08) return cols[1];
        return cols[2];
      });
    }, out_);
  out.push(beanbag('beanbag-purple', [c('v3'), c('v2'), c('v1')], c('v0')));
  out.push(beanbag('beanbag-teal', [c('w3'), c('w2'), c('w1')], c('w0')));
  out.push(beanbag('beanbag-pink', [c('c2'), c('c0'), c('v2')], c('v1')));

  const BOOK_COLS = [c('v2'), c('c1'), c('w1'), c('o4'), c('l2'), c('g0'), c('d3'), c('v3'), c('w2'), c('o5'), c('c0')];
  const bookshelf = (name: string, seed: number) => prop(name, 1, 2, 76, k, (iso) => {
    iso.box(0.06, 0.04, 0.58, 1.96, 0, 74, c('d2'), c('d1'), c('d1'), c('d3'));
    const r = rng(seed);
    const boards = [2, 20, 38, 56, 72];
    const rowsBooks: [number, number, number, number, boolean][][] = [];
    for (let row = 0; row < 4; row++) {
      const list: [number, number, number, number, boolean][] = [];
      let v = 0.12;
      while (v < 1.86) {
        const w = 0.05 + r() * 0.06;
        if (r() < 0.08) { v += w; continue; }
        list.push([v, Math.min(1.86, v + w), 10 + r() * 6, Math.floor(r() * BOOK_COLS.length), r() < 0.3]);
        v += w + 0.008;
      }
      rowsBooks.push(list);
    }
    iso.faceU(0.58, 0.06, 1.94, 0, 74, (v, z) => {
      if (v < 0.1 || v > 1.9) return c('d2');
      for (let i = 0; i < boards.length; i++) if (z >= boards[i] - 2 && z < boards[i]) return z > boards[i] - 0.8 ? c('d3') : c('d2');
      if (z < 0.5) return c('d1');
      const row = boards.findIndex((b, i) => z >= b && z < (boards[i + 1] ?? 99) - 2);
      if (row < 0 || row > 3) return c('d0');
      const book = rowsBooks[row].find((bk) => v >= bk[0] && v < bk[1]);
      const zz = z - boards[row];
      if (book && zz < book[2]) {
        const col = BOOK_COLS[book[3]];
        if ((book[1] - v) * 32 < 1.1) return c('d0');
        if (book[4] && Math.abs(zz - book[2] * 0.6) < 0.8) return c('l0');
        if (zz > book[2] - 1) return c('n5');
        return col;
      }
      return zz > 12 ? c('d0') : c('d1');
    });
  }, c('d0'));
  // lounge: a five-armed starfish on the rug and a small round wooden table with a mug and a book
  out.push(prop('starfish', 1, 1, 10, k, (iso, pc) => {
    const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5) - 1;
    pc.shade(cx - 9, cy - 6, cx + 9, cy + 6, (x, y) => {
      const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) * 2;
      const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + Math.PI / 2;
      const arm = 3.2 + 5 * Math.pow(Math.abs(Math.cos((a * 5) / 2)), 3);
      if (r > arm) return 0;
      return r < 2 ? c('l0') : dx < -1 || dy < -2 ? c('l1') : c('l2');
    });
    pc.set(Math.round(cx), Math.round(cy), c('n6'));
  }, c('d1')));
  out.push(prop('lounge-table', 1, 1, 26, k, (iso, pc) => {
    iso.box(0.44, 0.44, 0.56, 0.56, 0, 9, c('d2'), c('d1'), c('d0'));
    const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5, 10);
    pc.ellipse(cx, cy + 1.5, 13, 6, c('d1'));
    pc.ellipse(cx, cy, 13, 6, (x, y) => (x < cx - 4 && y < cy ? c('d3') : c('d2')));
    pc.rect(Math.round(cx + 2), Math.round(cy - 6), 4, 5, c('n6'));
    pc.rect(Math.round(cx + 2), Math.round(cy - 4), 4, 1, c('c1'));
    pc.rect(Math.round(cx - 9), Math.round(cy - 2), 7, 2, c('v2'));
    pc.rect(Math.round(cx - 9), Math.round(cy - 2), 7, 1, c('v3'));
  }, c('d0')));

  out.push(bookshelf('bookshelf-01', 21));
  out.push(bookshelf('bookshelf-02', 57));

  out.push(prop('reading-armchair', 1, 1, 34, k, (iso, pc) => {
    // little wooden feet
    for (const [u, v] of [[0.25, 0.85], [0.85, 0.85], [0.85, 0.25]] as const) iso.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0, 3, c('d2'), c('d1'), c('d0'));
    const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5);
    const blobs: [number, number, number, number][] = [
      [cx - 3, cy - 19, 15, 11], // wide rounded backrest (behind the sitter)
      [cx + 13, cy - 12, 5, 7],  // far armrest
      [cx + 2, cy - 8, 15, 6.5], // seat cushion
      [cx - 12, cy - 7, 5.5, 7], // near armrest
    ];
    for (const [bx, by, rx, ry] of blobs) {
      pc.shade(bx - rx - 1, by - ry - 1, bx + rx + 1, by + ry + 1, (x, y) => {
        const a = (x + 0.5 - bx) / rx, b = (y + 0.5 - by) / ry;
        if (a * a + b * b > 1) return 0;
        const nz = Math.sqrt(Math.max(0, 1 - a * a - b * b));
        const I = -0.5 * a - 0.65 * b + 0.57 * nz;
        if (I > 0.82 && b < -0.3) return c('c2');
        return I > 0.55 ? c('v3') : I > 0.1 ? c('v2') : c('v1');
      });
      // soft dark rim where this blob overlaps the previous ones (reads as separate cushions)
      pc.shade(bx - rx - 1, by - ry - 1, bx + rx + 1, by + ry + 1, (x, y) => {
        const a = (x + 0.5 - bx) / rx, b = (y + 0.5 - by) / ry, d = a * a + b * b;
        return d <= 1 && d > 0.8 && b > 0 ? c('v1') : 0;
      });
    }
    // a little cushion
    pc.ellipse(cx - 1, cy - 14, 4, 3, (x, y) => (x < cx - 2 && y < cy - 14 ? c('l0') : c('l1')));
  }, c('v0')));

  out.push(prop('coffee-bar', 1, 3, 24, k, (iso) => {
    iso.box(0.12, 0.05, 0.88, 2.95, 0, 20, c('n4'), c('d1'), c('d2'));
    iso.faceU(0.88, 0.05, 2.95, 0, 20, (v, z) => {
      if (z < 2) return c('d0');
      if (z > 17) return z > 19 ? c('n5') : c('d3');
      const pv = (v * 3) % 1;
      if (pv < 0.03) return c('d0');
      if (pv < 0.07 || z > 15.5 || z < 3.5) return c('d1');
      return pv < 0.5 && z > 12 ? c('d3') : c('d2');
    });
    iso.faceV(2.95, 0.12, 0.88, 0, 20, (u, z) => (z < 2 ? c('d0') : z > 17 ? c('d2') : c('d1')));
    iso.top(0.12, 0.05, 0.88, 2.95, 20, (u, v, x, y) => {
      if ((0.88 - u) * 16 < 1.1 || (2.95 - v) * 16 < 1.1) return c('n5');
      const vein = Math.abs(Math.sin(u * 9 + v * 3.1) * 0.3 + (v % 0.7) - 0.35) < 0.02;
      return vein ? c('n5') : c('n4');
    });
    // cups on the counter
    for (const [v, col] of [[0.5, c('c1')], [1.25, c('w2')], [2.1, c('l1')], [2.55, c('n5')]] as const) {
      iso.box(0.42, v, 0.56, v + 0.14, 20, 25, c('d1'), c('n6'), c('n4'), c('n6'));
      iso.top(0.44, v + 0.02, 0.54, v + 0.12, 25, c('d0'));
      iso.faceU(0.56, v + 0.02, v + 0.12, 21.5, 22.5, col);
    }
  }, c('d0')));

  out.push(prop('coffee-shelf', 1, 3, 68, k, (iso) => {
    iso.box(0.06, 0.04, 0.5, 2.96, 0, 66, c('d2'), c('d1'), c('d1'), c('d3'));
    const boards = [2, 22, 42, 62];
    const r = rng(99);
    const items: [number, number, number, number, number][] = []; // row, v0, v1, h, col
    const ITEM_COLS = [c('n5'), c('c0'), c('w2'), c('l1'), c('n4'), c('g1'), c('v3')];
    for (let row = 0; row < 3; row++) {
      let v = 0.15;
      while (v < 2.8) {
        const w = 0.12 + r() * 0.12;
        items.push([row, v, Math.min(2.85, v + w), 6 + r() * 9, Math.floor(r() * ITEM_COLS.length)]);
        v += w + 0.06 + r() * 0.1;
      }
    }
    iso.faceU(0.5, 0.06, 2.94, 0, 66, (v, z) => {
      if (v < 0.1 || v > 2.9) return c('d2');
      for (const b of boards) if (z >= b - 2 && z < b) return z > b - 0.8 ? c('d3') : c('d2');
      const row = z < 22 ? 0 : z < 42 ? 1 : z < 62 ? 2 : 3;
      if (row > 2) return c('d0');
      const zz = z - boards[row];
      const it = items.find((i) => i[0] === row && v >= i[1] && v < i[2]);
      if (it && zz < it[3]) {
        const col = ITEM_COLS[it[4]];
        if (zz > it[3] - 2 && col !== c('g1')) return c('d1');
        return col;
      }
      return c('d0');
    });
  }, c('d0')));

  out.push(prop('coffee-machine', 1, 1, 34, k, (iso) => {
    iso.box(0.22, 0.2, 0.78, 0.8, 0, 22, c('n4'), c('n3'), c('n2'), c('n5'));
    iso.box(0.22, 0.2, 0.5, 0.8, 22, 28, c('n3'), c('n2'), c('n1'), c('n4'));
    iso.faceU(0.78, 0.2, 0.8, 0, 22, (v, z) => {
      if (z > 15 && z < 19 && v > 0.28 && v < 0.55) return c('w2');
      if (z > 8 && z < 11 && v > 0.45 && v < 0.56) return c('n1');
      if (z > 1 && z < 6 && v > 0.42 && v < 0.6) return z > 5 ? c('d1') : c('n5');
      if (z < 1.5 && v > 0.35 && v < 0.7) return c('n1');
      if (Math.abs(z - 17) < 1 && Math.abs(v - 0.68) < 0.04) return c('l1');
      return c('n2');
    });
  }, c('n0')));

  out.push(prop('stool', 1, 1, 14, k, (iso) => {
    iso.box(0.46, 0.46, 0.54, 0.54, 0, 9, c('n2'), c('n2'), c('n1'));
    iso.top(0.2, 0.2, 0.8, 0.8, 3, (u, v) => (Math.abs(Math.hypot(u - 0.5, v - 0.5) - 0.18) < 0.03 ? c('n2') : 0));
    for (let z = 8.5; z < 10.5; z += 0.5) iso.top(0, 0, 1, 1, z, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.24 ? c('d1') : 0));
    iso.top(0, 0, 1, 1, 10.5, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.24 ? (u + v < 0.85 ? c('d3') : c('d2')) : 0));
  }, c('d0')));

  for (const pending of [false, true]) {
    out.push(prop(pending ? 'approval-box-pending' : 'approval-box-empty', 1, 1, 50, k, (iso) => {
      iso.box(0.44, 0.44, 0.56, 0.56, 0, 22, c('d2'), c('d2'), c('d1'));
      iso.top(0.3, 0.3, 0.7, 0.7, 0.5, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.16 ? c('n2') : 0));
      iso.box(0.22, 0.28, 0.78, 0.72, 22, 34, c('o6'), c('o5'), c('o4'));
      for (let zz = 34; zz < 39; zz += 0.5) {
        const half = 0.22 * Math.sqrt(Math.max(0, 1 - ((zz - 34) / 5) ** 2));
        if (half < 0.02) break;
        iso.box(0.22, 0.5 - half, 0.78, 0.5 + half, zz, zz + 0.5, c('o6'), c('o5'), c('o4'));
      }
      iso.faceV(0.72, 0.34, 0.66, 29, 30.4, c('n0'));
      iso.faceV(0.72, 0.42, 0.58, 24.5, 27, c('o6'));
      // flag on the right side
      iso.faceU(0.8, 0.56, 0.61, 26, pending ? 44 : 32, c('n3'));
      if (pending) {
        iso.faceU(0.8, 0.61, 0.9, 38, 44, c('c1'));
        iso.faceV(0.73, 0.38, 0.62, 30.5, 36, (u, z) => (Math.abs(u - 0.5) < 0.03 && Math.abs(z - 33) < 1 ? c('c1') : c('n5')));
      } else iso.faceU(0.8, 0.61, 0.78, 26, 29, c('c1'));
    }, c('n0')));
  }

  out.push(prop('aquarium', 1, 1, 42, k, (iso) => {
    iso.box(0.12, 0.12, 0.88, 0.88, 0, 10, c('d2'), c('d2'), c('d1'), c('d3'));
    const water = (a: number, z: number, x: number, y: number) => {
      if (z > 34) return c('n3');
      if (z < 14) return hash(x, y) < 0.3 ? c('d2') : c('d3');
      if (z > 31) return c('w2');
      if (Math.abs(a - 0.4) < 0.07 && Math.abs(z - 22) < 1.2) return c('l1');
      if (Math.abs(a - 0.65) < 0.05 && Math.abs(z - 27) < 1) return c('c1');
      if (Math.abs(a - 0.25) < 0.025 && z < 26) return c('g1');
      return dither(x, y, (z - 14) / 30) ? c('w1') : c('w0');
    };
    iso.faceV(0.86, 0.14, 0.86, 10, 36, (u, z, x, y) => ((0.86 - u) * 32 < 1.2 || (u - 0.14) * 32 < 1.2 ? c('n2') : water(u, z, x, y)));
    iso.faceU(0.86, 0.14, 0.86, 10, 36, (v, z, x, y) => ((0.86 - v) * 32 < 1.2 ? c('n2') : water(v, z, x, y)));
    iso.top(0.14, 0.14, 0.86, 0.86, 36, (u, v) => ((0.86 - u) * 16 < 1.1 || (0.86 - v) * 16 < 1.1 || u < 0.17 || v < 0.17 ? c('n3') : c('w3')));
  }, c('n0')));

  out.push(prop('shell', 1, 1, 20, k, (iso, pc) => {
    const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5) - 2;
    pc.shade(0, 0, pc.w, pc.h, (x, y) => {
      const dx = x + 0.5 - cx, dy = cy - (y + 0.5);
      const r = Math.hypot(dx, dy * 1.2);
      if (dy < -1 || r > 15) return 0;
      const ang = Math.atan2(dy, dx);
      const rib = Math.abs(Math.sin(ang * 7)) < 0.25;
      if (r < 3) return c('c1');
      return rib ? c('c0') : dx < 0 ? c('n5') : c('c2');
    });
  }, c('v1')));

  return out;
}

// ---------- plants ----------

function coral(pc: PixelCanvas, x: number, y: number, seed: number, cols: [number, number, number], scale = 1): void {
  const r = rng(seed);
  const branch = (bx: number, by: number, ang: number, len: number, th: number, depth: number) => {
    const steps = Math.ceil(len);
    let cx = bx, cy = by;
    for (let i = 0; i < steps; i++) {
      cx += Math.cos(ang); cy += Math.sin(ang);
      ang += (r() - 0.5) * 0.25;
      pc.ellipse(cx, cy, th, th, cols[0]);
    }
    if (depth > 0) {
      const n = 2 + (r() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) branch(cx, cy, ang + (r() - 0.5) * 1.3, len * (0.6 + r() * 0.2), Math.max(1, th * 0.8), depth - 1);
    } else pc.ellipse(cx, cy, th + 0.6, th + 0.6, cols[1]);
  };
  for (let i = 0; i < 3; i++) branch(x + (i - 1) * 3 * scale, y, -Math.PI / 2 + (i - 1) * 0.5, 9 * scale, 1.6 * scale, 2);
}

/** Brain coral mound: shaded dome with meandering grooves. */
function mound(pc: PixelCanvas, x: number, y: number, rx: number, ry: number, cols: [number, number, number], seed: number): void {
  pc.shade(x - rx - 1, y - ry * 2 - 1, x + rx + 1, y + 1, (px, py) => {
    const a = (px + 0.5 - x) / rx, b = (py + 0.5 - y) / (ry * 2);
    if (b > 0 || a * a + b * b > 1) return 0;
    const groove = Math.abs(Math.sin(a * 7 + Math.sin(b * 9 + seed) * 1.4)) < 0.22;
    const lit = a < -0.25 || b < -0.75;
    return groove ? cols[2] : lit ? cols[1] : cols[0];
  });
}

/** Cluster of tube corals with lighter rims. */
function tubes(pc: PixelCanvas, x: number, y: number, n: number, seed: number, cols: [number, number, number]): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const bx = Math.round(x + (i - (n - 1) / 2) * 4 + (r() - 0.5) * 2), h = 8 + Math.floor(r() * 14), w = 2 + (r() < 0.5 ? 1 : 0);
    pc.rect(bx, y - h, w, h, cols[0]);
    pc.rect(bx, y - h, 1, h, cols[1]);
    pc.rect(bx + w - 1, y - h + 2, 1, h - 2, cols[2]);
    pc.hline(bx - 1, bx + w, y - h, cols[1]);
    pc.set(bx + Math.floor(w / 2), y - h + 1, cols[2]);
  }
}

/** Lights the left edges and shades the right edges of a silhouette (light from the top-left). */
function rimLight(pc: PixelCanvas, main: number, hi: number, lo: number): void {
  const src = pc.px.slice();
  for (let y = 0; y < pc.h; y++) {
    for (let x = 0; x < pc.w; x++) {
      const v = src[y * pc.w + x];
      if (v !== main) continue;
      const left = x > 0 ? src[y * pc.w + x - 1] >>> 24 : 0;
      const up = y > 0 ? src[(y - 1) * pc.w + x] >>> 24 : 0;
      const right = x < pc.w - 1 ? src[y * pc.w + x + 1] >>> 24 : 0;
      if (!left || !up) pc.px[y * pc.w + x] = hi;
      else if (!right) pc.px[y * pc.w + x] = lo;
    }
  }
}

function seaweed(pc: PixelCanvas, x: number, y: number, seed: number, frame: number, cols: [number, number, number], strands = 4, height = 46, pods = false): void {
  const r = rng(seed);
  for (let s = 0; s < strands; s++) {
    const bx = x + (s - (strands - 1) / 2) * 4 + (r() - 0.5) * 2;
    const h = height * (0.6 + r() * 0.4), ph = r() * 6, amp = 2 + r() * 2.5;
    let px = bx;
    for (let t = 0; t <= h; t++) {
      const k = t / h;
      const sx = bx + Math.sin(t * 0.18 + ph + (frame * Math.PI) / 2) * amp * k;
      const w = 2.2 * (1 - k * 0.7);
      pc.ellipse(sx, y - t, w, 0.8, cols[0]);
      if (pods && t > 8 && Math.floor(t) % 9 === 0) pc.ellipse(sx + (s % 2 ? 2.5 : -2.5), y - t, 1.4, 1.4, rgba(P.l1));
      px = sx;
    }
    void px;
  }
  rimLight(pc, cols[0], cols[1], cols[2]);
}

function plants(): FrameSpec[] {
  const out: FrameSpec[] = [];
  const corals: [string, [number, number, number], number][] = [
    ['plant-coral-01', [c('c0'), c('c2'), c('v2')], 3],
    ['plant-coral-02', [c('v3'), c('c0'), c('v2')], 8],
    ['plant-coral-03', [c('w2'), c('w3'), c('w1')], 13],
  ];
  for (const [name, cols, seed] of corals) {
    out.push(prop(name, 1, 1, 50, 1, (iso, pc) => {
      const x = iso.sx(0.5, 0.5), y = iso.sy(0.5, 0.5);
      coral(pc, x, y - 5, seed, cols);
      rimLight(pc, cols[0], cols[1], cols[2]);
      pc.ellipse(x, y - 3, 9, 4.5, (px) => (px < x - 2 ? c('n3') : c('n2')));
    }, c('v0')));
  }
  out.push(prop('plant-coral-04', 1, 1, 50, 1, (iso, pc) => {
    // sea fan: lattice inside a half ellipse
    const x = iso.sx(0.5, 0.5), y = iso.sy(0.5, 0.5) - 5;
    pc.shade(0, 0, pc.w, pc.h, (px, py) => {
      const dx = (px + 0.5 - x) / 16, dy = (y - (py + 0.5)) / 32;
      if (dy < 0 || dx * dx + dy * dy > 1) return 0;
      const lattice = Math.abs(Math.sin((px + py) * 0.9)) < 0.3 || Math.abs(Math.sin((px - py) * 0.9)) < 0.3;
      const rimv = dx * dx + dy * dy > 0.82;
      return rimv ? c('l1') : lattice ? (dx < 0 ? c('l1') : c('l2')) : 0;
    });
    pc.vline(Math.round(x), y - 14, y, c('l2'));
    pc.ellipse(x, y + 2, 8, 4, (px) => (px < x - 2 ? c('n3') : c('n2')));
  }, c('d0')));

  const weeds: [string, [number, number, number], number, boolean][] = [
    ['plant-seaweed-01', [c('g1'), c('w3'), c('g0')], 4, false],
    ['plant-seaweed-02', [c('w2'), c('w3'), c('w1')], 5, true],
    ['plant-seaweed-03', [c('g1'), c('l0'), c('g0')], 3, true],
  ];
  for (const [name, cols, strands, pods] of weeds) {
    for (let f = 0; f < 4; f++) {
      out.push(prop(`${name}/${f}`, 1, 1, 62, 1, (iso, pc) => {
        const x = iso.sx(0.5, 0.5), y = iso.sy(0.5, 0.5);
        seaweed(pc, x, y - 4, name.length * 13 + strands, f, cols, strands, 50, pods);
        pc.ellipse(x, y - 3, 8, 4, (px) => (px < x - 2 ? c('n3') : c('n2')));
      }, c('o1')));
    }
  }

  const pot = (name: string, ceramic: boolean) => prop(name, 1, 1, 46, 1, (iso, pc) => {
    if (ceramic) iso.box(0.3, 0.3, 0.7, 0.7, 0, 12, c('n4'), c('n4'), c('n3'), c('n5'));
    else iso.box(0.3, 0.3, 0.7, 0.7, 0, 12, c('d2'), c('d2'), c('d1'), c('d3'));
    if (ceramic) iso.faceV(0.7, 0.3, 0.7, 6, 8, c('w2'));
    iso.top(0.33, 0.33, 0.67, 0.67, 12, c('d0'));
    const cx = iso.sx(0.5, 0.5), cy = iso.sy(0.5, 0.5, 12);
    const r = rng(ceramic ? 5 : 9);
    if (ceramic) {
      for (let i = 0; i < 6; i++) {
        const bx = cx + (i - 2.5) * 2.2, h = 14 + r() * 12;
        for (let t = 0; t < h; t++) pc.ellipse(bx + Math.sin(t * 0.08 + i) * 2, cy - t, 1.4 * (1 - t / h) + 0.5, 0.6, c('g1'));
      }
    } else {
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (r() - 0.5) * 2.6, L = 8 + r() * 9;
        const ex = cx + Math.cos(a) * L, ey = cy - 4 + Math.sin(a) * L * 0.8;
        pc.line(cx, cy, ex, ey, c('g0'));
        pc.ellipse(ex, ey, 4, 2.4, c('g1'));
      }
    }
    rimLight(pc, c('g1'), c('w3'), c('g0'));
  }, c('o1'));
  out.push(pot('pot-plant-01', false));
  out.push(pot('pot-plant-02', true));

  // Big outside coral clusters (3x3 footprint) framing the diorama: lush purple / pink / teal reefs.
  const clusters: [string, number][] = [['coral-cluster-01', 101], ['coral-cluster-02', 202], ['coral-cluster-03', 303]];
  for (const [name, seed] of clusters) {
    out.push(prop(name, 3, 3, 160, 1, (iso, pc) => {
      const r = rng(seed);
      const x = iso.sx(1.5, 1.5), y = iso.sy(1.5, 1.5);
      // rocks
      // solid, shaded reef rocks (opaque, deep Whalemate blues with a lit top-left), seated on the seabed
      const rocks = new PixelCanvas(pc.w, pc.h);
      for (let i = 0; i < 6; i++) {
        const rx0 = x + (r() - 0.5) * 80, ry0 = y - 4 - r() * 12, rrx = 14 + r() * 12, rry = 8 + r() * 6;
        rocks.shade(rx0 - rrx - 1, ry0 - rry - 1, rx0 + rrx + 1, ry0 + rry * 0.6, (px, py) => {
          const a = (px + 0.5 - rx0) / rrx, b = (py + 0.5 - ry0) / rry;
          if (a * a + b * b > 1 || b > 0.55) return 0;
          const I = -a * 0.5 - b * 0.7 + Math.sqrt(Math.max(0, 1 - a * a - b * b)) * 0.5;
          return I > 0.62 ? c('o4') : I > 0.25 ? c('o3') : I > -0.05 ? c('o2') : c('o1');
        });
      }
      rocks.outline(c('o0'));
      const sets: [number, number, number][] = [[c('c0'), c('c2'), c('v2')], [c('v3'), c('c0'), c('v2')], [c('w2'), c('w3'), c('w1')]];
      const weed = new PixelCanvas(pc.w, pc.h);
      seaweed(weed, x - 30 + r() * 10, y - 8, seed, 0, [c('g1'), c('w3'), c('g0')], 5, 100 + r() * 40, seed % 2 === 0);
      seaweed(weed, x + 26 + r() * 10, y - 6, seed + 1, 1, [c('w2'), c('w3'), c('w1')], 4, 80 + r() * 30, true);
      seaweed(weed, x - 2, y - 14, seed + 2, 2, [c('v3'), c('c2'), c('v2')], 3, 60 + r() * 30, false);
      pc.blit(weed, 0, 0);
      // tube corals and brain-coral mounds at the back of the cluster
      const tl = new PixelCanvas(pc.w, pc.h);
      tubes(tl, x - 10 + r() * 20, y - 12, 5 + Math.floor(r() * 3), seed + 5, seed % 2 ? [c('v2'), c('v3'), c('v1')] : [c('c0'), c('c2'), c('v2')]);
      tubes(tl, x + 34, y - 6, 3, seed + 6, [c('w1'), c('w3'), c('w0')]);
      pc.blit(tl, 0, 0);
      for (let i = 0; i < 10; i++) {
        const set = sets[i % sets.length];
        const layer = new PixelCanvas(pc.w, pc.h);
        coral(layer, x + (r() - 0.5) * 90, y - 6 - r() * 14, seed + i * 7, set, 1.6 + r() * 0.8);
        rimLight(layer, set[0], set[1], set[2]);
        pc.blit(layer, 0, 0);
      }
      pc.blit(rocks, 0, 0);
      mound(pc, x - 30 + r() * 12, y - 2, 12 + r() * 4, 6 + r() * 2, [c('c0'), c('c2'), c('v2')], seed);
      mound(pc, x + 20 + r() * 10, y + 2, 10 + r() * 3, 5, [c('v2'), c('v3'), c('v1')], seed + 1);
      mound(pc, x - 4, y + 6, 8, 4, [c('w2'), c('w3'), c('w1')], seed + 2);
      // glowing anemone tips (warm points against the blues)
      for (let i = 0; i < 12; i++) {
        const ax = Math.round(x + (r() - 0.5) * 90), ay = Math.round(y - 4 - r() * 8);
        pc.set(ax, ay, c('l0')); pc.set(ax, ay + 1, c('l1'));
      }
    }, c('o0')));
  }
  return out;
}

// ---------- structure, lamps, signs ----------

/** Round porthole in the front wall below the walkway: clean water bands, fish swimming across, bubbles. */
function portholeFrames(): FrameSpec[] {
  const out: FrameSpec[] = [];
  const R = 15, W = R * 2 + 4;
  for (let f = 0; f < 8; f++) {
    const pc = new PixelCanvas(W, W);
    const cx = W / 2, cy = W / 2;
    pc.shade(0, 0, W, W, (x, y) => {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d > R + 1.5) return 0;
      if (d > R) return c('n0');
      if (d > R - 3) {
        const ang = Math.atan2(dy, dx);
        if (d > R - 2.2 && d < R - 0.8 && Math.abs(((ang * 4) / Math.PI) % 1) < 0.1) return c('l1'); // bolts
        return dx + dy < -4 ? c('n3') : c('n2');
      }
      if (d > R - 3.8) return c('n0');
      const t = (dy + R) / (2 * R);
      return t < 0.35 ? c('w3') : t < 0.7 ? c('w2') : c('w1');
    });
    // fish crossing in both directions + a rising bubble
    const fishes: [number, number, number, number][] = [[-14 + f * 4, -3, 1, c('l1')], [14 - f * 3.5, 4, -1, c('c0')], [-10 + ((f * 5) % 26), 9, 1, c('l0')]];
    for (const [fx, fy, dir, col] of fishes) {
      const x = Math.round(cx + fx), y = Math.round(cy + fy);
      if (Math.hypot(x - cx, y - cy) > R - 6) continue;
      pc.hline(x - 2, x + 1, y, col); pc.set(x - 1, y - 1, col); pc.set(x - 1, y + 1, col);
      pc.set(x - 3 * dir, y - 1, col); pc.set(x - 3 * dir, y + 1, col);
      pc.set(x + (dir > 0 ? 1 : -2), y, c('n0'));
    }
    const by = Math.round(cy + 8 - f * 2);
    if (Math.hypot(4, by - cy) < R - 5) { pc.set(Math.round(cx + 4), by, c('n6')); pc.set(Math.round(cx + 5), by - 3, c('w3')); }
    out.push({ name: `porthole-fish/${f}`, pc, pivot: [Math.round(cx), Math.round(cy)] });
  }
  return out;
}

function structure(): FrameSpec[] {
  const out: FrameSpec[] = [...portholeFrames()];
  out.push(prop('railing-l', 1, 1, 26, 1, (iso) => {
    iso.box(0, 0.9, 0.1, 1.0, 0, 20, c('o5'), c('o4'), c('o3'), c('o6'));
    iso.box(0, 0.93, 1, 0.99, 8, 9.5, c('o5'), c('o4'), c('o3'));
    iso.box(0, 0.91, 1, 1.0, 17, 20, c('o6'), c('o5'), c('o4'), c('o7'));
  }, c('o1')));
  out.push(prop('railing-r', 1, 1, 26, 1, (iso) => {
    iso.box(0.9, 0, 1.0, 0.1, 0, 20, c('o5'), c('o4'), c('o3'), c('o6'));
    iso.box(0.93, 0, 0.99, 1, 8, 9.5, c('o5'), c('o4'), c('o3'));
    iso.box(0.91, 0, 1.0, 1, 17, 20, c('o6'), c('o5'), c('o4'), c('o7'));
  }, c('o1')));
  out.push(prop('railing-post', 1, 1, 26, 1, (iso) => {
    iso.box(0.88, 0.88, 1.02, 1.02, 0, 22, c('o6'), c('o5'), c('o4'), c('o7'));
  }, c('o1')));

  // Hanging lamp: pivot at the bulb.
  for (let f = 0; f < 2; f++) {
    const pc = new PixelCanvas(20, 58);
    // short cord (the ceiling is not drawn, a long cord reads as a floor-lamp pole)
    pc.vline(10, 22, 44, rgba(P.n1));
    pc.set(10, 21, rgba(P.n2));
    pc.poly([5, 46, 15, 46, 18, 53, 2, 53], (x) => (x < 9 ? rgba(P.d3) : x < 13 ? rgba(P.d2) : rgba(P.d1)));
    pc.rect(6, 44, 8, 2, rgba(P.d2));
    pc.hline(2, 17, 53, rgba(P.l2));
    pc.rect(8, 54, 4, 2, f === 0 ? rgba(P.l0) : rgba(P.l1));
    pc.set(9, 54, rgba(P.n6));
    pc.outline(rgba(P.d0));
    out.push({ name: `lamp-hanging/${f}`, pc, pivot: [10, 55] });
  }

  // Hanging SANDBOX sign (flat, faces the viewer). Pivot at the top center.
  for (const on of [false, true]) {
    const text = 'SANDBOX';
    const tw = measure(text);
    const w = tw + 14, h = 30;
    const pc = new PixelCanvas(w, h);
    pc.vline(6, 0, 10, rgba(P.n2));
    pc.vline(w - 7, 0, 10, rgba(P.n2));
    pc.rect(1, 10, w - 2, 17, on ? rgba(P.w0) : rgba(P.n1));
    pc.rect(2, 11, w - 4, 15, on ? rgba(P.w1) : rgba(P.n2));
    pc.rect(3, 12, w - 6, 13, on ? rgba(P.w0) : rgba(P.n1));
    drawText(pc, Math.floor((w - tw) / 2), 16, text, on ? rgba(P.w3) : rgba(P.n3), on ? rgba(P.w1) : 0);
    pc.outline(rgba(P.n0));
    out.push({ name: `sign-sandbox-${on ? 'on' : 'off'}`, pc, pivot: [Math.floor(w / 2), 0] });
  }
  return out;
}

/** All props at the office scale. */
export function buildPropFrames(): FrameSpec[] {
  return [...deskFrames(1), ...furniture(), ...plants(), ...structure()];
}
