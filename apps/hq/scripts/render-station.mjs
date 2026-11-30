// Offline renderer for the station composition (dev tool, our own code only).
// Bundles src/office/station/render.ts with the esbuild that ships with Vite, renders the full scene
// as pure pixel buffers (no browser) and writes PNGs.
//   node apps/hq/scripts/render-station.mjs [out.png] [--scale=2] [--debug] [--layers=dir]
import { build } from 'esbuild';
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) ?? join(here, '../../../docs/art/station-v1.png'));
const scale = Number((args.find((a) => a.startsWith('--scale=')) ?? '--scale=2').split('=')[1]);
const debug = args.includes('--debug');
const layersDir = (args.find((a) => a.startsWith('--layers=')) ?? '').split('=')[1];

const tmp = join(tmpdir(), `station-render-${process.pid}.mjs`);
await build({
  entryPoints: [join(here, '../src/office/station/render.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error',
});
const mod = await import(pathToFileURL(tmp).href);
rmSync(tmp, { force: true });

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba, k = 1) {
  const W = w * k, Hh = h * k;
  const raw = Buffer.alloc((W * 4 + 1) * Hh);
  for (let y = 0; y < Hh; y++) {
    raw[y * (W * 4 + 1)] = 0;
    const sy = Math.floor(y / k);
    for (let x = 0; x < W; x++) {
      const si = (sy * w + Math.floor(x / k)) * 4, di = y * (W * 4 + 1) + 1 + x * 4;
      raw[di] = rgba[si]; raw[di + 1] = rgba[si + 1]; raw[di + 2] = rgba[si + 2]; raw[di + 3] = rgba[si + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const t0 = Date.now();
const live = args.includes('--live-check');
const r = live ? mod.liveCheckRGBA() : mod.renderStationRGBA({ debug });
if (live) console.log('unreachable spots:', r.unreachable.join(', ') || 'none');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(r.w, r.h, r.rgba, scale));
if (layersDir) {
  mkdirSync(layersDir, { recursive: true });
  for (const [name, l] of Object.entries(mod.renderLayersRGBA())) writeFileSync(join(layersDir, `${name}.png`), png(l.w, l.h, l.rgba, 1));
}
console.log(`station ${r.w}x${r.h} → ${out} (x${scale}) in ${Date.now() - t0} ms`);
