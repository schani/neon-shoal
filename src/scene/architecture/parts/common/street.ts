import { type LeafKind, leafSeed, Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { Swatch } from '../../../../model';
import { bulb, downlight, face } from './lamps';
import { block, boulder, raised, sheet } from './shapes';

/*
 * Set dressing. Every prop stands at (x, y, z) with its back towards -z, so against a wall z = 0 works.
 */

export function vendingMachine(w: MeshWriter, x: number, y: number, z: number, color: number, seed: number): void {
  w.stream('core').surface(Mat.plastic, color, { wear: 0.4 });
  block(w, x - 0.48, y, z + 0.03, x + 0.48, y + 1.85, z + 0.72, 0.05);
  w.surface(Mat.neon, 0xe8f6ff, { glow: 0.24 }).rect(x - 0.4, y + 0.72, x + 0.26, y + 1.72, z + 0.73);
  w.stream('detail');
  const cans = [0xc8302c, 0x2f7a4a, 0xe0a828, 0x2a5fa8, 0x7a3a8a];
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 5; i++) {
      const cx = x - 0.33 + i * 0.13;
      w.surface(Mat.plastic, cans[Math.floor((seed * 97 + row * 1.7 + i * 0.4) % cans.length)]!, { wear: 0.1 }).rect(cx - 0.045, y + 0.78 + row * 0.31, cx + 0.045, y + 0.98 + row * 0.31, z + 0.74);
    }
  w.surface(Mat.darkMetal, 0x15181a).rect(x - 0.36, y + 0.22, x + 0.2, y + 0.5, z + 0.73);
  w.surface(Mat.neon, 0xffffff, { glow: 0.3 }).rect(x + 0.3, y + 0.9, x + 0.4, y + 1.35, z + 0.73);
  face(w, x - 0.4, y + 0.72, x + 0.26, y + 1.72, z + 0.78, 0xe8f6ff, 0.24, 1, { shadow: 0.4 });
}

export function crate(w: MeshWriter, x: number, y: number, z: number, s: number, h: number, color: number, turn = 0): void {
  w.push().translate(x, y, z).rotate('y', turn);
  w.stream('detail').surface(Mat.wood, color, { wear: 0.6 });
  block(w, -s / 2, 0, -s / 2, s / 2, h, s / 2, 0.03);
  w.pop();
}

/** Loose stack of boxes, 1 to 4 high-ish, footprint about 1 m. */
export function crateStack(w: MeshWriter, x: number, y: number, z: number, rnd: (i: number) => number): void {
  const colors = [0x8a6a48, 0x4f6f86, 0x9a4436, 0x5f7a52, 0x77706a];
  const n = 2 + Math.floor(rnd(0) * 3);
  let top = 0;
  for (let i = 0; i < n; i++) {
    const s = 0.5 + rnd(i * 3 + 1) * 0.25;
    const h = 0.34 + rnd(i * 3 + 2) * 0.28;
    const side = i === 2 ? 0.62 : 0;
    crate(w, x + side, y + (side ? 0 : top), z + 0.42, s, h, colors[Math.floor(rnd(i * 3 + 3) * colors.length)]!, (rnd(i + 30) - 0.5) * 0.6);
    if (!side) top += h;
  }
}

export function barrel(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.metal, color, { wear: 0.8 });
  w.cylinder(x, y, z + 0.35, y + 0.88, 0.3, 0.3, 8, 'top');
  w.cylinder(x, y + 0.4, z + 0.35, y + 0.46, 0.325, 0.325, 8, 'none');
}

export function binBags(w: MeshWriter, x: number, y: number, z: number, rnd: (i: number) => number): void {
  w.stream('detail');
  for (let i = 0; i < 3; i++) {
    const r = 0.22 + rnd(i) * 0.12;
    w.surface(Mat.plastic, i === 1 ? 0x3d5668 : 0x24282b, { wear: 0.2 });
    boulder(w, x + (i - 1) * 0.42, y + r * 0.6, z + 0.36 + rnd(i + 5) * 0.2, r * 1.15, rnd(i + 9));
  }
}

/** Leaf cards crossing at the middle: any pot plant, shrub or weed. */
export function tuft(w: MeshWriter, x: number, y: number, z: number, size: number, color: number, seed: number, cards = 3, kind: LeafKind = 'cluster'): void {
  w.stream('foliage').surface(Mat.leaf, color, { seed: leafSeed(kind, seed % 1) });
  for (let i = 0; i < cards; i++) {
    const a = seed * 6.28 + (i / cards) * Math.PI;
    const c = Math.cos(a) * size * 0.55;
    const s = Math.sin(a) * size * 0.55;
    w.quad([x - c, y, z - s], [x + c, y, z + s], [x + c, y + size, z + s], [x - c, y + size, z - s], [0, 0, 1, 1]);
  }
}

export function planter(w: MeshWriter, x: number, y: number, z: number, length: number, color: number, seed: number, leaf = 0x5f9a4a): void {
  w.stream('detail').surface(Mat.concrete, color);
  block(w, x - length / 2, y, z + 0.05, x + length / 2, y + 0.42, z + 0.5, 0.04);
  const n = Math.max(1, Math.round(length / 0.5));
  for (let i = 0; i < n; i++) tuft(w, x - length / 2 + (length * (i + 0.5)) / n, y + 0.38, z + 0.28, 0.6 + ((seed * 7 + i * 0.37) % 1) * 0.45, leaf, (seed + i * 0.31) % 1, 2);
}

export function bench(w: MeshWriter, x: number, y: number, z: number, color = 0x6a4c36): void {
  w.stream('detail').surface(Mat.wood, color, { wear: 0.5 });
  w.box(x - 0.8, y + 0.4, z + 0.1, x + 0.8, y + 0.47, z + 0.55, '').box(x - 0.8, y + 0.62, z + 0.04, x + 0.8, y + 0.95, z + 0.1, '');
  w.surface(Mat.darkMetal, 0x2c3033);
  for (const s of [-0.65, 0.65]) w.box(x + s - 0.04, y, z + 0.08, x + s + 0.04, y + 0.4, z + 0.5, 't');
  w.anchor('seat', x, y + 0.47, z + 0.35);
}

export function stool(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.metal, 0x777d80).cylinder(x, y, z, y + 0.5, 0.05, 0.05, 4, 'none');
  w.surface(Mat.plastic, color).cylinder(x, y + 0.5, z, y + 0.58, 0.19, 0.19, 7, 'top');
}

export function bike(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.push().translate(x, y, z + 0.3).rotate('x', -0.12);
  w.stream('detail').surface(Mat.darkMetal, 0x1b1d1f);
  const wheel = (cx: number) =>
    w.tube(Array.from({ length: 9 }, (_, i) => [cx + Math.cos((i / 4) * Math.PI) * 0.31, 0.34 + Math.sin((i / 4) * Math.PI) * 0.31, 0] as const), 0.03, 3);
  wheel(-0.52);
  wheel(0.52);
  w.surface(Mat.metal, color);
  w.tube([[-0.52, 0.34, 0], [-0.18, 0.75, 0], [0.38, 0.78, 0], [0.52, 0.34, 0]], 0.03, 3);
  w.tube([[-0.18, 0.75, 0], [0.02, 0.32, 0], [0.38, 0.78, 0], [0.4, 1.0, 0]], 0.03, 3);
  w.surface(Mat.fabric, 0x2a2420).box(-0.32, 0.82, -0.07, -0.06, 0.9, 0.07, '');
  w.surface(Mat.metal, 0x9aa0a3).box(0.37, 0.98, -0.26, 0.43, 1.03, 0.26, '');
  w.pop();
}

/** Small table under a parasol, stools around it. Centred on (x, z), 0.8 m in radius. */
export function parasolTable(w: MeshWriter, x: number, y: number, z: number, color: number, seed: number): void {
  w.stream('detail').surface(Mat.metal, 0x8a9094);
  w.cylinder(x, y, z, y + 2.25, 0.035, 0.035, 5, 'none').cylinder(x, y + 0.7, z, y + 0.75, 0.42, 0.42, 9, 'both');
  w.stream('core').surface(Mat.fabric, color, { wear: 0.4 }).cylinder(x, y + 1.95, z, y + 2.4, 1.05, 0.04, 8, 'none');
  w.surface(Mat.fabric, color, { wear: 0.6 }).push().translate(x, y + 2.39, z).rotate('x', Math.PI).cylinder(0, 0.01, 0, 0.44, 0.04, 1.04, 8, 'none').pop();
  for (let i = 0; i < 3; i++) {
    const a = seed * 6 + i * 2.1;
    stool(w, x + Math.cos(a) * 0.68, y, z + Math.sin(a) * 0.68, 0xb8543c);
  }
  w.stream('detail').surface(Mat.neon, 0xffc070, { glow: 0.4 }).cylinder(x + 0.12, y + 0.75, z + 0.08, y + 0.9, 0.05, 0.05, 5, 'top');
  bulb(w, x + 0.12, y + 0.95, z + 0.08, 0xffc070, 6);
  w.anchor('seat', x + 0.68, y + 0.5, z);
}

/** Cargo under a tarpaulin. */
export function tarpPile(w: MeshWriter, x: number, y: number, z: number, length: number, color: number): void {
  const [a, b] = [x - length / 2, x + length / 2];
  w.stream('detail').surface(Mat.fabric, color, { wear: 0.7 });
  w.quad([a, y, z + 1], [b, y, z + 1], [b - 0.15, y + 0.75, z + 0.8], [a + 0.12, y + 0.85, z + 0.8]);
  w.quad([a + 0.12, y + 0.85, z + 0.8], [b - 0.15, y + 0.75, z + 0.8], [b - 0.2, y + 0.9, z + 0.2], [a + 0.1, y + 1.05, z + 0.2]);
  w.quad([b, y, z], [a, y, z], [a + 0.1, y + 1.05, z + 0.2], [b - 0.2, y + 0.9, z + 0.2]);
  w.quad([a, y, z], [a, y, z + 1], [a + 0.12, y + 0.85, z + 0.8], [a + 0.1, y + 1.05, z + 0.2]);
  w.quad([b, y, z + 1], [b, y, z], [b - 0.2, y + 0.9, z + 0.2], [b - 0.15, y + 0.75, z + 0.8]);
}

/** Coil of rope and a lifebuoy on a post. */
export function lifebuoy(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').surface(Mat.metal, 0xd8d4c8, { wear: 0.6 }).box(x - 0.04, y, z - 0.04, x + 0.04, y + 1.35, z + 0.04, 'b');
  w.surface(Mat.plastic, 0xe0502c, { wear: 0.4 });
  w.tube(Array.from({ length: 9 }, (_, i) => [x + Math.cos((i / 4) * Math.PI) * 0.27, y + 1.05 + Math.sin((i / 4) * Math.PI) * 0.27, z + 0.09] as const), 0.07, 4);
  w.surface(Mat.fabric, 0xb09a6c).cylinder(x + 0.55, y, z + 0.1, y + 0.16, 0.26, 0.24, 8, 'top');
}

/** Folding pavement sign. */
export function sandwichBoard(w: MeshWriter, x: number, y: number, z: number, color: number, seed: number): void {
  const slot = signSlot('icon', seed);
  w.stream('detail').surface(Mat.sign, color, { glow: 0.28, seed });
  w.quad([x - 0.28, y + 0.02, z + 0.62], [x + 0.28, y + 0.02, z + 0.62], [x + 0.28, y + 0.9, z + 0.42], [x - 0.28, y + 0.9, z + 0.42], [...slot.uv]);
  w.surface(Mat.wood, 0x33291f);
  w.quad([x + 0.28, y + 0.02, z + 0.18], [x - 0.28, y + 0.02, z + 0.18], [x - 0.28, y + 0.9, z + 0.4], [x + 0.28, y + 0.9, z + 0.4]);
}

/** Street lamp; the arm reaches along +z. */
export function streetLamp(w: MeshWriter, x: number, y: number, z: number, height: number, color: number, metal = 0x2c3236): void {
  w.stream('core').surface(Mat.darkMetal, metal);
  w.cylinder(x, y, z, y + 0.5, 0.13, 0.09, 6, 'none').cylinder(x, y + 0.5, z, y + height, 0.065, 0.05, 6, 'none');
  w.box(x - 0.05, y + height - 0.06, z - 0.05, x + 0.05, y + height + 0.04, z + 0.95, '');
  w.box(x - 0.14, y + height - 0.02, z + 0.42, x + 0.14, y + height + 0.1, z + 1.05, 'b');
  w.surface(Mat.neon, color, { glow: 0.55 }).box(x - 0.1, y + height - 0.08, z + 0.48, x + 0.1, y + height - 0.02, z + 1.0, 't');
  downlight(w, x, y + height - 0.1, z + 0.75, color, 4200, 0.86, { w: 0.35, range: 16, shadow: 1 });
  w.anchor('lamp', x, y + height - 0.1, z + 0.75, 1, color);
}

export function bollard(w: MeshWriter, x: number, y: number, z: number, color = 0x3c4246, light?: number): void {
  w.stream('detail').surface(Mat.metal, color, { wear: 0.7 });
  w.cylinder(x, y, z, y + 0.42, 0.13, 0.11, 7, 'none').cylinder(x, y + 0.42, z, y + 0.55, 0.19, 0.17, 7, 'top');
  if (light !== undefined) w.surface(Mat.neon, light, { glow: 0.4 }).cylinder(x, y + 0.34, z, y + 0.4, 0.13, 0.13, 7, 'none');
}

/** Electrical or telecom cabinet. */
export function cabinet(w: MeshWriter, x: number, y: number, z: number, width: number, h: number, color: number, light: number): void {
  w.stream('detail').surface(Mat.panel, color, { wear: 0.7 });
  raised(w, x - width / 2, y + 0.08, x + width / 2, y + h, z, z + 0.42, 0.03);
  w.surface(Mat.grate, 0x2a2e30).rect(x - width / 2 + 0.1, y + h * 0.65, x + width / 2 - 0.1, y + h * 0.88, z + 0.425);
  w.surface(Mat.neon, light, { glow: 0.4 }).rect(x + width / 2 - 0.16, y + h * 0.52, x + width / 2 - 0.09, y + h * 0.58, z + 0.426);
}

/** Dark cloth with an emblem, hung in a doorway. */
export function noren(w: MeshWriter, x0: number, x1: number, y: number, drop: number, z: number, color: number, emblem: number, seed: number): void {
  w.stream('detail').surface(Mat.wood, 0x33261d).box(x0 - 0.1, y - 0.03, z - 0.03, x1 + 0.1, y + 0.03, z + 0.03, '');
  const n = Math.max(2, Math.round((x1 - x0) / 0.5));
  const slot = signSlot('icon', seed);
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n + 0.02;
    const b = x0 + ((x1 - x0) * (i + 1)) / n - 0.02;
    const swing = 0.03 + ((seed * 13 + i * 0.41) % 1) * 0.08;
    w.surface(Mat.fabric, color, { wear: 0.3 });
    sheet(w, a, y - drop, b, y, z, swing);
    w.surface(Mat.sign, emblem, { glow: 0.12, seed });
    const m = (a + b) / 2;
    const r = Math.min((b - a) * 0.36, drop * 0.3);
    const zz = z + swing * 0.55 + 0.015;
    w.rect(m - r, y - drop * 0.55 - r, m + r, y - drop * 0.55 + r, zz, [...slot.uv]);
  }
}

export interface ClutterLook {
  swatch: Swatch;
  rnd: (i: number) => number;
  leaf?: number;
}

/** Fill free stretches [x0, x1] at the foot of a wall with things people leave there. Nothing reaches further than 1 m. */
export function streetClutter(w: MeshWriter, spans: readonly (readonly [number, number])[], look: ClutterLook, density = 0.7): void {
  const { swatch, rnd } = look;
  let i = 0;
  for (const [a, b] of spans) {
    let x = a + 0.1;
    while (x < b - 0.5) {
      const r = rnd(i * 5 + 100);
      const s = rnd(i * 5 + 101);
      const room = b - x;
      i++;
      if (rnd(i * 5 + 102) > density) {
        x += 0.9;
        continue;
      }
      if (r < 0.16 && room > 1.1) {
        vendingMachine(w, x + 0.55, 0, 0, [0xc4323a, 0x2f6fb0, 0xe6e8ea][Math.floor(s * 3)]!, s);
        x += 1.2;
      } else if (r < 0.34 && room > 1.5) {
        crateStack(w, x + 0.45, 0, 0, (k) => rnd(i * 5 + 200 + k));
        x += 1.6;
      } else if (r < 0.46 && room > 1.8) {
        bench(w, x + 0.9, 0, 0);
        x += 2;
      } else if (r < 0.6 && room > 1.2) {
        planter(w, x + 0.6, 0, 0, 1.1, swatch.trim, s, look.leaf);
        x += 1.4;
      } else if (r < 0.72 && room > 1.8) {
        bike(w, x + 0.9, 0, 0, s > 0.5 ? swatch.neon : 0x6a7278);
        x += 2;
      } else if (r < 0.84 && room > 1.3) {
        binBags(w, x + 0.6, 0, 0, (k) => rnd(i * 5 + 300 + k));
        x += 1.4;
      } else if (r < 0.93) {
        cabinet(w, x + 0.4, 0, 0, 0.7, 1.1 + s * 0.4, 0x6f7a78, swatch.neon2);
        x += 1;
      } else {
        barrel(w, x + 0.35, 0, 0, s > 0.5 ? 0x9a4a32 : 0x46606c);
        x += 0.8;
      }
    }
  }
}
