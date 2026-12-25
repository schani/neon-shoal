import { type Camera, Frustum, IndirectStorageBufferAttribute, Matrix4, type OrthographicCamera, StorageBufferAttribute, Vector3, Vector4, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { NO_OCCLUSION, screenInputs } from '../pipeline/screenLight';
import { atomicAdd, atomicLoad, bitcast, Break, float, Fn, If, instanceIndex, int, ivec2, Loop, Return, storage, uint, uniform, uniformArray, unpackHalf2x16, vec2, vec3, vec4 } from '../pipeline/tsl';
import { V } from '../pipeline/view';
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
/** Cells of the depth grid that hides what stands behind buildings. */
const GRID = [64, 36] as const;

/** Picks the props of a view on the GPU: frustum, size, last frame's depth; then one level each, or two while one dissolves into the other. */
export class PropCull {
  /** Indirect arguments, solid draws first. */
  readonly args: IndirectStorageBufferAttribute;
  /** Instance per drawn index; how far it has dissolved in the top byte: 1..127 coming in, 128..255 going out. */
  readonly visible: StorageBufferAttribute;
  readonly offsets: Record<PropStream, number[]> = { solid: [], cut: [] };
  private readonly planes: N = uniformArray(Array.from({ length: 6 }, () => new Vector4()));
  private readonly eye: N = uniform(new Vector3());
  /** Pixels per metre at one metre, or everywhere when orthographic. */
  private readonly zoom: N = uniform(1);
  private readonly ortho: N = uniform(0);
  private readonly coarser: N = uniform(1);
  private readonly least: N = uniform(1);
  private readonly behind: N = uniform(0);
  private readonly depths: StorageBufferAttribute;
  private readonly grid: N;
  private readonly kernel: N;
  private readonly frustum = new Frustum();

  constructor(
    private readonly library: PropLibrary,
    private readonly instances: Instances,
  ) {
    const count = STREAMS.reduce((s, k) => s + library.draws[k].length, 0);
    this.args = new IndirectStorageBufferAttribute(new Uint32Array(count * ARGS), 1);
    this.visible = new StorageBufferAttribute(new Uint32Array(instances.capacity * LEVELS), 1);
    this.depths = new StorageBufferAttribute(new Float32Array(GRID[0] * GRID[1]), 1);
    let i = 0;
    for (const k of STREAMS)
      for (const d of library.draws[k]) {
        this.args.array.set([d.count, 0, d.first, 0, 0], i * ARGS);
        this.offsets[k].push(i++ * ARGS * 4);
      }
    this.grid = this.gridNode();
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
    const ortho = (camera as OrthographicCamera).isOrthographicCamera === true;
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGPUCoordinateSystem);
    this.frustum.planes.forEach((p, i) => this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant));
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.zoom.value = (camera.projectionMatrix.elements[5]! * height) / 2;
    this.ortho.value = ortho ? 1 : 0;
    this.coarser.value = coarser;
    this.least.value = least;
    this.behind.value = kind === 'main' && V.continuous.value && screenInputs.occlusion.value !== NO_OCCLUSION ? 1 : 0;
    if (this.behind.value) renderer.compute(this.grid, GRID[0] * GRID[1]);
    this.args.needsUpdate = true;
    renderer.compute(this.kernel, Math.max(64, this.instances.high));
  }

  /** Farthest depth of each cell of last frame's picture. */
  private gridNode(): N {
    const out: N = storage(this.depths, 'float');
    return Fn(() => {
      const size: N = ivec2(screenInputs.occlusion.size(int(0))).toVar();
      const cell: N = ivec2(int(instanceIndex.mod(GRID[0])), int(instanceIndex.div(GRID[0]))).toVar();
      const lo: N = cell.mul(size).div(ivec2(...GRID)).toVar();
      const hi: N = cell.add(1).mul(size).div(ivec2(...GRID)).toVar();
      const far: N = float(0).toVar();
      Loop({ start: lo.y, end: hi.y, type: 'int', condition: '<', name: 'y' }, ({ y }: N) => {
        Loop({ start: lo.x, end: hi.x, type: 'int', condition: '<', name: 'x' }, ({ x }: N) => {
          far.assign(far.max(screenInputs.occlusion.load(ivec2(x, y)).b));
        });
      });
      out.element(instanceIndex).assign(far);
    })()
      .computeKernel([64])
      .setName('Prop depth grid');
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
      const inside: N = float(1).toVar();
      Loop(6, ({ i }: N) => {
        const p: N = this.planes.element(i);
        If(center.dot(p.xyz).add(p.w).lessThan(r.negate()), () => {
          inside.assign(0);
          Break();
        });
      });
      If(inside.equal(0), () => {
        Return();
      });

      const away: N = center.sub(this.eye).length().sub(r.mul(0.5)).max(0.2);
      const scale: N = this.ortho.greaterThan(0.5).select(this.zoom, this.zoom.div(away)).toVar();
      If(scale.mul(r).lessThan(this.least), () => {
        Return();
      });
      If(this.behind.greaterThan(0.5).and(this.hidden(center, r)), () => {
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

  /** Whether a sphere lies behind everything last frame showed around it. */
  private hidden(center: N, r: N): N {
    const depths: N = storage(this.depths, 'float').toReadOnly();
    return Fn(() => {
      const clip: N = V.prevViewProj.mul(vec4(center, 1)).toVar();
      const near: N = clip.w.sub(r).toVar();
      const out: N = float(0).toVar();
      If(near.greaterThan(1), () => {
        const uv: N = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).mul(vec2(...GRID)).toVar();
        const reach: N = vec2(V.proj.element(0).x, V.proj.element(1).y).mul(r.div(near)).mul(0.5).mul(vec2(...GRID)).add(0.5).toVar();
        const lo: N = ivec2(uv.sub(reach).floor()).toVar();
        const hi: N = ivec2(uv.add(reach).floor()).toVar();
        If(lo.greaterThanEqual(ivec2(0)).all().and(hi.lessThan(ivec2(...GRID)).all()).and(hi.sub(lo).lessThan(ivec2(8)).all()), () => {
          const far: N = float(0).toVar();
          Loop({ start: lo.y, end: hi.y, type: 'int', condition: '<=', name: 'y' }, ({ y }: N) => {
            Loop({ start: lo.x, end: hi.x, type: 'int', condition: '<=', name: 'x' }, ({ x }: N) => {
              far.assign(far.max(depths.element(uint(y.mul(GRID[0]).add(x)))));
            });
          });
          out.assign(far.mul(1.02).add(0.3).lessThan(near).select(float(1), float(0)));
        });
      });
      return out.greaterThan(0.5);
    })();
  }
}

/** Rotate a vector by a quaternion. */
export const turn = (q: N, v: N): N => {
  const t: N = q.xyz.cross(v).mul(2);
  return v.add(t.mul(q.w)).add(q.xyz.cross(t));
};

const matrix = new Matrix4();
