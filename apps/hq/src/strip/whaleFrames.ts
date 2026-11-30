// Side-view whale frames for the DOM strip: the mascot generator (office/assets/whale.ts) rasterised once per animation
// into data URLs. WS matches the furniture's pixel density (one sprite pixel = `scale` screen px, shared with the furniture).
import { drawWhaleFrame, WHALE_ANIMS, whalePivot, type WhaleAnim, type WhaleDir, type Pose } from '../office/assets/whale';

export const WS = 40; // whale canvas size in sprite px
export const PIVOT_Y = whalePivot(WS)[1];
const BASE: Pose = { dy: 0, sx: 1, sy: 1, tilt: 0, tail: 0, fin: 0, eyes: 'open', mouth: 'smile' };
const cache = new Map<string, string[]>();

export function whaleFrames(anim: WhaleAnim, dir: WhaleDir = 'se'): { urls: string[]; fps: number } {
  const def = WHALE_ANIMS[anim];
  const d: WhaleDir = def.dirs.includes(dir) ? dir : def.dirs[0];
  const key = `${anim}_${d}`;
  let urls = cache.get(key);
  if (!urls) {
    urls = def.poses.map((delta) => drawWhaleFrame(WS, d, { ...BASE, ...delta }).pc.toCanvas().toDataURL());
    cache.set(key, urls);
  }
  return { urls, fps: def.fps };
}
