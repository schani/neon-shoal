import { type BufferGeometry, InstancedBufferAttribute, Mesh, type Material, type Scene, StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { attribute, Fn, instanceIndex, Loop, normalGeometry, normalLocal, positionGeometry, positionPrevious, storage, vec3, wgsl, wgslFn } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { POSE_LIB } from './poses';

const PALETTE = 8;

/**
 * Skeletons posed on the GPU. The CPU writes a handful of motion channels per actor; one compute pass turns them
 * into bone matrices (this frame's and the last one's, for motion vectors) that any number of meshes can wear.
 */
export class RigPool {
  /** vec4 channels per actor, as the pose function documents them. */
  readonly motion: Float32Array;
  /** Linear RGB + spare per palette slot, PALETTE slots per actor. */
  readonly palette: Float32Array;
  private readonly motionAttr: StorageInstancedBufferAttribute;
  private readonly paletteAttr: StorageInstancedBufferAttribute;
  private readonly bones: StorageInstancedBufferAttribute;
  private readonly pass: N;
  /** Read-only views for vertex shaders; one node each, so a material binds each buffer once. */
  private readonly motionView: N;
  private readonly bonesView: N;
  private readonly paletteView: N;
  private readonly rows: number;

  constructor(
    private readonly renderer: WebGPURenderer,
    readonly capacity: number,
    readonly channels: number,
    boneCount: number,
    poseCode: string,
  ) {
    this.motion = new Float32Array(capacity * channels * 4);
    this.palette = new Float32Array(capacity * PALETTE * 4);
    this.motionAttr = new StorageInstancedBufferAttribute(this.motion, 4);
    this.paletteAttr = new StorageInstancedBufferAttribute(this.palette, 4);
    this.rows = boneCount * 3;
    this.bones = new StorageInstancedBufferAttribute(new Float32Array(capacity * this.rows * 2 * 4), 4);

    this.motionView = (storage(this.motionAttr, 'vec4') as N).toReadOnly();
    this.bonesView = (storage(this.bones, 'vec4') as N).toReadOnly();
    this.paletteView = (storage(this.paletteAttr, 'vec4') as N).toReadOnly();
    const motion: N = storage(this.motionAttr, 'vec4').toReadOnly();
    const bones: N = storage(this.bones, 'vec4');
    const lib = wgsl(POSE_LIB);
    const pose: N = wgslFn(poseCode, [lib]);
    const row: N = wgslFn('fn nsRow(i: i32) -> vec4f { return nsBone[i]; }', [lib]);
    const args = Array.from({ length: channels }, (_, c) => c);
    this.pass = Fn(() => {
      const at: N = instanceIndex.mul(this.rows * 2).toVar();
      const first: N = instanceIndex.mul(channels).toVar();
      pose(...args.map((c) => motion.element(first.add(c))), G.time).toStack();
      Loop({ start: 0, end: this.rows, type: 'int' } as N, ({ i }: N) => {
        const k: N = at.add(i.toUint());
        bones.element(k.add(this.rows)).assign(bones.element(k));
        bones.element(k).assign(row(i));
      });
    })().compute(capacity);
  }

  /** Writes one actor's channel. */
  set(actor: number, channel: number, x: number, y: number, z: number, w: number): void {
    const i = (actor * this.channels + channel) * 4;
    const m = this.motion;
    m[i] = x;
    m[i + 1] = y;
    m[i + 2] = z;
    m[i + 3] = w;
  }

  paint(actor: number, slot: number, rgb: readonly [number, number, number], spare = 0): void {
    this.palette.set([rgb[0], rgb[1], rgb[2], spare], (actor * PALETTE + slot) * 4);
    this.paletteAttr.needsUpdate = true;
  }

  /** Upload motion of the first `count` actors and pose them. */
  update(count: number): void {
    if (!count) return;
    this.motionAttr.clearUpdateRanges();
    this.motionAttr.addUpdateRange(0, count * this.channels * 4);
    this.motionAttr.needsUpdate = true;
    this.pass.count = count;
    this.renderer.compute(this.pass);
  }

  /** Actor index of the instance being drawn. */
  static readonly who = (): N => attribute('who', 'uint');

  /** Motion channel of the actor being drawn. */
  channel(c: number): N {
    return this.motionView.element(RigPool.who().mul(this.channels).add(c));
  }

  /**
   * Vertex position in the world, for geometry carrying `rig` and an instanced `who`; stored positions are multiplied
   * by `scale`. Also sets the normal and last frame's position.
   */
  skin(scale: number): N {
    const bones = this.bonesView;
    return Fn(() => {
      const rig: N = attribute('rig', 'uvec4');
      const base: N = RigPool.who().mul(this.rows * 2).toVar();
      const w: N = rig.z.toFloat().div(255).toVar();
      const a: N = base.add(rig.x.mul(3)).toVar();
      const b: N = base.add(rig.y.mul(3)).toVar();
      const blend = (r: number): N => bones.element(a.add(r)).mul(w.oneMinus()).add(bones.element(b.add(r)).mul(w));
      const p: N = (positionGeometry as N).mul(scale).toVar();
      const n: N = normalGeometry;
      const r0: N = blend(0).toVar();
      const r1: N = blend(1).toVar();
      const r2: N = blend(2).toVar();
      const apply = (x: N, y: N, z: N): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
      (normalLocal as N).assign(vec3(r0.xyz.dot(n), r1.xyz.dot(n), r2.xyz.dot(n)).add(vec3(0, 1e-6, 0)).normalize());
      (positionPrevious as N).assign(apply(blend(this.rows), blend(this.rows + 1), blend(this.rows + 2)));
      return apply(r0, r1, r2);
    })();
  }

  /** Palette colour (rgb, spare) of an actor. */
  colour(who: N, slot: number): N {
    return this.paletteView.element(who.mul(PALETTE).add(slot));
  }
}

/** One model worn by a changing set of actors, at several levels of detail. */
export class Costume {
  private readonly levels: { mesh: Mesh & { count: number }; who: InstancedBufferAttribute; count: number }[];

  constructor(scene: Scene, shapes: readonly BufferGeometry[], material: Material, capacity: number, name: string, shade = true) {
    this.levels = shapes.map((shape) => {
      const who = new InstancedBufferAttribute(new Uint32Array(capacity), 1);
      shape.setAttribute('who', who);
      const mesh = Object.assign(new Mesh(shape, material), { count: 0, name, frustumCulled: false, visible: false });
      mesh.castShadow = shade;
      mesh.receiveShadow = true;
      mesh.userData.dynamic = true;
      scene.add(mesh);
      return { mesh, who, count: 0 };
    });
  }

  begin(): void {
    for (const l of this.levels) l.count = 0;
  }

  /** `tall`: height as a share of the picture's. Returns what draws them. */
  add(actor: number, tall: number): Mesh {
    const { levels } = this;
    const l = levels[Math.min(levels.length - 1, tall > 0.05 ? 0 : tall > 0.02 ? 1 : 2)]!;
    const ids = l.who.array as Uint32Array;
    if (l.count < ids.length) ids[l.count++] = actor;
    return l.mesh;
  }

  end(): void {
    for (const l of this.levels) {
      l.mesh.count = l.count;
      l.mesh.visible = l.count > 0;
      if (!l.count) continue;
      l.who.clearUpdateRanges();
      l.who.addUpdateRange(0, l.count);
      l.who.needsUpdate = true;
    }
  }
}
