import { DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, RedFormat, StorageTexture, UnsignedByteType, type WebGPURenderer } from 'three/webgpu';
import { float, Fn, instancedArray, instanceIndex, int, ivec2, Loop, texture, textureLoad, textureStore, uint, uniform, uvec2, vec2, vec4 } from 'three/tsl';
import type { N } from '../nodes';

const F = Fn as N;
/** Side of the square world map in metres. */
export const MAP_SPAN = 288;
const SIZE = 512;
const TEXEL = MAP_SPAN / SIZE;
const NONE = 1e4;
/** Cells along a side of the map of shelter, and how many of them each looks around to every side: about 30 m. */
const CELLS = 128;
const AROUND = 14;
/** Shares of water in that square from which swell gets in, and with which it has its full height. */
const LEE = [0.25, 0.5] as const;

const ROUND = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)] as const);

/** World xz → 0..1 over the map. */
export const mapUv = (xz: N): N => xz.div(MAP_SPAN).add(0.5);

/**
 * Distance to the nearest quay, found by jump flooding on the GPU whenever the land changes.
 * r: metres to land, negative inside. gb: direction away from land. a: 0 in a basin → 1 where swell comes in from the sea.
 */
export class Shore {
  readonly field = new StorageTexture(SIZE, SIZE);
  /** Where land is: centre and half-size of its bounding box, and its share of the map. */
  readonly bounds = { x: 0, z: 0, hx: 0, hz: 0, share: 0 };
  /** Grows with every change. */
  version = 0;
  private readonly mask: DataTexture;
  private readonly lee = new DataTexture(new Uint8Array(CELLS * CELLS).fill(255), CELLS, CELLS, RedFormat, UnsignedByteType);
  private readonly jump: N = (uniform as N)(1, 'int');
  private readonly seed: N;
  private readonly flood: readonly [N, N];
  private readonly resolve: readonly [N, N];

  constructor(private readonly renderer: WebGPURenderer) {
    this.mask = new DataTexture(new Uint8Array(SIZE * SIZE), SIZE, SIZE, RedFormat, UnsignedByteType);
    this.mask.minFilter = this.mask.magFilter = LinearFilter;
    this.mask.needsUpdate = true;
    this.lee.minFilter = this.lee.magFilter = LinearFilter;
    this.lee.needsUpdate = true;
    this.field.type = HalfFloatType;
    this.field.generateMipmaps = true;
    this.field.minFilter = LinearMipmapLinearFilter;

    const buffers: readonly [N, N] = [instancedArray(SIZE * SIZE, 'vec2'), instancedArray(SIZE * SIZE, 'vec2')];
    const here = (): N => ivec2(int(instanceIndex.mod(uint(SIZE))), int(instanceIndex.div(uint(SIZE))));
    const at = (p: N): N => (textureLoad(this.mask, p.clamp(ivec2(0), ivec2(SIZE - 1))) as N).r;
    const world = (p: N): N => vec2(p).add(0.5).mul(TEXEL);

    this.seed = F(() => {
      const p: N = here().toVar();
      const c: N = at(p).toVar();
      const l: N = at(p.sub(ivec2(1, 0))).toVar();
      const r: N = at(p.add(ivec2(1, 0))).toVar();
      const d: N = at(p.sub(ivec2(0, 1))).toVar();
      const u: N = at(p.add(ivec2(0, 1))).toVar();
      const lo: N = l.min(r).min(d.min(u)).min(c);
      const hi: N = l.max(r).max(d.max(u)).max(c);
      const slope: N = vec2(r.sub(l), u.sub(d)).toVar();
      const edge: N = lo.lessThan(0.5).and(hi.greaterThanEqual(0.5));
      const crossing: N = world(p).add(slope.div(slope.length().max(1e-3)).mul(float(0.5).sub(c)).mul(TEXEL));
      buffers[0].element(instanceIndex).assign(edge.select(crossing, vec2(NONE)));
    })().compute(SIZE * SIZE);

    const pass = (from: N, to: N): N =>
      F(() => {
        const p: N = here().toVar();
        const w: N = world(p).toVar();
        const best: N = from.element(instanceIndex).toVar();
        const near: N = best.sub(w).length().toVar();
        Loop(9, ({ i }: { i: N }) => {
          const o: N = ivec2(int(i.mod(3)).sub(1), int(i.div(3)).sub(1)).mul(this.jump);
          const q: N = p.add(o).clamp(ivec2(0), ivec2(SIZE - 1)).toVar();
          const s: N = from.element(uint(q.y).mul(uint(SIZE)).add(uint(q.x))).toVar();
          const d: N = s.sub(w).length().toVar();
          const closer: N = d.lessThan(near);
          best.assign(closer.select(s, best));
          near.assign(closer.select(d, near));
        });
        to.element(instanceIndex).assign(best);
      })().compute(SIZE * SIZE);
    this.flood = [pass(buffers[0], buffers[1]), pass(buffers[1], buffers[0])];

    const finish = (from: N): N =>
      F(() => {
        const p: N = here().toVar();
        const w: N = world(p);
        const s: N = from.element(instanceIndex).toVar();
        const away: N = w.sub(s).toVar();
        const d: N = away.length().toVar();
        const land: N = at(p).greaterThanEqual(0.5);
        const sign: N = land.select(float(-1), float(1));
        const far: N = s.x.greaterThan(NONE * 0.5);
        const open: N = (texture(this.lee, vec2(p).add(0.5).div(SIZE)) as N).level(0).r;
        textureStore(this.field, uvec2(p), far.select(vec4(200, 0, 0, 1), vec4(d.min(200).mul(sign), away.div(d.max(1e-3)).mul(sign), open))).toWriteOnly();
      })().compute(SIZE * SIZE);
    this.resolve = [finish(buffers[0]), finish(buffers[1])];
    this.solve();
  }

  set(mask: Uint8Array, size: number): void {
    if (size !== SIZE) throw new Error(`shore mask must be ${SIZE}²`);
    this.version++;
    (this.mask.image.data as Uint8Array).set(mask);
    this.mask.needsUpdate = true;
    let count = 0;
    let [x0, z0, x1, z1] = [SIZE, SIZE, -1, -1];
    for (let z = 0; z < SIZE; z += 4)
      for (let x = 0; x < SIZE; x += 4) {
        if (mask[z * SIZE + x]! < 128) continue;
        count++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    const b = this.bounds;
    b.share = (count * 16) / (SIZE * SIZE);
    b.x = ((x0 + x1) / 2) * TEXEL - MAP_SPAN / 2;
    b.z = ((z0 + z1) / 2) * TEXEL - MAP_SPAN / 2;
    b.hx = Math.max(0, ((x1 - x0) / 2) * TEXEL + 4);
    b.hz = Math.max(0, ((z1 - z0) / 2) * TEXEL + 4);
    this.shelter(mask);
    this.solve();
  }

  private shelter(mask: Uint8Array): void {
    // Land in all cells above and to the left.
    const W = CELLS + 1;
    const sums = new Uint32Array(W * W);
    for (let z = 0; z < CELLS; z++)
      for (let x = 0, row = 0; x < CELLS; x++) {
        if (mask[(z * SIZE + x) * (SIZE / CELLS)]! >= 128) row++;
        sums[(z + 1) * W + x + 1] = sums[z * W + x + 1]! + row;
      }
    const lee = this.lee.image.data as Uint8Array;
    for (let z = 0; z < CELLS; z++)
      for (let x = 0; x < CELLS; x++) {
        const [x0, x1, z0, z1] = [Math.max(0, x - AROUND), Math.min(CELLS, x + AROUND + 1), Math.max(0, z - AROUND) * W, Math.min(CELLS, z + AROUND + 1) * W];
        const land = sums[z1 + x1]! - sums[z1 + x0]! - sums[z0 + x1]! + sums[z0 + x0]!;
        lee[z * CELLS + x] = 255 * MathUtils.smoothstep(1 - land / (2 * AROUND + 1) ** 2, ...LEE);
      }
    this.lee.needsUpdate = true;
  }

  /** Whether there is water at a point or `reach` metres from it. */
  near(x: number, z: number, reach: number): boolean {
    const mask = this.mask.image.data as Uint8Array;
    const open = (x: number, z: number) => {
      const i = Math.floor(x / TEXEL + SIZE / 2);
      const j = Math.floor(z / TEXEL + SIZE / 2);
      return i < 0 || j < 0 || i >= SIZE || j >= SIZE || mask[j * SIZE + i]! < 128;
    };
    if (open(x, z)) return true;
    for (const r of ROUND) if (open(x + r[0] * reach, z + r[1] * reach)) return true;
    return false;
  }

  private solve(): void {
    this.renderer.compute(this.seed);
    let from = 0;
    for (const jump of [256, 128, 64, 32, 16, 8, 4, 2, 1, 1]) {
      this.jump.value = jump;
      this.renderer.compute(this.flood[from]!);
      from = 1 - from;
    }
    this.renderer.compute(this.resolve[from]!);
  }

  /** Metres to land at a world position; safe beyond the map. `level` smooths. */
  distance(xz: N, level: N | number = 0): N {
    const outside: N = xz.abs().sub(MAP_SPAN / 2 - 1).max(0).length();
    return (texture(this.field, mapUv(xz)) as N).level(level).r.add(outside);
  }

  /** Share of the swell that gets to a place. */
  open(xz: N): N {
    const beyond: N = xz.abs().greaterThan(MAP_SPAN / 2).any();
    return beyond.select(float(1), (texture(this.field, mapUv(xz)) as N).level(0).a);
  }

  openAt(x: number, z: number): number {
    const lee = this.lee.image.data as Uint8Array;
    const [u, v] = [(x / MAP_SPAN + 0.5) * CELLS - 0.5, (z / MAP_SPAN + 0.5) * CELLS - 0.5];
    if (Math.max(Math.abs(x), Math.abs(z)) > MAP_SPAN / 2) return 1;
    const at = (i: number, j: number) => lee[MathUtils.clamp(j, 0, CELLS - 1) * CELLS + MathUtils.clamp(i, 0, CELLS - 1)]! / 255;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    return MathUtils.lerp(MathUtils.lerp(at(i, j), at(i + 1, j), u - i), MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
  }

  /** Unit vector pointing out to sea. */
  outward(xz: N): N {
    return (texture(this.field, mapUv(xz)) as N).level(1).yz;
  }
}
