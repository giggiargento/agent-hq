// Data-driven office layout: modular rooms (prefab-like) assembled on an 18x14 isometric grid.
// Grid axes: gx grows toward screen bottom-right (SE), gy toward screen bottom-left (SW).
// The back walls run along gy = 0 (right wall) and gx = 0 (left wall); the front edges have a railing.
// To add a room: append a Room with its floor patches, props and interaction spots. Nothing else changes.

export type Facing = 'se' | 'sw' | 'ne' | 'nw';
export type FloorKind = 'tile' | 'carpet-purple' | 'carpet-teal' | 'wood' | 'grate';
export type OpenTarget = 'inbox' | 'knowledge' | 'activity' | 'tasks' | 'usage';

export interface FloorPatch { kind: FloorKind; x0: number; y0: number; x1: number; y1: number } // [x0,x1) x [y0,y1)

export interface PropPlacement {
  sprite: string;          // frame in the `props` atlas
  gx: number; gy: number;  // footprint top cell
  fw?: number; fd?: number; // footprint (cells along gx / gy), default 1x1
  blocks?: boolean;        // blocks walking (default true)
  z?: number;              // lift in px (e.g. objects on a desk / counter)
  depthBias?: number;      // extra y-sort bias
  interact?: OpenTarget | 'coffee';
  id?: string;
  anim?: { frames: string[]; fps: number };
  /** chairs only: which backrest to draw — in front of the seated whale (seen from behind) or behind it (whale faces the camera) */
  chairBack?: 'front' | 'rear-n' | 'rear-w';
}

export type SpotKind = 'desk_slot' | 'meeting_seat' | 'rest_spot' | 'coffee_spot' | 'library_spot' | 'approval_spot';

export interface Spot {
  id: string;
  kind: SpotKind;
  gx: number; gy: number;
  face: Facing;
  lift: number;            // px the whale is raised when using the spot (chair, stool, beanbag)
  chair?: string;          // id of the chair prop whose backrest must be drawn in front of the whale
  desk?: string;           // desk id (monitor that reflects the agent's activity)
  ops?: boolean;           // reserved for the orchestrator
  expansion?: boolean;     // only enabled when regular slots are exhausted
  /** optional exact position inside the cell (0..1 along gx / gy); default = cell centre */
  fu?: number; fv?: number;
}

export interface Room { id: string; floor: FloorPatch[]; props: PropPlacement[]; spots: Spot[] }

export interface WallFeature {
  side: 'right' | 'left';  // right = along gx at gy=0, left = along gy at gx=0
  from: number; to: number; // tile coordinates along the wall
  kind: 'window' | 'porthole' | 'pillar' | 'sign-whale' | 'screen-agent-pod' | 'screen-mission-log' | 'sign-hq' | 'sign-coffee';
}

export interface Lamp { gx: number; gy: number; z: number }
export interface OutsideDecor { sprite: string; gx: number; gy: number; layer: 'back' | 'front' }

export interface OfficeLayout {
  cols: number; rows: number; wallHeight: number;
  rooms: Room[]; walls: WallFeature[]; lamps: Lamp[]; outside: OutsideDecor[];
  expansionZone: { x0: number; y0: number; x1: number; y1: number };
  hangingSigns: { sprite: string; gx: number; gy: number; z: number; id: string }[];
}

function deskPod(id: string, gx: number, gy: number, decor: string[], opts: { expansion?: boolean; ops?: boolean; left?: string[] } = {}): { props: PropPlacement[]; spot: Spot } {
  const props: PropPlacement[] = [
    { id, sprite: 'desk-basic', gx, gy, fw: 2, fd: 1 },
    // depthBias 17 = above all three depth strips of the 2x1 desk (otherwise a strip of desk top paints over the monitor)
    { id: `${id}-monitor`, sprite: 'monitor-off', gx, gy, z: 0, blocks: false, depthBias: 17 },
    { id: `${id}-chair`, sprite: 'chair-office', gx, gy: gy - 1, blocks: false, depthBias: -3, chairBack: 'rear-n' },
  ];
  decor.forEach((d, i) => props.push({ sprite: d, gx: gx + 1, gy, blocks: false, depthBias: 18 + i, z: 0 }));
  (opts.left ?? []).forEach((d, i) => props.push({ sprite: d, gx, gy, blocks: false, depthBias: 18 + i, z: 0 }));
  return {
    props,
    spot: { id: `slot-${id}`, kind: 'desk_slot', gx, gy: gy - 1, face: 'sw', lift: 5, chair: `${id}-chair`, desk: id, expansion: opts.expansion, ops: opts.ops },
  };
}

/** Floor-level candle / lantern (warm light point). */
const candle = (gx: number, gy: number): PropPlacement => ({ sprite: 'deco-candle', gx, gy, z: -19, blocks: false, depthBias: 1 });

const pods = [
  // three organic groups of desks pushed together in pairs, each desk cluttered and warm (books, a lamp or
  // a candle jar, a plant, a mug), clear walkways between the groups
  deskPod('desk-1', 5, 6, ['deco-books', 'deco-candle', 'deco-mug'], { left: ['deco-papers'] }),
  deskPod('desk-2', 7, 6, ['deco-coral', 'deco-lamp', 'deco-mug'], { left: ['deco-plush'] }),
  deskPod('desk-3', 10, 5, ['deco-books', 'deco-candle', 'deco-plush'], { left: ['deco-papers'] }),
  deskPod('desk-4', 12, 5, ['deco-succulent', 'deco-lamp', 'deco-mug'], { left: ['deco-papers'] }),
  deskPod('desk-5', 5, 10, ['deco-coral', 'deco-candle', 'deco-mug'], { left: ['deco-papers'] }),
  deskPod('desk-6', 7, 10, ['deco-books', 'deco-lamp', 'deco-plush'], { left: ['deco-mug'] }),
  deskPod('desk-7', 11, 8, ['deco-fishbowl', 'deco-candle', 'deco-mug'], { left: ['deco-papers'] }),
];
const expansionPod = deskPod('desk-8', 13, 8, ['deco-succulent', 'deco-candle', 'deco-mug'], { expansion: true });
/** The Orchestrator works at a normal (more equipped) desk under the wall boards, no central console. */
const opsPod = deskPod('desk-ops', 6, 2, ['deco-books', 'deco-lamp', 'deco-mug'], { ops: true, left: ['deco-papers'] });

/** Shared decor around the desk groups: book stacks on the floor, plants and candles at the group ends. */
const deskGroupDecor: PropPlacement[] = [
  { sprite: 'pot-plant-02', gx: 4, gy: 6 },
  { sprite: 'deco-books', gx: 9, gy: 6, z: -19, blocks: false, depthBias: 1 },
  { sprite: 'pot-coral-02', gx: 9, gy: 5 },
  { sprite: 'deco-books', gx: 14, gy: 5, z: -19, blocks: false, depthBias: 1 },
  { sprite: 'pot-plant-01', gx: 4, gy: 10 },
  { sprite: 'deco-books', gx: 9, gy: 10, z: -19, blocks: false, depthBias: 1 },
  { sprite: 'pot-plant-01', gx: 15, gy: 8 },
  candle(4, 7), candle(15, 5), candle(10, 10),
];

export const OFFICE: OfficeLayout = {
  cols: 18, rows: 14, wallHeight: 144,
  expansionZone: { x0: 13, y0: 7, x1: 15, y1: 9 },
  rooms: [
    {
      id: 'coffee',
      floor: [],
      props: [
        { sprite: 'coffee-shelf', gx: 0, gy: 1, fd: 3 },
        { sprite: 'coffee-bar', gx: 2, gy: 1, fd: 3 },
        { id: 'coffee-machine', sprite: 'coffee-machine', gx: 2, gy: 1, z: 20, blocks: false, depthBias: 2, interact: 'coffee' },
        { sprite: 'deco-mug', gx: 2, gy: 3, z: 20, blocks: false, depthBias: 2 },
        { sprite: 'deco-candle', gx: 2, gy: 2, z: 1, blocks: false, depthBias: 3 },
        { sprite: 'stool', gx: 3, gy: 1, blocks: false, depthBias: -3 },
        { sprite: 'stool', gx: 3, gy: 2, blocks: false, depthBias: -3 },
        { sprite: 'stool', gx: 3, gy: 3, blocks: false, depthBias: -3 },
        { sprite: 'plant-coral-02', gx: 0, gy: 0 },
        { sprite: 'pot-plant-01', gx: 0, gy: 4 },
      ],
      spots: [
        { id: 'coffee-1', kind: 'coffee_spot', gx: 3, gy: 1, face: 'se', lift: 6 },
        { id: 'coffee-2', kind: 'coffee_spot', gx: 3, gy: 2, face: 'se', lift: 6 },
        { id: 'coffee-3', kind: 'coffee_spot', gx: 3, gy: 3, face: 'se', lift: 6 },
        // barista spot behind the bar
        { id: 'coffee-4', kind: 'coffee_spot', gx: 1, gy: 2, face: 'se', lift: 0 },
      ],
    },
    {
      id: 'ops-center',
      floor: [],
      props: [...opsPod.props, { sprite: 'pot-plant-02', gx: 4, gy: 0 },
        { sprite: 'plant-seaweed-02', gx: 8, gy: 0, anim: { frames: ['plant-seaweed-02/0', 'plant-seaweed-02/1', 'plant-seaweed-02/2', 'plant-seaweed-02/3'], fps: 3 } }],
      spots: [opsPod.spot],
    },
    {
      id: 'window-garden',
      floor: [],
      props: [
        { sprite: 'plant-seaweed-01', gx: 9, gy: 0, anim: { frames: ['plant-seaweed-01/0', 'plant-seaweed-01/1', 'plant-seaweed-01/2', 'plant-seaweed-01/3'], fps: 3 } },
        { sprite: 'aquarium', gx: 11, gy: 0 },
        { sprite: 'plant-coral-01', gx: 12, gy: 0 },
        { sprite: 'pot-plant-02', gx: 14, gy: 0 },
        { sprite: 'plant-coral-03', gx: 15, gy: 0 },
        { sprite: 'plant-seaweed-03', gx: 17, gy: 0, anim: { frames: ['plant-seaweed-03/0', 'plant-seaweed-03/1', 'plant-seaweed-03/2', 'plant-seaweed-03/3'], fps: 3 } },
        { sprite: 'plant-coral-04', gx: 17, gy: 1 },
        // coral planters standing on the floor under the windows (nothing floats on the sill)
        { sprite: 'planter-coral-01', gx: 10, gy: 0 },
        { sprite: 'planter-coral-02', gx: 13, gy: 0 },
        { sprite: 'planter-coral-01', gx: 16, gy: 0 },
      ],
      spots: [],
    },
    {
      id: 'desks',
      floor: [],
      props: [...pods.flatMap((p) => p.props), ...deskGroupDecor],
      spots: pods.map((p) => p.spot),
    },
    {
      id: 'expansion',
      floor: [],
      props: expansionPod.props,
      spots: [expansionPod.spot],
    },
    {
      id: 'library',
      floor: [],
      props: [
        { sprite: 'plant-seaweed-01', gx: 0, gy: 5, anim: { frames: ['plant-seaweed-01/1', 'plant-seaweed-01/2', 'plant-seaweed-01/3', 'plant-seaweed-01/0'], fps: 3 } },
        { sprite: 'plant-coral-03', gx: 0, gy: 7 },
        { sprite: 'plant-coral-01', gx: 0, gy: 9 },
        { sprite: 'reading-armchair', gx: 2, gy: 7, blocks: false, depthBias: -3 },
        { sprite: 'pot-plant-01', gx: 3, gy: 6 },
        // bookshelves along the right side of the room
        { id: 'bookshelf-1', sprite: 'bookshelf-01', gx: 17, gy: 2, fd: 2, interact: 'knowledge' },
        { id: 'bookshelf-2', sprite: 'bookshelf-02', gx: 17, gy: 4, fd: 2, interact: 'knowledge' },
        { id: 'bookshelf-3', sprite: 'bookshelf-01', gx: 17, gy: 6, fd: 2, interact: 'knowledge' },
        { sprite: 'pot-plant-02', gx: 15, gy: 2 },
      ],
      spots: [
        { id: 'library-1', kind: 'library_spot', gx: 16, gy: 3, face: 'se', lift: 0 },
        { id: 'library-2', kind: 'library_spot', gx: 16, gy: 5, face: 'se', lift: 0 },
        { id: 'library-3', kind: 'library_spot', gx: 16, gy: 7, face: 'se', lift: 0 },
        // a whale reading a book on a purple bean bag in the lounge
        { id: 'library-4', kind: 'library_spot', gx: 4, gy: 11, face: 'se', lift: 5 },
      ],
    },
    {
      id: 'lounge',
      floor: [{ kind: 'carpet-purple', x0: 0, y0: 11, x1: 6, y1: 14 }],
      props: [
        { sprite: 'beanbag-purple', gx: 1, gy: 12, blocks: false, depthBias: -3 },
        { sprite: 'beanbag-purple', gx: 3, gy: 13, blocks: false, depthBias: -3 },
        { sprite: 'beanbag-purple', gx: 4, gy: 11, blocks: false, depthBias: -3 },
        { sprite: 'shell', gx: 0, gy: 13 },
        { sprite: 'starfish', gx: 2, gy: 13, blocks: false, depthBias: -6 },
        { sprite: 'lounge-table', gx: 2, gy: 11 },
        { sprite: 'deco-candle', gx: 2, gy: 11, z: -9, blocks: false, depthBias: 2 },
        candle(0, 11), candle(5, 13),
        { sprite: 'pot-coral-01', gx: 5, gy: 11 },
      ],
      spots: [
        { id: 'rest-1', kind: 'rest_spot', gx: 1, gy: 12, face: 'se', lift: 5 },
        { id: 'rest-2', kind: 'rest_spot', gx: 3, gy: 13, face: 'se', lift: 5 },
        { id: 'rest-4', kind: 'rest_spot', gx: 2, gy: 7, face: 'se', lift: 6 },
        { id: 'rest-5', kind: 'rest_spot', gx: 2, gy: 12, face: 'se', lift: 0 },
        { id: 'rest-6', kind: 'rest_spot', gx: 5, gy: 12, face: 'sw', lift: 0 },
      ],
    },
    {
      id: 'approvals',
      floor: [],
      props: [{ id: 'approval-box', sprite: 'approval-box-empty', gx: 9, gy: 11, interact: 'inbox' }],
      spots: [
        { id: 'approval-1', kind: 'approval_spot', gx: 8, gy: 12, face: 'se', lift: 0 },
        { id: 'approval-2', kind: 'approval_spot', gx: 10, gy: 11, face: 'sw', lift: 0 },
        { id: 'approval-3', kind: 'approval_spot', gx: 9, gy: 12, face: 'se', lift: 0 },
        { id: 'approval-4', kind: 'approval_spot', gx: 10, gy: 12, face: 'sw', lift: 0 },
        { id: 'approval-5', kind: 'approval_spot', gx: 8, gy: 11, face: 'se', lift: 0 },
      ],
    },
    {
      id: 'meeting',
      floor: [{ kind: 'carpet-teal', x0: 12, y0: 10, x1: 18, y1: 14 }],
      props: [
        { sprite: 'meeting-table', gx: 14, gy: 11, fw: 2, fd: 2 },
        { sprite: 'seat-pouf', gx: 13, gy: 11, blocks: false, depthBias: -3 },
        { sprite: 'seat-pouf', gx: 13, gy: 12, blocks: false, depthBias: -3 },
        { sprite: 'seat-pouf', gx: 16, gy: 11, blocks: false, depthBias: -3 },
        { sprite: 'seat-pouf', gx: 16, gy: 12, blocks: false, depthBias: -3 },
        { sprite: 'seat-pouf', gx: 14, gy: 10, blocks: false, depthBias: -3 },
        { sprite: 'seat-pouf', gx: 15, gy: 10, blocks: false, depthBias: -3 },
        { sprite: 'plant-coral-04', gx: 17, gy: 13 },
        { sprite: 'pot-plant-02', gx: 12, gy: 13 },
        candle(17, 10),
      ],
      spots: [
        { id: 'meet-1', kind: 'meeting_seat', gx: 13, gy: 11, face: 'se', lift: 4 },
        { id: 'meet-2', kind: 'meeting_seat', gx: 16, gy: 11, face: 'nw', lift: 4 },
        { id: 'meet-3', kind: 'meeting_seat', gx: 13, gy: 12, face: 'se', lift: 4 },
        { id: 'meet-4', kind: 'meeting_seat', gx: 16, gy: 12, face: 'nw', lift: 4 },
        { id: 'meet-5', kind: 'meeting_seat', gx: 14, gy: 10, face: 'sw', lift: 4 },
        { id: 'meet-6', kind: 'meeting_seat', gx: 15, gy: 10, face: 'sw', lift: 4 },
      ],
    },
    {
      id: 'walkway-decor',
      floor: [],
      props: [
        { sprite: 'aquarium', gx: 17, gy: 9 },
        { sprite: 'plant-seaweed-02', gx: 7, gy: 13, anim: { frames: ['plant-seaweed-02/2', 'plant-seaweed-02/3', 'plant-seaweed-02/0', 'plant-seaweed-02/1'], fps: 3 } },
        { sprite: 'pot-plant-01', gx: 4, gy: 4 },
        { sprite: 'plant-coral-04', gx: 0, gy: 10 },
        candle(11, 13),
      ],
      spots: [],
    },
  ],
  walls: [
    { side: 'left', from: 0.3, to: 3.7, kind: 'sign-coffee' },
    { side: 'left', from: 4.2, to: 7.8, kind: 'window' },
    { side: 'left', from: 8.0, to: 12.2, kind: 'sign-hq' },
    { side: 'left', from: 12.4, to: 13.8, kind: 'porthole' },
    { side: 'right', from: 0.15, to: 1.45, kind: 'sign-whale' },
    { side: 'right', from: 1.6, to: 5.8, kind: 'screen-agent-pod' },
    { side: 'right', from: 6.0, to: 9.0, kind: 'screen-mission-log' },
    { side: 'right', from: 9.3, to: 13.2, kind: 'window' },
    { side: 'right', from: 13.5, to: 17.6, kind: 'window' },
    // stone pillars between the big windows and at the wall joints (architecture with depth)
    { side: 'right', from: 9.0, to: 9.3, kind: 'pillar' },
    { side: 'right', from: 13.2, to: 13.5, kind: 'pillar' },
    { side: 'right', from: 17.6, to: 17.95, kind: 'pillar' },
    { side: 'left', from: 3.85, to: 4.15, kind: 'pillar' },
    { side: 'left', from: 7.85, to: 8.0, kind: 'pillar' },
    { side: 'left', from: 12.2, to: 12.4, kind: 'pillar' },
  ],
  lamps: [
    // floor lanterns: each one is the visible source of a warm floor pool; their cells are not walkable
    { gx: 1.5, gy: 4.5, z: 0 }, { gx: 4.5, gy: 8.5, z: 0 }, { gx: 10.45, gy: 7.4, z: 0 },
    { gx: 15.6, gy: 6.5, z: 0 }, { gx: 11.5, gy: 10.4, z: 0 }, { gx: 6.5, gy: 12.5, z: 0 },
    { gx: 9.4, gy: 2.5, z: 0 }, { gx: 16.5, gy: 13.5, z: 0 },
  ],
  hangingSigns: [{ id: 'sign-sandbox', sprite: 'sign-sandbox-off', gx: 10.6, gy: 3.2, z: 92 }],
  // the exterior reef is generated procedurally around the foundations (assets/reef.ts), no repeated sprites
  outside: [],
};

/**
 * Art vertical slice (dev only, `office-dev.html?view=slice`): one corner of the office at full quality — a
 * panoramic window between pillars, a complete workstation with a whale working, warm lantern + desk lamp,
 * interior planters and the exterior reef under the front wall.
 */
const slicePod = deskPod('desk-1', 3, 3, ['deco-books', 'deco-lamp', 'deco-mug'], { left: ['deco-papers'] });
export const SLICE: OfficeLayout = {
  cols: 8, rows: 6, wallHeight: 144,
  expansionZone: { x0: -9, y0: -9, x1: -9, y1: -9 },
  rooms: [{
    id: 'slice', floor: [],
    props: [
      ...slicePod.props,
      { sprite: 'planter-coral-01', gx: 1, gy: 0 }, { sprite: 'planter-coral-02', gx: 6, gy: 0 },
      { sprite: 'pot-plant-02', gx: 0, gy: 0 }, { sprite: 'pot-coral-02', gx: 0, gy: 4 },
      { sprite: 'aquarium', gx: 0, gy: 2 },
      { id: 'bookshelf-1', sprite: 'bookshelf-01', gx: 7, gy: 1, fd: 2, interact: 'knowledge' },
      { sprite: 'deco-books', gx: 5, gy: 3, z: -19, blocks: false, depthBias: 1 },
      { sprite: 'plant-seaweed-01', gx: 7, gy: 4, anim: { frames: ['plant-seaweed-01/0', 'plant-seaweed-01/1', 'plant-seaweed-01/2', 'plant-seaweed-01/3'], fps: 3 } },
      candle(6, 4),
    ],
    spots: [slicePod.spot, { id: 'rest-1', kind: 'rest_spot', gx: 1, gy: 4, face: 'se', lift: 0 }],
  }],
  walls: [
    { side: 'right', from: 0.25, to: 0.6, kind: 'pillar' },
    { side: 'right', from: 0.6, to: 7.4, kind: 'window' },
    { side: 'right', from: 7.4, to: 7.75, kind: 'pillar' },
    { side: 'left', from: 0.6, to: 4.4, kind: 'sign-coffee' },
    { side: 'left', from: 4.6, to: 4.9, kind: 'pillar' },
  ],
  lamps: [{ gx: 5.5, gy: 2.5, z: 0 }],
  hangingSigns: [],
  outside: [],
};

// ---- derived data ----

export interface BuiltLayout {
  layout: OfficeLayout;
  floor: FloorKind[];          // cols*rows
  blocked: Uint8Array;         // 1 = not walkable
  props: PropPlacement[];
  spots: Spot[];
}

export function buildLayout(layout: OfficeLayout = OFFICE): BuiltLayout {
  const { cols, rows } = layout;
  const floor: FloorKind[] = new Array(cols * rows).fill('tile');
  const blocked = new Uint8Array(cols * rows);
  const props: PropPlacement[] = [];
  const spots: Spot[] = [];
  for (const room of layout.rooms) {
    for (const f of room.floor) {
      for (let y = f.y0; y < f.y1; y++) for (let x = f.x0; x < f.x1; x++) if (x < cols && y < rows) floor[y * cols + x] = f.kind;
    }
    for (const p of room.props) {
      props.push(p);
      if (p.blocks === false) continue;
      for (let y = p.gy; y < p.gy + (p.fd ?? 1); y++) for (let x = p.gx; x < p.gx + (p.fw ?? 1); x++) {
        if (x >= 0 && y >= 0 && x < cols && y < rows) blocked[y * cols + x] = 1;
      }
    }
    spots.push(...room.spots);
  }
  for (const l of layout.lamps) {
    const x = Math.floor(l.gx), y = Math.floor(l.gy);
    if (x >= 0 && y >= 0 && x < cols && y < rows) blocked[y * cols + x] = 1;
  }
  return { layout, floor, blocked, props, spots };
}
