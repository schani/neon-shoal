import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { WallCtx } from '../../context';
import { arrises, band, cableRun, flue, holedWall, overhead, shade, spanOf, standpipe } from '../common';
import { type Block, worn } from './building';
import { balcony, blank, dock, fin, gallery, loggia, oriel, ribbon, slot, stairwell, terraceDoor } from './fronts';
import { storeyOf, type Storey, type Use } from './plan';
import { signs } from './signs';
import { home, REVEAL } from './tenant';

const DRAW: Record<Use, (w: MeshWriter, c: WallCtx, b: Storey['bays'][number], f: Block) => void> = {
  window: home, pair: home, bath: home, stair: stairwell, blank, door: terraceDoor, fin, balcony, oriel, loggia, slot, ribbon, gallery, dock,
};

/** Any storey above the shops. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const s = storeyOf(c);
  if (s.free && s.block.jut) proud(w, c, s, (inner) => body(w, inner, s));
  else body(w, c, s);
}

function body(w: MeshWriter, c: WallCtx, s: Storey): void {
  const { block: f, bays } = s;
  w.stream('core').surface(f.wall.mat, f.wall.color, worn(f.wall));
  const [x0, x1] = arrises(w, c, 0, c.h);
  let x = x0;
  // Fields of a frame sit back between its columns.
  const back = f.structure === 'frame' ? -0.07 : 0;
  bays.forEach((b, i) => {
    const end = i === bays.length - 1 ? x1 : b.x1;
    const own = b.own ?? (f.structure === 'frame' && b.r(12) < 0.5 ? f.patch : f.wall);
    w.surface(own.mat, own.color, worn(own));
    if (b.use === 'slot') {
      holedWall(w, x, 0, b.x0, c.h, []);
      holedWall(w, b.x1, 0, end, c.h, []);
    } else holedWall(w, x, 0, end, c.h, b.holes, REVEAL + back, back);
    x = end;
  });
  frame(w, c, s);
  for (const b of bays) DRAW[b.use](w, c, b, f);
  runs(w, c, s);
  signs(w, c);
}

/** What the structure itself shows: slab edges, columns and beams, fins. */
function frame(w: MeshWriter, c: WallCtx, { block: f, bays }: Storey): void {
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.8 });
  if (f.structure === 'frame') {
    band(w, c, c.h - 0.38, c.h, 0.05, 0.015);
    const post = (x: number, half: number) => w.box(x - half, 0, -0.07, x + half, c.h - 0.38, 0.045, 'ktb');
    bays.forEach((b, i) => i && post(b.x0, 0.13));
    post(0.14, 0.14);
    post(c.w - 0.14, 0.14);
  } else if (f.structure === 'fins' && bays.some((b) => b.use === 'fin')) {
    const reach = 0.2 + 0.22 * f.rnd(49);
    w.surface(f.wall.mat, shade(f.wall.color, 0.08), worn(f.wall));
    bays.forEach((b, i) => {
      if (i && (b.use === 'fin' || bays[i - 1]!.use === 'fin')) w.box(b.x0 - 0.06, 0, 0, b.x0 + 0.06, c.h, reach, 'ktb');
    });
    if (c.level === f.to) {
      w.surface(Mat.stainedConcrete, f.slab, { wear: 0.8 });
      band(w, c, c.h - 0.22, c.h, reach + 0.1, 0.02);
    }
  } else if (f.slabs || c.level === f.to) band(w, c, c.h - 0.17, c.h, 0.055, 0.015);
}

/** A storey standing out over the one below, closed at both ends, below and above. */
function proud(w: MeshWriter, c: WallCtx, { block: f }: Storey, draw: (inner: WallCtx) => void): void {
  const z = f.jut;
  // Inner corners run on into the house next door.
  const side = (kind: string, m: number) => (kind === 'concave' ? 0.3 : m) * z;
  const [l, r] = [side(c.wall.left, c.ml), side(c.wall.right, c.mr)];
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.85 });
  if (c.level === f.from) w.quad([0, 0, 0], [c.w, 0, 0], [c.w + r, 0, z], [-l, 0, z]);
  if (c.level === f.to) w.quad([-l, c.h, z], [c.w + r, c.h, z], [c.w, c.h, 0], [0, c.h, 0]);
  w.surface(f.wall.mat, f.wall.color, worn(f.wall));
  if (c.wall.left === 'straight') w.quad([0, 0, 0], [0, 0, z], [0, c.h, z], [0, c.h, 0]);
  if (c.wall.right === 'straight') w.quad([c.w, 0, z], [c.w, 0, 0], [c.w, c.h, 0], [c.w, c.h, z]);
  w.push().translate(-l, 0, z);
  draw({ ...c, w: c.w + l + r });
  w.pop();
}

/** Pipes, cables, ducts and paint that run from floor to floor, clear of the openings. */
function runs(w: MeshWriter, c: WallCtx, { block: f, bays }: Storey): void {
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
  if (mural) painted(w, c, f, bays);
  const duct = site(73) < 0.12 && c.wall.right !== 'concave' && c.opposite > 4.5 && bays.at(-1)!.use === 'blank';
  if (duct && bays.at(-1)!.x1 - bays.at(-1)!.x0 > 0.7) flue(w, c.w - 0.42, 0.3, 0, c.above ? c.h : c.h + 1.2, 0.4, c.above ? 'through' : 'cowl');
  if (c.opposite <= 9 && c.level < 6) overhead(w, c, f.paint);
}

/** Advertisement on a bare wall, several floors tall, that outlived its trade. */
function painted(w: MeshWriter, c: WallCtx, f: Block, bays: Storey['bays']): void {
  const bare = bays.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const floors = Math.min(f.to - c.level + 1, 2 + Math.floor(c.frnd(c.wall.edge, 67) * 3));
  const slotted = signSlot('tall', c.frnd(c.wall.edge, 68), { kinds: ['painted'] });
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
