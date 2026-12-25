import { Mat, type MeshWriter, SIGN_ART, SIGN_SLOTS, type SignSlot } from '../../../../engine';
import { mix } from './outline';
import { bulb, face } from '../common';

/** Shop names set in script and disco lettering suit the period. */
const DECO = SIGN_ART.filter((a) => a.shape === 'wide').flatMap((a, i) => (['script', 'disco', 'tilt', 'bungee'].includes(a.font) ? [SIGN_SLOTS.wide[i]!] : []));
export const decoSign = (seed: number): SignSlot => DECO[Math.floor(seed * DECO.length) % DECO.length]!;

/** Beach furniture. All in the writer's current frame, standing on (x, y, z). */

/** Striped cone on a pole, 1.1 m radius. */
export function parasol(w: MeshWriter, x: number, y: number, z: number, a: number, b: number): void {
  w.stream('detail').surface(Mat.metal, 0xf4f4f0).cylinder(x, y, z, y + 2.25, 0.03, 0.03, 3, 'none');
  const n = 8;
  for (const under of [false, true])
    for (let i = 0; i < n; i++) {
      w.surface(Mat.fabric, under ? 0xb8a8a0 : i % 2 ? a : b, { wear: 0.1 });
      const p = (i / n) * Math.PI * 2;
      const q = ((i + 1) / n) * Math.PI * 2;
      const s = under ? -1 : 1;
      const k = w.vertex(x, y + 2.35, z, 0, s, 0, 0, 0);
      w.vertex(x + Math.cos(p) * 1.1, y + 1.95, z + Math.sin(p) * 1.1, Math.cos(p) * 0.4 * s, 0.9 * s, Math.sin(p) * 0.4 * s, 0, 1);
      w.vertex(x + Math.cos(q) * 1.1, y + 1.95, z + Math.sin(q) * 1.1, Math.cos(q) * 0.4 * s, 0.9 * s, Math.sin(q) * 0.4 * s, 1, 1);
      if (under) w.tri(k, k + 1, k + 2);
      else w.tri(k, k + 2, k + 1);
    }
}

/** Sun lounger, 1.8 m long, head towards `yaw`. */
export function lounger(w: MeshWriter, x: number, y: number, z: number, yaw: number, color: number): void {
  w.push().translate(x, y, z).rotate('y', yaw);
  w.stream('detail').surface(Mat.fabric, color, { wear: 0.1 }).box(-0.33, 0.26, -0.9, 0.33, 0.36, 0.35, 'b');
  w.push().translate(0, 0.31, 0.35).rotate('x', -0.7).box(-0.33, -0.05, 0, 0.33, 0.05, 0.75, 'b').pop();
  w.surface(Mat.plastic, 0xffffff).box(-0.3, 0, -0.75, 0.3, 0.26, -0.67, 'tb').box(-0.3, 0, 0.3, 0.3, 0.26, 0.38, 'tb');
  w.pop();
}

/** Plastic lawn flamingo, 1 m tall. It has opinions about the neighbours. */
export function flamingo(w: MeshWriter, x: number, y: number, z: number, yaw: number, color = 0xff6a9c): void {
  w.push().translate(x, y, z).rotate('y', yaw);
  w.stream('detail').surface(Mat.darkMetal, 0x4a4a50).box(-0.08, 0, -0.02, -0.04, 0.5, 0.02, 'tb').box(0.04, 0, -0.02, 0.08, 0.5, 0.02, 'tb');
  w.surface(Mat.plastic, color, { wear: 0.1 });
  const body = [
    [0, 0.6, 0.24],
    [0.15, 0.6, 0],
    [0, 0.6, -0.38],
    [-0.15, 0.6, 0],
  ] as const;
  for (let i = 0; i < 4; i++) {
    const a = body[i]!;
    const b = body[(i + 1) % 4]!;
    const nx = a[0] + b[0];
    const nz = a[2] + b[2] + 0.07;
    const l = Math.hypot(nx, nz) * 1.4 || 1;
    for (const s of [1, -1]) {
      const k = w.vertex(a[0], a[1], a[2], nx / l, 0.6 * s, nz / l, 0, 0);
      w.vertex(b[0], b[1], b[2], nx / l, 0.6 * s, nz / l, 0, 0);
      w.vertex(0, 0.6 + s * 0.16, -0.05, 0, s, 0, 0, 0);
      if (s > 0) w.tri(k, k + 1, k + 2);
      else w.tri(k, k + 2, k + 1);
    }
  }
  w.tube([[0, 0.62, 0.18], [0, 0.82, 0.32], [0, 0.98, 0.2], [0, 1.06, 0.3]], 0.035, 4);
  w.surface(Mat.plastic, 0x2a2428).box(-0.03, 0.96, 0.3, 0.03, 1.03, 0.42, 'k');
  w.pop();
}

/** Globe lamp on a white post, 3 m, with its light. */
export function globeLamp(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.metal, 0xf2f2ee).cylinder(x, y, z, y + 2.6, 0.09, 0.05, 5, 'none');
  w.surface(Mat.neon, color, { glow: 0.34 });
  w.cylinder(x, y + 2.58, z, y + 2.74, 0.1, 0.2, 7, 'none').cylinder(x, y + 2.74, z, y + 2.92, 0.2, 0.12, 7, 'top');
  bulb(w, x, y + 2.75, z, color, 260, { w: 0.4, shadow: 0.9 });
}

/** Neon lettering on a white scaffold, facing local +z, bottom centre at (x, y, z). The back shows its ribs and a tube round the edge. */
export function roofSign(w: MeshWriter, x: number, y: number, z: number, wide: number, seed: number, color: number, trim: number): void {
  const slot = decoSign(seed);
  const tall = wide / slot.aspect;
  const [x0, x1, y0, y1] = [x - wide / 2, x + wide / 2, y + 0.8, y + 0.8 + tall];
  w.stream('detail').surface(Mat.metal, trim);
  for (const s of [-0.38, 0, 0.38]) {
    w.box(x + s * wide - 0.05, y, z - 0.16, x + s * wide + 0.05, y1 + 0.2, z - 0.06, 'tbf');
    if (s) w.push().translate(x + s * wide, y, z - 1.1).rotate('x', 0.62).box(-0.04, 0, -0.04, 0.04, 1.75, 0.04, 'tb').pop();
  }
  w.box(x0, y0 + tall / 2 - 0.04, z - 0.16, x1, y0 + tall / 2 + 0.04, z - 0.06, 'f');
  w.stream('core').surface(Mat.sign, color, { glow: 0.42, seed }).rect(x0, y0, x1, y1, z, [...slot.uv]);
  w.surface(Mat.panel, mix(color, 0xf4f0f4, 0.6), { wear: 0.4 }).quad([x1, y0, z - 0.06], [x0, y0, z - 0.06], [x0, y1, z - 0.06], [x1, y1, z - 0.06]);
  w.surface(Mat.neon, color, { glow: 0.36 });
  w.box(x0 - 0.05, y1, z - 0.08, x1 + 0.05, y1 + 0.06, z + 0.02, '').box(x0 - 0.05, y0 - 0.06, z - 0.08, x1 + 0.05, y0, z + 0.02, '');
  w.box(x0 - 0.05, y0, z - 0.08, x0, y1, z + 0.02, 'tb').box(x1, y0, z - 0.08, x1 + 0.05, y1, z + 0.02, 'tb');
  face(w, x0, y0, x1, y1, z + 0.05, color, 0.42, 0.45);
  w.emit(x, y0, z - 0.6, color, 2);
}

/** Roadside pylon: a white fin, lettering, and an arrow that says you have arrived. Faces local ±z. */
export function pylon(w: MeshWriter, x: number, y: number, z: number, seed: number, wall: number, neon: number, neon2: number): void {
  w.push().translate(x, y, z);
  w.stream('core').surface(Mat.stucco, 0xfffaf2, { wear: 0.25 });
  w.box(-0.7, 0, -0.14, -0.4, 4.6, 0.14, '').box(-0.32, 0, -0.1, -0.16, 3.9, 0.1, '');
  w.surface(Mat.stucco, wall, { wear: 0.25 }).box(-0.85, 0, -0.3, 0, 0.35, 0.3, 'b');
  const slot = decoSign(seed);
  const wide = 2.7;
  const tall = wide / slot.aspect;
  w.surface(Mat.darkMetal, 0x332c3c).box(-0.4, 2.95, -0.1, -0.4 + wide + 0.1, 3.05 + tall, 0.1, '');
  w.surface(Mat.sign, neon, { glow: 0.42, seed });
  w.rect(-0.35, 3, -0.35 + wide, 3 + tall, 0.115, [...slot.uv]);
  w.push().rotate('y', Math.PI).rect(0.35 - wide, 3, 0.35, 3 + tall, 0.115, [...slot.uv]).pop();
  w.surface(Mat.neon, neon2, { glow: 0.4 });
  w.tube([[-0.55, 4.72, 0], [0.4, 4.95, 0], [1.5, 4.7, 0], [2.6, 4.2, 0], [2.6, 3.1, 0], [1.9, 2.6, 0], [0.7, 2.5, 0]], 0.05, 5);
  w.tube([[1.0, 2.74, 0], [0.66, 2.5, 0], [1.02, 2.24, 0]], 0.05, 5);
  w.box(-0.58, 0.4, 0.14, -0.52, 4.5, 0.2, 'k').box(-0.58, 0.4, -0.2, -0.52, 4.5, -0.14, '');
  bulb(w, 0.7, 3.6, 0.6, neon, 200, { w: 1.2 });
  bulb(w, 0.7, 3.6, -0.6, neon2, 200, { w: 1.2 });
  w.pop();
}

/** Pavement table with two stools. */
export function cafeTable(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.metal, 0xe8eeee).cylinder(x, y, z, y + 0.72, 0.05, 0.05, 5, 'none');
  w.surface(Mat.plastic, 0xfffaf4, { wear: 0.15 }).cylinder(x, y + 0.72, z, y + 0.78, 0.36, 0.36, 9, 'top');
  for (const s of [-1, 1]) {
    w.surface(Mat.metal, 0xe8eeee).cylinder(x + s * 0.62, y, z, y + 0.42, 0.12, 0.05, 5, 'none');
    w.surface(Mat.plastic, color, { wear: 0.15 }).cylinder(x + s * 0.62, y + 0.42, z, y + 0.52, 0.2, 0.2, 8, 'top');
    w.anchor('seat', x + s * 0.62, y + 0.52, z);
  }
}
