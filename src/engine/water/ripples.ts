import { HalfFloatType, LinearFilter, StorageTexture, Vector4, type WebGPURenderer } from 'three/webgpu';
import { Fn, instancedArray, instanceIndex, int, ivec2, Loop, smoothstep, texture, textureLoad, textureStore, uint, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import type { N } from '../nodes';
import type { Shore } from './shore';

const F = Fn as N;
const SIZE = 512;
/** Metres along a side: further than ships sail. Over the outermost ones everything fades away. */
const SPAN = 384;
const RIM = 12;
const TEXEL = SPAN / SIZE;
const DROPS = 12;
/** Seconds. Constant, because a varying step feeds the shortest waves until they swamp the map. */
const STEP = 1 / 60;
/** Seconds until the last wavelet has died. */
const QUIET = 90;
/** Metres a second. Slower than ships, so what they push up trails behind them in two arms. */
const SPEED = 1.5;
const COURANT = ((SPEED * STEP) / TEXEL) ** 2;
/** Seconds in which foam falls to a third, and how fast it spreads, m²/s. */
const FROTH = 11;
const SPREAD = 0.22;

/** Interactive wavelets on a height field over all the water that ships sail. They bounce off quays. */
export class Ripples {
  /** r: height. gb: slope. a: energy, for foam and plankton. */
  readonly map = new StorageTexture(SIZE, SIZE);
  /** Foam that a hull or a splash has churned up, 1 and more where it is whole. It spreads and dies. */
  private readonly churned = new StorageTexture(SIZE, SIZE);
  private readonly drops = Array.from({ length: DROPS }, () => new Vector4(0, 0, 1, 0));
  private readonly froth: number[] = Array(DROPS).fill(0);
  private readonly falling: N = (uniform as N)(0, 'uint');
  private readonly queue: { at: Vector4; froth: number }[] = [];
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
    const froth: N = (uniformArray as N)(this.froth, 'float');
    const here = (): N => ivec2(int(instanceIndex.mod(uint(SIZE))), int(instanceIndex.div(uint(SIZE))));
    const index = (p: N): N => uint(p.y).mul(uint(SIZE)).add(uint(p.x));
    const world = (p: N): N => vec2(p).add(0.5).mul(TEXEL).sub(SPAN / 2);
    const inside = (p: N): N => p.clamp(ivec2(0), ivec2(SIZE - 1));
    const land = (q: N): N => shore.distance(world(q)).lessThan(0);
    const OFFSETS = [ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1)];
    const push: N = F(() => {
      const p: N = here().toVar();
      const c: N = cells.element(instanceIndex).toVar();
      const foam: N = track.element(instanceIndex).toVar();
      const around: N = vec2(0).toVar();
      for (const o of OFFSETS) {
        const q: N = inside(p.add(o)).toVar();
        around.addAssign(land(q).select(vec2(0), vec2(cells.element(index(q)).x, (textureLoad(this.churned, q) as N).r).sub(vec2(c.x, foam))));
      }
      const v: N = c.y.add(around.x.mul(COURANT)).mul(0.997).toVar();
      const w: N = world(p).toVar();
      foam.assign(foam.add(around.y.mul((SPREAD * STEP) / TEXEL ** 2)).mul(Math.exp(-STEP / FROTH)));
      Loop({ start: uint(0), end: this.falling, type: 'uint' }, ({ i }: { i: N }) => {
        const d: N = drops.element(i).toVar();
        const r: N = w.sub(d.xy).length().div(d.z).toVar();
        const near: N = r.mul(r).negate().exp().toVar();
        // The ring holds what the dip gives up, or the harbour would fill.
        v.addAssign(d.w.mul(near).mul(r.mul(r).sub(1)));
        foam.assign(foam.max(froth.element(i).mul(near)));
      });
      track.element(instanceIndex).assign(foam);
      cells.element(instanceIndex).y.assign(v);
    })().compute(SIZE * SIZE);
    const move: N = F(() => {
      const c: N = cells.element(instanceIndex);
      c.x.assign(c.x.add(c.y).mul(0.9997).clamp(-2, 2));
    })().compute(SIZE * SIZE);
    this.write = F(() => {
      const p: N = here().toVar();
      const c: N = cells.element(instanceIndex).toVar();
      const [r, l, u, d] = OFFSETS.map((o) => {
        const q: N = inside(p.add(o)).toVar();
        return land(q).select(c.x, cells.element(index(q)).x);
      });
      const slope: N = vec2(r!.sub(l!), u!.sub(d!)).div(TEXEL * 2);
      textureStore(this.map, uvec2(p), vec4(c.x, slope, c.x.abs().add(c.y.abs().mul(8)))).toWriteOnly();
      textureStore(this.churned, uvec2(p), vec4(track.element(instanceIndex))).toWriteOnly();
    })().compute(SIZE * SIZE);
    this.steps = [push, move];
  }

  /** `dip`: metres a second at which the water is pushed down there. `froth`: foam that is left, 1 for whole. */
  drop(x: number, z: number, radius: number, dip: number, froth: number): void {
    if (this.queue.length < 256) this.queue.push({ at: new Vector4(x, z, radius, dip * STEP), froth });
  }

  update(dt: number): void {
    // Nothing moves any more: leave the last, flat state.
    if (!this.queue.length && (this.quietFor += dt) > QUIET) return;
    if (this.queue.length) this.quietFor = 0;
    this.owed = Math.min(this.owed + dt, STEP * 2);
    if (this.owed < STEP) return;
    for (; this.owed >= STEP; this.owed -= STEP) {
      const now = this.queue.splice(0, DROPS);
      this.falling.value = now.length;
      now.forEach(({ at, froth }, i) => {
        this.drops[i]!.copy(at);
        this.froth[i] = froth;
      });
      for (const s of this.steps) this.renderer.compute(s);
    }
    this.renderer.compute(this.write);
  }

  /** (height, slope x, slope z, energy) at a world position, zero beyond the map. */
  sample(xz: N): N {
    return this.read(this.map, xz);
  }

  /** Foam, 1 and more where it is whole. */
  wash(xz: N): N {
    return this.read(this.churned, xz).r;
  }

  private read(map: StorageTexture, xz: N): N {
    const rim: N = smoothstep(SPAN / 2, SPAN / 2 - RIM, xz.abs().x.max(xz.abs().y));
    return (texture(map, xz.div(SPAN).add(0.5)) as N).level(0).mul(rim);
  }
}
