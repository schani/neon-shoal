import { Mat, type MeshWriter } from '../../../engine';
import type { RoofCtx } from '../context';
import { mixColor, shade } from '../parts/common/colors';
import { laundry } from '../parts/common/cloth';
import { holedWall } from '../parts/common/facade';
import { at } from '../parts/common/frames';
import { glazing } from '../parts/common/openings';
import { dish, hvac, shack, stairHead, ventPipe } from '../parts/common/rooftop';
import { flue, wire } from '../parts/common/services';
import { type Choices, choose, leadOf } from '../parts/common/variety';
import { lerp } from './facade';
import type { Skin } from './elements/window';
import type { Range, Rnd } from './rules';

/** Something on a roof: its middle and half sizes in the frame of the roof, height, and quarter turns; its front looks along local +z. */
export interface RoofItem {
  what: RoofThing;
  x: number;
  z: number;
  /** Width and depth before turning. */
  sx: number;
  sz: number;
  h: number;
  turn: number;
  r: Rnd;
}

/** Colours and surfaces of the building below. */
export interface RoofLook {
  wall: Skin;
  slab: number;
  paint: number;
  frame: number;
  roof: RoofCtx;
}

interface Thing {
  width: Range;
  depth: Range;
  height: Range;
  /** Where it goes: against the edge, into a corner, or clear of them. */
  place: 'edge' | 'corner' | 'middle';
  /** Free depth in front of it, for a door or to work at it. */
  front?: number;
  draw(w: MeshWriter, i: RoofItem, k: RoofLook): void;
}

export interface RoofRules {
  /** What the roof is mostly about. Buildings that touch choose differently, so give at least six. */
  main: readonly (RoofThing | null)[];
  /** What gathers around it. */
  rest: Choices<RoofThing>;
  /** Share of the roof that is taken in the end, from bare to crowded. */
  share: Range;
}

/** Rooms put up on the roof: rendered block or sheet iron, windows wherever there was one to be had. */
function annex(w: MeshWriter, i: RoofItem, k: RoofLook): void {
  const { sx, sz, h, r } = i;
  const floors = h > 4 ? 2 : 1;
  const tin = r(1) < 0.4;
  const skin = tin ? { mat: r(2) < 0.5 ? Mat.corrugated : Mat.boxProfile, color: mixColor(k.paint, 0x8d8a80, 0.55), wear: 0.85 } : r(2) < 0.4 ? { mat: Mat.brick, color: 0xb9ab9c, wear: 0.7 } : { ...k.wall, color: mixColor(shade(k.wall.color, 0.12 * (r(3) - 0.3)), 0xa09a8c, 0.4) };
  for (let side = 0; side < 4; side++) {
    const wide = side % 2 ? sz : sx;
    const deep = side % 2 ? sx : sz;
    at(w, 0, 0, 0, (side * Math.PI) / 2, () => {
      w.push().translate(-wide / 2, 0, deep / 2);
      const tall = h / floors;
      for (let f = 0; f < floors; f++) {
        const y = f * tall;
        const s = (salt: number) => r(20 + side * 40 + f * 20 + salt);
        const door = side === 0 && f === 0;
        const n = Math.max(1, Math.round(wide / lerp([1.3, 2.2], s(0))));
        const holes = Array.from({ length: n }, (_, j) => {
          const m = (wide * (j + 0.5)) / n + (s(1 + j) - 0.5) * 0.3;
          const b = Math.min(0.42 + 0.4 * s(6 + j), wide / n / 2 - 0.12);
          return door && j === 0 ? { x0: m - 0.42, x1: m + 0.42, y0: y + 0.04, y1: y + 2 } : { x0: m - b, x1: m + b, y0: y + lerp([0.75, 1.3], s(11)), y1: y + Math.min(tall - 0.3, lerp([1.9, 2.3], s(12))) };
        }).filter((o, j) => (door && j === 0) || s(13 + j) < (side === 2 ? 0.4 : 0.8));
        w.stream('core').surface(skin.mat, skin.color, { wear: skin.wear });
        holedWall(w, 0, y, wide, y + tall, holes, 0.1);
        for (const o of holes) {
          if (o.y0 < y + 0.1) w.stream('core').surface(Mat.chippedPaint, k.paint, { wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, -0.09);
          else glazing(w, o, -0.08, { frame: k.frame, seed: r(30 + side * 7 + f * 3 + Math.round(o.x0 * 4)) * 0.8 });
        }
      }
      w.decal('leak', wide * 0.1, h * 0.3, wide * (0.4 + 0.5 * r(5 + side)), h, 0, { seed: r(9 + side) }).pop();
    });
  }
  const o = 0.16 + 0.2 * r(4);
  if (tin) w.stream('core').surface(Mat.rustCorrugated, 0xffffff, { wear: 0.85 });
  else w.stream('core').surface(Mat.stainedConcrete, k.slab, { wear: 0.9 });
  w.box(-sx / 2 - o, h, -sz / 2 - o, sx / 2 + o, h + (tin ? 0.05 : 0.14), sz / 2 + o, '');
  const top = h + (tin ? 0.05 : 0.14);
  const more = r(6);
  if (more < 0.35) w.prop('water_tank', sx * (r(7) - 0.5) * 0.4, top, -sz * 0.12, { scale: 0.7 + 0.25 * r(8), seed: r(9), wear: 0.7 });
  else if (more < 0.7) w.prop('antenna_tv', sx * (r(7) - 0.5) * 0.8, top, sz * (r(8) - 0.5) * 0.7, { yaw: r(9) * 6, scale: 0.8 + 0.7 * r(10), wear: 0.8 });
}

/** A tank on a steel frame, high enough to give pressure on the top floor. */
function tower(w: MeshWriter, { sx, h, r }: RoofItem, k: RoofLook): void {
  const a = sx * 0.42;
  w.stream('core').surface(r(1) < 0.5 ? Mat.rust : Mat.chippedPaint, r(1) < 0.5 ? 0xffffff : k.paint, { wear: 0.8 });
  for (const [x, z] of [[-a, -a], [a, -a], [a, a], [-a, a]] as const) w.box(x - 0.05, 0, z - 0.05, x + 0.05, h, z + 0.05, 'tb');
  w.box(-a - 0.1, h, -a - 0.1, a + 0.1, h + 0.09, a + 0.1, '');
  w.stream('detail');
  const steps = Math.max(1, Math.round(h / 1.7));
  for (let i = 0; i < steps; i++) {
    const [p, q] = [(h * i) / steps + 0.1, (h * (i + 1)) / steps - 0.1];
    for (const s of [-a, a]) {
      w.tube([[-a, p, s], [a, q, s]], 0.018, 4).tube([[s, q, -a], [s, p, a]], 0.018, 4);
      w.tube([[-a, q, s], [a, q, s]], 0.022, 4).tube([[s, q, -a], [s, q, a]], 0.022, 4);
    }
  }
  w.prop('water_tank', 0, h + 0.09, 0, { scale: Math.min(1.1, sx / 1.5), seed: r(2), wear: 0.8, yaw: r(3) * 6 });
  w.surface(Mat.galvanised, 0x8d9294, { wear: 0.8 }).tube([[a * 0.6, 0.05, a + 0.1], [a * 0.6, h + 0.3, a + 0.1]], 0.035, 5);
}

/** Aerials of forty flats on one rack, their cables in a bundle over the parapet. */
function aerials(w: MeshWriter, { sx, sz, r }: RoofItem): void {
  const n = 2 + Math.floor(r(1) * 4);
  w.stream('detail').surface(Mat.galvanised, 0x8d9294, { wear: 0.9 }).tube([[-sx / 2, 1.1, 0], [sx / 2, 1.1, 0]], 0.024, 5);
  for (const x of [-sx / 2 + 0.1, sx / 2 - 0.1]) w.tube([[x, 0, -0.02], [x, 1.2, -0.02]], 0.024, 5);
  for (let i = 0; i < n; i++) w.prop('antenna_tv', -sx / 2 + (sx * (i + 0.5)) / n, 0.2 * r(10 + i), (r(20 + i) - 0.5) * sz * 0.4, { yaw: 0.6 * r(30) + r(40 + i) * 0.7, scale: 0.85 + r(50 + i) * 0.8, wear: 0.8 });
  w.surface(Mat.rubber, 0x15181a);
  for (let i = 0; i < 3; i++) wire(w, [(r(60 + i) - 0.5) * sx, 1.1, 0], [(r(63 + i) - 0.5) * sx, 0.03, sz / 2], -0.1, 0.008);
}

/** Lattice mast with dishes and a lamp on top. */
function mast(w: MeshWriter, { h, r }: RoofItem): void {
  const a = 0.26;
  w.stream('core').surface(Mat.galvanised, 0xa3a7a6, { wear: 0.8 });
  const legs = [0, 1, 2].map((i) => [Math.cos((i * 2 * Math.PI) / 3) * a, Math.sin((i * 2 * Math.PI) / 3) * a] as const);
  for (const [x, z] of legs) w.tube([[x, 0, z], [x * 0.55, h, z * 0.55]], 0.028, 4);
  w.stream('detail');
  const n = Math.round(h / 0.8);
  for (let i = 0; i < n; i++) {
    const [p, q] = [i / n, (i + 1) / n];
    const [s, t] = [1 - 0.45 * p, 1 - 0.45 * q];
    legs.forEach(([x, z], j) => {
      const [u, v] = legs[(j + 1) % 3]!;
      w.tube([[x * s, p * h, z * s], [u * t, q * h, v * t]], 0.011, 3);
    });
  }
  for (let i = 0; i < 1 + r(1) * 3; i++) dish(w, 0.1, h * (0.45 + 0.16 * i), 0.18, 0.3 + 0.3 * r(5 + i), r(10 + i) * 6);
  w.stream('core').surface(Mat.neon, 0xff3626, { glow: 0.7 }).box(-0.05, h, -0.05, 0.05, h + 0.13, 0.05, 'b');
}

/** Lean-to of old window frames full of plants. */
function glasshouse(w: MeshWriter, { sx, sz, h, r }: RoofItem, k: RoofLook): void {
  const [x, z, back] = [sx / 2, sz / 2, h + 0.5 + 0.3 * r(1)];
  w.stream('core').surface(k.wall.mat, k.wall.color, { wear: 0.9 }).box(-x, 0, -z, x, 0.35, z, 'b');
  w.surface(Mat.glasshouse, 0xffe0b0, { seed: r(2) * 0.6 });
  w.rect(-x, 0.35, x, h, z).quad([x, 0.35, z], [x, 0.35, -z], [x, back, -z], [x, h, z]).quad([-x, 0.35, -z], [-x, 0.35, z], [-x, h, z], [-x, back, -z]).quad([x, 0.35, -z], [-x, 0.35, -z], [-x, back, -z], [x, back, -z]);
  w.quad([-x, h, z], [x, h, z], [x, back, -z], [-x, back, -z]);
  w.stream('detail').surface(Mat.paintedWood, k.frame, { wear: 0.9 });
  const n = Math.max(2, Math.round(sx / 0.8));
  for (let i = 0; i <= n; i++) {
    const m = -x + (sx * i) / n;
    w.box(m - 0.025, 0.35, z, m + 0.025, h, z + 0.03, 'ktb').tube([[m, h, z], [m, back, -z]], 0.025, 4);
  }
}

/** Boxes, tubs and buckets of vegetables, a chair to look at them. */
function garden(w: MeshWriter, { sx, sz, r }: RoofItem): void {
  const plants = ['shrub', 'fern_large', 'calathea', 'grass_tall', 'pachira', 'potted_plant_tall', 'potted_plant_broad', 'shrub_dry'] as const;
  const n = Math.max(2, Math.round(sx / 0.9));
  for (let i = 0; i < n; i++) {
    const m = -sx / 2 + (sx * (i + 0.5)) / n;
    const [z, p] = [(r(10 + i) - 0.5) * sz * 0.5 - 0.1, plants[Math.floor(r(20 + i) * plants.length)]!];
    const boxed = r(30 + i) < 0.55 && !p.startsWith('potted');
    if (boxed) w.prop('planter_box', m, 0, z, { seed: r(40 + i), wear: 0.8 });
    w.prop(p, m, boxed ? 0.3 : 0, z, { seed: r(50 + i), yaw: r(60 + i) * 6, scale: 0.65 + 0.5 * r(70 + i) });
  }
  if (r(2) < 0.5) w.prop('chair_plastic', sx * (r(3) - 0.5) * 0.7, 0, sz / 2 - 0.1, { yaw: 2.4 + 1.4 * r(4), wear: 0.8 });
}

/** Washing between two poles. */
function washing(w: MeshWriter, { sx, sz, r }: RoofItem): void {
  const [a, y] = [sx / 2, 1.8 + 0.25 * r(1)];
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  for (const x of [-a, a]) w.tube([[x, 0, 0], [x, y + 0.05, 0]], 0.022, 5).tube([[x, y, -sz / 2], [x, y, sz / 2]], 0.018, 4);
  w.surface(Mat.galvanised, 0xffffff);
  const rows = 1 + Math.floor(r(2) * 2.6);
  for (let i = 0; i < rows; i++) {
    const z = rows > 1 ? -sz / 2 + 0.05 + ((sz - 0.1) * i) / (rows - 1) : 0;
    wire(w.stream('detail').surface(Mat.galvanised, 0xffffff), [-a, y, z], [a, y, z], 0.08, 0.005);
    if (r(5 + i) < 0.75) laundry(w, -a + 0.15 + r(10 + i) * 0.5, a - 0.15 - r(14 + i) * 0.8, y - 0.03, z, (j) => r(100 + i * 70 + j), 0.75);
  }
}

/** Condensers in a row, or one air handler with its duct. */
function units(w: MeshWriter, { sx, sz, h, r }: RoofItem): void {
  if (r(1) < 0.55) {
    const n = Math.max(1, Math.floor(sx / 1.15));
    for (let i = 0; i < n; i++) if (r(10 + i) < 0.85) w.prop('ac_condenser', -sx / 2 + (sx * (i + 0.5)) / n, 0, (r(20 + i) - 0.5) * 0.15, { seed: r(30 + i), wear: 0.5 + 0.4 * r(40 + i), scale: 0.8 + 0.25 * r(2) });
    return;
  }
  hvac(w, 0, 0, sx, sz * 0.8, h, 0x9aa0a2);
  w.stream('core').surface(Mat.galvanised, 0xffffff, { wear: 0.6 }).box(sx / 2 - 0.1, h * 0.4, -0.25, sx / 2 + 0.5, h * 0.4 + 0.45, 0.2, 'l').box(sx / 2 + 0.06, 0, -0.24, sx / 2 + 0.49, h * 0.4, 0.19, 'tb');
}

/** Shafts and flues of the flats below. */
function stacks(w: MeshWriter, { sx, sz, h, r }: RoofItem, k: RoofLook): void {
  const brick = r(1) < 0.6;
  w.stream('core').surface(brick ? Mat.brick : k.wall.mat, brick ? 0xb9ab9c : k.wall.color, { wear: 0.85 }).box(-sx / 2, 0, -sz / 2, sx / 2, h, sz / 2, 'b');
  w.surface(Mat.stainedConcrete, k.slab, { wear: 0.9 }).box(-sx / 2 - 0.06, h, -sz / 2 - 0.06, sx / 2 + 0.06, h + 0.09, sz / 2 + 0.06, '');
  const n = Math.max(2, Math.round(sx / 0.42));
  for (let i = 0; i < n; i++) if (r(10 + i) < 0.8) at(w, 0, h + 0.09, 0, 0, () => ventPipe(w, -sx / 2 + (sx * (i + 0.5)) / n, 0, 0.25 + 0.4 * r(20 + i), 0.09, i === 0 && r(2) < 0.4, 0x6e4a3c));
}

/** Kitchen extract with a cowl, carried on. */
const extract = (w: MeshWriter, { h, r }: RoofItem): void => {
  const s = 0.42 + 0.25 * r(1);
  flue(w, 0, 0, 0, h, s, 'cowl');
  w.stream('core').surface(Mat.galvanised, 0xffffff, { wear: 0.7 }).box(s / 2, 0.15, -s / 2, s / 2 + 0.7 + r(2), 0.15 + s, s / 2, 'l');
};

/** Tarpaulin over a table and whatever chairs there were. */
function shelter(w: MeshWriter, { sx, sz, h, r }: RoofItem, k: RoofLook): void {
  const [x, z] = [sx / 2, sz / 2];
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  const y = (a: number, b: number) => h + 0.35 * (b < 0 ? 1 : 0) + 0.12 * (a > 0 ? r(1) : r(2));
  for (const [a, b] of [[-x, -z], [x, -z], [x, z], [-x, z]] as const) w.tube([[a, 0, b], [a, y(a, b), b]], 0.025, 5);
  w.stream('core').surface(r(3) < 0.5 ? Mat.tarp : Mat.rustCorrugated, r(3) < 0.5 ? mixColor(k.paint, 0x3d5468, 0.5) : 0xffffff, { wear: 0.8 });
  const p = [[-x - 0.1, y(-x, z), z + 0.15], [x + 0.1, y(x, z), z + 0.15], [x + 0.1, y(x, -z), -z - 0.1], [-x - 0.1, y(-x, -z), -z - 0.1]] as const;
  w.quad(p[0], p[1], p[2], p[3]).quad(p[3], p[2], p[1], p[0]);
  w.prop(r(4) < 0.5 ? 'stool_tea' : 'crate_wood', 0, 0, 0, { yaw: r(5) * 3 }).prop('stool_plastic', -0.6, 0, 0.1, { tint: r(6) < 0.5 ? 0xa04038 : 0x3f6a8a }).prop('chair_plastic', 0.65, 0, -0.1, { yaw: 1.3 + r(7), wear: 0.8 });
}

const THINGS = {
  stairs: { width: [1.7, 2.3], depth: [2, 2.8], height: [2.2, 2.7], place: 'edge', front: 0.9, draw: (w, i, k) => stairHead(w, k.roof, 0, 0, i.sx, i.sz, i.h, k.wall.mat, k.wall.color, k.paint) },
  annex: { width: [2.6, 4.4], depth: [2.2, 3.4], height: [2.35, 2.9], place: 'edge', front: 0.8, draw: annex },
  storeys: { width: [2.6, 4], depth: [2.4, 3.4], height: [4.8, 5.6], place: 'edge', front: 0.8, draw: annex },
  shed: { width: [1.6, 3.2], depth: [1.5, 2.3], height: [1.95, 2.35], place: 'edge', front: 0.8, draw: (w, i, k) => shack(w, 0, 0, i.sx, i.sz, i.h, mixColor(k.paint, 0x7f7c72, 0.5), (n) => i.r(200 + n)) },
  tower: { width: [1.3, 1.8], depth: [1.3, 1.8], height: [1.6, 4.2], place: 'corner', draw: tower },
  tank: { width: [1.2, 1.4], depth: [1.2, 1.4], height: [2, 2.4], place: 'corner', draw: (w, i) => void w.prop('water_tank', 0, 0, 0, { scale: i.sx / 1.41, seed: i.r(1), wear: 0.7, yaw: i.r(2) * 6 }) },
  glasshouse: { width: [2, 3.6], depth: [1.4, 2.2], height: [1.7, 2.1], place: 'edge', front: 0.7, draw: glasshouse },
  garden: { width: [1.6, 3.4], depth: [0.8, 1.3], height: [0.4, 1.4], place: 'edge', draw: garden },
  washing: { width: [2, 3.6], depth: [0.7, 1.5], height: [1.9, 2], place: 'middle', draw: washing },
  aerials: { width: [1, 2.4], depth: [0.7, 0.9], height: [2.4, 4], place: 'edge', draw: aerials },
  mast: { width: [0.8, 0.9], depth: [0.8, 0.9], height: [4.5, 9], place: 'corner', draw: mast },
  units: { width: [1.2, 3.4], depth: [1.1, 1.4], height: [1, 1.5], place: 'middle', draw: units },
  stacks: { width: [0.6, 1.9], depth: [0.45, 0.6], height: [0.9, 1.9], place: 'edge', draw: stacks },
  extract: { width: [0.7, 0.9], depth: [0.7, 0.9], height: [1.2, 2.8], place: 'edge', draw: extract },
  shelter: { width: [1.8, 2.8], depth: [1.5, 2.2], height: [1.95, 2.3], place: 'middle', draw: shelter },
} satisfies Record<string, Thing>;
export type RoofThing = keyof typeof THINGS;

/** Nothing stands closer to the edge of the roof or to its neighbours than this. */
const EDGE = 0.3;
const GAP = 0.25;

/**
 * What has gathered on a roof whose half sizes are hx, hz. One part of a building has its stairs, the others have not; what the roof
 * is mostly about differs from those of the buildings around it.
 */
export function roofscape(c: RoofCtx, { main, rest, share }: RoofRules, hx: number, hz: number): RoofItem[] {
  const { town, cell, level, building } = c;
  const lead = leadOf(town.grid, cell);
  const shared = lead !== cell && town.get(lead, level) === town.get(cell, level) && !town.has(lead, level + 1);
  const items: RoofItem[] = [];
  const taken: [number, number, number, number][] = [];
  const area = 4 * hx * hz;
  let used = 0;
  const put = (what: RoofThing, n: number): boolean => {
    const t: Thing = THINGS[what];
    const r: Rnd = (salt) => c.crnd(3000 + n * 400 + salt);
    const h = lerp(t.height, r(380));
    if (h + 0.6 > c.headroom) return false;
    for (let i = 0; i < 9; i++) {
      // Whoever finds no room builds smaller.
      const less = 1 - i / 8;
      const s = (salt: number) => r(300 + i * 10 + salt);
      const side = t.place === 'middle' ? Math.floor(s(0) * 2) : Math.floor(s(0) * 4);
      const [along, across] = side % 2 ? [hz - EDGE, hx - EDGE] : [hx - EDGE, hz - EDGE];
      const [sx, sz] = [Math.min(lerp(t.width, r(381) * less), along * 2), Math.min(lerp(t.depth, r(382) * less), across * 1.7)];
      if (sx < t.width[0] * 0.85 || sz < t.depth[0] * 0.85) continue;
      // Local frame of the side: u along it, v from the middle out to it.
      const u = t.place === 'corner' ? (s(1) < 0.5 ? -1 : 1) * (along - sx / 2) : (s(1) * 2 - 1) * (along - sx / 2);
      const v = t.place === 'middle' ? (s(2) * 2 - 1) * (across - sz / 2) * 0.7 : across - sz / 2;
      const front = t.front ?? 0;
      const box = [u - sx / 2, u + sx / 2, v - sz / 2 - front, v + sz / 2] as const;
      if (box[2] < -across - EDGE * 0.5) continue;
      // Sides 0 to 3 lie at -z, -x, +z, +x; fronts look inwards.
      const put = (a: number, b: number): [number, number] => (side === 0 ? [a, -b] : side === 1 ? [-b, -a] : side === 2 ? [-a, b] : [b, a]);
      const [p, q] = [put(box[0], box[2]), put(box[1], box[3])];
      const at_ = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] as [number, number, number, number];
      if (taken.some((o) => at_[0] < o[2] + GAP && at_[2] > o[0] - GAP && at_[1] < o[3] + GAP && at_[3] > o[1] - GAP)) continue;
      taken.push(at_);
      const [x, z] = put(u, v);
      items.push({ what, x, z, sx, sz, h, turn: side, r });
      used += sx * (sz + front * 0.5);
      return true;
    }
    return false;
  };
  const place = shared ? 1 + (cell % 2) : 0;
  const first = main[(building.family(Math.max(6, main.length)) + place * 2) % main.length]!;
  if (first) put(first, 0);
  if (!shared && first !== 'stairs' && first !== 'annex' && first !== 'storeys') put('stairs', 1);
  const full = area * lerp(share, c.crnd(2990));
  let last: RoofThing | null = first;
  for (let n = 2; n < 9 && used < full; n++) {
    const what: RoofThing = choose(rest, c.crnd(2991 + n), last, ...items.filter((i) => i.what === 'mast' || i.what === 'tower').map((i) => i.what));
    if (put(what, n)) last = what;
  }
  return items;
}

/** Draw what `roofscape` found, in the frame it was measured in. */
export function furnishRoof(w: MeshWriter, items: readonly RoofItem[], look: RoofLook): void {
  for (const i of items) at(w, i.x, 0, i.z, (i.turn * Math.PI) / 2, () => (THINGS[i.what] as Thing).draw(w, i, look));
}
