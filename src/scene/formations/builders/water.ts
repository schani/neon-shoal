import { Mat } from '../../../engine';
import { DECK_Y, levelBase, levelTop, roomSwatch } from '../../../model';
import { shade } from '../../architecture/parts/common/colors';
import { edgeIn, edgeOut } from '../../architecture/parts/common/frames';
import { bulb, downlight, SODIUM } from '../../architecture/parts/common/lamps';
import { lantern } from '../../architecture/parts/common/signage';
import { bollard, crateStack } from '../../architecture/parts/common/street';
import { ceilingLamp } from '../../architecture/parts/common/under';
import { WARM } from '../lamps';
import { ball } from '../plants';
import { corners, Region } from '../region';
import type { Builder, Stage } from '../stage';

const TEAL = 0x22e6d2;

export const lagoon: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  for (const c of f.cells) {
    const open = [0, 1, 2, 3].map((k) => (region.interior(c, k) ? 1 : 0));
    s.pools.push({ kind: 'lagoon', corners: corners(grid, c), y: 0.05, open, color: TEAL, glow: 1 });
    w.emit(grid.centers[c * 2]!, 0.9, grid.centers[c * 2 + 1]!, TEAL, 3.2);
  }
  // A few carp as long as boats, or one that fits a small basin.
  s.lives.push({ kind: 'koi', cells: f.cells, count: Math.min(4, 1 + Math.floor(f.cells.length / 6)), size: [Math.min(3.4, 1.6 + f.cells.length * 0.2), Math.min(5.4, 2 + f.cells.length * 0.35)], y: [1.1, 2.3] });

  // Lotus gathers in the corners, out of the current.
  let n = 0;
  for (const [c, k] of region.rim) {
    if (s.rnd(c, k + 80) > 0.62) continue;
    const foot = region.inset(c, 0.75);
    const j = (k + 1) & 3;
    const t = 0.2 + s.rnd(c, k + 84) * 0.6;
    const x = foot[k * 2]! * (1 - t) + foot[j * 2]! * t;
    const z = foot[k * 2 + 1]! * (1 - t) + foot[j * 2 + 1]! * t;
    s.beat(0.5 + (n++ % 8) * 0.09, x, 0.05, z);
    lotusPatch(s, x, z, s.rnd(c, k + 88));
  }
};

/** A few pads with upturned rims and one or two luminous flowers. */
function lotusPatch(s: Stage, x: number, z: number, seed: number): void {
  const { w } = s;
  const n = 4 + Math.floor(seed * 4);
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + seed * 6.28;
    const d = i ? 0.42 + 0.34 * Math.sqrt(i) : 0;
    const q = (seed * 7 + i * 0.381) % 1;
    pad(s, x + Math.cos(a) * d, 0.2 + (i % 3) * 0.018, z + Math.sin(a) * d, 0.32 + q * 0.3, a, q);
  }
  const pink = seed > 0.45 ? 0xff7ac0 : 0x9ad8ff;
  for (let i = 0; i < 1 + Math.round(seed * 1.4); i++) lotus(s, x + (i ? 0.75 * Math.cos(seed * 9) : 0.1), 0.24, z + (i ? 0.75 * Math.sin(seed * 9) : 0), 0.34 - i * 0.07, pink);
}

function pad(s: Stage, x: number, y: number, z: number, r: number, turn: number, q: number): void {
  const { w } = s;
  w.surface(Mat.plastic, q > 0.5 ? 0x2f7a4e : 0x3f8f4a, { wear: 0.3 });
  const seg = 11;
  const mid = w.vertex(x, y, z, 0, 1, 0, 0, 0);
  const rings = [0.86, 1].map((k, j) =>
    Array.from({ length: seg + 1 }, (_, i) => {
      const a = turn + 0.22 + (i / seg) * (6.2832 - 0.44);
      const [c, d] = [Math.cos(a), Math.sin(a)];
      return w.vertex(x + c * r * k, y + (j ? 0.055 : 0), z + d * r * k, j ? -c * 0.55 : 0, j ? 0.8 : 1, j ? -d * 0.55 : 0, c * r, d * r);
    }),
  );
  const [a, b] = rings as [number[], number[]];
  for (let i = 0; i < seg; i++) {
    w.tri(mid, a[i + 1]!, a[i]!);
    w.tri(a[i]!, a[i + 1]!, b[i + 1]!);
    w.tri(a[i]!, b[i + 1]!, b[i]!);
  }
}

/** Three rings of petals around a glowing heart. */
function lotus(s: Stage, x: number, y: number, z: number, r: number, color: number): void {
  const { w } = s;
  w.stream('foliage');
  for (let ring = 0; ring < 3; ring++) {
    const n = 8 - ring * 2;
    w.surface(Mat.neon, color, { glow: 0.12 + ring * 0.05 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832 + ring * 0.4;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const out = r * (1 - ring * 0.25);
      const up = r * (0.35 + ring * 0.36);
      const wide = r * 0.3;
      const base = w.vertex(x + c * r * 0.15, y + 0.03, z + d * r * 0.15, -c * 0.4, 0.9, -d * 0.4, 0.5, 0);
      const l = w.vertex(x + c * out * 0.65 - d * wide, y + up * 0.5, z + d * out * 0.65 + c * wide, -c * 0.4, 0.9, -d * 0.4, 0, 0.6);
      const m = w.vertex(x + c * out * 0.65 + d * wide, y + up * 0.5, z + d * out * 0.65 - c * wide, -c * 0.4, 0.9, -d * 0.4, 1, 0.6);
      const tip = w.vertex(x + c * out, y + up, z + d * out, -c * 0.4, 0.9, -d * 0.4, 0.5, 1);
      w.tri(base, l, m);
      w.tri(l, tip, m);
    }
  }
  w.stream('core').surface(Mat.neon, 0xffe28a, { glow: 0.3 });
  ball(w, x, y + r * 0.35, z, r * 0.16, 5);
  w.emit(x, y + r + 0.15, z, color, 1.6);
  s.glow(x, y + r * 0.5, z, color, r * 2.4, 0.4, 'lantern', r * 7);
}

export const orbital: Builder = (s) => {
  const { formation: f, w } = s;
  const { grid } = s.town;
  const { centers, neighbors } = grid;
  // The ring of water sets how wide the whale circles and how big it is.
  const inner = new Set(f.cells);
  const water = new Set<number>();
  for (const c of f.cells) for (let k = 0; k < 4; k++) if (!s.town.has(neighbors[c * 4 + k]!, 0)) water.add(neighbors[c * 4 + k]!);
  const queue = [...water];
  for (const c of queue)
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n >= 0 && !inner.has(n) && !s.town.has(n, 0) && !water.has(n)) {
        water.add(n);
        queue.push(n);
      }
    }
  let orbit = 0;
  for (const c of water) orbit += Math.hypot(centers[c * 2]! - f.x, centers[c * 2 + 1]! - f.z) / water.size;
  orbit = Math.min(26, orbit);
  // In a tight ring it clears the roofs; in open water it stays low.
  let roofs = 0;
  let shores = 0;
  for (const c of water)
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n < 0 || water.has(n)) continue;
      roofs += levelTop(Math.max(0, s.town.top(n)));
      shores++;
    }
  const tight = Math.max(0, Math.min(1, (13 - orbit) / 4));
  const height = Math.max(6.2, Math.min(26, (roofs / Math.max(1, shores)) * tight + 3.6));
  orbit = Math.max(10.5, orbit);
  s.lives.push({ kind: 'whale', x: f.x, z: f.z, orbit, length: Math.min(26, orbit * 1.5), height, hue: 0x5aa8d8 });
  // Projectors on the quay throw the image.
  let i = 0;
  for (const c of f.cells)
    for (let k = 0; k < 4; k++) {
      if (inner.has(neighbors[c * 4 + k]!)) continue;
      if (i++ % 2) continue;
      const l = edgeOut(w, corners(grid, c), k, DECK_Y);
      s.beat(0.1 + i * 0.05, ...w.point(l / 2, 0, -0.4));
      w.stream('core').surface(Mat.darkMetal, 0x2b3136).cylinder(l / 2, 0, -0.42, 0.34, 0.28, 0.22, 8, 'none');
      w.push().translate(l / 2, 0.44, -0.4).rotate('x', 0.6);
      w.surface(Mat.metal, 0xb8c2c8).cylinder(0, -0.16, 0, 0.26, 0.2, 0.25, 9, 'none');
      w.surface(Mat.neon, 0x5ae8ff, { glow: 0.45 }).cylinder(0, 0.18, 0, 0.21, 0.21, 0.21, 9, 'top');
      s.glow(0, 0.4, 0, 0x5ae8ff, 0.9, 0.6);
      w.pop();
      w.light('point', l / 2, 0.8, -0.1, { color: 0x5ae8ff, power: 80, w: 0.4 });
    }
  w.frame(0, 0, 0);
};

export const pier: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const c = f.cells[0]!;
  const foot = corners(grid, c);
  const land = [0, 1, 2, 3].find((k) => s.town.has(grid.neighbors[c * 4 + k]!, 0)) ?? 0;
  const out = (land + 2) & 3;

  // Planked jetty from the seaward side, on driven piles.
  const l = edgeOut(w, foot, out, 0);
  const m = l / 2;
  const long = 5.2;
  const half = 1.15;
  const y = 1.15;
  const r = (i: number) => s.rnd(c, i);
  s.beat(0.1, ...w.point(m, y, 0.2));
  w.stream('core').surface(Mat.timber, 0x4a4038, { wear: 1 });
  for (const x of [-0.85, 0, 0.85]) w.box(m + x - 0.07, y - 0.27, -0.2, m + x + 0.07, y - 0.05, long - 0.05, 'k');
  const planks = 34;
  for (let i = 0; i < planks; i++) {
    const [q, t] = [r(10 + i), r(50 + i)];
    if (q < 0.03) continue;
    const z0 = ((long + 0.1) * i) / planks - 0.1;
    const [lx, rx, up] = [m - half - t * 0.05, m + half + q * 0.05, y + (q - 0.5) * 0.014];
    w.surface(Mat.timber, shade(q > 0.9 ? 0x9c8a70 : 0x6e6354, (t - 0.5) * 0.3), { wear: 0.9, seed: q });
    w.box(lx, y - 0.05, z0 + 0.012, rx, up, z0 + 0.145, 'b');
  }
  // A step from the deck.
  w.surface(Mat.timber, 0x6a5d4e, { wear: 0.9 }).box(m - 0.6, y, -0.2, m + 0.6, y + 0.24, 0.16, 'bk');
  s.beat(0.3, ...w.point(m, y, long / 2));
  for (const [i, z] of [0.7, 2.8, long - 0.25].entries()) {
    w.stream('core').surface(Mat.timber, 0x4a4038, { wear: 1 });
    for (const dz of [-0.2, 0.12]) w.box(m - half - 0.3, y - 0.5, z + dz, m + half + 0.3, y - 0.27, z + dz + 0.08, '');
    for (const e of [-1, 1]) {
      const x = m + e * (half + 0.17);
      const top = y + (i === 2 ? 0.95 : 0.45) + r(90 + i * 2 + e) * 0.15;
      w.stream('core').surface(Mat.bark, 0x5b5148, { wear: 1 }).cylinder(x, -4, z, top, 0.15, 0.125, 9, 'top');
      w.surface(Mat.moss, 0x2a3122, { wear: 1 }).cylinder(x, -1.2, z, 0.34, 0.165, 0.155, 9, 'none');
      w.surface(Mat.gravel, 0x77746a, { wear: 1 }).cylinder(x, -0.15, z, 0.14, 0.18, 0.172, 9, 'none');
      w.stream('detail').surface(Mat.fabric, 0x8d8068, { wear: 0.8 }).cylinder(x, y + 0.16, z, y + 0.29, 0.152, 0.152, 9, 'both');
      if (e < 0) w.surface(Mat.timber, 0x4a4038, { wear: 1 }).tube([[x, 0.3, z + 0.17], [m + half + 0.17, y - 0.35, z + 0.17]], 0.05, 5);
      if (i < 2) w.surface(Mat.fabric, 0x8d8068, { wear: 0.8 }).cable([x, y + 0.24, z], [x, y + 0.24, [2.8, long - 0.25][i]!], 0.2, 0.018, 7);
    }
  }
  // Working lamp on a pole at the head, a small red one above for boats.
  const [px, pz] = [m + half + 0.17, long - 0.02];
  w.stream('core').surface(Mat.galvanised, 0x8b908f, { wear: 1 }).cylinder(px, y - 0.4, pz, y + 3.1, 0.04, 0.035, 7, 'top');
  w.stream('detail').tube([[px, y + 2.85, pz], [px - 0.3, y + 3, pz - 0.35], [px - 0.45, y + 2.95, pz - 0.5]], 0.018, 5);
  w.surface(Mat.metal, 0x39443f, { wear: 0.9 }).cylinder(px - 0.45, y + 2.76, pz - 0.5, y + 2.95, 0.21, 0.05, 10, 'top');
  w.surface(Mat.neon, SODIUM, { glow: 0.6 });
  ball(w, px - 0.45, y + 2.78, pz - 0.5, 0.06, 6);
  downlight(w, px - 0.45, y + 2.74, pz - 0.5, SODIUM, 260, 1.15, { shadow: 0.5 });
  w.surface(Mat.neon, 0xff2a18, { glow: 0.4 }).cylinder(px, y + 3.1, pz, y + 3.2, 0.045, 0.045, 7, 'top');
  bulb(w, px, y + 3.3, pz, 0xff2a18, 3);
  // Ladder into the water.
  w.stream('detail').surface(Mat.rust, 0x6f5a4b, { wear: 0.9 });
  for (const e of [-0.2, 0.2]) w.tube([[m + e, -0.9, long + 0.1], [m + e, y + 0.7, long + 0.1], [m + e, y + 0.78, long - 0.05], [m + e, y, long - 0.25]], 0.02, 5);
  for (let i = 0; i < 6; i++) w.tube([[m - 0.2, -0.7 + i * 0.3, long + 0.1], [m + 0.2, -0.7 + i * 0.3, long + 0.1]], 0.013, 4);
  // Rods lean over the water with their lines out.
  s.beat(0.5, ...w.point(m, y, long));
  for (const [i, x] of [m - 0.75, m + 0.75].entries()) {
    const bend = i ? 0.25 : -0.3;
    w.stream('detail').surface(Mat.plastic, 0x1d1f20).tube([[x, y + 0.05, long - 0.7], [x + bend * 0.3, y + 1.3, long + 0.2], [x + bend, y + 2.1, long + 1.3], [x + bend * 1.3, y + 2.25, long + 2]], 0.013, 4);
    w.surface(Mat.plastic, 0xc8d0d2).tube([[x + bend * 1.3, y + 2.25, long + 2], [x + bend * 1.4, 0.05, long + 2.15]], 0.003, 3);
    w.surface(Mat.plastic, 0xb8432a);
    ball(w, x + bend * 1.4, 0.03, long + 2.15, 0.035, 5);
    s.spot('angler', x, y, long - 0.75, 0.6);
    w.prop(i ? 'bucket' : 'styrofoam_box', x - (i ? -0.2 : 0.1), y, long - 1.6, { yaw: r(120 + i) * 6, scale: i ? 0.6 : 0.8, seed: r(120 + i), wear: 0.8 });
  }
  w.prop('rope_coil', m - 0.7, y, 1.6, { yaw: r(122) * 6, seed: r(122) }).prop('lifebuoy', px, y + 1.3, pz - 0.06, { yaw: Math.PI, seed: r(123), wear: 0.6 });
  for (const side of [-1, 1]) {
    w.push().translate(m + side * (half + 1.25), 0, long * 0.52).rotate('y', side > 0 ? 0 : Math.PI);
    s.spot('berth', 0, 0, 0, 1.2);
    w.pop();
  }

  // The deck itself: bollards along the free sides, crates, a net drying on a frame.
  s.beat(0.2, f.x, DECK_Y, f.z);
  for (let k = 0; k < 4; k++) {
    if (k === land) continue;
    const e = edgeIn(w, foot, k, DECK_Y);
    if (k !== out) {
      bollard(w, e * 0.25, 0, 0.4);
      bollard(w, e * 0.75, 0, 0.4);
    }
    if (k === ((land + 1) & 3)) {
      crateStack(w, e * 0.5, 0, 0.55, (i) => s.rnd(c, i + 200));
    } else if (k === ((land + 3) & 3)) {
      w.stream('detail').surface(Mat.timber, 0x5d5348, { wear: 0.9 });
      for (const x of [e * 0.38, e * 0.38 + 1.7]) w.box(x - 0.05, 0, 0.9, x + 0.05, 1.7, 1.0, 'b');
      w.box(e * 0.38 - 0.15, 1.6, 0.9, e * 0.38 + 1.85, 1.7, 1.0, '');
      net(s, e * 0.38, e * 0.38 + 1.7, 0.35, 1.6, 0.95, 0.2);
    }
  }
  w.frame(0, 0, 0);
};

/** Fishing net hung from a bar, with floats. */
function net(s: Stage, x0: number, x1: number, y0: number, y1: number, z: number, belly: number): void {
  const { w } = s;
  w.stream('detail').surface(Mat.fabric, 0x46564e, { wear: 0.8 });
  const n = Math.max(3, Math.round((x1 - x0) / 0.17));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const low = y0 + 0.25 * Math.sin((i / n) * Math.PI * 2 + 1) * 0.5;
    w.tube([[x, y1, z], [x + 0.1, (y1 + low) / 2, z + belly], [x, low, z + belly * 0.6]], 0.006, 3);
  }
  const rows = Math.max(2, Math.round((y1 - y0) / 0.19));
  for (let j = 1; j <= rows; j++) {
    const t = j / rows;
    w.tube([[x0, y1 + (y0 - y1) * t, z + belly * Math.sin(t * 2.2)], [(x0 + x1) / 2, y1 + (y0 - y1) * t - 0.08, z + belly * Math.sin(t * 2.2) + 0.05], [x1, y1 + (y0 - y1) * t, z + belly * Math.sin(t * 2.2)]], 0.006, 3);
  }
  w.surface(Mat.plastic, 0xa8673c, { wear: 0.9 });
  for (let i = 0; i < 4; i++) ball(w, x0 + ((x1 - x0) * (i + 0.5)) / 4, y0 + 0.02, z + belly * 0.7, 0.06, 5);
}

export const stilt: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelBase(f.level);
  for (const c of f.cells) {
    const swatch = roomSwatch(s.town.get(c, f.level));
    const region = new Region(grid, [c]);
    const foot = region.inset(c, 0.5);
    s.beat(0.1, f.x, y, f.z);
    const free = [0, 1, 2, 3].filter((k) => !s.town.has(grid.neighbors[c * 4 + k]!, f.level));
    const held = [0, 1, 2, 3].find((k) => !free.includes(k)) ?? 0;
    // Lamps under the floor light the water.
    const [cx, cz] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
    w.frame(cx, y, cz);
    ceilingLamp(w, 0, -0.32, 0, 1.6, WARM, 7);
    s.glow(0, -0.6, 0, WARM, 1.6, 0.5);
    for (const [i, k] of free.entries()) {
      const l = edgeOut(w, foot, k, y);
      s.beat(0.25 + i * 0.12, ...w.point(l / 2, 0, 0));
      if (k === ((held + 2) & 3)) {
        // Hammock slung between two poles in front of the far side.
        const z = 0.95;
        w.stream('detail').surface(Mat.wood, 0x7a5c40, { wear: 0.7 });
        for (const x of [0.35, l - 0.35]) {
          w.tube([[x, -0.1, 0.05], [x, -0.1, z + 0.15]], 0.07, 5);
          w.tube([[x, -1.5, z], [x, 1.5, z]], 0.075, 6);
          w.tube([[x, -1.4, z], [x, -0.35, 0]], 0.05, 5);
        }
        hammock(s, 0.4, l - 0.4, 1.15, z, swatch.neon);
        lantern(w, 0.35, 1.45, z + 0.24, 0.15, 0.34, swatch.neon2, 2.5);
        s.glow(0.35, 1.16, z + 0.24, swatch.neon2, 0.9, 0.5, 'lantern', 0.3);
        s.spot('seat', l / 2, 0.45, z, 0.6);
      } else if (f.level < 5) {
        net(s, 0.5, l - 0.5, -2.1, -0.2, 0.12, 0.28);
        // A crab pot on a line down to the sea.
        const drop = y - 0.35;
        w.stream('detail').surface(Mat.fabric, 0xb9a477).tube([[l - 0.3, 0, 0.35], [l - 0.3, -drop, 0.35]], 0.02, 3);
        w.surface(Mat.rust, 0x8a5a3a);
        for (const yy of [0, 0.24, 0.48]) w.cylinder(l - 0.3, -drop - 0.3 + yy, 0.35, -drop - 0.26 + yy, 0.32, 0.32, 8, 'none');
        w.surface(Mat.neon, 0xffa03a, { glow: 0.3 });
        ball(w, l - 0.3, -drop + 0.32, 0.35, 0.13, 6);
      } else lantern(w, l / 2, -0.1, 0.1, 0.2, 0.45, swatch.neon2, 3);
    }
  }
  w.frame(0, 0, 0);
};

function hammock(s: Stage, x0: number, x1: number, y: number, z: number, color: number): void {
  const { w } = s;
  const n = 8;
  const m = (x0 + x1) / 2;
  const curve = (t: number) => [x0 + (x1 - x0) * t, y - 0.85 * 4 * t * (1 - t) * 0.75] as const;
  w.stream('foliage').surface(Mat.fabric, color, { wear: 0.3 });
  let prev: number[] | null = null;
  for (let i = 0; i <= n; i++) {
    const t = 0.14 + (0.72 * i) / n;
    const [x, yy] = curve(t);
    const wide = 0.42 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.08) / 0.84)));
    const row = [-1, -0.5, 0, 0.5, 1].map((k) => w.vertex(x, yy + Math.abs(k) ** 2 * 0.2, z + k * wide, 0, 0.8, -k * 0.6, (x - m) * 1.2, k * wide));
    if (prev) for (let j = 0; j < 4; j++) {
      w.tri(prev[j]!, row[j + 1]!, row[j]!);
      w.tri(prev[j]!, prev[j + 1]!, row[j + 1]!);
    }
    prev = row;
  }
  w.stream('detail').surface(Mat.fabric, 0xd8c8a0);
  for (const [a, b] of [[0, 0.14], [1, 0.86]] as const) {
    const [ax, ay] = curve(a);
    const [bx, by] = curve(b);
    for (const side of [-0.2, 0, 0.2]) w.tube([[ax, ay, z], [bx, by + Math.abs(side) * 0.2, z + side]], 0.018, 3);
  }
  w.surface(Mat.fabric, 0xf4e8d4).box(x0 + 0.62, y - 0.5, z - 0.16, x0 + 0.94, y - 0.36, z + 0.16, '');
}

