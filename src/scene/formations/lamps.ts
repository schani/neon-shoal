import { Mat, type MeshWriter } from '../../engine';
import type { Stage } from './stage';
import { ball } from './plants';

type V3 = readonly [number, number, number];

export const WARM = 0xffb86a;
export const GROW = 0xff6ad8;

/** Bulbs on a cable sagging from a to b, in the writer's frame. One emitter per few bulbs keeps the light list short. */
export function stringLights(s: Stage, a: V3, b: V3, sag: number, colors: readonly number[], gap = 0.55, bulb = 0.035): void {
  const { w } = s;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const on = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  w.stream('detail').surface(Mat.plastic, 0x16181a);
  const parts = Math.max(4, Math.round(length / 1.4));
  w.tube(Array.from({ length: parts + 1 }, (_, i) => on(i / parts)), 0.01, 3);
  const n = Math.max(2, Math.round(length / gap));
  for (let i = 0; i < n; i++) {
    const [x, y, z] = on((i + 0.5) / n);
    const color = colors[i % colors.length]!;
    w.stream('detail').surface(Mat.plastic, 0x16181a).cylinder(x, y - 0.045, z, y, 0.014, 0.012, 5, 'none');
    w.stream('core').surface(Mat.neon, color, { glow: 0.8 });
    ball(w, x, y - 0.045 - bulb * 0.9, z, bulb, 5);
    if (i % 6 === 2) {
      w.light('point', x, y - 0.08, z, { color, power: 40, w: 0.3 });
      s.glow(x, y - 0.08, z, color, 0.75, 0.35, 'lantern', (i * 0.37) % 1);
    }
  }
}

/** Flat ring lamp for plants that hangs in the air by itself, shining down. */
export function growLamp(s: Stage, x: number, y: number, z: number, radius: number, color = GROW): void {
  const { w } = s;
  const ring = (r: number, yy: number) => Array.from({ length: 21 }, (_, i) => [x + Math.cos((i / 20) * 6.2832) * r, yy, z + Math.sin((i / 20) * 6.2832) * r] as const);
  w.stream('core').surface(Mat.metal, 0xd8dcde, { wear: 0.15 }).tube(ring(radius, y + 0.07), 0.13, 6);
  w.surface(Mat.neon, color, { glow: 0.5 }).tube(ring(radius, y - 0.05), 0.075, 5);
  w.surface(Mat.metal, 0xb8bec2).cylinder(x, y + 0.02, z, y + 0.24, 0.3, 0.2, 10, 'both');
  w.surface(Mat.neon, 0xfff0f8, { glow: 0.42 }).cylinder(x, y - 0.05, z, y + 0.02, 0.22, 0.24, 10, 'none');
  w.stream('detail').surface(Mat.metal, 0xa8aeb2);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.4;
    w.tube([[x + Math.cos(a) * 0.2, y + 0.12, z + Math.sin(a) * 0.2], [x + Math.cos(a) * radius, y + 0.08, z + Math.sin(a) * radius]], 0.03, 4);
    // Rotor pods keep it aloft.
    const [px, pz] = [x + Math.cos(a) * (radius + 0.28), z + Math.sin(a) * (radius + 0.28)];
    w.cylinder(px, y + 0.06, pz, y + 0.15, 0.2, 0.2, 8, 'both');
  }
  w.light('spot', x, y - 0.1, z, { color, power: 420, angle: 1.15, w: radius * 1.4, shadow: 0.9 });
  s.glow(x, y - 0.1, z, color, radius * 1.7, 0.32);
}

/** Knee-high garden light: a post with a glowing cap. */
export function pathLight(s: Stage, x: number, y: number, z: number, color = WARM): void {
  const { w } = s;
  w.stream('detail').surface(Mat.darkMetal, 0x2a2e30).cylinder(x, y, z, y + 0.5, 0.045, 0.045, 5, 'none');
  w.cylinder(x, y + 0.62, z, y + 0.7, 0.17, 0.05, 7, 'both');
  w.stream('core').surface(Mat.neon, color, { glow: 0.36 }).cylinder(x, y + 0.5, z, y + 0.62, 0.08, 0.08, 7, 'none');
  w.light('point', x, y + 0.56, z, { color, power: 14, w: 0.16 });
  s.glow(x, y + 0.56, z, color, 0.55, 0.5);
}

/** Straight round bar between two points in the writer's frame. */
export function rod(w: MeshWriter, a: V3, b: V3, r: number, seg = 5): void {
  w.tube([a, b], r, seg);
}
