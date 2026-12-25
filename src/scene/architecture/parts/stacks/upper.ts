import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, arrises, band, barsUp, branch, cableRun, flue, holedWall, overhead, shade, signSeed, spanOf, standpipe } from '../common';
import { type Block, worn } from './building';
import { balcony, blank, dock, fin, gallery, loggia, oriel, ribbon, slot, stairwell, terraceDoor } from './fronts';
import { type Bay, type Region, shiftOf, storeyOf, type Storey, type Use } from './plan';
import { ledWall, signs } from './signs';
import { home, REVEAL } from './tenant';

const DRAW: Record<Use, (w: MeshWriter, c: WallCtx, b: Bay, f: Block) => void> = {
  window: home, pair: home, bath: home, stair: stairwell, blank, door: terraceDoor, fin, balcony, oriel, loggia, slot, ribbon, gallery, dock,
  screen: (w, c, b) => ledWall(w, c, b.way === 'upper half' ? 1 : 0),
};

/** Any storey above the shops. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const s = storeyOf(c);
  if (!s.z) return body(w, s);
  const [l] = shiftOf(c, s.z);
  closed(w, c, s);
  w.push().translate(-l, 0, s.z);
  body(w, s);
  w.pop();
}

function body(w: MeshWriter, s: Storey): void {
  const { c, block: f, regions } = s;
  w.stream('core').surface(f.wall.mat, f.wall.color, worn(f.wall));
  const [x0, x1] = arrises(w, c, 0, c.h);
  // Fields of a frame sit back between its columns.
  const back = f.structure === 'frame' ? -0.07 : 0;
  let x = x0;
  regions.forEach((g, n) => {
    const right = n === regions.length - 1 ? x1 : g.x1;
    const plain = g.out ? 0 : back;
    w.push().translate(0, 0, g.out);
    g.bays.forEach((b, i) => {
      const end = i === g.bays.length - 1 ? right : b.x1;
      const own = b.own ?? g.skin ?? (f.structure === 'frame' && b.r(12) < 0.5 ? f.patch : f.wall);
      w.stream('core').surface(own.mat, own.color, worn(own));
      if (b.use === 'slot') {
        holedWall(w, x, 0, b.x0, c.h, []);
        holedWall(w, b.x1, 0, end, c.h, []);
      } else holedWall(w, x, 0, end, c.h, b.holes, REVEAL + plain, plain);
      x = end;
    });
    w.pop();
    if (g.out) sides(w, c, g, f, back);
  });
  frame(w, c, s);
  for (const g of regions) {
    w.push().translate(0, 0, g.out);
    for (const b of g.bays) DRAW[b.use](w, c, b, f);
    if (g.kind === 'shaft') pipes(w, c, g, f);
    w.pop();
  }
  runs(w, c, s);
  signs(w, c);
}

/** Flanks, top and bottom of a region that is not flush with the wall. */
function sides(w: MeshWriter, c: WallCtx, g: Region, f: Block, z: number): void {
  const { x0, x1, out, first, last } = g;
  const skin = g.skin ?? f.wall;
  w.stream('core').surface(skin.mat, skin.color, worn(skin));
  w.quad([x0, 0, z], [x0, 0, out], [x0, c.h, out], [x0, c.h, z]).quad([x1, 0, out], [x1, 0, z], [x1, c.h, z], [x1, c.h, out]);
  w.surface(Mat.stainedConcrete, f.slab, { wear: 0.9 });
  // The floor of a well faces up, that of a box down.
  if (first) w.quad([x0, 0, 0], [x1, 0, 0], [x1, 0, out], [x0, 0, out]);
  if (last && out < 0) w.quad([x0, c.h, out], [x1, c.h, out], [x1, c.h, 0], [x0, c.h, 0]);
  if (out < 0) return;
  if (last) {
    w.surface(Mat.rustCorrugated, 0xffffff, { wear: 0.9 });
    w.quad([x0 - 0.08, c.h - 0.02, out + 0.12], [x1 + 0.08, c.h - 0.02, out + 0.12], [x1 + 0.08, c.h + 0.24, 0], [x0 - 0.08, c.h + 0.24, 0]).rect(x0 - 0.08, c.h - 0.05, x1 + 0.08, c.h - 0.02, out + 0.12);
    w.quad([x0 - 0.08, c.h - 0.05, 0], [x1 + 0.08, c.h - 0.05, 0], [x1 + 0.08, c.h - 0.05, out + 0.12], [x0 - 0.08, c.h - 0.05, out + 0.12]);
    for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
      const q = [[x, c.h - 0.04, out], [x, c.h - 0.04, 0], [x, c.h + 0.22, 0], [x, c.h, out]] as const;
      if (s > 0) w.quad(q[0], q[1], q[2], q[3]);
      else w.quad(q[1], q[0], q[3], q[2]);
    }
  }
  if (first) {
    w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 });
    for (const x of [x0 + 0.12, (x0 + x1) / 2, x1 - 0.12]) w.box(x - 0.035, -0.12, 0, x + 0.035, 0, out - 0.04, 'kt').tube([[x, -0.75, 0.02], [x, -0.06, out - 0.12]], 0.022, 4);
  }
}

/** What the structure itself shows: slab edges, columns and beams, fins. */
function frame(w: MeshWriter, c: WallCtx, { block: f, regions, edge }: Storey): void {
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.8 });
  const walls = regions.filter((g) => g.kind === 'wall');
  const joints = walls.flatMap((g) => g.bays.flatMap((b, i) => (i ? [{ x: b.x0, b, before: g.bays[i - 1]! }] : [])));
  if (f.structure === 'frame') {
    // Some storeys were rendered over, beam and all.
    const deep = 0.2 + 0.24 * f.rnd(48);
    const hidden = c.frnd(c.wall.edge, 160 + c.level) < 0.3;
    if (!hidden) band(w, c, c.h - deep, c.h, 0.05, 0.015);
    const post = (x: number, half: number) => w.box(x - half, 0, -0.07, x + half, hidden ? c.h : c.h - deep, 0.045, 'ktb');
    for (const { x } of joints) post(x, 0.11 + 0.04 * f.rnd(47));
    post(0.14, 0.14);
    post(c.w - 0.14, 0.14);
    return;
  }
  if (f.structure === 'fins') {
    const reach = 0.2 + 0.22 * f.rnd(49);
    w.surface(f.wall.mat, shade(f.wall.color, 0.08), worn(f.wall));
    for (const { x, b, before } of joints) if (b.use === 'fin' || before.use === 'fin') w.box(x - 0.06, 0, 0, x + 0.06, c.h, reach, 'ktb');
    if (c.level !== f.to) return;
    w.surface(Mat.stainedConcrete, f.slab, { wear: 0.8 });
    band(w, c, c.h - 0.22, c.h, reach + 0.1, 0.02);
    return;
  }
  const kind = c.level === f.to && f.rnd(46) < 0.6 ? 'lip' : edge;
  if (kind === 'none') return;
  if (kind === 'line') w.surface(f.wall.mat, shade(f.wall.color, -0.12), worn(f.wall));
  if (kind === 'line') band(w, c, c.h - 0.07, c.h, 0.022);
  else if (kind === 'lip') band(w, c, c.h - 0.1 - 0.1 * f.rnd(45), c.h, 0.055, 0.015);
  else band(w, c, c.h - 0.3, c.h, 0.12, 0.02);
}

/** Flanks, floor and ceiling of a house that stands out over the one below, or back behind a terrace of its own. */
function closed(w: MeshWriter, c: WallCtx, { block: f, z }: Storey): void {
  const [l, r] = shiftOf(c, z);
  const [low, high] = [c.level === f.from, c.level === f.to];
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.85 });
  // The same strip closes the bottom of what stands out and makes the floor of what steps back.
  if (low) w.quad([0, 0, 0], [c.w, 0, 0], [c.w + r, 0, z], [-l, 0, z]);
  if (high) w.quad([-l, c.h, z], [c.w + r, c.h, z], [c.w, c.h, 0], [0, c.h, 0]);
  w.surface(f.wall.mat, f.wall.color, worn(f.wall));
  if (z < 0 ? c.wall.left !== 'convex' : c.wall.left !== 'concave') w.quad([0, 0, 0], [-l, 0, z], [-l, c.h, z], [0, c.h, 0]);
  if (z < 0 ? c.wall.right !== 'convex' : c.wall.right !== 'concave') w.quad([c.w + r, 0, z], [c.w, 0, 0], [c.w, c.h, 0], [c.w + r, c.h, z]);
  if (z < 0 && low) terraceRail(w, c, f);
}

/** What stands along the edge where a storey steps back. */
function terraceRail(w: MeshWriter, c: WallCtx, f: Block): void {
  if (f.rnd(44) < 0.5) {
    w.stream('core').surface(f.patch.mat, f.patch.color, worn(f.patch));
    band(w, c, 0, 0.85, 0.02);
    w.quad([c.w - 0.12 * c.mr, 0, -0.12], [0.12 * c.ml, 0, -0.12], [0.12 * c.ml, 0.85, -0.12], [c.w - 0.12 * c.mr, 0.85, -0.12]);
    w.surface(Mat.concrete, f.slab, { wear: 0.8 });
    band(w, c, 0.85, 0.93, 0.04, 0.01, -0.15);
  } else {
    w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.85 });
    barsUp(w, 0.05, c.w - 0.05, 0, 1, -0.05, 0.13, 0.016);
    for (const y of [0.1, 1]) w.box(0, y, -0.07, c.w, y + 0.035, -0.03, 'lr');
  }
  for (let i = 0, x = 0.7; x < c.w - 0.6; i++, x += 0.9 + c.rnd(31 + i)) {
    const v = c.rnd(37 + i);
    if (v < 0.6) w.prop(v < 0.15 ? 'potted_plant_broad' : v < 0.3 ? 'fern' : v < 0.42 ? 'bucket' : v < 0.5 ? 'chair_plastic' : 'cardboard_box', x, 0, -0.36, { yaw: v * 30, seed: v });
  }
}

/** Waste pipes with a branch at every storey, cables, machines on brackets: what serves a whole stack of kitchens. */
function pipes(w: MeshWriter, c: WallCtx, g: Region, f: Block): void {
  const r = (k: number) => c.frnd(c.wall.edge, 700 + k);
  const s = r(0) < 0.5 ? 1 : -1;
  const m = (g.x0 + g.x1) / 2;
  const at = (k: number) => m + s * ((g.x1 - g.x0) / 2 - 0.08 - k);
  const tone = [0x8d8a80, 0x6b6f6a, 0x7a6a58][Math.floor(r(1) * 3)]!;
  standpipe(w, at(0), 0.11, 0, c.h, 0.058, tone);
  if (r(2) < 0.75) standpipe(w, at(0.16), 0.08, 0, c.h, 0.036, shade(tone, -0.2), Mat.rust);
  if (r(3) < 0.5) standpipe(w, at(0.27), 0.07, 0, c.h, 0.026, 0x9a978c);
  branch(w, at(0), 0.11, s > 0 ? g.x0 - 0.5 * c.rnd(71) : g.x1 + 0.5 * c.rnd(71), 0.3 + 1.2 * c.rnd(70), 0.034, tone);
  const x = at(0.27) - s * 0.42;
  if (c.opposite > 3 && c.rnd(72) < 0.55) airCon(w, x, 0.2 + c.rnd(73) * 0.7, 0, c.rnd(74));
  if (c.opposite > 3 && c.rnd(75) < 0.32) airCon(w, x, 1.65 + c.rnd(76) * 0.5, 0, c.rnd(77));
  w.decal('leak', g.x0, 0, g.x1, c.h, 0, { seed: r(4) });
  if (g.last) w.stream('detail').surface(Mat.plastic, tone, { wear: 0.8 }).cylinder(at(0), c.h, 0.11, c.h + 0.3, 0.075, 0.075, 7, 'top');
  if (g.first) w.decal('moss', g.x0 - 0.2, 0, g.x1 + 0.2, 0.8, 0, { seed: r(5), tint: f.slab });
}

/** Pipes, cables, ducts and paint that run from floor to floor, clear of the openings. */
function runs(w: MeshWriter, c: WallCtx, { block: f, regions }: Storey): void {
  const bays = regions.flatMap((g) => (g.kind === 'wall' ? g.bays : []));
  const e = c.wall.edge;
  const site = (k: number) => c.frnd(e, k);
  const tone = [0x8d8a80, 0x6b6f6a, 0x7a6a58][Math.floor(c.building.rnd(70) * 3)]!;
  const wet = bays.some((b) => b.use === 'bath' || b.use === 'window');
  // Risers stand at the ends of a wall and stop where somebody no longer needed them.
  const riser = (x: number, k: number, r: number, mat?: typeof Mat.rust) => {
    const run = spanOf(c.building, c.level, k + e, 0.72, 2, 9);
    if (run) standpipe(w, x, r * 1.9, 0, c.h, r, mat ? shade(tone, -0.2) : tone, mat);
  };
  if (c.wall.left === 'concave' || site(63) < 0.42) riser(0.1, 80, 0.055);
  if (c.wall.left === 'concave' && site(64) < 0.6) riser(0.21, 84, 0.03, Mat.rust);
  if (c.wall.right === 'concave' || (site(65) < 0.5 && wet)) riser(c.w - 0.1, 88, 0.05);
  if (c.crnd(65) < 0.62 && c.level < 9 && c.rnd(65) < 0.8) {
    const y = c.h - 0.1 - 0.2 * c.rnd(66);
    const z = 0.1;
    const mid = c.w * (0.35 + 0.3 * c.rnd(67));
    cableRun(w, [[-c.ml * z, y, z], [mid, y - 0.03, z], [c.w + c.mr * z, y, z]], 1 + Math.floor(c.rnd(68) * 4), c.rnd(69));
  }
  const mural = f.structure === 'party' && c.building.aspects[e] !== 'rear' && c.level === f.from + 1 + Math.floor(site(66) * 3);
  if (mural && bays[0]?.use !== 'screen') painted(w, c, f, bays);
  const end = regions.at(-1)!.bays.at(-1);
  if (site(73) < 0.12 && c.wall.right !== 'concave' && c.opposite > 4.5 && end?.use === 'blank' && end.x1 - end.x0 > 0.7) flue(w, c.w - 0.42, 0.3, 0, c.above ? c.h : c.h + 1.2, 0.4, c.above ? 'through' : 'cowl');
  if (c.opposite <= 9 && c.level < 6) overhead(w, c, f.paint);
}

/** Advertisement on a bare wall, several floors tall, that outlived its trade. */
function painted(w: MeshWriter, c: WallCtx, f: Block, bays: readonly Bay[]): void {
  if (!bays.length) return;
  const bare = bays.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const floors = Math.min(f.to - c.level + 1, 2 + Math.floor(c.frnd(c.wall.edge, 67) * 3));
  const slotted = signSlot('tall', signSeed(c, c.wall.edge), { kinds: ['painted'] });
  const height = floors * c.h - 0.7;
  const width = Math.min(bare.x1 - bare.x0 - 0.9, height * slotted.aspect);
  if (floors < 2 || width < 0.9) return;
  const x = bare.x0 > c.w - bare.x1 ? bare.x1 - 0.3 - width : bare.x0 + 0.3;
  w.stream('core').surface(Mat.sign, 0xffffff, { glow: 0, seed: 0.4, wear: 0.9 }).rect(x, 0.35, x + width, 0.35 + width / slotted.aspect, 0.012, slotted.uv);
}

/** Bamboo and netting on a building under repair. */
export function scaffold(w: MeshWriter, c: WallCtx): void {
  const z = 1.05;
  const [a, b] = [c.wall.left === 'convex' ? -c.ml * z * 0.4 : 0.05, c.wall.right === 'convex' ? c.w + c.mr * z * 0.4 : c.w - 0.05];
  const n = Math.max(2, Math.round((b - a) / 1.35));
  w.stream('detail').surface(Mat.timber, 0x9a8656, { wear: 0.6 });
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n + (c.frnd(c.wall.edge, 80 + i) - 0.5) * 0.12;
    w.tube([[x, -0.1, z], [x + 0.02, c.h + 0.15, z]], 0.038, 5);
    if (i % 2) w.tube([[x, 1.9, z], [x, 1.94, 0]], 0.028, 4);
  }
  for (const y of [0.25, 1.95]) w.tube([[a - 0.25, y, z + 0.05], [b + 0.25, y + 0.03, z + 0.05]], 0.033, 5);
  w.tube([[a, 0.1, z + 0.08], [b, c.h, z + 0.08]], 0.03, 4);
  w.surface(Mat.plywood, 0x8a7a5c, { wear: 0.9 }).box(a, 0.27, z - 0.5, b, 0.31, z - 0.04, '');
  w.stream('core').surface(Mat.tarp, 0x2f4f42, { wear: 0.9 });
  for (let i = 0; i < n; i++) {
    if (c.rnd(82 + i + c.wall.edge * 9) < 0.45) continue;
    const [p, q] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
    const y0 = c.rnd(86 + i) < 0.3 ? 1.2 : 0;
    w.rect(p, y0, q, c.h, z + 0.09).quad([q, y0, z + 0.085], [p, y0, z + 0.085], [p, c.h, z + 0.085], [q, c.h, z + 0.085]);
  }
}
