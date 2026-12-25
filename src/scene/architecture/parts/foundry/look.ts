import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import { hash, roomStyle, type Swatch, type Town } from '../../../../model';
import { downlight } from '../common';

const FOUNDRY = 3;

export const SODIUM = 0xffa040;
export const MOLTEN = 0xff6a1a;
export const HAZARD = 0xffc21e;
const PIPES = [0xc8962c, 0x8f3b2a, 0x3f6f78, 0xa9afad, 0x5d7a48];

export const isFoundry = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === FOUNDRY;
};

export const pipeColor = (seed: number): number => PIPES[Math.floor(seed * PIPES.length) % PIPES.length]!;

/** Pipe racks and catwalks run at the same levels in the whole district, so they meet between buildings. */
export const pipeLevel = (level: number): boolean => hash(level, 71) < 0.62;
export const catwalkLevel = (level: number): boolean => level % 4 === 3;

export const sheet = (w: MeshWriter, s: Swatch, wear = 0.34): MeshWriter => w.surface(Mat.corrugated, s.wall, { wear });
export const steel = (w: MeshWriter, s: Swatch): MeshWriter => w.surface(Mat.darkMetal, s.trim, { wear: 0.4 });
export const hazard = (w: MeshWriter): MeshWriter => w.surface(Mat.hazard, HAZARD, { wear: 0.4 });
export const pipe = (w: MeshWriter, seed: number): MeshWriter => w.surface(Mat.metal, pipeColor(seed), { wear: 0.35 });

/** Hooded sodium lamp on a wall bracket at (x, y). */
export function sodiumLamp(w: MeshWriter, x: number, y: number, power = 6, z = 0): void {
  w.stream('core').surface(Mat.darkMetal, 0x24272a);
  w.box(x - 0.04, y + 0.12, z, x + 0.04, y + 0.2, z + 0.62);
  w.quad([x - 0.24, y, z + 0.8], [x + 0.24, y, z + 0.8], [x + 0.1, y + 0.22, z + 0.58], [x - 0.1, y + 0.22, z + 0.58]);
  w.quad([x - 0.24, y, z + 0.34], [x - 0.24, y, z + 0.8], [x - 0.1, y + 0.22, z + 0.58], [x - 0.1, y + 0.22, z + 0.5]);
  w.quad([x + 0.24, y, z + 0.8], [x + 0.24, y, z + 0.34], [x + 0.1, y + 0.22, z + 0.5], [x + 0.1, y + 0.22, z + 0.58]);
  w.quad([x + 0.24, y, z + 0.34], [x - 0.24, y, z + 0.34], [x - 0.1, y + 0.22, z + 0.5], [x + 0.1, y + 0.22, z + 0.5]);
  w.surface(Mat.neon, SODIUM, { glow: 0.5 }).box(x - 0.17, y - 0.05, z + 0.42, x + 0.17, y + 0.02, z + 0.72, 't');
  downlight(w, x, y - 0.06, z + 0.57, SODIUM, power * 110, 1.1, { w: 0.34, shadow: 1 });
}

/** Lit segments of a stencilled digit: top, middle, bottom, then left and right, upper and lower. */
const DIGITS = ['1011111', '0000011', '1110110', '1110011', '0101011', '1111001', '1111101', '1000011', '1111111', '1111011'];

/** Stencilled number, `size` metres tall, left edge at x. */
export function numeral(w: MeshWriter, text: string, x: number, y: number, size: number, z: number, color = 0xe8e4d8): void {
  w.stream('core').surface(Mat.plastic, color, { wear: 0.75 });
  const t = size * 0.13;
  const b = size * 0.54;
  const m = size / 2;
  const g = size * 0.025;
  for (const ch of text) {
    const on = DIGITS[Number(ch)]!;
    const bar = (i: number, x0: number, y0: number, x1: number, y1: number) => on[i] === '1' && w.rect(x + x0, y + y0, x + x1, y + y1, z);
    bar(0, 0, size - t, b, size);
    bar(1, t + g, m - t / 2, b - t - g, m + t / 2);
    bar(2, 0, 0, b, t);
    bar(3, 0, m + g, t, size - t - g);
    bar(4, 0, t + g, t, m - g);
    bar(5, b - t, m + g, b, size - t - g);
    bar(6, b - t, t + g, b, m - g);
    x += b + size * 0.16;
  }
}

/** Enamel notice: high voltage, no smoking, wash your hands. */
export function notice(w: MeshWriter, x: number, y: number, z: number, seed: number, color = 0xffd23c): void {
  const slot = signSlot('label', seed);
  const h = 0.42;
  const half = (h * Math.min(2.4, slot.aspect)) / 2;
  w.stream('detail').surface(Mat.sign, color, { glow: 0.14, seed }).rect(x - half, y, x + half, y + h, z, [...slot.uv]);
}

/** Dial on a stub, glowing faintly. */
export function gauge(w: MeshWriter, x: number, y: number, z: number, r: number): void {
  w.stream('detail').push().translate(x, y, z).rotate('x', Math.PI / 2);
  w.surface(Mat.metal, 0x8c7a4c).cylinder(0, -0.12, 0, 0.05, r, r, 9, 'none');
  w.surface(Mat.plastic, 0xf0ead6, { glow: 0.12 }).cylinder(0, 0.03, 0, 0.045, r * 0.86, r * 0.86, 9, 'top');
  w.pop();
  w.surface(Mat.plastic, 0xb0281c).quad([x - 0.02, y - 0.02, z + 0.05], [x + 0.02, y - 0.02, z + 0.05], [x + r * 0.6, y + r * 0.5, z + 0.05], [x + r * 0.5, y + r * 0.56, z + 0.05]);
}

/** Hand wheel facing out of the wall. */
export function valve(w: MeshWriter, x: number, y: number, z: number, r: number, color = 0xb0281c): void {
  w.stream('detail').surface(Mat.metal, 0x5a5f60).box(x - 0.03, y - 0.03, z, x + 0.03, y + 0.03, z + 0.2);
  w.surface(Mat.metal, color, { wear: 0.5 });
  w.tube(Array.from({ length: 9 }, (_, i) => [x + Math.cos((i / 4) * Math.PI) * r, y + Math.sin((i / 4) * Math.PI) * r, z + 0.2] as const), 0.03, 4);
  w.box(x - r, y - 0.02, z + 0.18, x + r, y + 0.02, z + 0.22).box(x - 0.02, y - r, z + 0.18, x + 0.02, y + r, z + 0.22);
}
