import { DataUtils, HalfFloatType, Storage3DTexture, StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { Break, bvec3, float, Fn, If, ivec3, Loop, storage, step, texture3D, texture3DLoad, uvec3, vec2, vec3 } from 'three/tsl';
import type { Emitter } from '../geometry/meshWriter';
import { NIT } from '../lights/light';
import type { N } from '../nodes';
import { BRICK, BRICK_COUNT, BRICKS_X, BRICKS_Y, brickOf, VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';

/** Radiant intensity of an emitter of power 1: 50 cd. */
export const EMIT = 50 * NIT;
/** Metres per step of the packed reach. */
const REACH_STEP = 0.7;
const RUN = VOX_X * BRICK * BRICK;
/** Share of a flickering emitter that is baked in. The rest is added as a moving light. */
export const STEADY = 0.5;

/** First and last voxel of a box. */
export type Voxels = readonly [number, number, number, number, number, number];

const { min, max } = Math;

interface Queue {
  writeTexture(dst: object, data: ArrayBufferView, layout: object, size: object): void;
}

/** The voxelised city on CPU and GPU, uploaded brick by brick, with ray marching through it. */
export class VoxelField {
  /** RGBA8, x fastest then y then z: linear albedo, opacity in alpha. */
  readonly voxels = new Uint8Array(VOX_X * VOX_Y * VOX_Z * 4);
  /** `voxels` on the GPU. */
  readonly surface = new Storage3DTexture(VOX_X, VOX_Y, VOX_Z);
  /** Summed emitter colour × power at full night; alpha packs two numbers, see `shares`. */
  readonly emission = new Storage3DTexture(VOX_X, VOX_Y, VOX_Z);
  /** Bricks holding anything opaque. */
  readonly solid = new Uint8Array(BRICK_COUNT);
  /** Bricks holding any emitter. */
  readonly lit = new Uint8Array(BRICK_COUNT);
  private readonly occupied = new StorageBufferAttribute(new Uint32Array(BRICK_COUNT), 1);
  /** By brick, the box that changed in it: first and last voxel. */
  private readonly touched = new Map<number, Voxels>();
  private readonly head = new Int32Array(BRICK_COUNT);
  private readonly keys = new Float64Array(BRICK_COUNT);
  private readonly lastKeys = new Float64Array(BRICK_COUNT);
  private next = new Int32Array(0);
  private cell = new Uint32Array(0);
  private readonly bytes = new Uint8Array(RUN * 4);
  private readonly halves = new Uint16Array(RUN * 4);
  private readonly sum = new Float32Array(BRICK ** 3 * 4);
  private readonly lamps = new Float32Array(BRICK ** 3);
  private readonly hoods = new Float32Array(BRICK ** 3);

  constructor(private readonly renderer: WebGPURenderer) {
    this.surface.name = 'gi.surface';
    this.emission.name = 'gi.emission';
    this.emission.type = HalfFloatType;
    this.surface.generateMipmaps = this.emission.generateMipmaps = false;
    renderer.initTexture(this.surface);
    renderer.initTexture(this.emission);
  }

  /** Announce that `voxels` changed inside a box, in voxel coordinates with inclusive ends. */
  touch(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    for (let z = z0 >> 3; z <= z1 >> 3; z++)
      for (let y = y0 >> 3; y <= y1 >> 3; y++)
        for (let x = x0 >> 3; x <= x1 >> 3; x++) {
          const b = x + BRICKS_X * (y + BRICKS_Y * z);
          const lo = [Math.max(x0, x * BRICK), Math.max(y0, y * BRICK), Math.max(z0, z * BRICK)] as const;
          const hi = [Math.min(x1, x * BRICK + 7), Math.min(y1, y * BRICK + 7), Math.min(z1, z * BRICK + 7)] as const;
          const old = this.touched.get(b);
          this.touched.set(b, old ? [min(lo[0], old[0]), min(lo[1], old[1]), min(lo[2], old[2]), max(hi[0], old[3]), max(hi[1], old[4]), max(hi[2], old[5])] : [...lo, ...hi]);
        }
  }

  /** Upload everything that changed. Returns the changed bricks, and boxes around the walls that changed. */
  commit(emitters: readonly Emitter[]): { changed: number[]; walls: Voxels[] } {
    this.sortEmitters(emitters);
    const solids = [...this.touched.keys()].sort((a, b) => a - b);
    const walls = [...this.touched.values()];
    this.touched.clear();
    const lights: number[] = [];
    for (let b = 0; b < BRICK_COUNT; b++) if (this.keys[b] !== this.lastKeys[b]) lights.push(b);
    this.lastKeys.set(this.keys);
    this.upload(this.surface, solids, 4, this.bytes, (b, at, row) => this.packSurface(b, at, row));
    this.upload(this.emission, lights, 8, this.halves, (b, at, row) => this.packEmission(emitters, b, at, row));
    return { changed: [...new Set([...solids, ...lights])], walls };
  }

  /** Assign each emitter to a voxel and link it into its brick. */
  private sortEmitters(emitters: readonly Emitter[]): void {
    const n = emitters.length;
    if (this.next.length < n) {
      this.next = new Int32Array(n * 2);
      this.cell = new Uint32Array(n * 2);
    }
    this.head.fill(-1);
    this.keys.fill(0);
    const { voxels } = this;
    for (let i = n - 1; i >= 0; i--) {
      const e = emitters[i]!;
      const fx = (e.x - VOX_MIN[0]) / VOXEL;
      const fy = (e.y - VOX_MIN[1]) / VOXEL;
      const fz = (e.z - VOX_MIN[2]) / VOXEL;
      const x = Math.floor(fx);
      const y = Math.floor(fy);
      const z = Math.floor(fz);
      if (x < 1 || y < 1 || z < 1 || x > VOX_X - 2 || y > VOX_Y - 2 || z > VOX_Z - 2) continue;
      // Lights hang close to walls: move them into the clearest voxel next to their own.
      const at = x + VOX_X * (y + VOX_Y * z);
      let best = at;
      let cost = voxels[at * 4 + 3]!;
      if (cost > 40) {
        const dx = fx - x < 0.5 ? -1 : 1;
        const dy = fy - y < 0.5 ? -1 : 1;
        const dz = fz - z < 0.5 ? -1 : 1;
        for (const s of [dx, dz * VOX_X * VOX_Y, -dx, -dz * VOX_X * VOX_Y, dy * VOX_X, -dy * VOX_X]) {
          const c = voxels[(at + s) * 4 + 3]! + 20;
          if (c < cost) {
            cost = c;
            best = at + s;
          }
        }
      }
      const bx = best % VOX_X;
      const by = Math.floor(best / VOX_X) % VOX_Y;
      const bz = Math.floor(best / (VOX_X * VOX_Y));
      const b = brickOf(bx, by, bz);
      const local = (bx & 7) + 8 * ((by & 7) + 8 * (bz & 7));
      this.cell[i] = local;
      this.next[i] = this.head[b]!;
      this.head[b] = i;
      this.keys[b]! += (e.r * 3.1 + e.g * 5.3 + e.b * 7.7 + e.mode * 0.37 + 0.01) * (local + 1.7);
    }
  }

  private packSurface(b: number, at: number, row: number): void {
    const [bx, by, bz] = origin(b);
    let any = 0;
    for (let z = 0; z < BRICK; z++)
      for (let y = 0; y < BRICK; y++) {
        const s = (bx + VOX_X * (by + y + VOX_Y * (bz + z))) * 4;
        const d = (at + row * (y + BRICK * z)) * 4;
        for (let k = 0; k < BRICK * 4; k++) this.bytes[d + k] = this.voxels[s + k]!;
        for (let k = 3; k < BRICK * 4; k += 4) any |= this.voxels[s + k]!;
      }
    const solid = any ? 1 : 0;
    if (this.solid[b] === solid) return;
    this.solid[b] = this.occupied.array[b] = solid;
    this.occupied.addUpdateRange(b, 1);
    this.occupied.needsUpdate = true;
  }

  private packEmission(emitters: readonly Emitter[], b: number, at: number, row: number): void {
    const { sum, halves } = this;
    sum.fill(0);
    this.lamps.fill(0);
    this.hoods.fill(0);
    this.lit[b] = this.head[b]! < 0 ? 0 : 1;
    for (let i = this.head[b]!; i >= 0; i = this.next[i]!) {
      const e = emitters[i]!;
      const s = this.cell[i]! * 4;
      const k = e.reach ? 1 / EMIT : e.mode === 2 ? STEADY : 1;
      sum[s]! += e.r * k;
      sum[s + 1]! += e.g * k;
      sum[s + 2]! += e.b * k;
      const lum = (e.r + e.g + e.b) * k;
      if (e.mode !== 1) sum[s + 3]! += lum;
      if (e.reach) this.lamps[this.cell[i]!]! += lum * e.reach;
      if (e.hooded) this.hoods[this.cell[i]!]! += lum;
    }
    for (let i = 0; i < BRICK ** 3; i++) {
      const s = i * 4;
      const d = (at + (i & 7) + row * (i >> 3)) * 4;
      const lum = sum[s]! + sum[s + 1]! + sum[s + 2]!;
      if (lum === 0) {
        halves.fill(0, d, d + 4);
        continue;
      }
      for (let k = 0; k < 3; k++) halves[d + k] = DataUtils.toHalfFloat(Math.min(6e4, sum[s + k]!));
      halves[d + 3] = DataUtils.toHalfFloat((Math.round((sum[s + 3]! / lum) * 31) + 32 * Math.min(31, Math.round(this.lamps[i]! / lum / REACH_STEP))) * (this.hoods[i]! > lum / 2 ? -1 : 1));
    }
  }

  /** Write bricks (ascending ids) to a texture, merging neighbours along x into one copy. */
  private upload(tex: Storage3DTexture, bricks: readonly number[], texelBytes: number, staging: Uint8Array | Uint16Array, pack: (brick: number, at: number, row: number) => void): void {
    const backend = this.renderer.backend as unknown as { device: { queue: Queue }; get(o: object): { texture: object } };
    const { queue } = backend.device;
    const { texture } = backend.get(tex);
    for (let i = 0; i < bricks.length; ) {
      const first = bricks[i]!;
      let n = 1;
      while (bricks[i + n] === first + n && (first + n) % BRICKS_X) n++;
      const row = n * BRICK;
      for (let k = 0; k < n; k++) pack(first + k, k * BRICK, row);
      const [x, y, z] = origin(first);
      queue.writeTexture({ texture, origin: { x, y, z } }, staging, { bytesPerRow: row * texelBytes, rowsPerImage: BRICK }, { width: row, height: BRICK, depthOrArrayLayers: BRICK });
      i += n;
    }
  }

  /** Whether light from a world point reaches any of the 2³ voxels whose lowest corner is given. The end voxels never block. */
  sees([wx, wy, wz]: readonly [number, number, number], x: number, y: number, z: number): boolean {
    const ox = (wx - VOX_MIN[0]) / VOXEL;
    const oy = (wy - VOX_MIN[1]) / VOXEL;
    const oz = (wz - VOX_MIN[2]) / VOXEL;
    for (let k = 0; k < 8; k++) if (this.open(ox, oy, oz, x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))) return true;
    return false;
  }

  /** Straight line in voxel units from a point to the centre of a voxel. */
  private open(ox: number, oy: number, oz: number, tx: number, ty: number, tz: number): boolean {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const dx = tx + 0.5 - ox;
    const dy = ty + 0.5 - oy;
    const dz = tz + 0.5 - oz;
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const sz = Math.sign(dz);
    // Share of the way at which the line crosses the next border on each axis, and between two borders.
    const ix = Math.abs(1 / dx);
    const iy = Math.abs(1 / dy);
    const iz = Math.abs(1 / dz);
    let ax = sx ? (sx > 0 ? x + 1 - ox : ox - x) * ix : 2;
    let ay = sy ? (sy > 0 ? y + 1 - oy : oy - y) * iy : 2;
    let az = sz ? (sz > 0 ? z + 1 - oz : oz - z) * iz : 2;
    let through = 1;
    for (let i = 0; i < 64; i++) {
      if (ax < ay && ax < az) {
        x += sx;
        ax += ix;
      } else if (ay < az) {
        y += sy;
        ay += iy;
      } else {
        z += sz;
        az += iz;
      }
      if ((x === tx && y === ty && z === tz) || x < 0 || y < 0 || z < 0 || x >= VOX_X || y >= VOX_Y || z >= VOX_Z) return true;
      through *= 1 - this.voxels[(x + VOX_X * (y + VOX_Y * z)) * 4 + 3]! / 255;
      if (through < 0.2) return false;
    }
    return true;
  }

  /** 0 open sea → 1 platform, for a world xz. */
  ground(xz: N): N {
    return texture3D(this.surface, vec3(xz.x.sub(VOX_MIN[0]).div(VOX_X * VOXEL), 2.5 / VOX_Y, xz.y.sub(VOX_MIN[2]).div(VOX_Z * VOXEL)), 0).a;
  }

  /** Albedo and opacity of a voxel. */
  load(cell: N): N {
    return texture3DLoad(this.surface, cell);
  }

  /**
   * Walk a ray through the grid in voxel units, skipping empty bricks. `visit` runs for each voxel of an
   * occupied brick and may `Break()`. `t` holds the distance to the current cell afterwards.
   */
  walk(origin: N, dir: N, tMax: N, steps: number, visit: (cell: N, t: N, tExit: N) => void): N {
    const occupied: N = storage(this.occupied, 'uint').toReadOnly();
    const t: N = float(0).toVar();
    const safe: N = dir.abs().max(1e-5).mul(step(0, dir).mul(2).sub(1)).toConst();
    const inv: N = vec3(1).div(safe).toConst();
    const ahead: N = step(0, dir).toConst();
    Loop(steps, () => {
      const p: N = origin.add(dir.mul(t)).toConst();
      const cell: N = ivec3(p.floor()).toConst();
      If((bvec3 as N)(cell.lessThan(ivec3(0, 2, 0))).any().or((bvec3 as N)(cell.greaterThanEqual(ivec3(VOX_X, VOX_Y, VOX_Z))).any()).or(t.greaterThanEqual(tMax)), () => {
        Break();
      });
      const brick: N = (uvec3 as N)(cell).shiftRight(uvec3(3)).toConst();
      const empty: N = occupied.element(brick.x.add(brick.y.add(brick.z.mul(BRICKS_Y)).mul(BRICKS_X))).equal(0).toConst();
      const size: N = empty.select(float(BRICK), float(1));
      const lo: N = empty.select(vec3(brick).mul(BRICK), vec3(cell));
      const far: N = lo.add(ahead.mul(size)).sub(origin).mul(inv).toConst();
      const tExit: N = far.x.min(far.y).min(far.z).max(t).toConst();
      If(empty.not(), () => visit(cell, t, tExit));
      t.assign(tExit.add(2e-3));
    });
    return t;
  }

  /** Share of light that gets from `a` to `b`, both in voxel units. The two end voxels never block. */
  readonly visibility: N = Fn(([a, b]: N[]) => {
    const v: N = b.sub(a).toConst();
    const len: N = v.length().max(1e-3).toConst();
    const first: N = ivec3(a.floor()).toConst();
    const last: N = ivec3(b.floor()).toConst();
    const through: N = float(1).toVar();
    this.walk(a, v.div(len), len, 48, (cell) => {
      If(cell.notEqual(first).any().and(cell.notEqual(last).any()), () => {
        through.mulAssign(float(1).sub(this.load(cell).a));
        If(through.lessThan(0.04), () => {
          through.assign(0);
          Break();
        });
      });
    });
    return through;
  }, { a: 'vec3', b: 'vec3', return: 'float' });
}

/** Packed in the alpha of `emission`: x share of light that ignores the hour, y metres within which surfaces take the light directly. Below 0 where most of it comes from under hoods. */
export const shares = (a: N): N => (vec2 as N)(a.abs().mod(32), a.abs().div(32).floor()).mul(vec2(1 / 31, REACH_STEP));

const origin = (b: number): [number, number, number] => [(b % BRICKS_X) * BRICK, (Math.floor(b / BRICKS_X) % BRICKS_Y) * BRICK, Math.floor(b / (BRICKS_X * BRICKS_Y)) * BRICK];
