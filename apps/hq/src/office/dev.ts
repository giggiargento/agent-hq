// Dev harness for the office (not part of the app bundle): mounts the scene full screen with fake
// agents and buttons to change modes/states. Open /office-dev.html with the Vite dev server.

import '@fontsource/pixelify-sans';
import { mountOffice, mountOfficeWith } from './index';
import { SLICE } from './world/layout';
import type { AgentState, OfficeAgent, OfficeMode } from './contract';
import { buildWhaleSheet, upscale } from './dev/whaleSheet';
import { buildCoralSheet } from './dev/coralSheet';

// `?view=whales[&size=64&zoom=4]`: every body color x accessories x key frames, for pixel inspection.
const params = new URLSearchParams(location.search);
if (params.get('view') === 'whales' || params.get('view') === 'corals') {
  // `?view=corals[&zoom=3]`: coral species x sizes + mixed clumps
  const S = Number(params.get('size') ?? '') || undefined;
  const z = Math.max(1, Math.min(8, Number(params.get('zoom') ?? '4') || 4));
  const cv = upscale(params.get('view') === 'corals' ? buildCoralSheet() : buildWhaleSheet(S), z).toCanvas();
  cv.id = 'whale-sheet';
  document.body.style.overflow = 'auto';
  document.getElementById('office')!.replaceWith(cv);
  document.getElementById('panel')!.remove();
  throw new Error('whale sheet view (office not mounted)');
}

// `?view=station[&debug=1]`: the rebuilt station composition (art approval checkpoint; the live office is untouched)
if (params.get('view') === 'station') {
  const host = document.getElementById('office')!;
  const panel = document.getElementById('panel')!;
  void import('./station/StationScene').then(({ mountStationView }) => {
    const { scene } = mountStationView(host, params.get('debug') === '1');
    (window as unknown as { station: unknown }).station = scene;
    for (const m of ['working', 'sandbox', 'rest', 'stopped'] as OfficeMode[]) {
      const b = document.createElement('button'); b.textContent = m; b.onclick = () => scene.setMode(m); panel.appendChild(b);
    }
    let dbg = params.get('debug') === '1';
    const b = document.createElement('button'); b.textContent = 'nav debug (G)'; b.onclick = () => { dbg = !dbg; scene.setDebug(dbg); }; panel.appendChild(b);
  });
  throw new Error('station view (live office not mounted)');
}

const el = document.getElementById('office')!;
const log = document.getElementById('log')!;
// `?view=slice`: the art vertical slice (one corner at full quality) instead of the whole office
const mount = params.get('view') === 'slice' ? (c: HTMLElement, o: Parameters<typeof mountOffice>[1]) => mountOfficeWith(c, o, SLICE) : mountOffice;
const office = mount(el, {
  onSelectAgent: (id) => { selected = id; office.setSelected(id); log.textContent = `selected: ${id}`; },
  onOpen: (t) => { log.textContent = `open: ${t}`; },
});
let selected: string | null = null;

const agents: OfficeAgent[] = [
  { id: 'orch', name: 'Orchestrator', state: 'working', detail: 'core:create_task', enabled: true, pendingApprovals: 0, avatar: { body: 'navy', head: 'captain-hat', eyes: 'none', fin: 'clipboard' }, color: '#5CB3EA', isOrchestrator: true },
  { id: 'research', name: 'Research', state: 'working', detail: 'Granola:search_meetings', enabled: true, pendingApprovals: 0, avatar: { body: 'blue', head: 'headset', eyes: 'glasses', fin: 'none' }, color: '#39C2B0' },
  { id: 'strategy', name: 'Strategy', state: 'thinking', detail: null, enabled: true, pendingApprovals: 0, avatar: { body: 'lilac', head: 'cap', eyes: 'none', fin: 'mug' }, color: '#C46BE0' },
  { id: 'design', name: 'Design System', state: 'needs_approval', detail: 'Figma:get_design_context', enabled: true, pendingApprovals: 2, avatar: { body: 'teal', head: 'goggles-up', eyes: 'none', fin: 'none' }, color: '#FF6F91' },
  { id: 'frontend', name: 'Frontend', state: 'idle', detail: null, enabled: true, pendingApprovals: 0, avatar: { body: 'blue', head: 'beanie', eyes: 'round-glasses', fin: 'laptop' }, color: '#FFB347' },
  { id: 'prodops', name: 'ProdOps', state: 'waiting', detail: 'Linear:list_issues', enabled: true, pendingApprovals: 0, avatar: { body: 'coral', head: 'none', eyes: 'goggles', fin: 'none' }, color: '#5DBB63' },
  { id: 'qa', name: 'QA', state: 'error', detail: 'Google_Calendar:list_events', enabled: true, pendingApprovals: 0, avatar: { body: 'blue', head: 'cap', eyes: 'glasses', fin: 'book' }, color: '#F27A2E' },
];
office.setAgents(params.get('view') === 'slice' ? agents.slice(1, 2) : agents); // the slice shows one whale working
(window as unknown as { office: unknown; agents: unknown }).office = office;
(window as unknown as { agents: unknown }).agents = agents;

const panel = document.getElementById('panel')!;
const btn = (label: string, fn: (b: HTMLButtonElement) => void) => {
  const b = document.createElement('button'); b.textContent = label; b.onclick = () => fn(b); panel.appendChild(b); return b;
};
let replay = false, mode: OfficeMode = 'working';
for (const m of ['working', 'sandbox', 'rest', 'stopped'] as OfficeMode[]) btn(m, () => { mode = m; office.setMode(m, { replay }); });
btn('replay', (b) => { replay = !replay; b.classList.toggle('on', replay); office.setMode(mode, { replay }); });
btn('sprite lab', (b) => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); office.showSpriteLab(on); });
btn('reduced motion', (b) => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); office.setReducedMotion(on); });
// optional debug view (pivots, footprints, supports, collisions): `?debug=1`, the button or the G key
const officeScene = () => (office as unknown as { __game: { scene: { scenes: { setDebug?: (on: boolean) => void }[] } } }).__game.scene.scenes[0];
let debugOn = params.get('debug') === '1';
const applyDebug = () => officeScene()?.setDebug?.(debugOn);
if (debugOn) setTimeout(applyDebug, 1500);
btn('debug view', (b) => { debugOn = !debugOn; b.classList.toggle('on', debugOn); applyDebug(); });
window.addEventListener('keydown', (e) => { if (e.key === 'g' || e.key === 'G') { debugOn = !debugOn; applyDebug(); } });
btn('zoom 1', () => office.setZoom(1)); btn('zoom 2', () => office.setZoom(2)); btn('zoom 3', () => office.setZoom(3));

const sel = document.createElement('select');
const states: AgentState[] = ['idle', 'working', 'thinking', 'collaborating', 'waiting', 'needs_approval', 'completed', 'error'];
for (const s of states) { const o = document.createElement('option'); o.value = s; o.textContent = s; sel.appendChild(o); }
panel.appendChild(sel);
btn('set state (selected)', () => {
  const a = agents.find((x) => x.id === (selected ?? 'frontend'));
  if (!a) return;
  a.state = sel.value as AgentState;
  a.collaboratingWith = a.state === 'collaborating' ? 'orch' : null;
  office.setAgents(agents.map((x) => ({ ...x })));
});
btn('toggle enabled', () => {
  const a = agents.find((x) => x.id === (selected ?? 'frontend'));
  if (!a) return;
  a.enabled = !a.enabled;
  office.setAgents(agents.map((x) => ({ ...x })));
});
btn('collaborate orch→research', () => office.collaborate('orch', 'research', 8000));
btn('bubble linear', () => office.bubble(selected ?? 'research', 'linear', 'list_issues'));
btn('+ agent', () => {
  const n = agents.length + 1;
  agents.push({ id: `extra-${n}`, name: `Helper ${n}`, state: 'idle', enabled: true, pendingApprovals: 0, avatar: { body: n % 2 ? 'teal' : 'lilac', head: 'beanie' }, color: '#9BDCF5' });
  office.setAgents(agents.map((x) => ({ ...x })));
});

// capture helpers (dev only): `&mode=rest|sandbox|stopped`, `&replay=1`, `&select=<id>`, `&zoom=2`
{
  const pm = params.get('mode') as OfficeMode | null;
  replay = params.get('replay') === '1';
  if (pm || replay) { mode = pm ?? 'working'; office.setMode(mode, { replay }); }
  const ps = params.get('select');
  if (ps) { selected = ps; office.setSelected(ps); }
  const pz = Number(params.get('zoom'));
  if (pz) office.setZoom(pz);
}
