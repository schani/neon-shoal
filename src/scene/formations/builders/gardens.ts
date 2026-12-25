import { Mat, type PropName } from '../../../engine';
import { DECK_Y, levelTop } from '../../../model';
import { LACQUERS } from '../../architecture/parts/common/colors';
import { centreFrame, edgeIn } from '../../architecture/parts/common/frames';
import { bulb, downlight, TUNGSTEN } from '../../architecture/parts/common/lamps';
import { block } from '../../architecture/parts/common/shapes';
import { bank, Beds, curve, Ground, type Pond, POND_LEVEL, type Track } from '../kit/garden';
import { lilies } from '../kit/harbour';
import { bankLamp, paperWall, stoneLantern } from '../kit/lamps';
import { flagstone, lathe, stain } from '../kit/shapes';
import { corners, openPoints, Region } from '../region';
import type { Builder, Sown, Stage } from '../stage';

/** Paved walk left along the buildings. */
const WALK = 0.95;
/** Walls stand this far behind a deck's edge. */
const WALL = -0.35;
/** Moonlight and mercury lamps. */
const COOL = 0xcfe2ff;

const MOSS = { mat: Mat.moss, tint: 0x46552f } as const;
const MUD = { mat: Mat.soil, tint: 0x4c4639 } as const;

type Side = readonly [cell: number, edge: number];

/** Whether a side can be walked through, i.e. there is a passage rather than a building behind it. */
const walkable = (s: Stage, [c, k]: Side): boolean => !s.town.has(s.town.neighbor(c, k), 1);

/** Point `d` metres inside edge k of a cell, at t along it. */
function middle(region: Region, [c, k]: Side, d: number, t = 0.5): [number, number] {
  const foot = region.inset(c, d);
  const j = (k + 1) & 3;
  return [foot[k * 2]! * (1 - t) + foot[j * 2]! * t, foot[k * 2 + 1]! * (1 - t) + foot[j * 2 + 1]! * t];
}

/** The two sides furthest apart, ways in first. */
function gates(s: Stage, region: Region): [Side, Side] {
  const open = region.rim.filter((e) => walkable(s, e));
  const from = open.length ? open : region.rim;
  const to = open.length > 1 ? open : region.rim;
  let best: [Side, Side] = [from[0]!, to[to.length - 1]!];
  let far = -1;
  for (const a of from)
    for (const b of to) {
      const [p, q] = [middle(region, a, 0), middle(region, b, 0)];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d > far) [far, best] = [d, [a, b]];
    }
  return best;
}

/** Path from side to side through the middles of the cells between, where people walk. */
function track(region: Region, [a, b]: readonly [Side, Side], half: number): Track {
  const { centers } = region.grid;
  const cells = region.path(a[0], b[0]);
  return { half, points: curve([middle(region, a, 0.1), ...cells.map((c): [number, number] => [centers[c * 2]!, centers[c * 2 + 1]!]), middle(region, b, 0.1)], 0.45) };
}

/** Pond where four cells meet or where there is most room, clear of the path. */
function findPond(region: Region, ground: Ground, want: number, seed: number): Pond | null {
  let best: Pond | null = null;
  for (const p of openPoints(region)) {
    const r = Math.min(want, (ground.offPath(p.x, p.z) - 0.35) / 1.22, (p.clear - ground.walk - 0.7) / 1.22);
    if (r > 0.95 && r > (best?.r ?? 0) + 0.05) best = { x: p.x, z: p.z, r, seed };
  }
  return best;
}

function pondWater(s: Stage, region: Region, p: Pond, fish: number, size: readonly [number, number]): void {
  const n = 18;
  const y = DECK_Y + POND_LEVEL;
  const rim = Array.from({ length: n }, (_, i) => {
    const a = (-i / n) * Math.PI * 2;
    return [p.x + Math.cos(a) * (bank(p, a) + 0.25), p.z + Math.sin(a) * (bank(p, a) + 0.25)];
  });
  s.pools.push({ kind: 'water', corners: rim.flat(), y, murk: 0.85 });
  s.lives.push({ kind: 'koi', cells: region.cells, round: { x: p.x, z: p.z, r: p.r * 0.8 }, count: fish, size, y: [y - 0.15, y - 0.11] });
  const a = p.seed * 6.28;
  if (p.r > 1.6) lilies(s, p.x + Math.cos(a) * p.r * 0.45, y + 0.012, p.z + Math.sin(a) * p.r * 0.45, p.seed, p.r * 0.32);
  s.w.frame(p.x, y, p.z);
  s.spot('pool', 0, 0, 0, p.r * 1.06);
}

/** One warm lamp leans over the water where nothing else stands, away from the path if it can. */
function lightPond(s: Stage, beds: Beds, p: Pond): void {
  const { w } = s;
  const spots = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const d = bank(p, a) + 0.22;
    return { a, x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
  }).filter((o) => beds.free(o.x, o.z, 0.12, 0.15, 0.7));
  const best = spots.sort((a, b) => beds.ground.offPath(b.x, b.z) - beds.ground.offPath(a.x, a.z))[0];
  if (!best) return;
  s.beat(0.4, best.x, DECK_Y, best.z);
  const [x, z] = [-Math.cos(best.a), -Math.sin(best.a)];
  w.frame(best.x, beds.y(best.x, best.z), best.z, z, -x);
  bankLamp(s, 1.3, Math.min(0.75, p.r * 0.6), 240 + 80 * p.r);
  w.frame(0, 0, 0);
  beds.take(best.x, best.z, 0.2);
}

/** Timber plank on two stones: seats two, facing local z. */
function plankBench(s: Stage): void {
  const { w } = s;
  w.stream('core').surface(Mat.rock, 0x8b8a84, { wear: 0.8 });
  for (const x of [-0.55, 0.55]) w.bevelBox(x - 0.13, -0.06, -0.16, x + 0.13, 0.36, 0.17, 0.05);
  w.surface(Mat.wood, 0x7c6a58, { wear: 0.7 }).bevelBox(-0.92, 0.36, -0.2, 0.92, 0.44, 0.2, 0.012);
  for (const x of [-0.42, 0.42]) s.spot('seat', x, 0.44, 0.02);
}

/** Hollowed stone fed by a bamboo spout, with its ladle. */
function basin(s: Stage, x: number, y: number, z: number, turn: number): void {
  const { w } = s;
  w.frame(x, y, z).push().rotate('y', turn);
  w.stream('core').surface(Mat.mossConcrete, 0x7f8078, { wear: 0.9 });
  lathe(w, 0, 0, 0, [[0.3, -0.05], [0.36, 0.1], [0.37, 0.3], [0.33, 0.42], [0.27, 0.44], [0.22, 0.4], [0.19, 0.3]], 11);
  w.cylinder(0, 0.2, 0, 0.3, 0.2, 0.2, 11, 'top');
  w.stream('detail').surface(Mat.wood, 0x8f8a58, { wear: 0.5 });
  w.tube([[0.5, -0.05, 0], [0.5, 0.92, 0]], 0.045, 8);
  w.tube([[0.56, 0.84, 0], [0.12, 0.7, 0]], 0.028, 7);
  w.tube([[-0.36, 0.47, 0.12], [0.3, 0.47, -0.06]], 0.011, 5);
  w.cylinder(-0.36, 0.44, 0.12, 0.51, 0.04, 0.045, 8, 'none');
  const at = (dx: number, dz: number): [number, number] => {
    const [px, , pz] = w.point(dx, 0, dz);
    return [px, pz];
  };
  s.pools.push({ kind: 'water', corners: Array.from({ length: 10 }, (_, i) => at(Math.cos((-i / 10) * 6.2832) * 0.25, Math.sin((-i / 10) * 6.2832) * 0.25)).flat(), y: y + 0.4, murk: 0.15, flow: [0.12, 0.05] });
  s.pools.push({ kind: 'fall', corners: [...at(0.11, -0.014), ...at(0.11, 0.014), ...at(0.08, 0.02), ...at(0.08, -0.02)], ys: [y + 0.69, y + 0.69, y + 0.4, y + 0.4] });
  w.pop();
}

/** Lamp on the wall of a side, high up and aimed at a point: moonlight for a garden. */
function moonlight(s: Stage, region: Region, side: Side, to: readonly [number, number, number], candela: number): void {
  const { w } = s;
  const wall = levelTop(Math.max(1, s.town.top(s.town.neighbor(...side)))) - DECK_Y;
  const l = edgeIn(w, corners(region.grid, side[0]), side[1], DECK_Y);
  const y = Math.min(wall - 0.5, 6.4);
  const [ox, oy, oz] = w.point(l * 0.35, y, WALL + 0.35);
  const d = [to[0] - ox, to[1] - oy, to[2] - oz] as const;
  const face = Math.atan2(d[0], d[2]);
  w.prop('flood_light_wall', l * 0.35, y, WALL, { glow: 1, tint: 0xffffff, wear: 0.7 });
  w.frame(ox, oy, oz, Math.cos(face), -Math.sin(face));
  w.light('spot', 0, 0, 0, { color: COOL, power: candela, dir: [0, d[1], Math.hypot(d[0], d[2])], angle: 0.52, w: 0.22, range: 18, shadow: 1 });
  w.frame(0, 0, 0);
}

export function* courtyard(s: Stage): Generator<void> {
  const { w, formation: f } = s;
  const region = new Region(s.town.grid, f.cells);
  const ways = gates(s, region);
  const path = track(region, ways, 0.55);
  const seed = s.rnd(f.cells[0]!, 1);
  const flat = new Ground(region, WALK, 0.3, [path], null);
  const pond = region.area > 55 ? findPond(region, flat, 1.9, seed) : null;
  const ground = new Ground(region, WALK, 0.3, [path], pond);
  const beds = new Beds(s, ground);
  yield* ground.draw(s, MOSS.mat, MOSS.tint, MUD);
  yield* ground.kerb(s);
  ground.pave(s, path, Mat.gravel, 0xb4aca0);
  if (pond) pondWater(s, region, pond, Math.round(pond.r * 3), [0.35, 0.52]);

  // Stepping stones in the gravel.
  const [gx, gz] = path.points[0]!;
  s.beat(0.25, gx, DECK_Y, gz);
  w.stream('core').surface(Mat.rock, 0x9c9a94, { wear: 0.5 });
  for (let i = 1; i < path.points.length - 1; i++) {
    const [x, z] = path.points[i]!;
    const q = s.rnd(f.cells[0]!, i + 40);
    if (region.clearance(region.grid.cellAt(x, z), x, z) < WALK - 0.1) continue;
    flagstone(w, x + (q - 0.5) * 0.26, DECK_Y + 0.03, z + (q * 7 % 1 - 0.5) * 0.26, 0.2 + 0.06 * q, 0.06, q);
  }

  // The wall of paper closes the view from the way in.
  const [ex, ez] = middle(region, ways[0], WALK);
  const backs = region.rim.filter((e) => e !== ways[0] && e !== ways[1] && !walkable(s, e));
  const back = backs.sort((a, b) => {
    const d = (e: Side) => {
      const [x, z] = middle(region, e, WALK);
      return Math.hypot(x - ex, z - ez);
    };
    return d(b) - d(a);
  })[0];
  if (back) {
    const l = edgeIn(w, region.inset(back[0], WALK + 0.12), back[1], DECK_Y + 0.06);
    const half = Math.min(1.75, l / 2 - 0.1);
    const [px, , pz] = w.point(l / 2, 0, 0);
    s.beat(0.35, px, DECK_Y, pz);
    paperWall(s, l / 2 - half, l / 2 + half, 2.05);
    for (const t of [-0.8, 0, 0.8]) beds.take(...flat2(w.point(l / 2 + half * t, 0, 0)), 0.32);
    // Stems and leaves stand against it.
    const stems: readonly (readonly [PropName, along: number, out: number, scale: number])[] = [
      ['pachira_tall', 0.72, 0.42, 1.05], ['shrub_dry', -0.8, 0.5, 1.15], ['grass_tall', 0.36, 0.4, 1.7], ['grass_tall', -0.42, 0.36, 1.5], ['fern_large', -0.6, 0.85, 1.05], ['fern_large', 0.95, 0.8, 1.1],
      ['grass_tall', 0.1, 0.55, 1.2], ['shrub', -1.12, 0.35, 1], ['shrub_dry', 1.1, 0.4, 1], ['fern', 0.45, 0.9, 1.1], ['fern', -0.2, 0.95, 0.9],
    ];
    const at = stems.map(([, along, out]) => flat2(w.point(l / 2 + half * along, 0, out)));
    stems.forEach(([name, , , scale], i) => {
      const [x, z] = at[i]!;
      if (beds.free(x, z, 0.1, 0.12, 0.5)) beds.put(name, x, z, { scale, seed: s.rnd(back[0], i + 90), r: 0.2 });
    });
  }

  // One leaning tree with its stones and lantern.
  const points = openPoints(region).filter((p) => p.clear > WALK + 0.7);
  const tree = points.filter((p) => beds.free(p.x, p.z, 0.35, 0.45)).sort((a, b) => ground.offPath(b.x, b.z) - ground.offPath(a.x, a.z))[0];
  if (tree) {
    s.beat(0.45, tree.x, DECK_Y, tree.z);
    beds.put('tree_gnarled', tree.x, tree.z, { scale: 0.98 + 0.25 * seed, seed, sink: 0.08, r: 0.45 });
    beds.rocks(tree.x + 0.9, tree.z + 0.5, seed, 0.85);
    const lit = backs.find((e) => e !== back) ?? ways[1];
    moonlight(s, region, lit, [tree.x, DECK_Y + 1.6, tree.z], 2600);
  }
  const near = (x: number, z: number, r0: number, r1: number, size: number, salt: number): [number, number] | null => {
    for (let i = 0; i < 24; i++) {
      const a = s.rnd(f.cells[0]!, salt + i) * 6.28;
      const d = r0 + ((r1 - r0) * i) / 24;
      const [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
      if (beds.free(px, pz, size, 0.18)) return [px, pz];
    }
    return null;
  };
  const [mx, mz] = path.points[Math.floor(path.points.length / 2)]!;
  const lamp = near(pond?.x ?? mx, pond?.z ?? mz, pond ? pond.r + 0.5 : 1, 3.5, 0.3, 140);
  if (lamp) {
    s.beat(0.55, lamp[0], DECK_Y, lamp[1]);
    stoneLantern(s, lamp[0], beds.y(...lamp) - 0.03, lamp[1], 1, seed * 6);
    beds.take(...lamp, 0.36);
  }
  if (pond) lightPond(s, beds, pond);
  const bowl = near(gx, gz, 1.6, 3.6, 0.42, 170);
  if (bowl) {
    s.beat(0.6, bowl[0], DECK_Y, bowl[1]);
    basin(s, bowl[0], beds.y(...bowl), bowl[1], Math.atan2(-(mz - bowl[1]), mx - bowl[0]) + 2.2);
    beds.take(...bowl, 0.6);
    w.frame(0, 0, 0);
  }
  const rest = near(mx, mz, 1.1, 3, 0.5, 200);
  if (rest) {
    const face = tree ? Math.atan2(tree.x - rest[0], tree.z - rest[1]) : 0;
    s.beat(0.5, rest[0], DECK_Y, rest[1]);
    w.frame(rest[0], beds.y(...rest), rest[1], Math.cos(face), -Math.sin(face));
    plankBench(s);
    w.prop('teapot', -0.02, 0.44, 0.02, { yaw: 1.2 }).prop('teacup', 0.12, 0.44, 0.08);
    w.frame(0, 0, 0);
    beds.take(...rest, 0.85);
  }

  s.beat(0.65, f.x, DECK_Y, f.z);
  if (pond) beds.shore(pond, ['grass_tall', 'fern', 'anthurium_small']);
  yield* beds.plant(1.5, ['shrub', 'pachira', 'fern_large', 'shrub_dry', 'fern_large'], ['fern_large', 'fern', 'anthurium', 'fern', 'calathea'], ['grass_clump', 'fern', 'weeds', 'grass_clump']);
  w.frame(0, 0, 0);
}

const flat2 = ([x, , z]: readonly [number, number, number]): [number, number] => [x, z];

/** Blades for the lawn between the plantings: long, uneven, thin where people walk. In an order without pattern, because a distant lawn draws only the first of them. */
function* sow(s: Stage, beds: Beds, height: number): Generator<void, Sown> {
  const { ground } = beds;
  const { region } = ground;
  const { cells, area } = region;
  const all = cells.length * Math.round((area / cells.length) * Math.min(42, 17000 / area));
  const tufts = new Float32Array(all * 4);
  const looks = new Float32Array(all * 3);
  const stones = beds.taken.filter((t) => t.r > 0.4);
  const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
  let stride = Math.floor(all * 0.618);
  while (common(all, stride) > 1) stride++;
  let n = 0;
  for (let k = 0; k < all; k++) {
    if (k % 1200 === 1199) yield;
    const i = (k * stride) % all;
    const c = cells[i % cells.length]!;
    const [x, z] = region.at(c, s.rnd(c, i * 5 + 1000), s.rnd(c, i * 5 + 1001));
    const edge = region.clearance(c, x, z) - ground.walk;
    if (edge < 0.06) continue;
    const off = ground.offPath(x, z, c);
    if (off < 0.1 || ground.offPond(x, z) < 0.12) continue;
    if (stones.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r * 0.7) ** 2)) continue;
    const a = s.rnd(c, i * 5 + 1002);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.55 + 1.3 + Math.sin(z * 0.61));
    const y = ground.height(c, x, z, edge);
    tufts.set([x, DECK_Y + y - 0.015, z, height * (0.45 + 0.55 * a) * (0.6 + 0.8 * patch) * Math.min(1, 0.35 + off * 0.5)], n * 4);
    looks.set([a * 6.28 + i, Math.max(0, s.rnd(c, i * 5 + 1004) * 1.4 - 0.8), s.rnd(c, i * 5 + 1003)], n * 3);
    n++;
  }
  return { tufts: tufts.slice(0, n * 4), looks: looks.slice(0, n * 3) };
}

export function* commons(s: Stage): Generator<void> {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  const ways = gates(s, region);
  const path = track(region, ways, 0.85);
  const seed = s.rnd(f.cells[0]!, 3);
  const pond = findPond(region, new Ground(region, WALK, 0.32, [path], null), 3.4, seed);
  const ground = new Ground(region, WALK, 0.32, [path], pond);
  const beds = new Beds(s, ground);
  yield* ground.draw(s, Mat.moss, 0x1c3016, MUD);
  yield* ground.kerb(s);
  ground.pave(s, path, Mat.gravel, 0xa79d8e);
  if (pond) {
    pondWater(s, region, pond, Math.round(pond.r * 3.4), [0.4, 0.62]);
    beds.rocks(pond.x + pond.r + 0.7, pond.z + 0.4, seed, 1.15);
  }

  if (pond) {
    // A lantern on the far bank, so that the water has something to mirror.
    const a = Math.atan2(pond.z - path.points[Math.floor(path.points.length / 2)]![1], pond.x - path.points[Math.floor(path.points.length / 2)]![0]) + 0.5;
    const d = bank(pond, a) + 0.55;
    const [x, z] = [pond.x + Math.cos(a) * d, pond.z + Math.sin(a) * d];
    if (beds.free(x, z, 0.3, 0.1, 0.7)) {
      s.beat(0.35, x, DECK_Y, z);
      stoneLantern(s, x, beds.y(x, z) - 0.04, z, 1.15, a);
      beds.take(x, z, 0.4);
    }
    lightPond(s, beds, pond);
  }

  // Street lamps along the path; the rest stays dark.
  let lamps = 0;
  const step = Math.max(9, Math.round(path.points.length / Math.max(1, Math.round((path.points.length * 0.45) / 9))));
  for (let i = Math.floor(step / 2); i < path.points.length - 2; i += step) {
    const [x, z] = path.points[i]!;
    const [nx, nz] = path.points[i + 1]!;
    const l = Math.hypot(nx - x, nz - z) || 1;
    const side = lamps % 2 ? 1 : -1;
    const [px, pz] = [x - ((nz - z) / l) * side * 1.25, z + ((nx - x) / l) * side * 1.25];
    if (!beds.free(px, pz, 0.2, 0.1)) continue;
    s.beat(0.2 + lamps * 0.08, px, DECK_Y, pz);
    beds.put('street_lamp_tall', px, pz, { yaw: Math.atan2(x - px, z - pz), sink: 0, r: 0.3 });
    w.frame(px, beds.y(px, pz), pz);
    w.stream('core').surface(Mat.neon, TUNGSTEN, { glow: 0.5 }).cylinder(0, 3.3, 0, 3.5, 0.07, 0.07, 8, 'both');
    downlight(w, 0, 3.45, 0, TUNGSTEN, 900, 1.25, { w: 0.3, shadow: 1 });
    bulb(w, 0, 3.6, 0, TUNGSTEN, 60, { w: 0.3 });
    lamps++;
  }

  // Benches look over the water or the path; somebody left a bicycle, somebody an umbrella.
  let benches = 0;
  const bench = (x: number, z: number, tx: number, tz: number): boolean => {
    if (!beds.free(x, z, 0.75, 0.2)) return false;
    const face = Math.atan2(tx - x, tz - z);
    s.beat(0.4, x, DECK_Y, z);
    w.frame(x, beds.y(x, z) - 0.02, z, Math.cos(face), -Math.sin(face)).prop('bench_street', 0, 0, 0, { seed: s.rnd(benches, 9), wear: 0.7 });
    for (const e of [-0.72, 0, 0.72]) s.spot('seat', e, 0.45, 0.05);
    if (benches === 0) w.prop('bicycle', 1.75, 0.02, 0.1, { yaw: 1.9, tint: LACQUERS[2], wear: 0.6 });
    if (benches === 1) w.prop('umbrella', -1.4, 0.05, 0.35, { yaw: 0.6 });
    if (benches === 2) w.prop('statue_cat', 0.95, 0.46, 0, { yaw: -0.4 });
    beds.take(x, z, 1.3);
    benches++;
    return true;
  };
  if (pond)
    for (let i = 0; i < 14 && benches < 2; i++) {
      const a = i * 2.4 + seed * 6;
      bench(pond.x + Math.cos(a) * (bank(pond, a) + 1.5), pond.z + Math.sin(a) * (bank(pond, a) + 1.5), pond.x, pond.z);
    }
  for (let i = 6; i < path.points.length - 4 && benches < 4; i += 5) {
    const [x, z] = path.points[i]!;
    const [nx, nz] = path.points[i + 1]!;
    const l = Math.hypot(nx - x, nz - z) || 1;
    const side = i % 2 ? 1 : -1;
    if (bench(x - ((nz - z) / l) * side * 1.6, z + ((nx - x) / l) * side * 1.6, x, z)) i += 12;
  }

  // Old trees stand at the edges and where cells meet, a crown's width apart.
  const trees: { x: number; z: number; r: number }[] = [];
  for (const p of openPoints(region).sort((a, b) => Math.abs(a.clear - 3.2) - Math.abs(b.clear - 3.2) || a.x - b.x)) {
    if (trees.length >= 2 + region.area / 120) break;
    if (p.clear < WALK + 1 || !beds.free(p.x, p.z, 0.5, 0.5)) continue;
    const q = s.rnd(p.cell, Math.round(p.x * 7) + 11);
    const big = p.clear > 2.8;
    if (trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < (big ? 4.6 : 3.4))) continue;
    trees.push({ x: p.x, z: p.z, r: 2 });
    s.beat(0.25 + trees.length * 0.07, p.x, DECK_Y, p.z);
    beds.put(big ? (q > 0.7 ? 'tree_gnarled' : 'tree_broad') : 'tree_slender', p.x, p.z, { scale: (big ? 1.25 : 1.1) + 0.35 * q, seed: q, sink: 0.06, r: 0.55 });
    if (q < 0.4) beds.put('roots', p.x + 0.3, p.z, { scale: 0.7, seed: q, r: 0.4 });
  }

  // The one cold light: a drinks machine humming against a wall.
  const wall = region.rim.filter((e) => !walkable(s, e)).sort((a, b) => s.rnd(a[0], a[1] + 9) - s.rnd(b[0], b[1] + 9))[0];
  if (wall) {
    const l = edgeIn(w, corners(grid, wall[0]), wall[1], DECK_Y);
    s.beat(0.5, ...w.point(l * 0.5, 0, 0));
    w.prop('vending_machine', l * 0.5, 0, WALL + 0.42, { glow: 1, seed, wear: 0.6 }).prop('trash_can', l * 0.5 + 0.95, 0, WALL + 0.4, { wear: 0.8 });
    w.light('rect', l * 0.5, 1.15, WALL + 0.82, { color: 0xe4efff, power: 420, w: 0.85, h: 1.2, shadow: 0.8 });
    stain(w, 'puddle', l * 0.5, 0.8, 1.6, 1, 0, { seed });
    w.frame(0, 0, 0);
  }

  s.beat(0.6, f.x, DECK_Y, f.z);
  if (pond) beds.shore(pond, ['grass_tall', 'grass_tall', 'fern_large', 'anthurium']);
  yield* beds.plant(0.85, ['shrub_tall', 'shrub', 'shrub_dry', 'shrub', 'fern_large'], ['fern_large', 'grass_tall', 'anthurium', 'fern'], ['grass_tall', 'weeds', 'grass_clump', 'fern']);
  for (const p of openPoints(region).filter((p, i) => i % 5 === 0 && beds.free(p.x, p.z, 0.8, 0.4)).slice(0, 6)) {
    w.frame(p.x, beds.y(p.x, p.z), p.z);
    s.spot('stage', 0, 0, 0, 1.4, s.rnd(p.cell, 8) * 6.28);
  }
  w.frame(0, 0, 0);
  s.sow = sow(s, beds, 0.26);
}

/** Warm lamp on a wall beside the bath, square to the paper lamp, so that faces read against it. */
function keyLight(s: Stage, region: Region, x: number, z: number): void {
  const { w, formation: f } = s;
  const facing = ([c, k]: Side): number => {
    const [ax, az, bx, bz] = [...middle(region, [c, k], 0, 0), ...middle(region, [c, k], 0, 1)] as const;
    return Math.atan2(bz - az, bx - ax);
  };
  const back = region.rim.find((e) => edgeIn(w, region.inset(e[0], 0.3), e[1], f.y) >= 1.4);
  const walls = region.rim.filter(([c, k]) => s.town.has(s.town.neighbor(c, k), f.level + 1));
  if (!back || !walls.length) return;
  const cost = (e: Side): number => {
    const [mx, mz] = middle(region, e, 0);
    return Math.hypot(mx - x, mz - z) + 4 * Math.abs(Math.cos(facing(e) - facing(back)));
  };
  const side = walls.sort((a, b) => cost(a) - cost(b))[0]!;
  const l = edgeIn(w, corners(region.grid, side[0]), side[1], f.y);
  const [ox, , oz] = w.point(l / 2, 0, WALL + 0.24);
  const d = Math.hypot(x - ox, z - oz) || 1;
  w.prop('wall_lamp_shade', l / 2, 2.35, WALL, { glow: 1, wear: 0.7 });
  w.frame(ox, f.y + 2.3, oz, (z - oz) / d, (ox - x) / d);
  w.light('spot', 0, 0, 0, { color: TUNGSTEN, power: Math.min(3200, 700 + 120 * d * d), dir: [0, -1.3, d], angle: 0.95, core: 0.35, w: 0.3, range: 6 + d, shadow: 1 });
}

/** Open-air bath on a roof nobody can look into. */
export const terrace: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  const y = f.y;
  for (const c of f.cells) w.stream('core').surface(Mat.planks, 0x9c8a76, { wear: 0.5 }).slab(region.inset(c, 0.42), y + 0.06);

  const spot = openPoints(region)[0]!;
  const { hx, hz } = centreFrame(w, corners(grid, spot.cell), y + 0.06);
  if (f.cells.length > 1) {
    const [[ox, , oz], [px, , pz]] = [w.point(0, 0, 0), w.point(1, 0, 0)];
    w.frame(spot.x, y + 0.06, spot.z, px - ox, pz - oz);
  }
  const [bx, bz] = [Math.min(1.75, hx - 1.05), Math.min(1.3, hz - 1.05)];
  s.beat(0.1, spot.x, y, spot.z);
  // Tub of dark stone with a coping of worn timber.
  const rim = 0.56;
  w.stream('core').surface(Mat.rock, 0x8d8f8c, { wear: 0.7 });
  for (const [x0, z0, x1, z1] of [[-bx - 0.24, bz, bx + 0.24, bz + 0.24], [-bx - 0.24, -bz - 0.24, bx + 0.24, -bz], [-bx - 0.24, -bz, -bx, bz], [bx, -bz, bx + 0.24, bz]] as const) w.box(x0, 0, z0, x1, rim, z1, 'b');
  w.surface(Mat.wood, 0x8a745c, { wear: 0.55 });
  for (const e of [-1, 1]) {
    w.push().translate(0, rim, e * (bz + 0.12));
    block(w, -bx - 0.32, 0, -0.19, bx + 0.32, 0.055, 0.19, 0.015);
    w.pop().push().translate(e * (bx + 0.12), rim, 0);
    block(w, -0.19, 0, -bz + 0.07, 0.19, 0.054, bz - 0.07, 0.015);
    w.pop();
  }
  w.surface(Mat.polishedStone, 0x98a39c).box(-bx, 0.02, -bz, bx, 0.03, bz, 'lrbkf');
  const at = (dx: number, dz: number): [number, number] => flat2(w.point(dx, 0, dz));
  s.pools.push({ kind: 'water', corners: [...at(-bx, bz), ...at(bx, bz), ...at(bx, -bz), ...at(-bx, -bz)], y: y + 0.06 + 0.5, murk: 0.02, flow: [0.03, 0.02] });
  w.light('point', -bx * 0.6, 0.2, -bz * 0.6, { color: TUNGSTEN, power: 300, w: 0.4, range: 6 });
  w.light('point', bx * 0.6, 0.2, bz * 0.2, { color: TUNGSTEN, power: 300, w: 0.4, range: 6 });
  for (const [dx, dz, size] of [[-0.65, -0.35, 0.9], [0.7, 0.3, 0.8], [0.05, -0.6, 0.7], [-0.1, 0.45, 0.85], [0.6, -0.5, 0.65]] as const) w.anchor('steam', dx * bx, 0.62, dz * bz, size, 0xeef2f2);
  // Feet in the water, sitting on the coping.
  for (const [dx, dz] of [[-1, 0.35], [1, -0.3], [-0.4, 1]] as const) s.spot('seat', dx * (bx + 0.1), rim + 0.055, dz * (bz + 0.1), 0.6, Math.atan2(-Math.trunc(dx), -Math.trunc(dz)));
  // Mossy stones at one end, hot water falling from between them.
  const g = -bz - 0.42;
  w.prop('rock_mossy_a', -bx * 0.55, -0.2, g - 0.1, { scale: 0.75, yaw: 0.4 }).prop('rock_mossy_b', bx * 0.35, -0.1, g, { scale: 0.8, yaw: 2 }).prop('rock_mossy_c', bx * 0.95, -0.05, g + 0.1, { scale: 0.8, yaw: 4 });
  w.stream('detail').surface(Mat.wood, 0x8f8a58, { wear: 0.5 }).tube([[0.02, 0.98, g - 0.15], [0.02, 0.86, -bz + 0.2]], 0.045, 8);
  s.pools.push({ kind: 'fall', corners: [...at(0, -bz + 0.21), ...at(0.04, -bz + 0.21), ...at(0.05, -bz + 0.3), ...at(-0.01, -bz + 0.3)], ys: [y + 0.9, y + 0.9, y + 0.56, y + 0.56] });
  s.spot('pool', 0, 0, 0, (Math.hypot(bx, bz) - 0.05) / 1.22);
  // Where they undressed and washed.
  w.prop('stool_wood', bx + 0.75, 0, 0.35, { yaw: 0.5 }).prop('bucket', bx + 0.7, 0, -0.35, { scale: 0.75, yaw: 2 }).prop('basket', -bx - 0.8, 0, 0.5, { yaw: 0.3, scale: 1.2 }).prop('bucket', -bx * 0.3, rim + 0.055, bz + 0.12, { scale: 0.5 });
  w.stream('detail').surface(Mat.fabric, 0xd9d2c4, { wear: 0.3 });
  for (const [x, yy, z] of [[bx + 0.75, 0.44, 0.35], [-bx - 0.8, 0.1, 0.5]] as const) w.bevelBox(x - 0.16, yy, z - 0.12, x + 0.16, yy + 0.07, z + 0.12, 0.025);
  w.prop('lantern_wood', bx + 0.12, rim + 0.055, bz + 0.1, { glow: 1, scale: 0.8 });
  w.stream('core').surface(Mat.neon, TUNGSTEN, { glow: 0.5 });
  lathe(w, bx + 0.12, rim + 0.16, bz + 0.1, [[0.012, 0], [0.018, 0.02], [0.009, 0.05], [0.001, 0.075]], 6);
  bulb(w, bx + 0.12, rim + 0.22, bz + 0.1, TUNGSTEN, 34, { mode: 2, w: 0.04 });

  // Reed screens and planting along the walls.
  s.beat(0.35, f.x, y, f.z);
  keyLight(s, region, spot.x, spot.z);
  let i = 0;
  for (const [c, k] of region.rim) {
    const l = edgeIn(w, region.inset(c, 0.3), k, y);
    const q = s.rnd(c, k + 30);
    if (l < 1.4 || i > 5) continue;
    if (i % 2 === 0) {
      const [x0, x1] = [l / 2 - Math.min(1.5, l / 2 - 0.2), l / 2 + Math.min(1.5, l / 2 - 0.2)];
      w.stream('core').surface(Mat.wood, 0x7a6a4c, { wear: 0.7 });
      const n = Math.round((x1 - x0) / 0.085);
      for (let j = 0; j < n; j++) {
        const h = 1.72 + 0.1 * Math.sin(j * 2.3 + q * 9);
        w.cylinder(x0 + ((x1 - x0) * (j + 0.5)) / n, 0.05, 0.05, h, 0.036, 0.034, 5, 'none');
      }
      w.stream('detail').surface(Mat.wood, 0x4a3c2c, { wear: 0.6 });
      for (const h of [0.35, 1, 1.6]) w.box(x0, h, 0.085, x1, h + 0.05, 0.115, '');
      if (i === 0) {
        // The dominant light: a paper lamp standing before the reeds, behind the steam.
        paperLamp(s, l / 2, 0.06, 0.42);
      }
      w.prop('fern_large', x0 + 0.3, 0.05, 0.45, { yaw: q * 6, scale: 0.8 });
    } else {
      w.prop('planter_box_long', l / 2, 0.05, 0.2, { wear: 0.8, scale: 1.1 }).prop(q > 0.5 ? 'shrub' : 'pachira', l / 2 - 0.2, 0.42, 0.2, { yaw: q * 6, scale: 0.8 }).prop('fern', l / 2 + 0.35, 0.44, 0.2, { yaw: q * 9 });
    }
    i++;
  }
  w.frame(0, 0, 0);
};

/** Floor lamp of paper on a timber frame, 0.95 m tall. */
function paperLamp(s: Stage, x: number, y: number, z: number): void {
  const { w } = s;
  const h = 0.13;
  w.stream('core').surface(Mat.tarp, 0xf0d9b0, { glow: 0.3 }).box(x - h, y + 0.12, z - h, x + h, y + 0.86, z + h, 'b');
  w.stream('detail').surface(Mat.wood, 0x2f251d, { wear: 0.5 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) w.box(x + dx * h - 0.012, y, z + dz * h - 0.012, x + dx * h + 0.012, y + 0.92, z + dz * h + 0.012, 'b');
  for (const yy of [0.12, 0.49, 0.86]) for (const e of [-1, 1]) {
    w.box(x - h, y + yy - 0.008, z + e * h - 0.012, x + h, y + yy + 0.008, z + e * h + 0.012, 'lr');
    w.box(x + e * h - 0.012, y + yy - 0.008, z - h, x + e * h + 0.012, y + yy + 0.008, z + h, 'kf');
  }
  bulb(w, x, y + 0.5, z, TUNGSTEN, 130, { w: 0.3, shadow: 0.6 });
}

/** Water steps down a flight of roofs between planted troughs. */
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
    const edgeTo = (n: number | undefined) => [0, 1, 2, 3].find((k) => n !== undefined && grid.neighbors[c * 4 + k] === n);
    const ku = edgeTo(steps[i - 1]);
    const kd = edgeTo(steps[i + 1]);
    const mid = (k: number | undefined): [number, number] => (k === undefined ? [cx, cz] : middle(region, [c, k], k === kd ? 0.35 : -0.3));
    const [a, b] = [mid(ku), mid(kd)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 0.5) {
      const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const half = 0.34;
      const lane = (d: number, side: number): [number, number] => [a[0] + ux * d - uz * side, a[1] + uz * d + ux * side];
      // Cast channel, black with algae.
      w.stream('core').frame(a[0], y, a[1], ux, uz).surface(Mat.mossConcrete, 0x8d8c82, { wear: 0.8 });
      for (const e of [-1, 1]) w.push().translate(0, 0, e * (half + 0.1)).bevelBox(0, 0, -0.1, l, 0.3, 0.1, 0.02).pop();
      if (ku === undefined) w.bevelBox(-0.2, 0, -half - 0.2, 0, 0.3, half + 0.2, 0.02);
      if (kd === undefined) w.bevelBox(l, 0, -half - 0.2, l + 0.2, 0.3, half + 0.2, 0.02);
      w.surface(Mat.moss, 0x3c4030).box(0, 0.01, -half, l, 0.05, half, 'lrbkf');
      s.pools.push({ kind: 'water', corners: [...lane(0, half), ...lane(l, half), ...lane(l, -half), ...lane(0, -half)], y: y + 0.21, murk: 0.25, flow: [ux * 0.55, uz * 0.55] });
      for (const [d, e] of [[0.3, 1], [0.62, -1]] as const) w.prop(e > 0 ? 'rock_mossy_c' : 'rock_mossy_b', l * d, 0, e * (half + 0.45), { scale: 0.45, yaw: d * 9 });
      if (kd !== undefined) {
        const foot = levelTop(s.town.top(steps[i + 1]!)) + 0.22;
        const out = 0.42;
        s.pools.push({ kind: 'fall', corners: [...lane(l + 0.02, -half * 0.92), ...lane(l + 0.02, half * 0.92), ...lane(l + out, half), ...lane(l + out, -half)], ys: [y + 0.22, y + 0.22, foot, foot] });
        w.prop('ivy_hanging', l - 0.02, 0.3, half + 0.55, { yaw: Math.PI / 2, scale: 1.1 }).prop('ivy_hanging', l - 0.02, 0.3, -half - 0.6, { yaw: Math.PI / 2, scale: 0.8 });
        // A lamp behind the falling water.
        w.light('point', l + 0.18, -1.2, 0, { color: TUNGSTEN, power: 70, w: 0.2, range: 6 });
      }
      w.frame(0, 0, 0);
    }
    for (let k = 0; k < 4; k++) {
      if (k === ku || k === kd) continue;
      const len = edgeIn(w, region.inset(c, 0.55), k, y);
      if (len < 1) continue;
      const q = s.rnd(c, k + 3);
      const [x0, x1] = [0.1, len - 0.1];
      const high = 0.55;
      w.stream('core').surface(Mat.castConcrete, 0xa09c92, { wear: 0.8 });
      for (const [p0, r0, p1, r1] of [[x0, 0.7, x1, 0.82], [x0, 0, x1, 0.12], [x0, 0.12, x0 + 0.12, 0.7], [x1 - 0.12, 0.12, x1, 0.7]] as const) w.bevelBox(p0, 0, r0, p1, high, r1, 0.018);
      w.surface(Mat.soil, 0x8a8074).box(x0 + 0.1, 0.3, 0.1, x1 - 0.1, high - 0.06, 0.72, 'lrbkf');
      const n = Math.max(2, Math.floor(len / 0.5));
      const list: readonly PropName[] = ['fern_large', 'shrub', 'anthurium', 'fern', 'grass_tall', 'fern_large', 'shrub_dry'];
      for (let j = 0; j < n; j++) {
        const x = 0.4 + ((len - 0.8) * j) / Math.max(1, n - 1);
        const t = (q + j * 0.37) % 1;
        w.prop(list[Math.floor(t * list.length)]!, x, high - 0.1, 0.36 + t * 0.12, { yaw: t * 20, scale: 0.7 + 0.35 * t, seed: t });
      }
      if (k % 2 === 0) w.prop('tree_slender', len * 0.5, high - 0.12, 0.4, { yaw: q * 6, scale: 0.62 + 0.2 * q, seed: q });
      w.prop('ivy_hanging', len * (0.25 + 0.5 * q), high, 0.83, { scale: 0.3 });
      // Step light set low in the trough.
      w.stream('detail').surface(Mat.neon, TUNGSTEN, { glow: 0.42 }).rect(len - 0.75, 0.2, len - 0.45, 0.25, 0.825);
      w.light('rect', len - 0.6, 0.22, 0.86, { color: TUNGSTEN, power: 2600, w: 0.3, h: 0.05, dir: [0, -0.6, 1] });
      w.decal('leak', len * 0.3, 0.02, len * 0.3 + 0.7, high, 0.82, { seed: q });
    }
    w.frame(0, 0, 0);
  });
};
