// A* on the isometric grid (8 directions, no corner cutting). Runs only when a whale gets a new
// destination, never per frame. Returns cell indices (y * cols + x) from start (excluded) to goal.

export class Grid {
  readonly blocked: Uint8Array;
  readonly cost: Float32Array;
  constructor(readonly cols: number, readonly rows: number, blocked: Uint8Array) {
    this.blocked = blocked;
    this.cost = new Float32Array(cols * rows).fill(1);
  }
  inside(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; }
  walkable(x: number, y: number): boolean { return this.inside(x, y) && !this.blocked[y * this.cols + x]; }
}

const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

export function findPath(g: Grid, sx: number, sy: number, tx: number, ty: number): number[] | null {
  const { cols } = g;
  if (!g.inside(sx, sy) || !g.inside(tx, ty)) return null;
  const start = sy * cols + sx, goal = ty * cols + tx;
  if (start === goal) return [];
  const n = cols * g.rows;
  const gScore = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  // binary heap of [f, node]
  const heapF: number[] = [], heapN: number[] = [];
  const push = (f: number, node: number) => {
    heapF.push(f); heapN.push(node);
    let i = heapF.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      [heapF[p], heapF[i]] = [heapF[i], heapF[p]]; [heapN[p], heapN[i]] = [heapN[i], heapN[p]];
      i = p;
    }
  };
  const pop = (): number => {
    const top = heapN[0];
    const lf = heapF.pop()!, ln = heapN.pop()!;
    if (heapF.length) {
      heapF[0] = lf; heapN[0] = ln;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heapF.length && heapF[l] < heapF[m]) m = l;
        if (r < heapF.length && heapF[r] < heapF[m]) m = r;
        if (m === i) break;
        [heapF[m], heapF[i]] = [heapF[i], heapF[m]]; [heapN[m], heapN[i]] = [heapN[i], heapN[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - tx), dy = Math.abs(y - ty);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  gScore[start] = 0;
  push(h(sx, sy), start);
  while (heapN.length) {
    const cur = pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % cols, cy = (cur / cols) | 0;
    for (const [dx, dy, d] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!g.inside(nx, ny)) continue;
      const ni = ny * cols + nx;
      // the goal may be a "seat" cell that is otherwise blocked
      if (g.blocked[ni] && ni !== goal) continue;
      if (dx && dy && (!g.walkable(cx + dx, cy) || !g.walkable(cx, cy + dy))) continue;
      const ng = gScore[cur] + d * g.cost[ni];
      if (ng < gScore[ni]) {
        gScore[ni] = ng; came[ni] = cur;
        push(ng + h(nx, ny), ni);
      }
    }
  }
  if (came[goal] < 0) return null;
  const path: number[] = [];
  for (let c = goal; c !== start; c = came[c]) path.push(c);
  path.reverse();
  return path;
}
