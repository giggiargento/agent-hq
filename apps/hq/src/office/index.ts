// Public entry of the Underwater Office. The React app mounts it into a div and drives it through
// the OfficeHandle (see contract.ts). The office only renders what it is told.

import Phaser from 'phaser';
import type { MountOffice, OfficeAgent, OfficeHandle, OfficeOptions } from './contract';
import type { OfficeLayout } from './world/layout';
import { OfficeScene, type OfficeBridge } from './scenes/OfficeScene';
import { SpriteLabScene } from './scenes/SpriteLabScene';
import { LiveStationScene } from './station/LiveStationScene';

/** Legacy rectangular office, kept as a quick fallback: `?office=legacy` or localStorage office=legacy. */
function wantsLegacy(): boolean {
  try {
    if (new URLSearchParams(location.search).get('office') === 'legacy') return true;
    return localStorage.getItem('office') === 'legacy';
  } catch { return false; }
}

export type * from './contract';

function sameAgent(a: OfficeAgent, b: OfficeAgent): boolean {
  return a.name === b.name && a.state === b.state && (a.detail ?? null) === (b.detail ?? null) && a.enabled === b.enabled &&
    a.pendingApprovals === b.pendingApprovals && (a.collaboratingWith ?? null) === (b.collaboratingWith ?? null) &&
    a.color === b.color && !!a.isOrchestrator === !!b.isOrchestrator &&
    a.avatar?.body === b.avatar?.body && a.avatar?.head === b.avatar?.head && a.avatar?.eyes === b.avatar?.eyes && a.avatar?.fin === b.avatar?.fin;
}

export const mountOffice: MountOffice = (container, options) => mountOfficeWith(container, options);

/** Internal (dev harness only): mounts the office with an alternative layout (e.g. the art vertical slice). */
export function mountOfficeWith(container: HTMLElement, options: OfficeOptions, layout?: OfficeLayout): OfficeHandle {
  const bridge: OfficeBridge = {
    layout, options, agents: [], mode: 'working', replay: false, selected: null,
    reducedMotion: !!options.reducedMotion, userZoom: null, labOpen: false, queue: [],
  };
  // the station is the default office; an explicit layout (dev slice) or the legacy flag uses the old scene
  const scene: OfficeScene | LiveStationScene = layout || wantsLegacy() ? new OfficeScene(bridge) : new LiveStationScene(bridge);
  const lab = new SpriteLabScene();
  const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: w,
    height: h,
    backgroundColor: '#0B1030',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    banner: false,
    disableContextMenu: true,
    audio: { noAudio: true },
    input: { keyboard: false },
    scale: { mode: Phaser.Scale.NONE },
    fps: { target: 60 },
    scene: [scene],
  });
  const styleCanvas = () => {
    if (!game.canvas) return;
    game.canvas.style.imageRendering = 'pixelated';
    game.canvas.style.display = 'block';
    game.canvas.style.outline = 'none';
  };
  styleCanvas();
  game.events.once(Phaser.Core.Events.READY, styleCanvas);

  const ro = new ResizeObserver(() => {
    const nw = Math.max(1, Math.floor(container.clientWidth)), nh = Math.max(1, Math.floor(container.clientHeight));
    if (nw !== game.scale.width || nh !== game.scale.height) game.scale.resize(nw, nh);
  });
  ro.observe(container);

  /** Runs fn now if the scene is ready, otherwise right after it is created. */
  const whenReady = (fn: () => void) => { if (scene.isReady?.()) fn(); else bridge.queue.push(fn); };
  let destroyed = false;

  const handle: OfficeHandle = {
    setAgents(agents) {
      const prev = new Map(bridge.agents.map((a) => [a.id, a]));
      const changed = agents.length !== bridge.agents.length || agents.some((a, i) => {
        const p = prev.get(a.id);
        return !p || !sameAgent(a, p) || bridge.agents[i]?.id !== a.id;
      });
      bridge.agents = agents.map((a) => ({ ...a, avatar: { ...a.avatar } }));
      if (changed && scene.isReady?.()) scene.syncAgents();
    },
    setMode(mode, opts) {
      const replay = !!opts?.replay;
      if (mode === bridge.mode && replay === bridge.replay) return;
      bridge.mode = mode; bridge.replay = replay;
      if (scene.isReady?.()) scene.applyMode();
    },
    setSelected(id) {
      bridge.selected = id;
      if (scene.isReady?.()) scene.applySelected();
    },
    bubble(id, icon, text) { whenReady(() => scene.showBubble(id, icon, text)); },
    collaborate(from, to, ms) { whenReady(() => scene.collaborate(from, to, ms)); },
    setReducedMotion(on) {
      bridge.reducedMotion = on;
      if (scene.isReady?.()) scene.applyReducedMotion(on);
    },
    showSpriteLab(on) {
      if (bridge.labOpen === on) return;
      bridge.labOpen = on;
      whenReady(() => {
        if (on) {
          if (!game.scene.getScene('SpriteLab')) game.scene.add('SpriteLab', lab, true);
          else game.scene.run('SpriteLab');
          game.scene.bringToTop('SpriteLab');
        } else if (game.scene.getScene('SpriteLab')) game.scene.stop('SpriteLab');
      });
    },
    setZoom(z) { whenReady(() => scene.setZoom(z)); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ro.disconnect();
      game.destroy(true);
    },
  };
  // Non-enumerable debug hook (dev harness / devtools only).
  Object.defineProperty(handle, '__game', { value: game, enumerable: false });
  if (import.meta.env.DEV) (window as unknown as { __office?: OfficeHandle }).__office = handle; // dev-only inspection hook
  return handle;
}
