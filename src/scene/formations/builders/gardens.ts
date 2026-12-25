import { Mat } from '../../../engine';
import { DECK_Y, LEVELS, levelTop } from '../../../model';
import { block } from '../../architecture/parts/common/shapes';
import { bench } from '../../architecture/parts/common/street';
import { edgeIn } from '../../architecture/parts/common/frames';
import { bonsai, bush, fern, flower, mushroomPatch, smallTree } from '../../architecture/parts/canopy/plants';
import { growLamp, pathLight, WARM } from '../lamps';
import { bloomOf, greatTree, limb, stone } from '../plants';
import { corners, openPoints, Region } from '../region';
import type { Builder, Stage } from '../stage';

/** Soil stands this far above the paving. */
const BED = 0.14;
const GROUND = DECK_Y + BED;
/** Paved walk left along the buildings. */
const WALK = 0.95;

interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Raised lawn with a kerb, leaving a paved walk around it. */
function bed(s: Stage, region: Region, walk: number): void {
  const { w } = s;
  for (const c of region.cells) {
    const foot = region.inset(c, walk);
    w.stream('core').surface(Mat.soil, 0x3f6a2c, { wear: 0.4 }).slab(foot, GROUND);
    for (const [cell, k] of region.rim) {
      if (cell !== c) continue;
      const l = edgeIn(w, foot, k, DECK_Y);
      if (l < 0.4) continue;
      w.surface(Mat.concrete, 0x8f9089, { wear: 0.6 });
      block(w, -0.06, 0, -0.18, l + 0.06, BED + 0.08, 0.04, 0.035);
    }
  }
  w.frame(0, 0, 0);
}

/** The lawn: dense, in random order, clear of everything in `keep`. */
function sow(s: Stage, region: Region, walk: number, height: number, keep: readonly Circle[], path: readonly Circle[]): { tufts: Float32Array; looks: Float32Array } {
  const per = Math.round((region.area / region.cells.length) * Math.min(26, 15000 / region.area));
  const tufts = new Float32Array(region.cells.length * per * 4);
  const looks = new Float32Array(tufts.length);
  let n = 0;
  for (const c of region.cells) {
    const [ax, az, bx, bz, cx, cz, dx, dz] = corners(region.grid, c) as unknown as [number, number, number, number, number, number, number, number];
    const mx = (ax + bx + cx + dx) / 4;
    const mz = (az + bz + cz + dz) / 4;
    const half = Math.hypot(Math.max(Math.abs(ax - mx), Math.abs(bx - mx), Math.abs(cx - mx), Math.abs(dx - mx)), Math.max(Math.abs(az - mz), Math.abs(bz - mz), Math.abs(cz - mz), Math.abs(dz - mz)));
    // What reaches into this cell, five numbers each: x, z, bare radius, width of the short fringe, height where the fringe begins.
    const near: number[] = [];
    for (const k of keep) if (Math.hypot(k.x - mx, k.z - mz) < half + k.r + 0.5) near.push(k.x, k.z, k.r, 0.5, 0.55);
    for (const k of path) if (Math.hypot(k.x - mx, k.z - mz) < half + k.r + 0.35) near.push(k.x, k.z, k.r - 0.06, 0.41, 0.4);
    for (let i = 0; i < per; i++) {
      const u = s.rnd(c, i * 5 + 1000);
      const v = s.rnd(c, i * 5 + 1001);
      const x = (ax * (1 - u) + bx * u) * (1 - v) + (dx * (1 - u) + cx * u) * v;
      const z = (az * (1 - u) + bz * u) * (1 - v) + (dz * (1 - u) + cz * u) * v;
      let open = 1;
      for (let k = 0; k < near.length && open; k += 5) {
        const ox = x - near[k]!;
        const oz = z - near[k + 1]!;
        const d2 = ox * ox + oz * oz;
        const r = near[k + 2]!;
        const soft = near[k + 3]!;
        if (d2 >= (r + soft) * (r + soft)) continue;
        const low = near[k + 4]!;
        open = d2 < r * r ? 0 : Math.min(open, low + ((Math.sqrt(d2) - r) / soft) * (1 - low));
      }
      if (!open) continue;
      const edge = region.clearance(c, x, z) - walk;
      if (edge < 0.04) continue;
      const a = s.rnd(c, i * 5 + 1002);
      const drift = Math.sin(x * 0.55 + 1.3) * Math.sin(z * 0.61 + 0.7) + Math.sin(x * 0.23 - z * 0.31);
      const bloom = drift > 0.62 && a > 0.72 ? 1 + Math.min(2.99, Math.floor((drift * 1.7 + 4) % 3)) : 0;
      const o = n * 4;
      tufts[o] = x;
      tufts[o + 1] = GROUND - 0.02;
      tufts[o + 2] = z;
      tufts[o + 3] = height * (0.72 + 0.5 * a) * Math.min(1, 0.5 + edge * 1.2) * open * (bloom ? 1.25 : 1);
      looks[o] = a * 6.28 + i;
      looks[o + 1] = Math.max(0, s.rnd(c, i * 5 + 1004) * 1.3 - 0.75);
      looks[o + 2] = s.rnd(c, i * 5 + 1003);
      looks[o + 3] = bloom;
      n++;
    }
  }
  // Shuffled, because a distant lawn draws only the first tufts.
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(s.rnd(region.cells[0]!, i + 90000) * (i + 1));
    for (const list of [tufts, looks]) for (let k = 0; k < 4; k++) [list[i * 4 + k], list[j * 4 + k]] = [list[j * 4 + k]!, list[i * 4 + k]!];
  }
  return { tufts: tufts.slice(0, n * 4), looks: looks.slice(0, n * 4) };
}

/** Lowest wall top around a region, in metres above the deck, for lamps that hang between the walls. */
function wallHeight(s: Stage, region: Region): number {
  let low = LEVELS;
  for (const [c, k] of region.rim) low = Math.min(low, Math.max(1, s.town.top(s.town.neighbor(c, k))));
  return levelTop(low) - DECK_Y;
}

export const courtyard: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  bed(s, region, WALK);
  const spot = openPoints(region)[0]!;
  const seed = s.rnd(spot.cell, 1);
  const wall = wallHeight(s, region);
  const height = Math.min(7.4, Math.max(5, wall * 0.95));
  const spread = Math.min(2.7, spot.clear * 0.86);

  s.beat(0.2, spot.x, GROUND, spot.z);
  greatTree(w, spot.x, GROUND, spot.z, height, spread, seed, [0x5f9a46, 0xd87a9a, 0x7da24a, 0x4c8a5c][Math.floor(seed * 4)]!, seed > 0.55 ? 0xffa030 : 0);

  const lampY = GROUND + height + 1.5;
  s.beat(0.75, spot.x, lampY, spot.z);
  growLamp(s, spot.x, lampY, spot.z, Math.min(1.5, spread * 0.62));
  w.emit(spot.x, GROUND + height * 0.3, spot.z, 0xffd8f0, 2);

  // Stones lead from the wall nearest a way in, round the tree, to a bench.
  const rim = [...region.rim].sort((a, b) => walkable(s, b) - walkable(s, a));
  const path: Circle[] = [];
  const [gc, gk] = rim[0]!;
  const [gx, gz] = middle(region, gc, gk, 0.5);
  s.beat(0.35, gx, GROUND, gz);
  w.stream('detail');
  const from = Math.atan2(gz - spot.z, gx - spot.x);
  const reach = Math.hypot(gx - spot.x, gz - spot.z);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const round = Math.min(reach, 1.55);
    const a = from + Math.max(0, t - 0.4) * 4.4;
    const d = t < 0.4 ? reach + (round - reach) * (t / 0.4) : round;
    const x = spot.x + Math.cos(a) * d;
    const z = spot.z + Math.sin(a) * d;
    const cell = grid.cellAt(x, z);
    if (!region.set.has(cell) || region.clearance(cell, x, z) < 0.5) continue;
    path.push({ x, z, r: 0.3 });
    stone(w, x, GROUND - 0.03, z, 0.34, 0.09, s.rnd(gc, i + 40));
  }

  const [bc, bk] = rim[rim.length - 1]!;
  const l = edgeIn(w, region.inset(bc, 0.35), bk, GROUND);
  const bx = l / 2;
  const benchAt = w.point(bx, 0, 0.45);
  s.beat(0.5, benchAt[0], GROUND, benchAt[2]);
  bench(w, bx, 0, 0.1);
  s.spot('seat', bx - 0.4, 0.45, 0.42);
  s.spot('seat', bx + 0.4, 0.45, 0.42);
  pathLight(s, bx + 1.15, 0, 0.35);
  w.frame(0, 0, 0);

  s.beat(0.6, spot.x, GROUND, spot.z);
  const keep: Circle[] = [{ x: spot.x, z: spot.z, r: 0.34 }, { x: benchAt[0], z: benchAt[2], r: 0.75 }];
  let planted = 0;
  for (const [c, k] of region.rim)
    for (const t of [0.18, 0.5, 0.82]) {
      const [x, z] = middle(region, c, k, WALK + 0.45, t);
      const q = s.rnd(c, k * 9 + t * 7 + 60);
      if (region.clearance(c, x, z) < WALK + 0.2 || Math.hypot(x - benchAt[0], z - benchAt[2]) < 1.3 || path.some((p) => Math.hypot(x - p.x, z - p.z) < 0.7)) continue;
      if (q < 0.4) fern(w, x, GROUND, z, q * 2, 1.5);
      else if (q < 0.55) bush(w, x, GROUND, z, q * 2, 0.95);
      else if (q < 0.8) flower(w, x, GROUND, z, q, 1.3, bloomOf(q * 7 % 1));
      else mushroomPatch(w, x, GROUND, z, q, 1.1);
      planted++;
    }
  if (planted) w.anchor('spores', spot.x, GROUND + 0.8, spot.z, spread, 0xb8ffd0);
  s.sow = () => sow(s, region, WALK, 0.36, keep, path);
};

/** 1 when a side can be walked through, i.e. there is a passage rather than a building behind it. */
const walkable = (s: Stage, [c, k]: readonly [number, number]): number => (s.town.has(s.town.neighbor(c, k), 1) ? 0 : 1);

/** Point `d` metres inside edge k of a cell, at t along it. */
function middle(region: Region, c: number, k: number, d: number, t = 0.5): [number, number] {
  const foot = region.inset(c, d);
  const j = (k + 1) & 3;
  return [foot[k * 2]! * (1 - t) + foot[j * 2]! * t, foot[k * 2 + 1]! * (1 - t) + foot[j * 2 + 1]! * t];
}

export const commons: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  bed(s, region, WALK);
  const points = openPoints(region);
  const pond = points[0]!;
  const pondR = Math.min(2.7, Math.max(1.5, pond.clear * 0.5));
  const keep: Circle[] = [{ x: pond.x, z: pond.z, r: pondR + 0.42 }];

  basin(s, pond.x, pond.z, pondR, s.rnd(pond.cell, 3));
  s.lives.push({ kind: 'koi', cells: region.cells, round: { x: pond.x, z: pond.z, r: pondR - 0.15 }, count: 5, size: [0.6, 0.85], y: [GROUND + 0.42, GROUND + 0.62] });

  // The path wanders from the two sides furthest apart, past the pond.
  const rim = region.rim.map(([c, k]) => ({ c, k, at: middle(region, c, k, WALK - 0.2) }));
  const gates = rim.filter(({ c, k }) => !s.town.has(s.town.neighbor(c, k), 1));
  const pool = gates.length > 1 ? gates : rim;
  let ends: [(typeof rim)[number], (typeof rim)[number]] = [pool[0]!, pool[0]!];
  let far = -1;
  for (const a of gates.length ? gates : rim)
    for (const b of pool.length > 1 ? pool : rim) {
      const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
      if (d > far) [far, ends] = [d, [a, b]];
    }
  const path = trail(s, region, ends, pond, pondR);

  // Trees keep a crown's width apart and off the path; the biggest stands where there is most air.
  const trees: { x: number; z: number; r: number }[] = [];
  const wanted = Math.min(9, 1 + Math.round(region.area / 75));
  for (const p of points) {
    if (trees.length >= wanted) break;
    const spread = Math.min(3.4, p.clear * 0.8) * (0.78 + 0.22 * s.rnd(p.cell, Math.round(p.x * 10)));
    if (spread < 1.5) break;
    if (Math.hypot(p.x - pond.x, p.z - pond.z) < pondR + 1.7) continue;
    if (trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < (t.r + spread) * 0.95)) continue;
    if (path.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.95)) continue;
    trees.push({ x: p.x, z: p.z, r: spread });
    keep.push({ x: p.x, z: p.z, r: 0.36 });
    const seed = s.rnd(p.cell, Math.round(p.x * 7) + 11);
    s.beat(0.25 + trees.length * 0.09, p.x, GROUND, p.z);
    const bloom = trees.length % 3 === 2;
    greatTree(w, p.x, GROUND, p.z, 4.2 + spread * 1.35, spread, seed, bloom ? 0xe58aa6 : [0x5f9a46, 0x7da24a, 0x4c8a5c][Math.floor(seed * 3)]!, !bloom && seed > 0.35 ? 0xffa030 : 0);
  }
  const lampTree = trees[0];
  if (lampTree) {
    const y = GROUND + 4.2 + lampTree.r * 1.35 + 1.4;
    s.beat(0.9, lampTree.x, y, lampTree.z);
    growLamp(s, lampTree.x, y, lampTree.z, 1.5);
  }
  if (points.some((p) => p.clear > 5)) growLamp(s, pond.x, GROUND + 7.5, pond.z, 1.15, 0xffd9a0);

  furnishPath(s, region, path, pond, pondR, keep);

  // Shrubs and flowers fill the edges.
  s.beat(0.65, f.x, GROUND, f.z);
  for (const [c, k] of region.rim)
    for (const t of [0.12, 0.34, 0.6, 0.86]) {
      const [x, z] = middle(region, c, k, WALK + 0.5, t);
      const q = s.rnd(c, k * 13 + t * 90);
      if (region.clearance(c, x, z) < WALK + 0.25 || [...path, ...keep].some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 0.55)) continue;
      if (q < 0.26) bush(w, x, GROUND, z, q * 3, 1.05);
      else if (q < 0.5) fern(w, x, GROUND, z, q * 2, 1.45);
      else if (q < 0.84) {
        for (let i = 0; i < 4; i++) flower(w, x + Math.cos(i * 2.2) * 0.35, GROUND, z + Math.sin(i * 2.2) * 0.35, (q + i * 0.21) % 1, 1.15, bloomOf((q * 5 + (i % 2) * 0.17) % 1));
      } else mushroomPatch(w, x, GROUND, z, q, 1.2, 4);
    }
  for (const c of f.cells) if (s.rnd(c, 5) > 0.55) w.anchor('spores', grid.centers[c * 2]!, GROUND + 0.9, grid.centers[c * 2 + 1]!, 2.5, 0xd8ffb0);
  for (const p of points.filter((p, i) => i % 5 === 0 && p.clear > 2.4 && keep.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > q.r + 1)).slice(0, 6)) {
    w.frame(p.x, GROUND, p.z);
    s.spot('stage', 0, 0, 0, 1.4, s.rnd(p.cell, 8) * 6.28);
  }
  w.frame(0, 0, 0);
  s.sow = () => sow(s, region, WALK, 0.42, keep, path);
};

/** Eight-sided tiled pond with a light column in the middle. */
function basin(s: Stage, x: number, z: number, radius: number, seed: number): void {
  const { w } = s;
  const n = 8;
  s.beat(0.1, x, GROUND, z);
  const p = (k: number, d: number): [number, number] => {
    const a = ((k + 0.5) / n) * Math.PI * 2 + seed;
    return [x + Math.cos(a) * d, z + Math.sin(a) * d];
  };
  const high = 0.46;
  const foot: number[] = [];
  for (let k = 0; k < n; k++) {
    const [ax, az] = p(k, radius + 0.3);
    const [bx, bz] = p(k + 1, radius + 0.3);
    foot.push(...p(k, radius));
    const l = Math.hypot(bx - ax, bz - az);
    w.stream('core').frame(bx, GROUND, bz, (ax - bx) / l, (az - bz) / l);
    w.surface(Mat.tile, k % 2 ? 0x2f7f9a : 0xe6dcc4, { wear: 0.3 }).rect(0, -0.1, l, high - 0.1);
    w.surface(Mat.concrete, 0xd8cdb4, { wear: 0.35 }).rect(-0.03, high - 0.1, l + 0.03, high, 0.05);
    const inner = 0.3 * 1.08;
    const cut = inner * Math.tan(Math.PI / n);
    w.quad([-0.03, high, 0.05], [l + 0.03, high, 0.05], [l - cut, high, -inner], [cut, high, -inner]);
    w.surface(Mat.tile, 0x1d5a70, { wear: 0.2 }).quad([l - cut, high - 0.22, -inner], [cut, high - 0.22, -inner], [cut, high, -inner], [l - cut, high, -inner]);
  }
  w.frame(0, 0, 0);
  s.pools.push({ kind: 'basin', corners: foot, y: GROUND + high - 0.16, open: Array.from({ length: n }, () => 0.4), color: 0x2ad8e0, glow: 0.85 });
  w.surface(Mat.concrete, 0xd8cdb4, { wear: 0.3 }).cylinder(x, GROUND, z, GROUND + 0.75, 0.24, 0.17, 8, 'none').cylinder(x, GROUND + 0.75, z, GROUND + 0.9, 0.2, 0.62, 10, 'none').cylinder(x, GROUND + 0.9, z, GROUND + 0.96, 0.62, 0.62, 10, 'top');
  w.surface(Mat.neon, 0x8af4ff, { glow: 0.3 }).cylinder(x, GROUND + 0.96, z, GROUND + 1.7, 0.09, 0.03, 8, 'top');
  s.pools.push({ kind: 'basin', corners: Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * 6.2832) * 0.54, z + Math.sin((k / n) * 6.2832) * 0.54]).flat(), y: GROUND + 0.975, open: Array.from({ length: n }, () => 1), color: 0x5af0ff, glow: 1 });
  // Four thin sheets fall from the bowl.
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + seed;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const at = (out: number, side: number): [number, number] => [x + c * out - d * side, z + d * out + c * side];
    s.pools.push({ kind: 'fall', corners: [...at(0.63, -0.12), ...at(0.63, 0.12), ...at(0.95, 0.15), ...at(0.95, -0.15)], y: 0, ys: [GROUND + 0.95, GROUND + 0.95, GROUND + high - 0.15, GROUND + high - 0.15], open: [1, 1, 1, 1], color: 0x7aeaff, glow: 0.5 });
  }
  w.light('point', x, GROUND + 1.1, z, { color: 0x5ae8ff, power: 180, w: 1.2 });
  w.emit(x + radius * 0.6, GROUND + 0.8, z, 0x2ad8e0, 2);
  w.emit(x - radius * 0.6, GROUND + 0.8, z, 0x2ad8e0, 2);
  s.glow(x, GROUND + 1.5, z, 0x8af4ff, 1.5, 0.35);
}

/** Pairs of stones along a curve through the cells between two sides, bent around the pond. */
function trail(s: Stage, region: Region, [a, b]: readonly { c: number; at: [number, number] }[], pond: { cell: number; x: number; z: number }, pondR: number): Circle[] {
  const { centers } = region.grid;
  const cells = [...region.path(a!.c, pond.cell), ...region.path(pond.cell, b!.c).slice(1)];
  const pts: [number, number][] = [a!.at, ...cells.map((c): [number, number] => [centers[c * 2]! + (s.rnd(c, 21) - 0.5) * 1.6, centers[c * 2 + 1]! + (s.rnd(c, 22) - 0.5) * 1.6]), b!.at];
  const { w } = s;
  const out: Circle[] = [];
  const at = (t: number): [number, number] => {
    const i = Math.min(pts.length - 2, Math.floor(t));
    const f = t - i;
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)]!, pts[i]!, pts[i + 1]!, pts[Math.min(pts.length - 1, i + 2)]!];
    const h = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f ** 3);
    return [h(0), h(1)];
  };
  let last: [number, number] = [1e9, 1e9];
  let n = 0;
  for (let t = 0; t <= pts.length - 1; t += 0.02) {
    let [x, z] = at(t);
    // Around the rim of the pond, not through it.
    const dx = x - pond.x;
    const dz = z - pond.z;
    const d = Math.hypot(dx, dz) || 1;
    const hold = pondR + 1.0;
    if (d < hold) [x, z] = [pond.x + (dx / d) * hold, pond.z + (dz / d) * hold];
    const step = Math.hypot(x - last[0], z - last[1]);
    if (step < 0.62) continue;
    if (n % 6 === 0) s.beat(0.2 + n * 0.012, x, GROUND, z);
    const [ux, uz] = n ? [(x - last[0]) / step, (z - last[1]) / step] : [1, 0];
    w.stream('detail');
    for (const side of [-1, 0, 1]) {
      const q = s.rnd(n * 3 + side + 900, 31);
      const px = x - uz * side * 0.55 + (q - 0.5) * 0.14 + ux * (side ? 0.28 : 0);
      const pz = z + ux * side * 0.55 + (q - 0.5) * 0.14 + uz * (side ? 0.28 : 0);
      const cell = region.grid.cellAt(px, pz);
      if (!region.set.has(cell)) continue;
      stone(w, px, GROUND - 0.03, pz, 0.29 + q * 0.05, 0.07, q, Mat.concrete, q > 0.5 ? 0xa8a292 : 0x8c8f8c);
    }
    out.push({ x, z, r: 0.82 });
    last = [x, z];
    n++;
  }
  return out;
}

/** Benches facing the pond and the path, lights every few steps. */
function furnishPath(s: Stage, region: Region, path: readonly Circle[], pond: { x: number; z: number }, pondR: number, keep: Circle[]): void {
  const { w } = s;
  const seat = (x: number, z: number, faceX: number, faceZ: number): boolean => {
    const cell = region.grid.cellAt(x, z);
    if (!region.set.has(cell) || region.clearance(cell, x, z) < WALK + 0.55) return false;
    if (keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 0.95) || path.some((p) => Math.hypot(p.x - x, p.z - z) < 1.25)) return false;
    s.beat(0.5, x, GROUND, z);
    // Local z faces what there is to see.
    const l = Math.hypot(faceX - x, faceZ - z) || 1;
    const [fx, fz] = [(faceX - x) / l, (faceZ - z) / l];
    w.frame(x, GROUND, z, fz, -fx);
    bench(w, 0, 0, -0.3, 0x7a5236);
    for (const side of [-0.42, 0.42]) s.spot('seat', side, 0.45, 0.02);
    pathLight(s, 1.15, 0, -0.2);
    w.frame(0, 0, 0);
    keep.push({ x, z, r: 0.8 });
    return true;
  };
  let around = 0;
  for (let i = 0; i < 12 && around < 2; i++) {
    const a = i * 2.4 + 0.6;
    if (seat(pond.x + Math.cos(a) * (pondR + 2.1), pond.z + Math.sin(a) * (pondR + 2.1), pond.x, pond.z)) around++;
  }
  for (let i = 4; i < path.length - 3; i += 7) {
    const p = path[i]!;
    const q = path[i + 1]!;
    const side = (i / 7) % 2 < 1 ? 1 : -1;
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const [nx, nz] = [(-(q.z - p.z) / l) * side, ((q.x - p.x) / l) * side];
    if (i % 2 === 0 && seat(p.x + nx * 1.75, p.z + nz * 1.75, p.x, p.z)) continue;
    const [x, z] = [p.x + nx * 1.05, p.z + nz * 1.05];
    if (keep.every((k) => Math.hypot(k.x - x, k.z - z) > k.r + 0.2)) pathLight(s, x, GROUND, z);
  }
}

/** Hot spring on a roof nobody can look into. */
export const terrace: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  const y = f.y;
  const spot = openPoints(region)[0]!;
  const deckIn = 0.7;
  for (const c of f.cells) w.stream('core').surface(Mat.wood, 0x8a6242, { wear: 0.4 }).slab(region.inset(c, deckIn), y + 0.05);

  // One organic pool following the roof's own outline.
  s.beat(0.15, spot.x, y, spot.z);
  const water = Math.min(2.1, spot.clear * 0.62);
  const rimStones = f.cells.length === 1 ? 13 : 16;
  const outline: number[] = [];
  const reach = (a: number): number => {
    let d = 0.4;
    while (d < 5.5) {
      const [x, z] = [spot.x + Math.cos(a) * (d + 0.15), spot.z + Math.sin(a) * (d + 0.15)];
      const c = grid.cellAt(x, z);
      if (!region.set.has(c) || region.clearance(c, x, z) < 1.75) break;
      d += 0.15;
    }
    return Math.max(Math.min(water, d), Math.min(d, 3.2));
  };
  const radii = Array.from({ length: rimStones }, (_, i) => reach((i / rimStones) * 6.2832));
  w.stream('core');
  radii.forEach((_, i) => {
    const a = (i / rimStones) * 6.2832;
    const r = (radii[i]! * 2 + radii[(i + 1) % rimStones]! + radii[(i + rimStones - 1) % rimStones]!) / 4;
    const [x, z] = [spot.x + Math.cos(a) * r, spot.z + Math.sin(a) * r];
    outline.push(x, z);
    const q = s.rnd(spot.cell, i + 70);
    stone(w, spot.x + Math.cos(a) * (r + 0.24), y, spot.z + Math.sin(a) * (r + 0.24), 0.36 + q * 0.14, 0.34 + q * 0.2, q, Mat.rock, q > 0.5 ? 0x6f7472 : 0x5a6163);
  });
  s.pools.push({ kind: 'basin', corners: outline, y: y + 0.3, open: radii.map(() => 0.35), color: 0x46f0d0, glow: 0.8 });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + s.rnd(spot.cell, 2) * 6;
    w.anchor('steam', spot.x + Math.cos(a) * 0.9, y + 0.4, spot.z + Math.sin(a) * 0.9, 1.7, 0xe8f6f4);
    w.frame(spot.x + Math.cos(a) * radii[0]! * 0.62, y + 0.05, spot.z + Math.sin(a) * radii[0]! * 0.62);
    s.spot('seat', 0, 0, 0, 0.6, Math.atan2(-Math.cos(a), -Math.sin(a)));
  }
  w.frame(0, 0, 0);
  w.light('point', spot.x, y + 0.5, spot.z, { color: 0x46f0d0, power: 160, w: 1.6 });

  // Lanterns, pine and bathing things around the edge.
  s.beat(0.45, f.x, y, f.z);
  let i = 0;
  for (const [c, k] of region.rim) {
    const l = edgeIn(w, region.inset(c, 0.42), k, y);
    const q = s.rnd(c, k + 30);
    i++;
    if (l < 1.2) continue;
    if (i % 3 === 1) {
      pathLight(s, l * 0.22, 0.05, 0.25, WARM);
      bonsai(w, l * 0.7, 0.05, 0.2, q, 1.7);
    } else if (i % 3 === 2) {
      // Stool, bucket and a folded towel.
      w.stream('detail').surface(Mat.wood, 0xb98a58).box(l * 0.4 - 0.2, 0.26, 0.1, l * 0.4 + 0.2, 0.32, 0.4, '').box(l * 0.4 - 0.17, 0.05, 0.14, l * 0.4 - 0.12, 0.26, 0.36, 't').box(l * 0.4 + 0.12, 0.05, 0.14, l * 0.4 + 0.17, 0.26, 0.36, 't');
      w.cylinder(l * 0.4 + 0.5, 0.05, 0.28, 0.3, 0.15, 0.18, 8, 'none');
      w.surface(Mat.fabric, 0xf0e6d8).box(l * 0.4 - 0.13, 0.32, 0.15, l * 0.4 + 0.13, 0.39, 0.35, 'b');
    } else {
      for (let j = 0; j < 5; j++) limb(w.stream('detail').surface(Mat.wood, 0x9aa860), [[l * 0.3 + j * 0.24, 0, 0.12], [l * 0.3 + j * 0.24, 1.15 + (j % 2) * 0.16, 0.12]], 0.075, 0.07, 6);
      fern(w, l * 0.3 + 1.4, 0.05, 0.3, q, 1.1);
    }
  }
  w.frame(0, 0, 0);
  if (spot.clear > 2.6) smallTree(w, spot.x + water + 0.9, y, spot.z, s.rnd(spot.cell, 9), 0.8, 0x4c8a5c, 0xff8ab0);
};

/** Water steps down a flight of roofs between planters. */
export const stair: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const steps = [...f.cells].reverse();
  steps.forEach((c, i) => {
    const level = s.town.top(c);
    const y = levelTop(level);
    const region = new Region(grid, [c]);
    const [cx, cz] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
    s.beat(0.08 * (steps.length - i), cx, y, cz);
    const down = steps[i + 1];
    const up = steps[i - 1];
    const edgeTo = (n: number | undefined) => [0, 1, 2, 3].find((k) => n !== undefined && grid.neighbors[c * 4 + k] === n);
    const ku = edgeTo(up);
    const kd = edgeTo(down);
    const mid = (k: number | undefined): [number, number] | null => (k === undefined ? null : middle(region, c, k, k === kd ? 0.35 : -0.3));
    const a = mid(ku) ?? [cx, cz];
    const b = mid(kd) ?? [cx, cz];
    // The channel runs from under the upper wall to the lower edge.
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 0.5) {
      const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const half = 0.42;
      const lane = (d: number, side: number): [number, number] => [a[0] + ux * d - uz * side, a[1] + uz * d + ux * side];
      s.pools.push({ kind: 'basin', corners: [...lane(0, -half), ...lane(l, -half), ...lane(l, half), ...lane(0, half)], y: y + 0.14, open: [0.5, 0.5, 0.5, 0.5], color: 0x4af0c0, glow: 0.6, flow: [ux * 1.6, uz * 1.6] });
      w.stream('core').frame(a[0], y, a[1], ux, uz).surface(Mat.rock, 0x7f8784, { wear: 0.6 });
      block(w, 0, 0, half, l, 0.24, half + 0.2, 0.04);
      block(w, 0, 0, -half - 0.2, l, 0.24, -half, 0.04);
      if (kd !== undefined) {
        const lip = lane(l + 0.02, 0);
        const drop = levelTop(level - 1) + 0.14;
        const out = 0.5;
        const p = (d: number, side: number): [number, number] => [lip[0] + ux * d - uz * side, lip[1] + uz * d + ux * side];
        s.pools.push({ kind: 'fall', corners: [...p(0, -half * 0.9), ...p(0, half * 0.9), ...p(out, half), ...p(out, -half)], y: 0, ys: [y + 0.16, y + 0.16, drop, drop], open: [1, 1, 1, 1], color: 0x8affe0, glow: 0.35 });
        w.emit(l + 0.6, -2.6, 0, 0x4af0c0, 1.4);
      }
      w.frame(0, 0, 0);
      w.emit((a[0] + b[0]) / 2, y + 0.6, (a[1] + b[1]) / 2, 0x4af0c0, 1.6);
    }
    // Planters fill the other sides.
    for (let k = 0; k < 4; k++) {
      if (k === ku || k === kd) continue;
      const len = edgeIn(w, region.inset(c, 0.55), k, y);
      if (len < 1) continue;
      const q = s.rnd(c, k + 3);
      w.stream('core').surface(Mat.rock, 0x6f7a74, { wear: 0.5 });
      block(w, 0.1, 0, 0.05, len - 0.1, 0.5, 0.75, 0.05);
      w.surface(Mat.soil, 0x4a3a2c).box(0.2, 0.4, 0.13, len - 0.2, 0.52, 0.67, 'lrbkf');
      const n = Math.max(2, Math.floor(len / 0.65));
      for (let j = 0; j < n; j++) {
        const x = 0.35 + ((len - 0.7) * j) / Math.max(1, n - 1);
        const t = (q + j * 0.37) % 1;
        if (t < 0.3) bush(w, x, 0.46, 0.4, t * 3, 0.8);
        else if (t < 0.55) fern(w, x, 0.46, 0.4, t, 1.15);
        else flower(w, x, 0.46, 0.4, t, 1.25, bloomOf((q * 3 + j * 0.13) % 1));
      }
      if (k % 2 === 0) smallTree(w, len * 0.5, 0.45, 0.4, q, 0.72, 0x6d9a3e, q > 0.5 ? 0xff8ab0 : 0);
      pathLight(s, len - 0.35, 0.5, 0.62, 0xd0ffb0);
    }
    w.frame(0, 0, 0);
  });
};

