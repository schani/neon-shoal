import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/** What a face is, for the shader in `facade.ts`. */
export const Skin = { plain: 0, flats: 1, offices: 2, glass: 3, piers: 4, shed: 5, boxes: 6, road: 7, sign: 8, lamp: 9, ground: 10, hull: 11, cabin: 12 } as const;
export type Skin = (typeof Skin)[keyof typeof Skin];

export interface Paint {
  skin: Skin;
  /** sRGB. */
  tint: number;
  /** 0..1: what is lit, how it is laid out. A lamp's strength. */
  seed?: number;
  /** A lamp's pace of blinking; 0 burns steadily. On a wall with windows: how much smaller than usual they are. On a sign: which name, on a hull the one after it. On a cabin: 1 for a wheelhouse. On plain steel and containers: 1 when afloat. */
  beat?: number;
  /** 0..1: how much floodlight falls here at night. */
  flood?: number;
}

type Point = readonly [a: number, y: number, b: number];

/** Metres from the middle of the bay to the edge of the map of heights, and its texels a side. */
export const REACH = 1000;
export const TEXELS = 1024;
/** Metres that stand for a full byte of it. */
export const TALLEST = 255;
/** Texels a side of the map of lamplight, and the height that stands for a full byte of its last channel. */
export const POOLS = 512;
export const HIGHEST = 128;
/** Slices of the circle, each drawn or left out as one. */
const SECTORS = 18;

/** Where a hull is measured: along it, and up its side. */
const SHIP = { frames: [-0.5, -0.46, -0.38, -0.24, 0, 0.16, 0.26, 0.33, 0.38, 0.42, 0.45, 0.475, 0.49, 0.5], strakes: [0, 0.3, 0.62, 1] };
const BOAT = { frames: [-0.5, -0.36, 0.1, 0.28, 0.42, 0.5], strakes: [0, 1] };

/** Corners, faces and looks of one slice, four corners a face. */
class Slice {
  count = 0;
  position = new Float32Array(3 * ROOM);
  normal = new Int8Array(4 * ROOM);
  face = new Float32Array(4 * ROOM);
  look = new Uint8Array(4 * ROOM);
  tint = new Uint8Array(4 * ROOM);

  /** Number of the first of four new corners. */
  add(): number {
    const { count } = this;
    this.count += 4;
    if (this.count * 3 > this.position.length) for (const k of ['position', 'normal', 'face', 'look', 'tint'] as const) this[k] = grown(this[k]) as never;
    return count;
  }
}

/** Corners a slice starts with. */
const ROOM = 8192;
function grown<T extends Float32Array | Int8Array | Uint8Array>(old: T): T {
  const next = new (old.constructor as new (n: number) => T)(old.length * 2);
  next.set(old);
  return next;
}

export type Random = () => number;
export const random = (seed: number): Random => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Builds the far shore from plain bodies, in a frame of its own: `a` runs along the quay, `b` inland, `y` up from the water.
 * Every face knows its place on the wall in metres, so that storeys and windows need no geometry.
 */
export class Kit {
  /** Height of whatever stands there, one byte a texel. */
  readonly heights = new Uint8Array(TEXELS * TEXELS);
  /** Light that lamps throw on what is below them, and how high they hang. */
  readonly pools = new Uint8Array(POOLS * POOLS * 4);
  private readonly slices = Array.from({ length: SECTORS }, () => new Slice());
  private x = 0;
  private z = 0;
  private cos = 1;
  private sin = 0;

  /** Put the origin at (x, z) and turn `b` towards `yaw`, as cameras count it. */
  frame(x: number, z: number, yaw: number): this {
    [this.x, this.z, this.cos, this.sin] = [x, z, Math.cos(yaw), Math.sin(yaw)];
    return this;
  }

  /** Do something in a frame inside this one. */
  within(a: number, b: number, yaw: number, build: () => void): void {
    const { x, z, cos, sin } = this;
    const [wx, wz] = this.world(a, b);
    this.frame(wx, wz, Math.atan2(sin, cos) + yaw);
    build();
    Object.assign(this, { x, z, cos, sin });
  }

  world(a: number, b: number): [x: number, z: number] {
    return [this.x + a * this.cos + b * this.sin, this.z - a * this.sin + b * this.cos];
  }

  /** Upright block round (a, b). `over`: what its top is made of. `under`: it hangs, so its underside shows in the water. */
  box(a: number, b: number, w: number, d: number, y0: number, y1: number, paint: Paint, over: Paint = paint, under = false): void {
    const [l, r, n, f] = [a - w / 2, a + w / 2, b - d / 2, b + d / 2];
    const h = y1 - y0;
    this.wall([r, y0, n], [l, y0, n], h, paint);
    this.wall([l, y0, n], [l, y0, f], h, paint);
    this.wall([l, y0, f], [r, y0, f], h, paint);
    this.wall([r, y0, f], [r, y0, n], h, paint);
    this.quad([[l, y1, f], [r, y1, f], [r, y1, n], [l, y1, n]], [0, 0, w, 0, w, d, 0, d], w, d, over);
    if (under) this.quad([[l, y0, n], [r, y0, n], [r, y0, f], [l, y0, f]], [0, 0, w, 0, w, d, 0, d], w, d, { ...paint, skin: Skin.plain });
    if (!under) this.raise(a, b, w, d, y1);
  }

  /** House with a pitched roof whose ridge runs along the longer side. */
  gable(a: number, b: number, w: number, d: number, y0: number, y1: number, rise: number, paint: Paint, roof: Paint): void {
    if (d > w) {
      this.within(a, b, Math.PI / 2, () => this.gable(0, 0, d, w, y0, y1, rise, paint, roof));
      return;
    }
    const [l, r, n, f] = [a - w / 2, a + w / 2, b - d / 2, b + d / 2];
    this.wall([r, y0, n], [l, y0, n], y1 - y0, paint);
    this.wall([l, y0, f], [r, y0, f], y1 - y0, paint);
    for (const [e, p, q] of [[r, f, n], [l, n, f]] as const) {
      this.wall([e, y0, p], [e, y0, q], y1 - y0, paint);
      this.quad([[e, y1, p], [e, y1, q], [e, y1 + rise, b], [e, y1 + rise, b]], [0, 0, d, 0, d / 2, rise, d / 2, rise], d, rise, { ...paint, skin: Skin.plain });
    }
    const slope = Math.hypot(d / 2, rise);
    this.quad([[r, y1, n], [l, y1, n], [l, y1 + rise, b], [r, y1 + rise, b]], [0, 0, w, 0, w, slope, 0, slope], w, slope, roof);
    this.quad([[l, y1, f], [r, y1, f], [r, y1 + rise, b], [l, y1 + rise, b]], [0, 0, w, 0, w, slope, 0, slope], w, slope, roof);
    this.raise(a, b, w, d, y1 + rise * 0.6);
  }

  /** Round body, `r0` wide at the foot and `r1` at the top. */
  drum(a: number, b: number, r0: number, r1: number, y0: number, y1: number, paint: Paint, over: Paint = paint, sides = 14): void {
    const round = (Math.PI * 2 * r0) / sides;
    const at = (i: number, r: number, y: number): Point => [a + Math.cos((i / sides) * Math.PI * 2) * r, y, b - Math.sin((i / sides) * Math.PI * 2) * r];
    const h = y1 - y0;
    const lean = (r0 - r1) / h;
    for (let i = 0; i < sides; i++) {
      const facing = [i, i + 1, i + 1, i].map((k): Point => [Math.cos((k / sides) * Math.PI * 2), lean, -Math.sin((k / sides) * Math.PI * 2)]);
      this.quad([at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)], [i * round, 0, (i + 1) * round, 0, (i + 1) * round, h, i * round, h], round * sides, h, paint, facing);
      if (r1 > 0.4) this.quad([[a, y1, b], at(i, r1, y1), at(i + 1, r1, y1), [a, y1, b]], [r1, r1, 0, 0, 0, 0, r1, r1], r1 * 2, r1 * 2, over);
    }
    if (r0 > 3) this.raise(a, b, r0 * 1.7, r0 * 1.7, y1);
  }

  /** Straight member from `p` to `q`, `w` wide and `h` high. `from`: metres of road before it. */
  beam(p: Point, q: Point, w: number, h: number, paint: Paint, from = 0): void {
    const along = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
    const length = Math.hypot(...along);
    const flat = Math.hypot(along[0], along[2]);
    const side = flat > 1e-3 ? ([along[2] / flat, 0, -along[0] / flat] as const) : ([1, 0, 0] as const);
    const up = [(along[1] * side[2] - along[2] * side[1]) / length, (along[2] * side[0] - along[0] * side[2]) / length, (along[0] * side[1] - along[1] * side[0]) / length] as const;
    const at = (e: Point, s: number, t: number): Point => [e[0] + side[0] * s * (w / 2) + up[0] * t * (h / 2), e[1] + side[1] * s * (w / 2) + up[1] * t * (h / 2), e[2] + side[2] * s * (w / 2) + up[2] * t * (h / 2)];
    const ring = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
    ring.forEach(([s0, t0], i) => {
      const [s1, t1] = ring[(i + 1) % 4]!;
      const wide = i % 2 ? h : w;
      this.quad([at(p, s1, t1), at(p, s0, t0), at(q, s0, t0), at(q, s1, t1)], [wide, from, 0, from, 0, from + length, wide, from + length], wide, length, i ? { ...paint, skin: paint.skin === Skin.road ? Skin.plain : paint.skin } : paint);
    });
  }

  /** Ship's hull with its bow towards +a, afloat round (a, b). `full`: 0 a fast ship with flare over a sharp bow, 1 a blunt one. Returns the height of its deck at a place along it, -0.5..0.5. */
  hull(a: number, b: number, length: number, beam: number, deck: number, paint: Paint, over: Paint, full = 0.5): (t: number) => number {
    const shoulder = 0.24 + full * 0.14;
    const sheer = (t: number): number => deck + deck * 0.16 * Math.max(0, (t - 0.12) / 0.38) ** 2 + deck * 0.05 * Math.max(0, (-0.3 - t) / 0.2) ** 2;
    /** Half the width at `t` along the ship and `v` up its side. */
    const half = (t: number, v: number): number => {
      const start = shoulder - (1 - v) * (0.13 - full * 0.05);
      const bow = 1 - Math.max(0, (t - start) / (0.5 - start)) ** (1.7 + v * 0.9 + full * 0.7);
      const stern = 1 - (0.42 - v * 0.26) * Math.max(0, (-0.3 - t) / 0.2) ** 2;
      return (beam / 2) * bow * stern;
    };
    const point = (t: number, v: number, side: number): Point => [a + t * length * (0.95 + 0.05 * v), -1 + (sheer(t) + 1) * v, b + side * half(t, v)];
    const facing = (t: number, v: number, side: number): Point => {
      const e = 0.006;
      const [p, q, r, s] = [point(Math.min(0.499, t + e), v, side), point(t - e, v, side), point(Math.min(t, 0.496), Math.min(1, v + 0.1), side), point(Math.min(t, 0.496), Math.max(0, v - 0.1), side)];
      const [u, w] = [p.map((x, i) => x - q[i]!), r.map((x, i) => x - s[i]!)] as [number[], number[]];
      return [side * (u[1]! * w[2]! - u[2]! * w[1]!), side * (u[2]! * w[0]! - u[0]! * w[2]!), side * (u[0]! * w[1]! - u[1]! * w[0]!)] as const;
    };
    const steel: Paint = { ...paint, skin: Skin.hull };
    const { frames, strakes } = length < 30 ? BOAT : SHIP;
    for (let i = 1; i < frames.length; i++) {
      const [t0, t1] = [frames[i - 1]!, frames[i]!];
      for (const side of [-1, 1]) {
        // Left to right as seen from outside.
        const [l, r] = side > 0 ? [t0, t1] : [t1, t0];
        for (let j = 1; j < strakes.length; j++) {
          const [v0, v1] = [strakes[j - 1]!, strakes[j]!];
          const corners = [[l, v0], [r, v0], [r, v1], [l, v1]] as const;
          const p = corners.map(([t, v]) => point(t, v, side)) as [Point, Point, Point, Point];
          this.quad(p, corners.flatMap(([t], k) => [(t + 0.5) * length * side, p[k]![1]]), length, deck, steel, corners.map(([t, v]) => facing(t, v, side)));
        }
      }
      this.quad([point(t0, 1, 1), point(t1, 1, 1), point(t1, 1, -1), point(t0, 1, -1)], [t0 * length, beam, t1 * length, beam, t1 * length, 0, t0 * length, 0], length, beam, over);
    }
    for (let j = 1; j < strakes.length; j++) {
      const p = [point(-0.5, strakes[j - 1]!, -1), point(-0.5, strakes[j - 1]!, 1), point(-0.5, strakes[j]!, 1), point(-0.5, strakes[j]!, -1)] as const;
      this.quad(p, p.flatMap(([, y, q]) => [length / 2 + q - b, y]), length, deck, { ...steel, beat: 0 });
    }
    this.raise(a, b, length * 0.86, beam, deck);
    return sheer;
  }

  /** Upright panel facing the bay. */
  panel(a: number, b: number, w: number, y: number, h: number, paint: Paint): void {
    this.wall([a + w / 2, y, b], [a - w / 2, y, b], h, paint);
  }

  /** Something round that glows. All corners lie in its middle; the shader spreads them, at least as wide as a pixel. `pool`: metres round it that it lights. */
  lamp(a: number, b: number, y: number, size: number, paint: Paint, pool = paint.beat ? 0 : Math.min(y, 34) * 0.75 + 4): void {
    const rim = (i: number): Point => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4), 0];
    const { cos, sin } = this;
    // Directions on the screen, which no frame may turn.
    const flat = (i: number): Point => [rim(i)[0] * cos, rim(i)[1], rim(i)[0] * sin];
    for (const i of [0, 3, 6]) {
      const corners = i < 6 ? [i, i + 1, i + 2, i + 3] : [0, 3, 6, 7];
      this.quad([[a, y, b], [a, y, b], [a, y, b], [a, y, b]], corners.flatMap((k) => [rim(k)[0], rim(k)[1]]), size, size, paint, corners.map(flat));
    }
    if (pool) this.pour(a, b, y, pool, paint.tint, paint.seed ?? 0.5);
  }

  /** Any flat piece. Corners run anticlockwise as seen, `place` holds their metres on it. */
  quad(p: readonly [Point, Point, Point, Point], place: readonly number[], w: number, h: number, paint: Paint, normals?: readonly Point[]): void {
    const { cos, sin, x, z } = this;
    const [o, q, r] = p;
    // The last corner may coincide with the first or the third.
    let [fa, fy, fb] = [p[3][0] - o[0], p[3][1] - o[1], p[3][2] - o[2]];
    if (fa * fa + fy * fy + fb * fb < 1e-9) [fa, fy, fb] = [r[0] - o[0], r[1] - o[1], r[2] - o[2]];
    const [ea, ey, eb] = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const flat: Point = [ey * fb - eb * fy, eb * fa - ea * fb, ea * fy - ey * fa];
    const [ma, mb] = [(o[0] + r[0]) / 2, (o[2] + r[2]) / 2];
    const s = this.slices[Math.floor((Math.atan2(x + ma * cos + mb * sin, z - ma * sin + mb * cos) / (Math.PI * 2) + 1) * SECTORS) % SECTORS]!;
    const base = s.add();
    for (let i = 0; i < 4; i++) {
      const [a, y, b] = p[i]!;
      const [na, ny, nb] = normals ? normals[i]! : flat;
      const l = 127 / (Math.hypot(na, ny, nb) || 1);
      const [k3, k4] = [(base + i) * 3, (base + i) * 4];
      s.position[k3] = x + a * cos + b * sin;
      s.position[k3 + 1] = y;
      s.position[k3 + 2] = z - a * sin + b * cos;
      s.normal[k4] = (na * cos + nb * sin) * l;
      s.normal[k4 + 1] = ny * l;
      s.normal[k4 + 2] = (nb * cos - na * sin) * l;
      s.face[k4] = place[i * 2]!;
      s.face[k4 + 1] = place[i * 2 + 1]!;
      s.face[k4 + 2] = w;
      s.face[k4 + 3] = h;
      s.look[k4] = paint.skin;
      s.look[k4 + 1] = (paint.seed ?? 0.5) * 255;
      s.look[k4 + 2] = (paint.beat ?? 0) * 255;
      s.look[k4 + 3] = (paint.flood ?? 0) * 255;
      s.tint[k4] = paint.tint >> 16;
      s.tint[k4 + 1] = paint.tint >> 8;
      s.tint[k4 + 2] = paint.tint;
      s.tint[k4 + 3] = 255;
    }
  }

  /** Metres to the nearest ship or quay, `side` texels a side over the same ground as the heights. */
  shores(side: number): Float32Array {
    const { heights } = this;
    const step = TEXELS / side;
    const texel = (REACH * 2) / side;
    const far = new Float32Array(side * side).fill(REACH);
    for (let j = 0; j < TEXELS; j++) for (let i = 0; i < TEXELS; i++) if (heights[j * TEXELS + i]) far[Math.floor(j / step) * side + Math.floor(i / step)] = 0;
    const from = (at: number, i: number, j: number, metres: number): void => {
      if (i >= 0 && j >= 0 && i < side && j < side) far[at] = Math.min(far[at]!, far[j * side + i]! + metres * texel);
    };
    // Two sweeps that hand distances on to their neighbours.
    for (const s of [1, -1])
      for (let n = 0; n < side * side; n++) {
        const at = s > 0 ? n : side * side - 1 - n;
        const [i, j] = [at % side, Math.floor(at / side)];
        from(at, i - s, j, 1);
        from(at, i, j - s, 1);
        from(at, i - s, j - s, Math.SQRT2);
        from(at, i + s, j - s, Math.SQRT2);
      }
    return far;
  }

  /** One mesh a slice. */
  geometries(): BufferGeometry[] {
    return this.slices.map(({ count, position, normal, face, look, tint }) => {
      const index = new Uint16Array(count * 1.5);
      for (let i = 0, v = 0; v < count; v += 4, i += 6) index.set([v, v + 1, v + 2, v, v + 2, v + 3], i);
      return new BufferGeometry()
        .setAttribute('position', new BufferAttribute(position.slice(0, count * 3), 3))
        .setAttribute('normal', new BufferAttribute(normal.slice(0, count * 4), 4, true))
        .setAttribute('face', new BufferAttribute(face.slice(0, count * 4), 4))
        .setAttribute('look', new BufferAttribute(look.slice(0, count * 4), 4, true))
        .setAttribute('tint', new BufferAttribute(tint.slice(0, count * 4), 4, true))
        .setIndex(new BufferAttribute(index, 1));
    });
  }

  private wall(p: Point, q: Point, h: number, paint: Paint): void {
    const w = Math.hypot(q[0] - p[0], q[2] - p[2]);
    this.quad([p, q, [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]]], [0, 0, w, 0, w, h, 0, h], w, h, paint);
  }

  /** Add a lamp's pool to the map of light. */
  private pour(a: number, b: number, y: number, radius: number, tint: number, strength: number): void {
    const { pools } = this;
    const [x, z] = this.world(a, b).map((v) => ((v + REACH) / (REACH * 2)) * POOLS - 0.5) as [number, number];
    const wide = radius * (POOLS / (REACH * 2));
    const force = (strength * 0.5) / (1 + (y / 45) ** 4);
    for (let j = Math.max(0, Math.ceil(z - wide * 2)); j <= Math.min(POOLS - 1, z + wide * 2); j++)
      for (let i = Math.max(0, Math.ceil(x - wide * 2)); i <= Math.min(POOLS - 1, x + wide * 2); i++) {
        const light = force / (1 + ((i - x) ** 2 + (j - z) ** 2) / wide ** 2) ** 2;
        const at = (j * POOLS + i) * 4;
        const old = pools[at]! + pools[at + 1]! + pools[at + 2]!;
        for (const c of [0, 1, 2]) pools[at + c] = Math.min(255, pools[at + c]! + light * ((tint >> (16 - c * 8)) & 255));
        const fresh = pools[at]! + pools[at + 1]! + pools[at + 2]! - old;
        pools[at + 3] = (pools[at + 3]! * old + (Math.min(y, HIGHEST) / HIGHEST) * 255 * fresh) / Math.max(1, old + fresh);
      }
  }

  /** Note a footprint on the map of heights. */
  raise(a: number, b: number, w: number, d: number, top: number): void {
    if (Math.min(w, d) < 3) return;
    const scale = TEXELS / (REACH * 2);
    const { cos, sin, heights } = this;
    const value = Math.min(255, Math.round((top / TALLEST) * 255));
    // In texels from here on.
    const [x, z] = [(this.x + a * cos + b * sin + REACH) * scale - 0.5, (this.z - a * sin + b * cos + REACH) * scale - 0.5];
    const [hw, hd] = [(w / 2) * scale, (d / 2) * scale];
    const [rx, rz] = [Math.abs(hw * cos) + Math.abs(hd * sin), Math.abs(hw * sin) + Math.abs(hd * cos)];
    const [i0, i1] = [Math.max(0, Math.ceil(x - rx)), Math.min(TEXELS - 1, Math.floor(x + rx))];
    for (let j = Math.max(0, Math.ceil(z - rz)); j <= Math.min(TEXELS - 1, Math.floor(z + rz)); j++) {
      const dz = j - z;
      for (let i = i0; i <= i1; i++) {
        const dx = i - x;
        if (heights[j * TEXELS + i]! < value && Math.abs(dx * cos - dz * sin) <= hw && Math.abs(dx * sin + dz * cos) <= hd) heights[j * TEXELS + i] = value;
      }
    }
  }
}
