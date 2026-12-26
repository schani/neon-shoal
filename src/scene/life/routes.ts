import { DECK_Y, levelBase, levelTop, Rng, type Town } from '../../model';

/** Coarse map of the bay, for planning where things fly and sail. */
const SIZE = 66;
const STEP = 5;
const HALF = (SIZE * STEP) / 2;
const at = (x: number, z: number): number => {
  const i = Math.max(0, Math.min(SIZE - 1, Math.floor((x + HALF) / STEP)));
  const j = Math.max(0, Math.min(SIZE - 1, Math.floor((z + HALF) / STEP)));
  return j * SIZE + i;
};
const px = (k: number): number => ((k % SIZE) + 0.5) * STEP - HALF;
const pz = (k: number): number => (Math.floor(k / SIZE) + 0.5) * STEP - HALF;
const AROUND = [-1, 1, -SIZE, SIZE, -SIZE - 1, -SIZE + 1, SIZE - 1, SIZE + 1];

/** A closed, evenly sampled path. */
export class Route {
  readonly length: number;
  readonly count: number;
  constructor(
    /** xyz per sample, `gap` metres apart. */
    readonly points: Float32Array,
    readonly gap: number,
  ) {
    this.count = points.length / 3;
    this.length = this.count * gap;
  }

  /** Position at distance s, written to `out`. */
  sample(s: number, out: { x: number; y: number; z: number }): void {
    const t = (((s % this.length) + this.length) % this.length) / this.gap;
    const i = Math.floor(t) % this.count;
    const j = (i + 1) % this.count;
    const f = t - Math.floor(t);
    const p = this.points;
    out.x = p[i * 3]! + (p[j * 3]! - p[i * 3]!) * f;
    out.y = p[i * 3 + 1]! + (p[j * 3 + 1]! - p[i * 3 + 1]!) * f;
    out.z = p[i * 3 + 2]! + (p[j * 3 + 2]! - p[i * 3 + 2]!) * f;
  }

  /** Distance along the route closest to a point. */
  nearest(x: number, z: number): number {
    let best = 0;
    let bd = 1e18;
    for (let i = 0; i < this.count; i++) {
      const d = (this.points[i * 3]! - x) ** 2 + (this.points[i * 3 + 2]! - z) ** 2;
      if (d < bd) [bd, best] = [d, i];
    }
    return best * this.gap;
  }
}

/** Obstacle heights and the shape of the city, refreshed after edits. */
export class Chart {
  /** Highest roof near each texel. */
  readonly roof = new Float32Array(SIZE * SIZE);
  /** 1 where a hull would touch land or a low bridge. */
  readonly land = new Uint8Array(SIZE * SIZE);
  /** Steps to land, capped. */
  readonly offshore = new Uint8Array(SIZE * SIZE);
  /** Centre and radius of what has been built. */
  cx = 0;
  cz = 0;
  radius = 0;
  height = 0;
  private readonly cells: Int32Array;

  constructor(private readonly town: Town) {
    // Four probes per texel, so no tower slips between them.
    this.cells = new Int32Array(SIZE * SIZE * 4);
    for (let k = 0; k < SIZE * SIZE; k++)
      for (let q = 0; q < 4; q++) this.cells[k * 4 + q] = town.grid.cellAt(px(k) + (q & 1 ? 1.25 : -1.25), pz(k) + (q & 2 ? 1.25 : -1.25));
  }

  update(): void {
    const { town, roof, land, offshore } = this;
    let n = 0;
    this.cx = this.cz = this.radius = this.height = 0;
    const { centers, cellCount } = town.grid;
    const tops = new Float32Array(cellCount);
    const shore = new Uint8Array(cellCount);
    for (let c = 0; c < cellCount; c++) {
      const t = town.top(c);
      if (t < 0) continue;
      tops[c] = levelTop(t);
      let low = 1;
      while (low <= t && !town.has(c, low)) low++;
      shore[c] = town.has(c, 0) || levelBase(low) < DECK_Y + 4 ? 1 : 0;
      this.height = Math.max(this.height, tops[c]!);
      this.cx += centers[c * 2]!;
      this.cz += centers[c * 2 + 1]!;
      n++;
    }
    if (n) {
      this.cx /= n;
      this.cz /= n;
    }
    for (let c = 0; c < cellCount; c++) if (tops[c]) this.radius = Math.max(this.radius, Math.hypot(centers[c * 2]! - this.cx, centers[c * 2 + 1]! - this.cz) + 4);
    for (let k = 0; k < SIZE * SIZE; k++) {
      roof[k] = 0;
      land[k] = 0;
      for (let q = 0; q < 4; q++) {
        const c = this.cells[k * 4 + q]!;
        if (c < 0) continue;
        roof[k] = Math.max(roof[k]!, tops[c]!);
        land[k] = land[k]! | shore[c]!;
      }
    }
    offshore.fill(255);
    const queue: number[] = [];
    for (let k = 0; k < SIZE * SIZE; k++)
      if (land[k]) {
        offshore[k] = 0;
        queue.push(k);
      }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q]!;
      for (let e = 0; e < 4; e++) {
        const m = k + AROUND[e]!;
        if (m < 0 || m >= SIZE * SIZE || Math.abs((m % SIZE) - (k % SIZE)) > 1 || offshore[m]! <= offshore[k]! + 1) continue;
        offshore[m] = offshore[k]! + 1;
        queue.push(m);
      }
    }
  }

  roofAt(x: number, z: number): number {
    return this.roof[at(x, z)]!;
  }

  /** Metres to land, roughly; 0 on land. */
  seaRoom(x: number, z: number): number {
    return this.offshore[at(x, z)]! * STEP;
  }

  /** Highest roof under a straight line. */
  roofAlong(ax: number, az: number, bx: number, bz: number): number {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3) + 1;
    let h = 0;
    for (let i = 0; i <= n; i++) h = Math.max(h, this.roofAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n));
    return h;
  }

  /** Per-texel cost of travelling there, 0 = impossible. */
  skyCost(altitude: number): Float32Array {
    const { roof } = this;
    const out = new Float32Array(SIZE * SIZE);
    for (let k = 0; k < out.length; k++) {
      const [i, j] = [k % SIZE, Math.floor(k / SIZE)];
      let wall = 0;
      let near = 0;
      for (let dj = -3; dj <= 3; dj++)
        for (let di = -3; di <= 3; di++) {
          if (i + di < 0 || i + di >= SIZE || j + dj < 0 || j + dj >= SIZE) continue;
          if (roof[k + dj * SIZE + di]! < altitude - 3) continue;
          const d = Math.max(Math.abs(di), Math.abs(dj));
          if (d === 0) wall = 1;
          else if (d === 1) near += 1;
          else near -= 0.15;
        }
      // Hugging a facade costs; a canyon with towers to both sides is where the traffic belongs.
      out[k] = wall ? 0 : Math.max(0.55, 1.2 + near * 0.5);
    }
    return out;
  }

  /** For hulls that need `room` texels of open water. */
  seaCost(room: number): Float32Array {
    const out = new Float32Array(SIZE * SIZE);
    for (let k = 0; k < out.length; k++) {
      const d = this.offshore[k]!;
      out[k] = d <= room ? 0 : d <= room + 1 ? 2.5 : d < room + 6 ? 1 : 1.6;
    }
    return out;
  }

  /** Nobody else comes this close to a hull that lies there. */
  bar(cost: Float32Array, hulls: readonly { x: number; z: number }[], metres: number): Float32Array {
    for (let k = 0; k < cost.length; k++) if (hulls.some((p) => Math.hypot(px(k) - p.x, pz(k) - p.z) < metres)) cost[k] = 0;
    return cost;
  }

  /** Nearest passable texel to a point. */
  private snap(cost: Float32Array, x: number, z: number): number {
    const k = at(x, z);
    if (cost[k]) return k;
    let best = -1;
    let bd = 1e9;
    for (let m = 0; m < cost.length; m++) {
      if (!cost[m]) continue;
      const d = (px(m) - x) ** 2 + (pz(m) - z) ** 2;
      if (d < bd) [bd, best] = [d, m];
    }
    return best;
  }

  /**
   * A closed route through waypoints, solved one leg per `next()` so planning can be spread over frames.
   * Returns null when the way is barred.
   */
  *plan(cost: Float32Array, waypoints: readonly (readonly [number, number])[], height: (x: number, z: number, t: number) => number, gap = 2): Generator<void, Route | null> {
    const stops = waypoints.map(([x, z]) => this.snap(cost, x, z));
    if (stops.some((k) => k < 0)) return null;
    const cells: number[] = [];
    for (let i = 0; i < stops.length; i++) {
      const leg = search(cost, stops[i]!, stops[(i + 1) % stops.length]!);
      if (!leg) return null;
      cells.push(...leg.slice(0, -1));
      yield;
    }
    if (cells.length < 6) return null;
    let xs = Float32Array.from(cells, px);
    let zs = Float32Array.from(cells, pz);
    // Relax into sweeping curves; a point that would touch something stays put.
    for (let it = 0; it < 14; it++) {
      const [nx, nz] = [xs.slice(), zs.slice()];
      for (let i = 0; i < xs.length; i++) {
        const a = (i + xs.length - 1) % xs.length;
        const b = (i + 1) % xs.length;
        const x = xs[i]! * 0.3 + (xs[a]! + xs[b]!) * 0.35;
        const z = zs[i]! * 0.3 + (zs[a]! + zs[b]!) * 0.35;
        if (!cost[at(x, z)] || cost[at(x, z)]! > cost[at(xs[i]!, zs[i]!)]! + 1) continue;
        nx[i] = x;
        nz[i] = z;
      }
      [xs, zs] = [nx, nz];
    }
    yield;
    return resample(xs, zs, height, gap);
  }
}

/** Uniform arc-length samples of the closed Catmull-Rom spline through the given points. */
function resample(xs: Float32Array, zs: Float32Array, height: (x: number, z: number, t: number) => number, gap: number): Route {
  const n = xs.length;
  const fine: number[] = [];
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < n; i++) {
    const [a, c, d] = [(i + n - 1) % n, (i + 1) % n, (i + 2) % n];
    for (let s = 0; s < 4; s++) fine.push(cr(xs[a]!, xs[i]!, xs[c]!, xs[d]!, s / 4), cr(zs[a]!, zs[i]!, zs[c]!, zs[d]!, s / 4));
  }
  const m = fine.length / 2;
  const along = new Float32Array(m + 1);
  for (let i = 0; i < m; i++) along[i + 1] = along[i]! + Math.hypot(fine[((i + 1) % m) * 2]! - fine[i * 2]!, fine[((i + 1) % m) * 2 + 1]! - fine[i * 2 + 1]!);
  const total = along[m]!;
  const count = Math.max(8, Math.round(total / gap));
  const pts = new Float32Array(count * 3);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * total;
    while (along[j + 1]! < s) j++;
    const f = (s - along[j]!) / Math.max(1e-6, along[j + 1]! - along[j]!);
    const k = (j + 1) % m;
    const x = fine[j * 2]! + (fine[k * 2]! - fine[j * 2]!) * f;
    const z = fine[j * 2 + 1]! + (fine[k * 2 + 1]! - fine[j * 2 + 1]!) * f;
    pts.set([x, height(x, z, i / count), z], i * 3);
  }
  return new Route(pts, total / count);
}

const dist = new Float32Array(SIZE * SIZE);
const prev = new Int32Array(SIZE * SIZE);

/** A* over the chart. */
function search(cost: Float32Array, start: number, goal: number): number[] | null {
  dist.fill(Infinity);
  dist[start] = 0;
  prev[start] = start;
  const heapK: number[] = [];
  const heapV: number[] = [];
  const push = (k: number, v: number) => {
    let i = heapK.length;
    heapK.push(k);
    heapV.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapV[p]! <= v) break;
      heapK[i] = heapK[p]!;
      heapV[i] = heapV[p]!;
      i = p;
    }
    heapK[i] = k;
    heapV[i] = v;
  };
  const pop = (): number => {
    const top = heapK[0]!;
    const k = heapK.pop()!;
    const v = heapV.pop()!;
    const n = heapK.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && heapV[c + 1]! < heapV[c]!) c++;
        if (heapV[c]! >= v) break;
        heapK[i] = heapK[c]!;
        heapV[i] = heapV[c]!;
        i = c;
      }
      heapK[i] = k;
      heapV[i] = v;
    }
    return top;
  };
  const [gi, gj] = [goal % SIZE, Math.floor(goal / SIZE)];
  push(start, 0);
  const done = new Uint8Array(SIZE * SIZE);
  while (heapK.length) {
    const k = pop();
    if (k === goal) break;
    if (done[k]) continue;
    done[k] = 1;
    const i = k % SIZE;
    for (let e = 0; e < 8; e++) {
      const m = k + AROUND[e]!;
      if (m < 0 || m >= SIZE * SIZE || Math.abs((m % SIZE) - i) > 1 || !cost[m] || done[m]) continue;
      // No squeezing diagonally between two obstacles.
      if (e > 3 && (!cost[k + Math.sign(AROUND[e]!) * SIZE] || !cost[k + ((m % SIZE) - i)])) continue;
      const d = dist[k]! + cost[m]! * (e > 3 ? 1.414 : 1);
      if (d >= dist[m]!) continue;
      dist[m] = d;
      prev[m] = k;
      push(m, d + Math.hypot((m % SIZE) - gi, Math.floor(m / SIZE) - gj) * 0.55);
    }
  }
  if (dist[goal] === Infinity) return null;
  const path = [goal];
  while (path.at(-1) !== start) path.push(prev[path.at(-1)!]!);
  return path.reverse();
}

/** Waypoints scattered around a centre, in order of angle. */
export function loop(rng: Rng, cx: number, cz: number, radius: number, stops: number, wobble: number, clockwise: boolean): [number, number][] {
  const a0 = rng.next() * Math.PI * 2;
  const limit = HALF - STEP * 3;
  return Array.from({ length: stops }, (_, i) => {
    const a = a0 + ((clockwise ? 1 : -1) * (i + (rng.next() - 0.5) * 0.4) * Math.PI * 2) / stops;
    const r = radius * (1 + (rng.next() - 0.5) * 2 * wobble);
    return [Math.max(-limit, Math.min(limit, cx + Math.cos(a) * r)), Math.max(-limit, Math.min(limit, cz + Math.sin(a) * r))];
  });
}
