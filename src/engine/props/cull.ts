import { type Camera, IndirectStorageBufferAttribute, StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { atomicAdd, atomicLoad, bitcast, Break, float, Fn, If, instanceIndex, int, Loop, Return, storage, uint, uniform, unpackHalf2x16, vec3 } from '../pipeline/tsl';
import { CullView } from './cullView';
import { EMPTY, type Instances, STRIDE } from './instances';
import { LEVELS, MODEL_STRIDE, type PropLibrary, type PropStream, STREAMS } from './library';

/** What a view needs from its props. */
export type ViewKind = 'main' | 'shadow' | 'mirror';
/** How much coarser than on screen levels may be; smallest radius drawn, in pixels. */
const VIEWS: Record<ViewKind, readonly [coarser: number, least: number]> = { main: [1, 0.6], shadow: [2, 1], mirror: [2.5, 5] };
/** Uints per indirect draw. */
const ARGS = 5;
/** Share of a level's switching distance over which cut-outs dissolve from one to the next. */
const FADE = 0.16;

/** Picks the props of a view on the GPU: frustum, size, last frame's depth; then one level each, or two while one dissolves into the other. */
export class PropCull {
  /** Indirect arguments, solid draws first. */
  readonly args: IndirectStorageBufferAttribute;
  /** Instance per drawn index; how far it has dissolved in the top byte: 1..127 coming in, 128..255 going out. */
  readonly visible: StorageBufferAttribute;
  readonly offsets: Record<PropStream, number[]> = { solid: [], cut: [] };
  private readonly coarser: N = uniform(1);
  private readonly least: N = uniform(1);
  private readonly view = new CullView();
  private readonly kernel: N;

  constructor(
    private readonly library: PropLibrary,
    private readonly instances: Instances,
  ) {
    const count = STREAMS.reduce((s, k) => s + library.draws[k].length, 0);
    this.args = new IndirectStorageBufferAttribute(new Uint32Array(count * ARGS), 1);
    this.visible = new StorageBufferAttribute(new Uint32Array(instances.capacity * LEVELS), 1);
    let i = 0;
    for (const k of STREAMS)
      for (const d of library.draws[k]) {
        this.args.array.set([d.count, 0, d.first, 0, 0], i * ARGS);
        this.offsets[k].push(i++ * ARGS * 4);
      }
    this.kernel = this.cullNode();
  }

  /** Give every draw room for all instances of its model. Call when the numbers changed. */
  layout(): void {
    let at = 0;
    let i = 0;
    const args = this.args.array as Uint32Array;
    for (const k of STREAMS)
      for (const d of this.library.draws[k]) {
        args[i++ * ARGS + 4] = at;
        at += this.instances.counts[d.model]!;
      }
    if (at > this.visible.count) console.warn(`props: ${at} draw slots wanted`);
  }

  /** Fill the draw arguments for one camera and a picture of the given height in pixels. */
  run(renderer: WebGPURenderer, camera: Camera, height: number, kind: ViewKind): void {
    const [coarser, least] = VIEWS[kind];
    this.view.update(renderer, camera, height, kind === 'main');
    this.coarser.value = coarser;
    this.least.value = least;
    this.args.needsUpdate = true;
    renderer.compute(this.kernel, Math.max(64, this.instances.high));
  }

  private cullNode(): N {
    const { library, instances } = this;
    const rows: N = storage(instances.attribute, 'uvec4').toReadOnly();
    const models: N = storage(library.models, 'vec4').toReadOnly();
    const args: N = storage(this.args, 'uint').toAtomic();
    const visible: N = storage(this.visible, 'uint');
    const cutDraws = library.draws.solid.length;

    return Fn(() => {
      const at: N = instanceIndex.mul(STRIDE).toVar();
      const c: N = rows.element(at.add(2)).toVar();
      const model: N = c.x.bitAnd(1023).toVar();
      If(model.equal(EMPTY), () => {
        Return();
      });
      const row = (i: number): N => models.element(model.mul(MODEL_STRIDE).add(i));
      const box: N = row(0).toVar();
      const size: N = row(1).toVar();
      const finest: N = int(size.w).toVar();
      If(finest.greaterThanEqual(LEVELS), () => {
        Return();
      });
      const place: N = bitcast(rows.element(at), 'vec4').toVar();
      const q: N = bitcast(rows.element(at.add(1)), 'vec4').toVar();
      const stretch: N = unpackHalf2x16(c.z).x.toVar();
      const mid: N = box.xyz.add(size.xyz.mul(0.5)).mul(vec3(1, stretch, 1)).mul(place.w).toVar();
      const center: N = place.xyz.add(turn(q, mid)).toVar();
      const r: N = box.w.mul(place.w).mul(stretch.max(1)).toVar();
      If(this.view.outside(center, r), () => {
        Return();
      });
      const scale: N = this.view.pixels(center, r).toVar();
      If(scale.mul(r).lessThan(this.least).or(this.view.hidden(center, r)), () => {
        Return();
      });

      const from: N = row(3).mul(this.coarser).div(place.w).toVar();
      const level: N = finest.toVar();
      const start: N = float(1e9).toVar();
      Loop({ start: finest.add(1), end: int(LEVELS), type: 'int', condition: '<' }, ({ i }: N) => {
        const here: N = from.element(i).toVar();
        If(scale.greaterThanEqual(here), () => {
          Break();
        });
        level.assign(i);
        start.assign(here);
      });

      const streams: N = bitcast(row(4), 'uvec4').toVar();
      const emit = (base: N, count: N, l: N, dissolve: N): void => {
        const id: N = base.add(uint(l.min(int(count).sub(1)))).mul(ARGS).toVar();
        const slot: N = atomicAdd(args.element(id.add(1)), uint(1)).add(atomicLoad(args.element(id.add(4)))).toVar();
        visible.element(slot).assign(instanceIndex.bitOr(dissolve.shiftLeft(24)));
      };
      If(streams.y.greaterThan(0), () => emit(streams.x, streams.y, level, uint(0)));
      If(streams.w.greaterThan(0), () => {
        const base: N = streams.z.add(cutDraws).toVar();
        const t: N = float(1).sub(scale.div(start)).div(FADE).clamp().toVar();
        const last: N = int(streams.w).sub(1);
        const mixed: N = level.greaterThan(finest).and(t.lessThan(1)).and(level.lessThanEqual(last)).toVar();
        const share: N = uint(t.mul(126)).add(1).toVar();
        emit(base, streams.w, level, mixed.select(share, uint(0)));
        If(mixed, () => emit(base, streams.w, level.sub(1), share.add(127)));
      });
    })()
      .computeKernel([64])
      .setName('Prop cull');
  }
}

/** Rotate a vector by a quaternion. */
export const turn = (q: N, v: N): N => {
  const t: N = q.xyz.cross(v).mul(2);
  return v.add(t.mul(q.w)).add(q.xyz.cross(t));
};
