import { BufferAttribute, BufferGeometry, Matrix4, Quaternion } from 'three/webgpu';
import type { Wall } from '../../model';
import type { Light, LightKind } from '../lights/light';
import type { PropName, PropRef } from '../props/catalog';
import { kit, type RunKit } from '../props/runs';

/** Surface ids understood by the city material. UVs are in metres unless noted. */
export const Mat = {
  concrete: 0,
  panel: 1,
  tile: 2,
  stucco: 3,
  metal: 4,
  corrugated: 5,
  rust: 6,
  darkMetal: 7,
  wood: 8,
  roofTile: 9,
  asphalt: 10,
  paving: 11,
  grate: 12,
  plastic: 13,
  fabric: 14,
  soil: 15,
  /** Reflective curtain wall with mullions; lit offices behind. */
  glass: 16,
  /** Interior-mapped room. uv 0..1 across the pane; aspect from world size; seed picks the room, higher is lit for more of the night; any glow keeps it lit. */
  window: 17,
  /** Sign atlas. uv from SIGN_SLOTS; glows in the tint colour, painted at glow 0. Seed above 0.86 blinks. */
  sign: 18,
  /** Bare neon tube or LED strip in the tint colour. */
  neon: 19,
  /** Animated LED advert. uv 0..1; seed from screenSeed(). */
  screen: 20,
  /** Leaves and grass; use the 'foliage' stream. uv 0..1 on a leaf card, v = 0 at the stem; seed from leafSeed(). */
  leaf: 21,
  /** Diagonal hazard paint. */
  hazard: 22,
  /** Rough rock. */
  rock: 23,
  /** Tree trunks and limbs; v runs along them. */
  bark: 24,
} as const;
export type MatId = (typeof Mat)[keyof typeof Mat];

/** core: walls, roofs, signs. detail: clutter, dropped from reflections and at distance. foliage: two-sided cut-outs. holo: additive. */
export const STREAMS = ['core', 'detail', 'foliage', 'holo'] as const;
export type Stream = (typeof STREAMS)[number];

export interface SurfaceOptions {
  /** 0..1, squared and scaled ×32 by the material. */
  glow?: number;
  /** 0..1 variation: window occupants, sign flicker, advert choice. */
  seed?: number;
  /** 0 factory-new → 1 ruined. */
  wear?: number;
}

type V3 = readonly [number, number, number];
type Row3 = [number, number, number, number, number, number, number, number, number, number, number, number];
const basis = new Matrix4();
const turn = new Quaternion();
/** Narrow wooden faces are single timbers, not boarding. */
const isTimber = (w: number, h: number): boolean => Math.min(w, h) < 0.36 || (Math.min(w, h) < 0.8 && Math.max(w, h) > 4 * Math.min(w, h));

/** Growable vertex streams, split by attribute so that merging is a plain memory copy. */
class Buf {
  position = new Float32Array(3072);
  uv = new Float32Array(2048);
  normal = new Uint32Array(1024);
  tint = new Uint32Array(1024);
  data = new Uint32Array(1024);
  part = new Uint32Array(1024);
  index = new Uint32Array(3072);
  count = 0;
  indices = 0;

  growVertices(): void {
    this.position = grown(this.position);
    this.uv = grown(this.uv);
    this.normal = grown(this.normal);
    this.tint = grown(this.tint);
    this.data = grown(this.data);
    this.part = grown(this.part);
  }

  tri(a: number, b: number, c: number): void {
    if (this.indices + 3 > this.index.length) this.index = grown(this.index);
    this.index[this.indices++] = a;
    this.index[this.indices++] = b;
    this.index[this.indices++] = c;
  }
}

function grown<T extends Float32Array | Uint32Array>(a: T): T {
  const next = new (a.constructor as new (n: number) => T)(a.length * 2);
  next.set(a);
  return next;
}

/** Finished vertex data of one room, cheap to concatenate into chunks. */
export interface MeshChunk {
  vertices: number;
  position: Float32Array;
  uv: Float32Array;
  /** i8×4 normalised, packed. */
  normal: Uint32Array;
  /** u8×4 normalised, packed. */
  tint: Uint32Array;
  /** u8×4 normalised, packed. */
  data: Uint32Array;
  /** Part id (cell * LEVELS + level) per vertex, for pop-in animation. */
  part: Uint32Array;
  index: Uint32Array;
}

/** Named point recorded beside the mesh: `dx, dz` is the frame's outward direction. */
export interface Anchor {
  kind: AnchorKind;
  part: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  size: number;
  color: number;
}
/** steam … spores feed the weather particles; the rest tell life where to go. */
export type AnchorKind = 'steam' | 'smoke' | 'flame' | 'sparks' | 'spores' | 'door' | 'lamp' | 'seat' | 'counter' | 'perch';

export interface Emitter {
  x: number;
  y: number;
  z: number;
  /** Linear RGB × power. */
  r: number;
  g: number;
  b: number;
  /** 0 always on; 1 follows night; 2 flickers. */
  mode: number;
}

export interface PropOptions {
  /** Turn about the frame's vertical, radians. */
  yaw?: number;
  scale?: number;
  tint?: number;
  seed?: number;
  wear?: number;
  /** Lit bulbs, tubes and panels: 1 is a normal lamp. Add a light() for what it throws on its surroundings. */
  glow?: number;
  mode?: 0 | 1 | 2;
}
export type RunOptions = Omit<PropOptions, 'yaw' | 'scale' | 'glow' | 'mode'>;

export interface LightOptions {
  color: number;
  /** Candela (point, spot) or nits (rect, tube). */
  power: number;
  /** Local axis a spot points along or a rect faces. Default: out of the wall for rects, down otherwise. */
  dir?: V3;
  /** Local axis of a rect's width or a tube's length. Default: local x. */
  along?: V3;
  range?: number;
  angle?: number;
  w?: number;
  h?: number;
  mode?: 0 | 1 | 2;
  shadow?: number;
}

/** Everything drawn since the last `finish()`. */
export interface Drawing {
  chunks: Partial<Record<Stream, MeshChunk>>;
  emitters: Emitter[];
  anchors: Anchor[];
  props: PropRef[];
  lights: Light[];
}

const srgb = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Linear RGB triple from a hex colour. */
export const linear = (hex: number): [number, number, number] => [srgb(((hex >> 16) & 255) / 255), srgb(((hex >> 8) & 255) / 255), srgb((hex & 255) / 255)];

/**
 * Immediate-mode geometry builder. Set a frame (local x right, y up, z out of the wall), a surface,
 * then draw. All coordinates below are local to the frame.
 */
export class MeshWriter {
  private bufs: Record<Stream, Buf> = { core: new Buf(), detail: new Buf(), foliage: new Buf(), holo: new Buf() };
  private buf = this.bufs.core;
  private readonly o = [0, 0, 0];
  private readonly ax = [1, 0, 0];
  private readonly ay = [0, 1, 0];
  private readonly az = [0, 0, 1];
  private readonly stack: number[][] = [];
  private tint = 0x00ffffff;
  private data = 0xff000000;
  /** Part id stamped on every vertex. */
  part = 0;
  readonly emitters: Emitter[] = [];
  readonly anchors: Anchor[] = [];
  readonly props: PropRef[] = [];
  readonly lights: Light[] = [];

  stream(s: Stream): this {
    this.buf = this.bufs[s];
    return this;
  }

  surface(mat: MatId, color: number, opt: SurfaceOptions = {}): this {
    this.tint = ((color >> 16) & 255) | (color & 0xff00) | ((color & 255) << 16) | (byte(opt.glow ?? 0) << 24);
    this.data = mat | (byte(opt.seed ?? 0) << 8) | (byte(opt.wear ?? 0.4) << 16) | (255 << 24);
    return this;
  }

  /** Frame with vertical y: origin plus the horizontal direction of local x. Local z = x × y. */
  frame(ox: number, oy: number, oz: number, rx = 1, rz = 0): this {
    this.o[0] = ox;
    this.o[1] = oy;
    this.o[2] = oz;
    this.setAxes(rx, 0, rz, 0, 1, 0, -rz, 0, rx);
    return this;
  }

  private setAxes(xx: number, xy: number, xz: number, yx: number, yy: number, yz: number, zx: number, zy: number, zz: number): void {
    const { ax, ay, az } = this;
    ax[0] = xx;
    ax[1] = xy;
    ax[2] = xz;
    ay[0] = yx;
    ay[1] = yy;
    ay[2] = yz;
    az[0] = zx;
    az[1] = zy;
    az[2] = zz;
  }

  wallFrame(w: Wall): this {
    return this.frame(w.lx, w.y0, w.lz, w.rx, w.rz);
  }

  push(): this {
    this.stack.push([...this.o, ...this.ax, ...this.ay, ...this.az]);
    return this;
  }

  pop(): this {
    const s = this.stack.pop()!;
    for (let i = 0; i < 3; i++) {
      this.o[i] = s[i]!;
      this.ax[i] = s[3 + i]!;
      this.ay[i] = s[6 + i]!;
      this.az[i] = s[9 + i]!;
    }
    return this;
  }

  translate(x: number, y: number, z: number): this {
    const p = this.point(x, y, z);
    this.o[0] = p[0];
    this.o[1] = p[1];
    this.o[2] = p[2];
    return this;
  }

  /** Rotate the frame about its local axis. */
  rotate(axis: 'x' | 'y' | 'z', angle: number): this {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const [u, v] = axis === 'x' ? [this.ay, this.az] : axis === 'y' ? [this.az, this.ax] : [this.ax, this.ay];
    for (let i = 0; i < 3; i++) {
      const a = u[i]!;
      const b = v[i]!;
      u[i] = a * c + b * s;
      v[i] = b * c - a * s;
    }
    return this;
  }

  /** Local → world. */
  point(x: number, y: number, z: number): [number, number, number] {
    const { o, ax, ay, az } = this;
    return [
      o[0]! + ax[0]! * x + ay[0]! * y + az[0]! * z,
      o[1]! + ax[1]! * x + ay[1]! * y + az[1]! * z,
      o[2]! + ax[2]! * x + ay[2]! * y + az[2]! * z,
    ];
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const b = this.buf;
    const i = b.count;
    if (i >= b.normal.length) b.growVertices();
    const { o, ax, ay, az } = this;
    const p = i * 3;
    b.position[p] = o[0]! + ax[0]! * x + ay[0]! * y + az[0]! * z;
    b.position[p + 1] = o[1]! + ax[1]! * x + ay[1]! * y + az[1]! * z;
    b.position[p + 2] = o[2]! + ax[2]! * x + ay[2]! * y + az[2]! * z;
    const wx = Math.round((ax[0]! * nx + ay[0]! * ny + az[0]! * nz) * 127);
    const wy = Math.round((ax[1]! * nx + ay[1]! * ny + az[1]! * nz) * 127);
    const wz = Math.round((ax[2]! * nx + ay[2]! * ny + az[2]! * nz) * 127);
    b.normal[i] = (wx & 255) | ((wy & 255) << 8) | ((wz & 255) << 16);
    b.uv[i * 2] = u;
    b.uv[i * 2 + 1] = v;
    b.tint[i] = this.tint;
    b.data[i] = this.data;
    b.part[i] = this.part;
    return b.count++;
  }

  tri(a: number, b: number, c: number): void {
    this.buf.tri(a, b, c);
  }

  /** Counter-clockwise quad seen from its front. Default uv in metres from the first corner. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: readonly [number, number, number, number]): this {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    let nx = e1[1] * e2[2] - e1[2] * e2[1];
    let ny = e1[2] * e2[0] - e1[0] * e2[2];
    let nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(...e1), Math.hypot(...e2)];
    if ((this.data & 255) === Mat.wood && isTimber(Math.abs(u1 - u0), Math.abs(v1 - v0))) return this.timber([a, b, c, d], [nx, ny, nz], [u0, v0, u1, v1]);
    const i = this.vertex(...a, nx, ny, nz, u0, v0);
    this.vertex(...b, nx, ny, nz, u1, v0);
    this.vertex(...c, nx, ny, nz, u1, v1);
    this.vertex(...d, nx, ny, nz, u0, v1);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
    return this;
  }

  /** Posts, beams and slats are one piece of wood each: grain along the length, all of the width inside the seamless first board. */
  private timber(corners: readonly V3[], n: V3, [u0, v0, u1, v1]: readonly [number, number, number, number]): this {
    const upright = Math.abs(v1 - v0) > Math.abs(u1 - u0);
    const half = Math.min(0.085, Math.min(Math.abs(u1 - u0), Math.abs(v1 - v0)) / 2);
    const [from, to] = upright ? [v0, v1] : [u0, u1];
    const i = this.buf.count;
    corners.forEach((p, k) => {
      const right = k === 1 || k === 2;
      const top = k > 1;
      this.vertex(...p, ...n, (upright ? top : right) ? to : from, 0.1 + ((upright ? right : top) ? half : -half));
    });
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
    return this;
  }

  /** Rectangle in the wall plane at depth z, facing out. */
  rect(x0: number, y0: number, x1: number, y1: number, z = 0, uv: readonly [number, number, number, number] = [x0, y0, x1, y1]): this {
    return this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv);
  }

  /** Axis-aligned box between two local corners. `skip` omits faces: any of 'l r b t k f' (left, right, bottom, top, back, front). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'k'): this {
    if (!skip.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, x1, y1]);
    if (!skip.includes('k')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, x1, y1]);
    if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [z0, y0, z1, y1]);
    if (!skip.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [z0, y0, z1, y1]);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, z0, x1, z1]);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, z0, x1, z1]);
    return this;
  }

  /** Box with chamfered edges: 3 visible-face groups plus bevel strips that catch rim light. */
  bevelBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b = 0.04): this {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const mz = (z0 + z1) / 2;
    const h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] as const;
    b = Math.min(b, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    this.push().translate(mx, my, mz);
    const P = (ax: number, s: number, u: number, v: number): V3 => {
      const p: [number, number, number] = [0, 0, 0];
      p[ax] = s * h[ax]!;
      p[(ax + 1) % 3] = u * (h[(ax + 1) % 3]! - b);
      p[(ax + 2) % 3] = v * (h[(ax + 2) % 3]! - b);
      return p;
    };
    for (let ax = 0; ax < 3; ax++) {
      for (const s of [1, -1]) this.quad(P(ax, s, -s, -1), P(ax, s, s, -1), P(ax, s, s, 1), P(ax, s, -s, 1));
      // Bevel between face ±ax and face ±(ax+1).
      const bx = (ax + 1) % 3;
      for (const s of [1, -1])
        for (const t of [1, -1]) {
          const a0 = P(ax, s, t, -1);
          const a1 = P(ax, s, t, 1);
          const b0 = P(bx, t, -1, s);
          const b1 = P(bx, t, 1, s);
          if (s * t > 0) this.quad(a0, b0, b1, a1);
          else this.quad(b0, a0, a1, b1);
        }
    }
    for (const sx of [1, -1])
      for (const sy of [1, -1])
        for (const sz of [1, -1]) {
          const a = P(0, sx, sy, sz);
          const c = P(1, sy, sz, sx);
          const d = P(2, sz, sx, sy);
          const n = [sx * 0.577, sy * 0.577, sz * 0.577] as const;
          const i = this.vertex(...a, ...n, 0, 0);
          this.vertex(...c, ...n, 0, 0);
          this.vertex(...d, ...n, 0, 0);
          if (sx * sy * sz > 0) this.tri(i, i + 1, i + 2);
          else this.tri(i, i + 2, i + 1);
        }
    return this.pop();
  }

  /** Vertical (local y) cylinder or cone, smooth-shaded. */
  cylinder(x: number, y0: number, z: number, y1: number, r0: number, r1 = r0, seg = 10, caps: 'none' | 'top' | 'both' = 'top'): this {
    const base = this.buf.count;
    const slope = (r0 - r1) / Math.max(1e-4, y1 - y0);
    const nl = Math.hypot(1, slope);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
      this.vertex(x + c * r0, y0, z + s * r0, c / nl, slope / nl, s / nl, u, y0);
      this.vertex(x + c * r1, y1, z + s * r1, c / nl, slope / nl, s / nl, u, y1);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      this.tri(k, k + 1, k + 3);
      this.tri(k, k + 3, k + 2);
    }
    if (caps !== 'none' && r1 > 1e-3) this.disc(x, y1, z, r1, 1, seg);
    if (caps === 'both' && r0 > 1e-3) this.disc(x, y0, z, r0, -1, seg);
    return this;
  }

  private disc(x: number, y: number, z: number, r: number, up: 1 | -1, seg: number): void {
    const c = this.vertex(x, y, z, 0, up, 0, 0, 0);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      this.vertex(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, up, 0, Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < seg; i++) {
      if (up > 0) this.tri(c, c + 2 + i, c + 1 + i);
      else this.tri(c, c + 1 + i, c + 2 + i);
    }
  }

  /** Round tube along a local-space polyline: pipes, cables, neon tubing, railings. */
  tube(path: readonly V3[], r: number, seg = 6): this {
    const n = path.length;
    if (n < 2) return this;
    const base = this.buf.count;
    let px = 0;
    let py = 0;
    let pz = 0;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const p = path[i]!;
      const a = path[Math.max(0, i - 1)]!;
      const b = path[Math.min(n - 1, i + 1)]!;
      let tx = b[0] - a[0];
      let ty = b[1] - a[1];
      let tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === 0) {
        if (Math.abs(ty) < 0.9) [px, py, pz] = [0, 1, 0];
        else [px, py, pz] = [1, 0, 0];
      } else along += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const d = px * tx + py * ty + pz * tz;
      px -= d * tx;
      py -= d * ty;
      pz -= d * tz;
      const pl = Math.hypot(px, py, pz) || 1;
      px /= pl;
      py /= pl;
      pz /= pl;
      const qx = ty * pz - tz * py;
      const qy = tz * px - tx * pz;
      const qz = tx * py - ty * px;
      for (let k = 0; k <= seg; k++) {
        const ang = (k / seg) * Math.PI * 2;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const nx = px * c + qx * s;
        const ny = py * c + qy * s;
        const nz = pz * c + qz * s;
        this.vertex(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, ang * r, along);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k;
        const b = a + seg + 1;
        this.tri(a, a + 1, b + 1);
        this.tri(a, b + 1, b);
      }
    return this;
  }

  /** Flat horizontal polygon given in WORLD xz, facing up (or down). Fan-triangulated, so convex only. */
  slab(poly: ArrayLike<number>, y: number, up = true): this {
    this.push();
    this.frame(0, 0, 0);
    const n = poly.length / 2;
    const base = this.buf.count;
    for (let i = 0; i < n; i++) this.vertex(poly[i * 2]!, y, poly[i * 2 + 1]!, 0, up ? 1 : -1, 0, poly[i * 2]!, poly[i * 2 + 1]!);
    for (let i = 1; i < n - 1; i++) {
      if (up) this.tri(base, base + i + 1, base + i);
      else this.tri(base, base + i, base + i + 1);
    }
    return this.pop();
  }

  /** Place a scanned model; its origin and front follow the catalogue. */
  prop(name: PropName, x: number, y: number, z: number, { yaw = 0, scale = 1, tint = 0xffffff, seed = 0, wear = 0.4, glow = 0, mode = 1 }: PropOptions = {}): this {
    const p = this.point(x, y, z);
    this.props.push({ name, x: p[0], y: p[1], z: p[2], q: this.quaternion(yaw), scale, stretch: 1, tint, seed, wear, glow, mode, part: this.part });
    return this;
  }

  /** Lay a pipe, duct or conduit along a local path, with elbows at its corners. Right angles only. */
  run(name: RunKit, path: readonly V3[], { tint = 0xffffff, seed = 0, wear = 0.4 }: RunOptions = {}): this {
    const { straight, length, elbow, reach } = kit(name);
    const place = (piece: PropName, at: V3, y: V3, x: V3, stretch: number) => {
      this.push().translate(...at);
      const [wx, wy] = [this.axis(x), this.axis(y)];
      this.setAxes(...wx, ...wy, wx[1] * wy[2] - wx[2] * wy[1], wx[2] * wy[0] - wx[0] * wy[2], wx[0] * wy[1] - wx[1] * wy[0]);
      this.props.push({ name: piece, x: this.o[0]!, y: this.o[1]!, z: this.o[2]!, q: this.quaternion(0), scale: 1, stretch, tint, seed, wear, glow: 0, mode: 0, part: this.part });
      this.pop();
    };
    const dirs = path.slice(1).map((b, i) => unit(b, path[i]!));
    dirs.forEach((d, i) => {
      const [a, b] = [path[i]!, path[i + 1]!];
      const next = elbow && i + 1 < dirs.length ? dirs[i + 1]! : null;
      const from = i > 0 && elbow ? reach : 0;
      const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) - from - (next ? reach : 0);
      // Keep the face that is z in the kit towards the frame's +z, i.e. away from the wall.
      const side: V3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : cross(d, [0, 0, 1]);
      const n = Math.max(1, Math.round(span / length));
      if (span > 0.02) for (let k = 0; k < n; k++) place(straight, along(a, d, from + (span * k) / n), d, side, span / (n * length));
      if (next) place(elbow!, along(b, d, -reach), d, next, 1);
    });
    return this;
  }

  /** Cable hanging between two local points: `sag` metres below the chord at its middle. */
  cable(from: V3, to: V3, sag: number, radius = 0.012, seg = 5): this {
    const chord = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const n = Math.max(4, Math.min(24, Math.ceil(chord / 0.5 + sag * 4)));
    // The droop is a catenary normalised to depth 1; slack cables hang deeper towards the middle.
    const k = Math.max(0.3, (4 * sag) / Math.max(chord, 0.01));
    const deep = Math.cosh(k) - 1;
    const path = Array.from({ length: n + 1 }, (_, i): V3 => {
      const t = i / n;
      const droop = sag * (1 - (Math.cosh(k * (2 * t - 1)) - 1) / deep);
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - droop, from[2] + (to[2] - from[2]) * t];
    });
    return this.tube(path, radius, seg);
  }

  /** Record a lamp that lights surfaces directly. Draw its fixture and any glowing face separately. */
  light(kind: LightKind, x: number, y: number, z: number, opt: LightOptions): this {
    const p = this.point(x, y, z);
    const [r, g, b] = linear(opt.color);
    const { power, range = 14, angle = 0.9, w = 1, h = kind === 'tube' ? 0.03 : 1, mode = 1, shadow = kind === 'spot' ? 0.5 : 0 } = opt;
    const dir = this.axis(opt.dir ?? (kind === 'rect' ? [0, 0, 1] : [0, -1, 0]));
    const along = this.axis(opt.along ?? [1, 0, 0]);
    this.lights.push({ kind, x: p[0], y: p[1], z: p[2], dir, along, r: r * power, g: g * power, b: b * power, range, angle, w, h, mode, shadow, part: this.part });
    return this;
  }

  /** Local direction → world, normalised. */
  private axis([x, y, z]: V3): V3 {
    const { ax, ay, az } = this;
    const v = [0, 1, 2].map((i) => ax[i]! * x + ay[i]! * y + az[i]! * z) as [number, number, number];
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  /** Rotation of the frame, after a turn about its own vertical. */
  private quaternion(yaw: number): [number, number, number, number] {
    const { ax, ay, az } = this;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    basis.set(
      ...([0, 1, 2].flatMap((i) => [ax[i]! * c - az[i]! * s, ay[i]!, ax[i]! * s + az[i]! * c, 0]) as Row3),
      0, 0, 0, 1,
    );
    const q = turn.setFromRotationMatrix(basis);
    return [q.x, q.y, q.z, q.w];
  }

  /** Record a light for global illumination. Local position; colour is sRGB hex; power ≈ 1 for a lit window, 4 for a sign, 8 for a lamp. */
  emit(x: number, y: number, z: number, color: number, power: number, mode: 0 | 1 | 2 = 1): this {
    const p = this.point(x, y, z);
    const [r, g, b] = linear(color);
    this.emitters.push({ x: p[0], y: p[1], z: p[2], r: r * power, g: g * power, b: b * power, mode });
    return this;
  }

  /** Record a point of interest at a local position; its outward direction is local z. */
  anchor(kind: AnchorKind, x: number, y: number, z: number, size = 1, color = 0xffffff): this {
    const p = this.point(x, y, z);
    this.anchors.push({ kind, part: this.part, x: p[0], y: p[1], z: p[2], dx: this.az[0]!, dz: this.az[2]!, size, color });
    return this;
  }

  /** Vertices written so far to the current stream. */
  get count(): number {
    return this.buf.count;
  }

  /** Extract and reset. Streams with no triangles are omitted. */
  finish(): Drawing {
    const chunks: Partial<Record<Stream, MeshChunk>> = {};
    for (const s of STREAMS) {
      const b = this.bufs[s];
      const n = b.count;
      if (b.indices)
        chunks[s] = {
          vertices: n,
          position: b.position.slice(0, n * 3),
          uv: b.uv.slice(0, n * 2),
          normal: b.normal.slice(0, n),
          tint: b.tint.slice(0, n),
          data: b.data.slice(0, n),
          part: b.part.slice(0, n),
          index: b.index.slice(0, b.indices),
        };
      b.count = 0;
      b.indices = 0;
    }
    this.stream('core');
    return { chunks, emitters: this.emitters.splice(0), anchors: this.anchors.splice(0), props: this.props.splice(0), lights: this.lights.splice(0) };
  }
}

const unit = (b: V3, a: V3): V3 => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l = Math.hypot(...d) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (p: V3, d: V3, t: number): V3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

const LAYOUT = ['position', 'uv', 'normal', 'tint', 'data', 'part'] as const;

/**
 * Concatenate rooms into one geometry with attributes position, normal, uv, tint, data, part.
 * Pass the previous geometry as `reuse` to overwrite its GPU buffers when they are large enough; otherwise it is disposed.
 */
export function mergeChunks(chunks: readonly MeshChunk[], reuse?: BufferGeometry): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const c of chunks) {
    nv += c.vertices;
    ni += c.index.length;
  }
  let g = reuse;
  if (!g || g.attributes['part']!.count < nv || g.index!.count < ni) {
    // Slack only for geometry that is being edited, so a freshly loaded city stays compact.
    const slack = g ? 1.3 : 1;
    g?.dispose();
    g = allocate(Math.ceil(nv * slack), Math.ceil((ni * slack) / 3) * 3);
  }
  const views = LAYOUT.map((k) => g.userData[k] as Float32Array | Uint32Array);
  const index = g.index!.array as Uint32Array;
  let v = 0;
  let k = 0;
  for (const c of chunks) {
    for (let a = 0; a < LAYOUT.length; a++) {
      const src = c[LAYOUT[a]!];
      views[a]!.set(src as never, (src.length / c.vertices) * v);
    }
    for (let i = 0; i < c.index.length; i++) index[k + i] = c.index[i]! + v;
    v += c.vertices;
    k += c.index.length;
  }
  for (const a of [...Object.values(g.attributes), g.index!] as BufferAttribute[]) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, (a === g.index ? ni : nv) * a.itemSize);
    a.needsUpdate = true;
  }
  g.setDrawRange(0, ni);
  return g;
}

function allocate(nv: number, ni: number): BufferGeometry {
  const g = new BufferGeometry();
  const add = (name: (typeof LAYOUT)[number], attr: BufferAttribute, view: Float32Array | Uint32Array) => {
    g.setAttribute(name, attr);
    g.userData[name] = view;
  };
  const packed = (name: 'normal' | 'tint' | 'data', signed: boolean) => {
    const bytes = signed ? new Int8Array(nv * 4) : new Uint8Array(nv * 4);
    add(name, new BufferAttribute(bytes, 4, true), new Uint32Array(bytes.buffer));
  };
  const position = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const part = new Uint32Array(nv);
  add('position', new BufferAttribute(position, 3), position);
  add('uv', new BufferAttribute(uv, 2), uv);
  add('part', new BufferAttribute(part, 1), part);
  packed('normal', true);
  packed('tint', false);
  packed('data', false);
  g.setIndex(new BufferAttribute(new Uint32Array(ni), 1));
  return g;
}
