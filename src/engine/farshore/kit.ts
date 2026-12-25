import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/** What a face is, for the shader in `facade.ts`. */
export const Skin = { plain: 0, flats: 1, offices: 2, glass: 3, piers: 4, shed: 5, boxes: 6, road: 7, sign: 8, lamp: 9, ground: 10 } as const;
export type Skin = (typeof Skin)[keyof typeof Skin];

export interface Paint {
  skin: Skin;
  /** sRGB. */
  tint: number;
  /** 0..1: what is lit, how it is laid out. A lamp's strength. */
  seed?: number;
  /** A lamp's pace of blinking; 0 burns steadily. */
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
/** Slices of the circle, each drawn or left out as one. */
const SECTORS = 18;

/** Corners, faces and looks of one slice. */
class Slice {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly face: number[] = [];
  readonly look: number[] = [];
  readonly tint: number[] = [];
  readonly index: number[] = [];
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

  /** Ship's hull with its bow towards +a, afloat round (a, b). */
  hull(a: number, b: number, length: number, beam: number, deck: number, paint: Paint, over: Paint): void {
    const outline = (sheer: number): [number, number][] => [[-0.5, -0.36 * sheer], [-0.44, -0.5], [0.3, -0.5], [0.42, -0.34 * sheer], [0.5 * (0.96 + 0.04 * sheer), 0], [0.42, 0.34 * sheer], [0.3, 0.5], [-0.44, 0.5], [-0.5, 0.36 * sheer]];
    const [low, high] = [outline(0.75), outline(1)];
    let run = 0;
    const put = ([p, q]: [number, number], y: number): Point => [a + p * length, y, b + q * beam];
    low.forEach((p, i) => {
      const j = (i + 1) % low.length;
      const [l0, l1, h1, h0] = [put(p, -1), put(low[j]!, -1), put(high[j]!, deck + (j === 4 ? 2.4 : 0)), put(high[i]!, deck + (i === 4 ? 2.4 : 0))];
      const step = Math.hypot(l1[0] - l0[0], l1[2] - l0[2]);
      this.quad([l1, l0, h0, h1], [run + step, -1, run, -1, run, deck, run + step, deck], length * 2, deck, paint);
      run += step;
      this.quad([[a, deck, b], put(high[j]!, deck), put(high[i]!, deck), [a, deck, b]], [9, 9, 2, 2, 2, 2, 9, 9], length, beam, over);
    });
    this.raise(a, b, length * 0.86, beam, deck);
  }

  /** Upright panel facing the bay. */
  panel(a: number, b: number, w: number, y: number, h: number, paint: Paint): void {
    this.wall([a + w / 2, y, b], [a - w / 2, y, b], h, paint);
  }

  /** Something that glows. Its normals lead from its middle to its corners, so the shader can keep it as large as a pixel. */
  lamp(a: number, b: number, y: number, size: number, paint: Paint): void {
    const s = size / 2;
    const corner = (i: number): Point => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
    for (const face of [[1, 0, 2, 3], [0, 4, 6, 2], [4, 5, 7, 6], [5, 1, 3, 7], [6, 7, 3, 2], [0, 1, 5, 4]] as const) {
      const c = face.map(corner) as [Point, Point, Point, Point];
      this.quad(c.map(([p, q, r]) => [a + p * s, y + q * s, b + r * s] as const) as never, [0, 0, 1, 0, 1, 1, 0, 1], size, size, paint, c);
    }
  }

  /** Any flat piece. Corners run anticlockwise as seen, `place` holds their metres on it. */
  quad(p: readonly [Point, Point, Point, Point], place: readonly number[], w: number, h: number, paint: Paint, normals?: readonly Point[]): void {
    const { cos, sin } = this;
    const [e, f] = [1, 2].map((k) => [0, 1, 2].map((i) => p[k === 2 ? 3 : 1]![i]! - p[0][i]!)) as [number[], number[]];
    const g = f[0] === e[0] && f[1] === e[1] && f[2] === e[2] || Math.hypot(...f) < 1e-6 ? [0, 1, 2].map((i) => p[2][i]! - p[0][i]!) : f;
    const flat: Point = [e[1]! * g[2]! - e[2]! * g[1]!, e[2]! * g[0]! - e[0]! * g[2]!, e[0]! * g[1]! - e[1]! * g[0]!];
    const [mx, mz] = this.world((p[0][0] + p[2][0]) / 2, (p[0][2] + p[2][2]) / 2);
    const s = this.slices[Math.floor((Math.atan2(mx, mz) / (Math.PI * 2) + 1) * SECTORS) % SECTORS]!;
    const base = s.position.length / 3;
    const look = [paint.skin, (paint.seed ?? 0.5) * 255, (paint.beat ?? 0) * 255, (paint.flood ?? 0) * 255];
    const tint = [(paint.tint >> 16) & 255, (paint.tint >> 8) & 255, paint.tint & 255, 255];
    for (let i = 0; i < 4; i++) {
      const [a, y, b] = p[i]!;
      const [na, ny, nb] = normals?.[i] ?? flat;
      const l = Math.hypot(na, ny, nb) || 1;
      s.position.push(this.x + a * cos + b * sin, y, this.z - a * sin + b * cos);
      s.normal.push(((na * cos + nb * sin) / l) * 127, (ny / l) * 127, ((nb * cos - na * sin) / l) * 127, 0);
      s.face.push(place[i * 2]!, place[i * 2 + 1]!, w, h);
      s.look.push(...look);
      s.tint.push(...tint);
    }
    s.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** One mesh a slice; empty ones are left out. */
  geometries(): BufferGeometry[] {
    return this.slices.filter((s) => s.index.length).map((s) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(s.position), 3));
      g.setAttribute('normal', new BufferAttribute(Int8Array.from(s.normal), 4, true));
      g.setAttribute('face', new BufferAttribute(Float32Array.from(s.face), 4));
      g.setAttribute('look', new BufferAttribute(Uint8Array.from(s.look), 4, true));
      g.setAttribute('tint', new BufferAttribute(Uint8Array.from(s.tint), 4, true));
      g.setIndex(new BufferAttribute(s.position.length / 3 > 65535 ? Uint32Array.from(s.index) : Uint16Array.from(s.index), 1));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    });
  }

  private wall(p: Point, q: Point, h: number, paint: Paint): void {
    const w = Math.hypot(q[0] - p[0], q[2] - p[2]);
    this.quad([p, q, [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]]], [0, 0, w, 0, w, h, 0, h], w, h, paint);
  }

  /** Note a footprint on the map of heights. */
  private raise(a: number, b: number, w: number, d: number, top: number): void {
    if (Math.min(w, d) < 3) return;
    const scale = TEXELS / (REACH * 2);
    const [x, z] = this.world(a, b);
    const { cos, sin } = this;
    const value = Math.min(255, Math.max(0, Math.round((top / TALLEST) * 255)));
    const r = Math.hypot(w, d) / 2;
    const [i0, i1, j0, j1] = [x - r, x + r, z - r, z + r].map((v) => Math.min(TEXELS - 1, Math.max(0, Math.floor((v + REACH) * scale)))) as [number, number, number, number];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const [dx, dz] = [(i + 0.5) / scale - REACH - x, (j + 0.5) / scale - REACH - z];
        if (Math.abs(dx * cos - dz * sin) > w / 2 || Math.abs(dx * sin + dz * cos) > d / 2) continue;
        const k = j * TEXELS + i;
        if (this.heights[k]! < value) this.heights[k] = value;
      }
  }
}
