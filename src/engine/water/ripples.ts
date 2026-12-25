import { HalfFloatType, LinearFilter, StorageTexture, Vector4, type WebGPURenderer } from 'three/webgpu';
import { float, Fn, instancedArray, instanceIndex, int, ivec2, Loop, texture, textureLoad, textureStore, uint, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import type { N } from '../nodes';
import { MAP_SPAN, mapUv, type Shore } from './shore';

const F = Fn as N;
const SIZE = 512;
const TEXEL = MAP_SPAN / SIZE;
const DROPS = 12;
/** Seconds. Constant, because a varying step feeds the shortest waves until they swamp the map. */
const STEP = 1 / 60;
/** Seconds until the last wavelet has died. */
const QUIET = 90;
/** (5.5 m/s · step / texel)². */
const COURANT = ((5.5 * STEP) / TEXEL) ** 2;

/** Interactive wavelets on a height field over the whole map. They bounce off quays. */
export class Ripples {
  /** r: height. gb: slope. a: energy, for foam and plankton. */
  readonly map = new StorageTexture(SIZE, SIZE);
  /** Water a hull or a splash has churned and flattened, 0..1; it heals within a minute. */
  private readonly churned = new StorageTexture(SIZE, SIZE);
  private readonly drops = Array.from({ length: DROPS }, () => new Vector4(0, 0, 1, 0));
  private readonly queue: Vector4[] = [];
  private readonly steps: readonly N[];
  private readonly write: N;
  /** The first frame, which nobody sees, takes a step, so that the shaders are ready. */
  private quietFor = QUIET - 1;
  private owed = STEP;

  constructor(
    private readonly renderer: WebGPURenderer,
    shore: Shore,
  ) {
    this.map.type = HalfFloatType;
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.churned.type = HalfFloatType;
    this.churned.minFilter = this.churned.magFilter = LinearFilter;
    this.map.generateMipmaps = this.churned.generateMipmaps = false;
    // x: height, y: velocity.
    const cells: N = instancedArray(SIZE * SIZE, 'vec2');
    const track: N = instancedArray(SIZE * SIZE, 'float');
    const drops: N = (uniformArray as N)(this.drops, 'vec4');
    const here = (): N => ivec2(int(instanceIndex.mod(uint(SIZE))), int(instanceIndex.div(uint(SIZE))));
    const index = (p: N): N => uint(p.y).mul(uint(SIZE)).add(uint(p.x));
    const height = (p: N, own: N): N => {
      const q: N = p.clamp(ivec2(0), ivec2(SIZE - 1));
      const land: N = (textureLoad(shore.field, q) as N).r.lessThan(0);
      return land.select(own, cells.element(index(q)).x);
    };
    const OFFSETS = [ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1)];
    const push: N = F(() => {
      const p: N = here().toVar();
      const c: N = cells.element(instanceIndex).toVar();
      let sum: N = float(0);
      for (const o of OFFSETS) sum = sum.add(height(p.add(o), c.x));
      const v: N = c.y.add(sum.sub(c.x.mul(4)).mul(COURANT)).mul(0.988).toVar();
      const w: N = vec2(p).add(0.5).mul(TEXEL).sub(MAP_SPAN / 2).toVar();
      const stir: N = track.element(instanceIndex).mul(0.9994).toVar();
      Loop(DROPS, ({ i }: { i: N }) => {
        const d: N = drops.element(i).toVar();
        const r: N = w.sub(d.xy).length().div(d.z).toVar();
        // The ring holds what the dip gives up, or the harbour would fill.
        const dip: N = d.w.mul(r.mul(r).mul(-1).exp()).toVar();
        v.addAssign(dip.mul(r.mul(r).sub(1)));
        // Flat in the middle, so the splashes behind a hull join into one track.
        stir.assign(stir.max(d.w.mul(52).mul(r.pow(4).negate().exp())));
      });
      track.element(instanceIndex).assign(stir.min(1));
      cells.element(instanceIndex).y.assign(v);
    })().compute(SIZE * SIZE);
    const move: N = F(() => {
      const c: N = cells.element(instanceIndex);
      c.x.assign(c.x.add(c.y).mul(0.9985).clamp(-2, 2));
    })().compute(SIZE * SIZE);
    this.write = F(() => {
      const p: N = here().toVar();
      const c: N = cells.element(instanceIndex).toVar();
      const [r, l, u, d] = OFFSETS.map((o) => height(p.add(o), c.x));
      const slope: N = vec2(r!.sub(l!), u!.sub(d!)).div(TEXEL * 2);
      textureStore(this.map, uvec2(p), vec4(c.x, slope, c.x.abs().mul(2).add(c.y.abs().mul(14)))).toWriteOnly();
      textureStore(this.churned, uvec2(p), vec4(track.element(instanceIndex))).toWriteOnly();
    })().compute(SIZE * SIZE);
    this.steps = [push, move];
  }

  drop(x: number, z: number, strength: number, radius = 1.6): void {
    if (this.queue.length < 256) this.queue.push(new Vector4(x, z, radius, strength * 0.055));
  }

  update(dt: number): void {
    // Nothing moves any more: leave the last, flat state.
    if (!this.queue.length && (this.quietFor += dt) > QUIET) return;
    if (this.queue.length) this.quietFor = 0;
    this.owed = Math.min(this.owed + dt, STEP * 2);
    if (this.owed < STEP) return;
    for (; this.owed >= STEP; this.owed -= STEP) {
      for (const d of this.drops) {
        const q = this.queue.shift();
        if (q) d.copy(q);
        else d.w = 0;
      }
      for (const s of this.steps) this.renderer.compute(s);
    }
    this.renderer.compute(this.write);
  }

  /** (height, slope x, slope z, energy) at a world position, zero beyond the map. */
  sample(xz: N): N {
    return this.read(this.map, xz);
  }

  /** How churned the water is, 0..1. */
  wash(xz: N): N {
    return this.read(this.churned, xz).r;
  }

  private read(map: StorageTexture, xz: N): N {
    const uv: N = mapUv(xz);
    const inside: N = uv.sub(0.5).abs().x.max(uv.sub(0.5).abs().y).lessThan(0.495);
    return inside.select((texture(map, uv) as N).level(0), vec4(0));
  }
}
