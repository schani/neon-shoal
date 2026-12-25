import { Mat, type MeshWriter } from '../../../../engine';
import { hash, KEEL_Y, type Town } from '../../../../model';
import type { QuayCtx, RoomCtx } from '../../context';
import { stretchAt } from './character';
import { shade } from './colors';
import { downlight, SODIUM, TUNGSTEN } from './lamps';
import { band, block, raised } from './shapes';

/** Poured concrete, granite courses, brick, driven sheet piles, or timber. */
type Build = 'cast' | 'granite' | 'brick' | 'steel' | 'timber';

export interface QuayLook {
  /** Kinds of wall found in this district. */
  builds: readonly Build[];
  wall: number;
  coping: number;
}

/** Sea level in the quay wall's frame. */
const SEA = -KEEL_Y;
/** Details end here; the water below is too murky to see any. */
const LOW = SEA - 2.6;

type Use = 'rocks' | 'steps' | 'ladder' | 'mooring' | 'tyres' | 'piles' | 'outfall' | 'pipe' | 'plain';

/** What one side of the quay is used for. The deck above keeps its railing clear of it. */
export function quayUse(c: RoomCtx, k: number): Use {
  if (c.homely < 1 && stretchAt(c.cx, c.cz, 24, 8) < 0.14) return 'rocks';
  return useOf(c.cell, k, c.homely === 1);
}

const USES = ['steps', 'ladder', 'mooring', 'tyres', 'piles', 'outfall', 'pipe'] as const;
/** A hamlet lives off the water. */
const useOf = (cell: number, k: number, hamlet: boolean): Use => {
  const r = hash(cell, k, 11, 33);
  return USES[(hamlet ? [0.3, 0.42, 0.75, 0.9, 1] : [0.09, 0.2, 0.4, 0.58, 0.7, 0.8, 0.88]).findIndex((v) => r < v)] ?? 'plain';
};

/** Room for a boat and its lines. */
const long = ({ grid: { quads, verts } }: Town, cell: number, k: number): boolean => {
  const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) & 3)]! * 2];
  return Math.hypot(verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!) > 4.9;
};

/** The first platform: a cell for a house and three around its corner towards `eye`, with a berth and steps to the water if possible. */
export function landingStage(town: Town, cell: number, eye: { x: number; z: number }): number[] {
  const { centers } = town.grid;
  const [cx, cz] = [centers[cell * 2]!, centers[cell * 2 + 1]!];
  const far = Math.hypot(eye.x - cx, eye.z - cz) || 1;
  const facing = (n: number) => {
    const [dx, dz] = [centers[n * 2]! - cx, centers[n * 2 + 1]! - cz];
    return (dx * (eye.x - cx) + dz * (eye.z - cz)) / ((Math.hypot(dx, dz) || 1) * far);
  };
  let best = [cell];
  let top = -Infinity;
  for (let k = 0; k < 4; k++)
    for (const j of [(k + 1) & 3, (k + 3) & 3]) {
      const [front, side] = [town.neighbor(cell, k), town.neighbor(cell, j)];
      const corner = [0, 1, 2, 3].map((e) => town.neighbor(front, e)).find((c) => c >= 0 && c !== cell && [0, 1, 2, 3].some((e) => town.neighbor(side, e) === c));
      if (front < 0 || side < 0 || corner === undefined) continue;
      const stage = [cell, front, side, corner];
      const uses = stage.slice(1).flatMap((c) => [0, 1, 2, 3].filter((e) => !stage.includes(town.neighbor(c, e)) && long(town, c, e)).map((e) => useOf(c, e, true)));
      const score = facing(stage[1]!) * 1.5 + facing(stage[2]!) + (uses.includes('mooring') ? 1 : 0) + (uses.includes('steps') ? 1 : 0);
      if (score > top) [top, best] = [score, stage];
    }
  return best;
}

/** Steps leave the quay this far along the wall, seen from the sea. */
export const stepsAt = (l: number): number => Math.max(1.1, l * 0.2);

/** Harbour wall with its capping, weed at the waterline and what boats need. */
export function standardQuay(w: MeshWriter, c: QuayCtx, custom: Partial<QuayLook> = {}): void {
  const look: QuayLook = { builds: ['cast', 'granite', 'brick'], wall: 0x76746e, coping: 0x85837d, ...custom };
  const { w: l, h } = c;
  const k = c.wall.edge;
  const build = look.builds[Math.floor(stretchAt(c.cx, c.cz, 30, 9) * look.builds.length)]!;
  w.stream('core').surface(Mat.mossConcrete, 0x2c332d, { wear: 1 }).rect(0, 0, l, LOW);
  const depth = spans(w, c, look, build);
  w.surface(build === 'timber' ? Mat.timber : Mat.concrete, build === 'timber' ? 0x5d5348 : look.coping, { wear: 0.85 });
  band(w, c, h - 0.4, h - 0.02, build === 'steel' ? 0.42 : 0.12, 0.025);
  tide(w, c, depth);
  const use = quayUse(c, k);
  const at = l * (0.3 + 0.4 * c.frnd(k, 12));
  const face = Math.max(depth(at), depth(at + 0.2), depth(at - 0.2));
  if (use === 'rocks') rocks(w, c);
  else if (use === 'steps' && l > 4.5) steps(w, c, look);
  else if (use === 'ladder') {
    ladder(w, at, h, face);
    ring(w, at + 0.9, SEA + 1.05, depth(at + 0.9));
  } else if (use === 'mooring' && l > 4.6) mooring(w, c, depth);
  else if (use === 'tyres') tyres(w, c, face);
  else if (use === 'piles') piles(w, c, face);
  else if (use === 'outfall') outfall(w, at, face);
  else if (use === 'pipe') {
    w.run('pipe_flange', [[at, h - 0.6, face], [at, h - 0.6, face + 0.25], [at, SEA - 0.8, face + 0.25]], { tint: 0x9a9a94, wear: 0.9, seed: c.frnd(k, 13) });
    w.decal('rust', at - 0.25, SEA, at + 0.25, h - 0.7, face);
  }
  if (use !== 'rocks' && c.frnd(k, 9) < 0.14) {
    const x = l * (c.frnd(k, 10) < 0.5 ? 0.12 : 0.88);
    const z = depth(x);
    const color = c.frnd(k, 14) < 0.5 ? SODIUM : TUNGSTEN;
    w.stream('detail').prop('wall_lamp_bulkhead', x, h - 0.66, z, { glow: 1, tint: color });
    downlight(w, x, h - 0.72, z + 0.16, color, 130, 1.25, { dir: [0, -1, 0.35] });
    w.decal('rust', x - 0.12, SEA + 0.2, x + 0.12, h - 0.85, z);
  }
}

/** Draws the wall from LOW to the capping between x0 and x1, and tells how far it stands out at x. */
type Wall = (w: MeshWriter, c: QuayCtx, look: QuayLook, x0: number, x1: number) => (x: number) => number;

/** What a breach was closed with. */
const REPAIRS: Record<Build, readonly Build[]> = {
  cast: ['steel', 'brick', 'granite'],
  granite: ['cast', 'cast', 'steel', 'brick'],
  brick: ['cast', 'steel', 'granite'],
  steel: ['cast', 'timber'],
  timber: ['cast', 'steel'],
};

/** The wall of this stretch, two times out of five with a length that was rebuilt another way between cast ribs. */
function spans(w: MeshWriter, c: QuayCtx, look: QuayLook, build: Build): (x: number) => number {
  const { w: l, h } = c;
  const r = (i: number) => c.frnd(c.wall.edge, 560 + i);
  const wide = 1.4 + r(1) * 1.8;
  if (r(0) > 0.42 || l < wide + 2.4) return WALLS[build](w, c, look, 0, l);
  const a = 0.6 + r(2) * (l - wide - 1.2);
  const b = a + wide;
  const other = REPAIRS[build][Math.floor(r(3) * REPAIRS[build].length)]!;
  const parts = [
    [0, WALLS[build](w, c, look, 0, a)],
    [a, WALLS[other](w, c, { ...look, wall: shade(look.wall, 0.12) }, a, b)],
    [b, WALLS[build](w, c, look, b, l)],
  ] as const;
  const out = Math.max(...parts.flatMap(([x, d], i) => [d(x + 0.01), d((parts[i + 1]?.[0] ?? l) - 0.01)])) + 0.05;
  w.stream('core').surface(Mat.concrete, shade(look.wall, 0.06), { wear: 0.9 });
  for (const x of [a, b]) w.box(x - 0.12, LOW, 0, x + 0.12, h - 0.38, out, 'ktb');
  w.box(a - 0.14, h - 0.48, 0, b + 0.14, h - 0.33, out + 0.02, 'k');
  return (x) => (Math.min(Math.abs(x - a), Math.abs(x - b)) < 0.12 ? out : parts.findLast(([from]) => x >= from)![1](x));
}

const cast: Wall = (w, c, look, x0, x1) => {
  const { h } = c;
  const l = x1 - x0;
  const k = c.wall.edge;
  const salt = Math.round(x0 * 7);
  const smooth = c.frnd(k, 580 + salt) < 0.35;
  w.stream('core').surface(smooth ? Mat.stainedConcrete : Mat.castConcrete, look.wall, { wear: 0.85 }).rect(x0, LOW, x1, h - 0.38, 0, [x0, LOW, x1, h - 0.38]);
  const n = Math.max(1, Math.round(l / (smooth ? 3.6 : 2.6)));
  w.surface(Mat.concrete, shade(look.wall, -0.7), { wear: 1 });
  for (let i = 0; i < n; i++) w.rect(x0 + (l * i) / n - 0.012, LOW, x0 + (l * i) / n + 0.012, h - 0.39, 0.003);
  for (let i = 0; i < n; i++) {
    const x = x0 + (l * (i + 0.5)) / n;
    const s = c.frnd(k, 20 + i + salt);
    // Weep hole and what it has left on the wall.
    if (s > 0.25) {
      w.stream('core').surface(Mat.rubber, 0x0a0b0b).rect(x - 0.05, h - 0.72, x + 0.05, h - 0.62, 0.004);
      w.decal('leak', x - 0.22 - s * 0.2, SEA + 0.1, x + 0.22 + s * 0.2, h - 0.64, 0, { seed: s });
    } else w.decal('patch', x - 0.5, SEA + 0.7, x + 0.3 + s, SEA + 1.5, 0.002, { seed: s * 4 });
    if (s > 0.5) w.decal('leak', x + 0.4, SEA + 0.4, x + 0.4 + s, h - 0.38, 0, { seed: 1 - s, opacity: 0.7 });
    else if (l > 2) w.decal('crack', x - 1, SEA + 0.2, x + 0.6, h - 0.5, 0, { seed: s });
  }
  return () => 0;
};

const granite: Wall = (w, c, look, x0, x1) => {
  const { h } = c;
  const l = x1 - x0;
  const k = c.wall.edge;
  const low = SEA - 0.5;
  w.stream('core').surface(Mat.rock, shade(look.wall, -0.35), { wear: 1 }).rect(x0, LOW, x1, low);
  w.surface(Mat.concrete, 0x2f2f2d, { wear: 1 }).rect(x0, low, x1, h - 0.38);
  let y = low;
  for (let r = 0; y < h - 0.5; r++) {
    // Courses of different heights, stones of different lengths.
    const top = Math.min(h - 0.4, y + 0.42 + 0.3 * c.frnd(k, 190 + r));
    for (let x = x0 - 0.9 * c.frnd(k, 196 + r), i = 0; x < x1; i++) {
      const s = c.frnd(k, 200 + r * 20 + i + Math.round(x0));
      const next = x + 0.75 + s * 0.85;
      const [a, b] = [Math.max(x0, x), Math.min(x1, next)];
      x = next;
      if (b - a < 0.1) continue;
      w.surface(s > 0.93 ? Mat.concrete : Mat.rock, shade(look.wall, (s - 0.5) * 0.24), { wear: 0.7 });
      raised(w, a + 0.008, y + 0.008, b - 0.008, top - 0.008, 0, 0.05 + ((s * 7) % 1) * 0.02, 0.018);
    }
    y = top;
  }
  for (let i = 0; i < 2; i++) {
    const s = c.frnd(k, 30 + i);
    w.decal('leak', x0 + (l - 0.7) * s, SEA + 0.1, x0 + (l - 0.7) * s + 0.7, h - 0.42, 0.07, { seed: s });
  }
  return () => 0.06;
};

/** Hard-burnt brick on a stone footing, bands of headers standing proud. */
const brick: Wall = (w, c, look, x0, x1) => {
  const { h } = c;
  const k = c.wall.edge;
  const s = c.frnd(k, 585);
  w.stream('core').surface(Mat.rock, shade(look.wall, -0.3), { wear: 1 }).box(x0, LOW, 0, x1, SEA + 0.35, 0.07, 'kblr');
  w.surface(s < 0.3 ? Mat.paintedBrick : Mat.brick, s < 0.3 ? 0x7f8078 : 0x6f5548, { wear: 1 }).rect(x0, SEA + 0.35, x1, h - 0.38, 0.02, [x0, 0, x1, h - 0.73 - SEA]);
  w.surface(Mat.brick, 0x5c463c, { wear: 1 });
  for (const y of [SEA + 0.95, SEA + 1.5]) w.box(x0, y, 0.02, x1, y + 0.075, 0.045, 'klr');
  for (let x = x0 + 0.6, i = 0; x < x1 - 0.8; x += 2.2, i++) w.decal(i % 2 ? 'moss' : 'leak', x, SEA + 0.3, x + 0.9, h - 0.4, 0.024, { seed: c.frnd(k, 586 + i) });
  return () => 0.07;
};

/** Trough-shaped piles, driven side by side. */
const steel: Wall = (w, c, _, x0, x1) => {
  const { h } = c;
  const l = x1 - x0;
  const k = c.wall.edge;
  const n = Math.max(1, Math.round(l / 1.15));
  const shape = [[0, 0.03], [0.36, 0.03], [0.5, 0.36], [0.86, 0.36], [1, 0.03]] as const;
  for (let i = 0; i < n; i++) {
    const s = c.frnd(k, 40 + i + Math.round(x0));
    w.stream('core').surface(s > 0.85 ? Mat.chippedPaint : Mat.rust, s < 0.5 ? 0x7a5a48 : s > 0.85 ? 0x3f4a4a : 0x64503f, { wear: 0.9 });
    for (let j = 0; j < 4; j++) {
      const [[a, za], [b, zb]] = [shape[j]!, shape[j + 1]!];
      const [p, q] = [x0 + (l * (i + a)) / n, x0 + (l * (i + b)) / n];
      w.quad([p, LOW, za], [q, LOW, zb], [q, h - 0.36, zb], [p, h - 0.36, za], [p, LOW, p + Math.hypot(q - p, zb - za), h]);
    }
    if (s > 0.6) w.decal('leak', x0 + (l * (i + 0.52)) / n, SEA, x0 + (l * (i + 0.84)) / n, h - 0.4, 0.36, { seed: s });
  }
  return (x) => {
    const u = Math.max(0, Math.min(0.999, (((x - x0) * n) / l) % 1));
    const j = shape.findIndex(([a]) => a > u) - 1;
    const [[a, za], [b, zb]] = [shape[j]!, shape[j + 1]!];
    return za + ((zb - za) * (u - a)) / (b - a);
  };
};

/** Boards behind round piles and a waling. */
const timber: Wall = (w, c, _, x0, x1) => {
  const { h } = c;
  const l = x1 - x0;
  const k = c.wall.edge;
  w.stream('core').surface(Mat.planks, 0x5a5048, { wear: 1 }).rect(x0, LOW, x1, h - 0.38);
  const n = Math.max(1, Math.round(l / 1.5));
  for (let i = 0; i < n; i++) {
    const s = c.frnd(k, 50 + i + Math.round(x0));
    const x = x0 + (l * (i + 0.3 + s * 0.4)) / n;
    w.surface(Mat.bark, shade(0x5c5046, (s - 0.5) * 0.3), { wear: 1 }).cylinder(x, LOW, 0.16, h - 0.4 + (s > 0.8 ? 0.55 : 0), 0.17, 0.14, 8, s > 0.8 ? 'top' : 'none');
  }
  w.surface(Mat.timber, 0x4e453c, { wear: 1 });
  block(w, x0, SEA + 0.75, 0.3, x1, SEA + 0.97, 0.44, 0.015);
  return () => 0.02;
};

const WALLS: Record<Build, Wall> = { cast, granite, brick, steel, timber };

/** Weed and barnacles between the tides, ragged at the top. */
function tide(w: MeshWriter, c: QuayCtx, depth: (x: number) => number): void {
  const { w: l } = c;
  const n = Math.max(6, Math.round(l / 0.24));
  const k = c.wall.edge;
  const strip = (out: number, low: (i: number) => number, high: (i: number) => number) => {
    const row = Array.from({ length: n + 1 }, (_, i) => {
      const x = (l * i) / n;
      const z = depth(x) + out;
      return [w.vertex(x, low(i), z, 0, 0, 1, x, low(i)), w.vertex(x, high(i), z - out * 0.8, 0, 0.1, 1, x, high(i))] as const;
    });
    for (let i = 0; i < n; i++) {
      w.tri(row[i]![0], row[i + 1]![0], row[i + 1]![1]);
      w.tri(row[i]![0], row[i + 1]![1], row[i]![1]);
    }
  };
  w.stream('core').surface(Mat.moss, 0x2a3122, { wear: 1 });
  strip(0.02, () => LOW, (i) => SEA + 0.24 + 0.07 * c.frnd(k, 400 + i));
  w.surface(Mat.gravel, 0x77746a, { wear: 1 });
  strip(0.03, (i) => SEA - 0.2 - 0.1 * c.frnd(k, 460 + i), (i) => SEA + 0.04 + 0.1 * c.frnd(k, 490 + i));
  for (let i = 0; i < Math.round(l / 2); i++) {
    const x = 1 + i * 2 + (c.frnd(k, 520 + i) - 0.5) * 0.8;
    if (x < l - 0.9) w.decal('moss', x - 0.9, SEA - 0.1, x + 0.9, SEA + 0.7 + c.frnd(k, 530 + i) * 0.4, depth(x) + 0.004, { seed: c.frnd(k, 540 + i) });
  }
}

function rocks(w: MeshWriter, c: QuayCtx): void {
  const k = c.wall.edge;
  const n = Math.max(2, Math.round(c.w / 1.7));
  w.stream('detail');
  for (let i = 0; i < n; i++) {
    const [s, t] = [c.frnd(k, 60 + i), c.frnd(k, 80 + i)];
    const name = (['rock_mossy_a', 'boulder', 'rock_mossy_b', 'boulder_block', 'rock_mossy_c'] as const)[Math.floor(s * 5)]!;
    w.prop(name, (c.w * (i + 0.5)) / n, SEA - 0.75 + t * 0.3, 0.5 + s * 0.9, { yaw: t * 6.3, scale: name.startsWith('boulder') ? 0.5 + t * 0.2 : 0.9 + t * 0.5, seed: s, tint: 0x9a9a92, wear: 0.9 });
  }
}

/** Mooring ring on a plate, with the rust it sheds. */
function ring(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').surface(Mat.rust, 0x5d4a3e, { wear: 1 }).box(x - 0.07, y - 0.07, z, x + 0.07, y + 0.07, z + 0.025, 'k');
  w.tube(Array.from({ length: 11 }, (_, i) => [x + Math.sin((i / 10) * 6.2832) * 0.1, y - 0.09 + Math.cos((i / 10) * 6.2832) * 0.1, z + 0.045] as const), 0.013, 5);
  w.decal('rust', x - 0.16, SEA + 0.1, x + 0.16, y - 0.05, z);
}

/** Rowing boat on two lines. */
function mooring(w: MeshWriter, c: QuayCtx, depth: (x: number) => number): void {
  const k = c.wall.edge;
  const m = c.w / 2;
  const s = c.frnd(k, 15);
  const [a, b] = [m - 2.1, m + 2.1];
  ring(w, a, SEA + 1.05, depth(a));
  ring(w, b, SEA + 1.05, depth(b));
  if (c.homely > 0) w.anchor('berth', m, SEA, 1.45);
  else w.stream('detail').prop('boat', m, SEA - 0.03, 1.45, { yaw: Math.PI / 2 + (s - 0.5) * 0.16, tint: [0xffffff, 0x8fa8b0, 0xb0806a][Math.floor(s * 3)]!, seed: s, wear: 0.8 });
  w.stream('detail').surface(Mat.fabric, 0x8d8068, { wear: 0.8 });
  w.cable([a, SEA + 0.9, depth(a) + 0.05], [m - 1.85, SEA + 0.52, 1.4], 0.22, 0.014, 5).cable([b, SEA + 0.9, depth(b) + 0.05], [m + 1.85, SEA + 0.5, 1.4], 0.3, 0.014, 5);
}

/** Old tyres on chains. */
function tyres(w: MeshWriter, c: QuayCtx, face: number): void {
  const k = c.wall.edge;
  const n = Math.max(2, Math.round(c.w / 1.9));
  for (let i = 0; i < n; i++) {
    const s = c.frnd(k, 90 + i);
    if (s < 0.12) continue;
    const x = (c.w * (i + 0.5)) / n + (s - 0.5) * 0.4;
    const y = SEA + 0.62 + s * 0.3;
    w.stream('detail').push().translate(x, y, face + 0.02).rotate('x', Math.PI / 2).prop('tyre', 0, 0, 0, { yaw: s * 6.3, scale: 1.05 + s * 0.35, seed: s, wear: 0.9 }).pop();
    w.surface(Mat.rust, 0x55463c, { wear: 1 });
    for (const e of [-0.13, 0.13]) w.tube([[x + e, y + 0.24, face + 0.1], [x + e * 1.4, c.h - 0.2, face + 0.13]], 0.011, 4);
  }
}

/** Squared timbers bolted to the wall for boats to rub against. */
function piles(w: MeshWriter, c: QuayCtx, face: number): void {
  const k = c.wall.edge;
  const n = Math.max(2, Math.round(c.w / 1.8));
  for (let i = 0; i < n; i++) {
    const s = c.frnd(k, 70 + i);
    const x = (c.w * (i + 0.5)) / n;
    w.stream('core').surface(Mat.timber, shade(0x5a4d41, (s - 0.5) * 0.3), { wear: 1 });
    block(w, x - 0.14, SEA - 1.6, face, x + 0.14, c.h + 0.1 - s * 0.35, face + 0.3, 0.025);
    w.stream('detail').surface(Mat.rust, 0x4c3f37, { wear: 1 });
    for (const y of [SEA + 0.45, SEA + 1.15]) w.box(x - 0.2, y, face, x + 0.2, y + 0.09, face + 0.315, 'k');
  }
}

function ladder(w: MeshWriter, x: number, h: number, face: number): void {
  const z = face + 0.16;
  w.stream('detail').surface(Mat.rust, 0x6f5a4b, { wear: 0.9 });
  for (const s of [-0.21, 0.21]) w.tube([[x + s, SEA - 0.9, z], [x + s, h + 0.72, z], [x + s, h + 0.86, z - 0.12], [x + s, h + 0.8, z - 0.42], [x + s, h, z - 0.46]], 0.021, 6);
  for (let y = SEA - 0.7; y < h; y += 0.3) w.tube([[x - 0.21, y, z], [x + 0.21, y, z]], 0.013, 5);
  for (const y of [SEA + 0.4, h - 0.55]) for (const s of [-0.21, 0.21]) w.box(x + s - 0.015, y, face, x + s + 0.015, y + 0.05, z, 'kf');
  w.decal('rust', x - 0.32, SEA, x + 0.32, h - 0.5, face);
}

/** Landing beside the quay, then a flight along the wall down into the water. */
function steps(w: MeshWriter, c: QuayCtx, look: QuayLook): void {
  const { h, w: l } = c;
  const wide = 1.1;
  const x0 = stepsAt(l);
  const n = 11;
  const rise = 0.168;
  const going = Math.min(0.3, (l - x0 - 0.2) / n);
  w.stream('core');
  for (let i = -1; i < n; i++) {
    const [a, b] = i < 0 ? [x0 - 1.1, x0] : [x0 + going * i, x0 + going * (i + 1)];
    const y = h - rise * (i + 1);
    const wet = y < SEA + 0.35;
    w.surface(wet ? Mat.mossConcrete : Mat.concrete, wet ? 0x3c4433 : shade(look.coping, -0.1), { wear: wet ? 1 : 0.8 });
    // Each step is a block from the sea floor up, its nosing a little worn.
    w.box(a, LOW, 0, b, y - 0.02, wide, i < 0 ? 'ktb' : 'ktbl');
    w.quad([a, y, wide - 0.02], [b - 0.02, y, wide - 0.02], [b - 0.02, y, 0], [a, y, 0], [a, 0, b, wide]);
    w.quad([a, y - 0.02, wide], [b, y - 0.02, wide], [b - 0.02, y, wide - 0.02], [a, y, wide - 0.02]);
    w.quad([b, y - 0.02, wide], [b, y - 0.02, 0], [b - 0.02, y, 0], [b - 0.02, y, wide - 0.02]);
  }
  w.stream('detail').surface(Mat.galvanised, 0x7f8482, { wear: 1 });
  const top = (i: number) => h - rise * (i + 1) + 0.92;
  w.tube([[x0, h, 0.06], [x0, h + 0.92, 0.06], [x0 + going * 8, top(7), 0.06], [x0 + going * 8, top(7) - 0.9, 0.06]], 0.021, 6);
}

/** Concrete collar with a dark mouth behind bars, weed hanging where it runs over. */
function outfall(w: MeshWriter, x: number, face: number): void {
  const y = SEA + 0.72;
  const r = 0.36;
  w.stream('core').push().translate(x, y, face).rotate('x', Math.PI / 2);
  w.surface(Mat.stainedConcrete, 0x7d7b74, { wear: 1 }).cylinder(0, 0, 0, 0.3, r + 0.1, r + 0.09, 14, 'none');
  const turn = (i: number, q: number, y: number) => [Math.cos((i / 14) * 6.2832) * q, y, Math.sin((i / 14) * 6.2832) * q] as const;
  for (let i = 0; i < 14; i++) w.quad(turn(i + 1, r + 0.09, 0.3), turn(i, r + 0.09, 0.3), turn(i, r, 0.3), turn(i + 1, r, 0.3));
  w.surface(Mat.soil, 0x050504, { wear: 1 });
  for (let i = 0; i < 14; i++) w.quad(turn(i + 1, r, 0.3), turn(i, r, 0.3), turn(i, r * 0.94, 0.02), turn(i + 1, r * 0.94, 0.02));
  w.cylinder(0, 0.01, 0, 0.02, r, r, 14, 'top');
  w.pop();
  w.stream('detail').surface(Mat.rust, 0x57463b, { wear: 1 });
  for (let i = -2; i <= 2; i++) {
    const e = Math.sqrt(r * r - (i * 0.13) ** 2);
    w.tube([[x + i * 0.13, y - e, face + 0.32], [x + i * 0.13, y + e, face + 0.32]], 0.012, 4);
  }
  w.stream('core').surface(Mat.moss, 0x2b3a1f, { wear: 1 });
  w.quad([x - 0.26, SEA - 0.3, face + 0.36], [x + 0.24, SEA - 0.3, face + 0.36], [x + 0.17, y - r + 0.07, face + 0.31], [x - 0.19, y - r + 0.07, face + 0.31]);
  w.decal('leak', x - 0.55, SEA, x + 0.55, y + 0.5, face, { seed: 0.3 });
}
