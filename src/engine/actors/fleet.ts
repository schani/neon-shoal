import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Frustum,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardNodeMaterial,
  type PerspectiveCamera,
  type Scene,
  Sphere,
  StorageInstancedBufferAttribute,
} from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, instanceIndex, mix, normalGeometry, normalLocal, positionGeometry, positionPrevious, positionWorld, storage, uniformArray, vec3, vertexIndex } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { actorMaterial } from './surface';

/** Palette slots of a vehicle: three painted per instance, the rest fixed. */
export const Hull = { body: 0, accent: 1, glow: 2, dark: 3, pale: 4, red: 5, amber: 6, wood: 7 } as const;
const FIXED = [0x14171b, 0xc9c6bd, 0xff2a22, 0xffb45a, 0x7a5538];

/** vec4 per instance: transform rows, last frame's rows, three paints (spare: seed, power, scale). */
const STRIDE = 9;

/** Many copies of one rigid model, placed by the CPU each frame. */
export class Fleet {
  readonly mesh: Mesh & { count: number };
  private readonly data: Float32Array;
  private readonly attr: StorageInstancedBufferAttribute;
  /** Last frame's rows by caller's key, so motion vectors survive culling and reordering. */
  private readonly before: Float32Array;
  private readonly known: Uint8Array;
  private n = 0;

  constructor(
    scene: Scene,
    gi: RadianceVolume,
    geometry: BufferGeometry,
    private readonly capacity: number,
    name: string,
    reflect = false,
  ) {
    this.data = new Float32Array(capacity * STRIDE * 4);
    this.before = new Float32Array(capacity * 12);
    this.known = new Uint8Array(capacity);
    this.attr = new StorageInstancedBufferAttribute(this.data, 4);
    const buffer: N = (storage(this.attr, 'vec4') as N).toReadOnly();
    const at = (i: number): N => buffer.element((instanceIndex as N).mul(STRIDE).add(i));
    const slot: N = (attribute('rig', 'uvec4') as N).w;
    const fixed: N = uniformArray(FIXED.map((h) => new Color(h)));
    const tint: N = Fn(() => {
      const own: N = slot.equal(0).select(at(6).rgb, slot.equal(1).select(at(7).rgb, at(8).rgb));
      return slot.lessThan(3).select(own, fixed.element(slot.max(3).sub(3)));
    })();
    const surf: N = attribute('surf', 'uvec4');
    const m = actorMaterial(gi, {
      tint: tint.toVarying('actorTint'),
      kind: surf.x.toFloat().toVarying('actorKind'),
      ao: surf.y.toFloat().div(255).toVarying('actorAo'),
      seed: at(6).w.toVarying('actorSeed'),
      power: at(7).w.toVarying('actorPower'),
    }) as MeshStandardNodeMaterial;
    m.positionNode = Fn(() => {
      const p: N = positionGeometry;
      const nn: N = normalGeometry;
      const row = (i: number): N => at(i).xyz.dot(p).add(at(i).w);
      (normalLocal as N).assign(vec3(at(0).xyz.dot(nn), at(1).xyz.dot(nn), at(2).xyz.dot(nn)).add(vec3(0, 1e-6, 0)).normalize());
      (positionPrevious as N).assign(vec3(row(3), row(4), row(5)));
      return vec3(row(0), row(1), row(2));
    })();
    this.mesh = Object.assign(new Mesh(geometry, m), { count: 0 });
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    if (reflect) this.mesh.layers.enable(LAYER_REFLECT);
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** `key` identifies the copy between frames. Colours are linear RGB; `power` 0..1 dims every light on it. */
  add(key: number, m: Matrix4, body: ArrayLike<number>, accent: ArrayLike<number>, glow: ArrayLike<number>, seed = 0, power = 1): void {
    if (this.n >= this.capacity || key >= this.capacity) return;
    const e = m.elements;
    const d = this.data;
    const b = key * 12;
    const o = this.n++ * STRIDE * 4;
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++) {
        const v = e[c * 4 + r]!;
        const i = r * 4 + c;
        d[o + i] = v;
        d[o + 12 + i] = this.known[key] ? this.before[b + i]! : v;
        this.before[b + i] = v;
      }
    this.known[key] = 1;
    for (let i = 0; i < 3; i++) {
      d[o + 24 + i] = body[i]!;
      d[o + 28 + i] = accent[i]!;
      d[o + 32 + i] = glow[i]!;
    }
    d[o + 27] = seed;
    d[o + 31] = power;
    d[o + 35] = 1;
  }

  /** The copy is gone or has jumped: do not smear it across the screen. */
  forget(key: number): void {
    this.known[key] = 0;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(0, this.n * STRIDE * 4);
    this.attr.needsUpdate = true;
  }
}

/** Cheap visibility test shared by everything that moves. */
export class View {
  private readonly frustum = new Frustum();
  private readonly vp = new Matrix4();
  private readonly ball = new Sphere();

  update(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  }

  sees(x: number, y: number, z: number, radius: number): boolean {
    this.ball.center.set(x, y, z);
    this.ball.radius = radius;
    return this.frustum.intersectsSphere(this.ball);
  }
}

export const TRAIL_POINTS = 12;

/** Glowing ribbons behind fast lights. Fill `points` (xyz + half width) and `colors` per ribbon. */
export class Trails {
  readonly points: Float32Array;
  readonly colors: Float32Array;
  private readonly pAttr: StorageInstancedBufferAttribute;
  private readonly cAttr: StorageInstancedBufferAttribute;
  private readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;

  constructor(scene: Scene, fog: Fog, capacity: number) {
    this.points = new Float32Array(capacity * TRAIL_POINTS * 4);
    this.colors = new Float32Array(capacity * 4);
    this.pAttr = new StorageInstancedBufferAttribute(this.points, 4);
    this.cAttr = new StorageInstancedBufferAttribute(this.colors, 4);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL_POINTS * 2 * 3), 3));
    const index: number[] = [];
    for (let i = 0; i + 1 < TRAIL_POINTS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    const pts: N = (storage(this.pAttr, 'vec4') as N).toReadOnly();
    const col: N = (storage(this.cAttr, 'vec4') as N).toReadOnly();
    const k: N = (vertexIndex as N).div(2);
    const side: N = (vertexIndex as N).mod(2).toFloat().mul(2).sub(1);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    const base: N = (instanceIndex as N).mul(TRAIL_POINTS);
    m.positionNode = Fn(() => {
      const p: N = pts.element(base.add(k)).toVar();
      const a: N = pts.element(base.add(k.max(1).sub(1))).xyz;
      const b: N = pts.element(base.add(k.add(1).min(TRAIL_POINTS - 1))).xyz;
      const along: N = a.sub(b).add(vec3(1e-4, 0, 0)).normalize();
      const eye: N = (cameraPosition as N).sub(p.xyz);
      const across: N = along.cross(eye.normalize()).add(vec3(0, 1e-4, 0)).normalize();
      // Never thinner than a hair on screen.
      const wide: N = p.w.max(eye.length().mul(0.0007));
      return p.xyz.add(across.mul(side).mul(wide));
    })();
    const fade: N = k.toFloat().div(TRAIL_POINTS - 1).oneMinus().toVarying('trailFade');
    const u: N = side.toVarying('trailSide');
    const c: N = col.element(instanceIndex).toVarying('trailColor');
    m.colorNode = fog.transparent(c.rgb.mul(fade.pow(1.7)).mul(u.abs().oneMinus().smoothstep(0, 0.8)).mul(c.a).mul(mix(float(0.12), float(1), G.night)), positionWorld);
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'actors:trails';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    scene.add(this.mesh);
  }

  end(count: number): void {
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    this.pAttr.needsUpdate = true;
    this.cAttr.needsUpdate = true;
  }
}
