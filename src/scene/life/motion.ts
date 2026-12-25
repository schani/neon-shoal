import { Matrix4, Vector3 } from 'three/webgpu';
import type { Light } from '../../engine';

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Second-order follower: eases in, overshoots a touch when `damping` < 1, settles. */
export class Spring {
  velocity = 0;
  constructor(public value = 0) {}
  update(target: number, dt: number, stiffness: number, damping = 1): number {
    const h = Math.min(dt, 0.04);
    this.velocity += ((target - this.value) * stiffness * stiffness - this.velocity * 2 * damping * stiffness) * h;
    this.value += this.velocity * h;
    return this.value;
  }
}

const f = new Vector3();
const r = new Vector3();
const u = new Vector3();
const up = new Vector3(0, 1, 0);

/** Body matrix from heading (0 = +z), nose-up pitch and roll (positive drops the right side). */
export function attitude(out: Matrix4, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, scale = 1): Matrix4 {
  const cp = Math.cos(pitch);
  f.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
  r.crossVectors(up, f).normalize();
  u.crossVectors(f, r);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const rx = r.x * c + u.x * s;
  const ry = r.y * c + u.y * s;
  const rz = r.z * c + u.z * s;
  const ux = u.x * c - r.x * s;
  const uy = u.y * c - r.y * s;
  const uz = u.z * c - r.z * s;
  return out.set(rx * scale, ux * scale, f.x * scale, x, ry * scale, uy * scale, f.y * scale, y, rz * scale, uz * scale, f.z * scale, z, 0, 0, 0, 1);
}

export const smooth = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

export const wrap = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** Cubic Hermite between two points with given end velocities (per unit t). */
export function hermite(a: Point, va: Point, b: Point, vb: Point, t: number, out: Point): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const h0 = 2 * t3 - 3 * t2 + 1;
  const h1 = t3 - 2 * t2 + t;
  const h2 = 3 * t2 - 2 * t3;
  const h3 = t3 - t2;
  out.x = a.x * h0 + va.x * h1 + b.x * h2 + vb.x * h3;
  out.y = a.y * h0 + va.y * h1 + b.y * h2 + vb.y * h3;
  out.z = a.z * h0 + va.z * h1 + b.z * h2 + vb.z * h3;
  return out;
}

/** Headlight or searchlight of something that moves. Linear colour, peak candela, half-angle in radians, range in metres. */
export function beam(x: number, y: number, z: number, yaw: number, pitch: number, [r, g, b]: readonly [number, number, number], candela: number, angle: number, range: number): Light {
  const level = Math.cos(pitch);
  const dir = [Math.sin(yaw) * level, Math.sin(pitch), Math.cos(yaw) * level] as const;
  return { kind: 'spot', x, y, z, dir, along: [1, 0, 0], r: r * candela, g: g * candela, b: b * candela, range, angle, core: 0.7, w: 0.3, h: 0.3, mode: 0, shadow: 0, part: 0 };
}
