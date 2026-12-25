import { BufferAttribute, BufferGeometry, type ExternalTexture, Frustum, InstancedBufferAttribute, Matrix4, Mesh, type NodeMaterial, type PerspectiveCamera, type Scene, Sphere, StorageBufferAttribute } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { Emitter } from '../geometry/meshWriter';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import { handOver } from '../lend';
import type { Light } from '../lights/light';
import { gpuDevice } from '../materials/bake';
import type { SurfaceLibrary } from '../materials/library';
import type { N } from '../nodes';
import { PictureQueue } from '../textures/pictureQueue';
import type { Sight } from '../textures/sight';
import { TextureArray } from '../textures/textureArray';
import { ART, GRIME, type Lamp, loadModel, type Model, type ModelInfo, MODELS, type Shape, STRIDE, TIERS, unfold } from './assets';
import { Exhaust, SHIMMER } from './exhaust';
import { GRIMY } from './grime';
import { beaconAt, paired, place, seenFrom, strobesAt, throwLight } from './lamps';
import { bodyMaterial, glassMaterial, Row, ROWS } from './material';
import { COAT_SCANS } from './shade.wgsl';
import { Sparks } from './sparks';

type RGB = readonly [number, number, number];

/** One machine. The scene moves it and works its switches; the fleet draws it. */
export interface Vehicle {
  readonly model: Model;
  /** Its frame: +z ahead, +y up, the origin on the ground under its middle or on the waterline. */
  readonly matrix: Matrix4;
  /** Linear colours. `glow` is what its engines burn. */
  paint: RGB;
  paint2: RGB;
  glow: RGB;
  readonly seed: number;
  /** 0 fresh from the works → 1 neglected. */
  dirt: number;
  /** 0..1; dissolves in between. */
  presence: number;
  /** 0..1 each: head and tail lamps, brake, blinker, engines, cabin lamp, rotors. */
  lamps: number;
  brake: number;
  signal: number;
  thrust: number;
  cabin: number;
  spin: number;
  /** Wheels: 0 folded into their fairings, 1 down. */
  gear: number;
  /** Police: strobes and searchlight. */
  alarm: number;
}

interface Kind {
  info: ModelInfo;
  radius: number;
  /** Pairs merged, and each by itself for whoever stands in front of them. */
  throws: readonly { lamp: Lamp; count: number }[];
  each: readonly { lamp: Lamp; count: number }[];
  /** Body and windows by level; the fine ones arrive later. */
  meshes: Map<number, { body: Mesh; glass: Mesh | null; who: Uint32Array; slots: InstancedBufferAttribute }>;
}

const MOST = 72;
/** Of one model. */
const COPIES = 40;
const AFLOAT: ReadonlySet<Model> = new Set(['sampan', 'tug', 'waterTaxi', 'ferry', 'barge']);
/** Pixels of screen height a level's largest error may cover. */
const TOLERANCE = 0.6;
/** Metres within which a pair of lamps is two lights. */
const APART = 16;
const NOWHERE = [[1, 1, 1], [0, 0, 0]] as const;
const ERRORS = [0.0012, 0.004, 0.018, 0.07] as const;

/** Every vehicle of the city: a few models, each at four levels of detail, drawn by two materials. */
export class Fleet {
  private readonly vehicles: (Vehicle | null)[] = Array.from({ length: MOST }, () => null);
  private readonly fresh = new Uint8Array(MOST).fill(1);
  private readonly data = new Float32Array(MOST * ROWS * 4);
  private readonly table = new StorageBufferAttribute(this.data, 4);
  private readonly kinds = new Map<Model, Kind>();
  private readonly body: NodeMaterial;
  private readonly glass: NodeMaterial;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly ball = new Sphere();
  private readonly sparks: Sparks;
  private readonly exhaust: Exhaust;
  private readonly specks: readonly Mesh[];
  private readonly later: N = uniform(0);

  constructor(
    private readonly scene: Scene,
    private readonly gi: RadianceVolume,
    fog: Fog,
    private readonly surfaces: SurfaceLibrary,
    film: ExternalTexture,
  ) {
    const art = new TextureArray(gi.renderer, { label: 'vehicle art', kind: 'color', size: 2048, layers: 2, flipY: true, bare: true });
    const inputs = { gi, fog, surfaces, art, film, table: this.table, later: this.later };
    this.body = bodyMaterial(inputs);
    this.glass = glassMaterial(inputs);
    this.sparks = new Sparks(fog, this.later);
    this.exhaust = new Exhaust(fog, this.later);
    scene.add(this.sparks.mesh, this.exhaust.mesh);
    this.specks = this.makeSpecks();
    void this.load(art);
    PictureQueue.of(gpuDevice(gi.renderer)).each((sight) => this.measure(sight));
  }

  /** Tell the scans on vehicles how large they are on the screen. */
  private measure(sight: Sight): void {
    let near = 0;
    for (const v of this.vehicles) {
      const kind = v && v.presence > 0 && this.kinds.get(v.model);
      if (!kind) continue;
      const e = v.matrix.elements;
      near = Math.max(near, sight.scale(e[12]!, e[13]!, e[14]!, kind.radius));
    }
    for (const [set, size] of COAT_SCANS) this.surfaces.see(set, near, size);
  }

  /** Put a machine into the city. Returns null when the streets are full. */
  add(model: Model, look: Partial<Omit<Vehicle, 'model' | 'matrix'>> = {}): Vehicle | null {
    const slot = this.vehicles.indexOf(null);
    if (slot < 0) return null;
    const v: Vehicle = {
      model, matrix: new Matrix4(), paint: [0.2, 0.2, 0.2], paint2: [0.05, 0.05, 0.05], glow: [1, 0.6, 0.3], seed: 0.5, dirt: 0.6, presence: 0, lamps: 1, brake: 0, signal: 0, thrust: 0, cabin: 0, spin: 0, gear: 0, alarm: 0,
      ...look,
    };
    this.vehicles[slot] = v;
    this.fresh[slot] = 1;
    return v;
  }

  remove(v: Vehicle): void {
    const slot = this.vehicles.indexOf(v);
    if (slot >= 0) this.vehicles[slot] = null;
  }

  /** The model has arrived and can be seen. */
  has(model: Model): boolean {
    return this.kinds.has(model);
  }

  /** It was put somewhere else: do not smear it across the picture. */
  jump(v: Vehicle): void {
    const slot = this.vehicles.indexOf(v);
    if (slot >= 0) this.fresh[slot] = 1;
  }

  /** What their lamps throw on the city this frame. */
  shine(eye: { x: number; y: number; z: number }, lights: Light[], emitters: Emitter[]): void {
    // Lamps come on with the dusk.
    const night = Math.min(1, G.night.value * 1.5);
    if (night < 0.05) return;
    for (const v of this.vehicles) {
      const kind = v && this.kinds.get(v.model);
      if (!v || !kind) continue;
      const e = v.matrix.elements;
      const away = Math.hypot(e[12]! - eye.x, e[13]! - eye.y, e[14]! - eye.z);
      throwLight(v, away < APART ? kind.each : kind.throws, away, G.time.value, night, lights, emitters);
    }
  }

  /** For a still: everything `frames` further along its way, until the next update. */
  drift(frames: number): void {
    this.later.value = frames;
  }

  /** Hand this frame's places to the GPU. `height` is that of the picture in pixels. */
  update(camera: PerspectiveCamera, height: number): void {
    const { data, frustum } = this;
    this.later.value = 0;
    for (const m of this.specks) m.visible = false;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const eye = camera.position;
    // Metres of error per metre of distance that stay under the tolerance.
    const fine = (TOLERANCE * 2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    const counts = new Map<Mesh, number>();
    const time = G.time.value;
    const seen = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 };
    this.sparks.begin(fine / TOLERANCE);
    this.exhaust.begin();
    this.vehicles.forEach((v, slot) => {
      if (!v) return;
      const e = v.matrix.elements;
      const o = slot * ROWS * 4;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 4; c++) {
          const i = o + r * 4 + c;
          const now = e[c * 4 + r]!;
          data[i + Row.before * 4] = this.fresh[slot] ? now : data[i]!;
          data[i] = now;
        }
      this.fresh[slot] = 0;
      data.set([...v.paint, v.presence, ...v.paint2, 1, ...v.glow, v.gear, v.seed, v.dirt, v.brake, v.signal, beaconAt(time, v.seed) * v.lamps, ...strobesAt(time, v.seed).map((s) => s * v.alarm), v.spin, v.lamps, v.thrust, v.cabin, AFLOAT.has(v.model) ? 1 : 0], o + Row.paint * 4);
      const kind = this.kinds.get(v.model);
      const [low, high] = kind?.info.room ?? NOWHERE;
      data.set([...low, 0, ...high, 0, ...(kind?.info.size ?? NOWHERE[0]), GRIMY.indexOf(v.model)], o + Row.low * 4);
      if (!kind || v.presence <= 0.002) return;
      this.ball.center.set(e[12]!, e[13]!, e[14]!);
      const away = Math.max(0.5, this.ball.center.distanceTo(eye) - kind.radius * 0.6);
      // Out of the picture it still throws shadows and stands in the water's mirror.
      this.ball.radius = kind.radius * (away < 60 ? 3 : 1.5);
      if (!frustum.intersectsSphere(this.ball)) return;
      const way = [3, 7, 11].map((i) => data[o + i]! - data[o + Row.before * 4 + i]!) as [number, number, number];
      if (away > 12) for (const l of kind.info.lamps) if (seenFrom(v, l, [eye.x, eye.y, eye.z], time, seen)) this.sparks.add(seen, l.r, way);
      if (away < SHIMMER) for (const l of kind.info.lamps) if (l.kind === 'lift' || l.kind === 'jet') this.exhaust.add(place(v.matrix, l.at, 1), place(v.matrix, l.dir, 0), l.r, v.thrust * v.presence, v.glow, way);
      const grade = kind.radius > 2.75 ? (kind.radius / 2.75) ** 0.6 : kind.radius / 2.75;
      let level = 0;
      while (level < 3 && ERRORS[level + 1]! * grade < away * fine) level++;
      const at = (kind.meshes.get(level) ?? kind.meshes.get(level < 2 ? 2 : 1))!;
      const n = counts.get(at.body) ?? 0;
      if (n >= COPIES) return;
      at.who[n] = slot;
      counts.set(at.body, n + 1);
      this.gi.lamps.shadows.stir(at.body, e[12]!, e[13]!, e[14]!, kind.radius);
    });
    this.table.needsUpdate = true;
    this.sparks.end();
    this.exhaust.end();
    for (const { meshes } of this.kinds.values())
      for (const { body, glass, slots } of meshes.values()) {
        const n = counts.get(body) ?? 0;
        for (const mesh of [body, glass]) if (mesh) Object.assign(mesh, { count: n, visible: n > 0 });
        if (n) slots.needsUpdate = true;
      }
  }

  private async load(art: TextureArray): Promise<void> {
    [ART, GRIME].forEach((page, i) => void art.load(i, page).catch((e: unknown) => console.warn(e)));
    for (const tier of TIERS)
      for (const model of MODELS) await loadModel(model, tier).then((shape) => this.take(model, shape)).catch((e: unknown) => console.warn(`vehicle ${model}.${tier} is missing:`, e));
  }

  private mesh(attributes: Record<string, BufferAttribute>, index: BufferAttribute, [first, count]: readonly [number, number], material: NodeMaterial, name: string): Mesh {
    const g = new BufferGeometry();
    for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
    g.setIndex(index);
    g.setDrawRange(first, count);
    g.boundingSphere = new Sphere();
    const out = Object.assign(new Mesh(g, material), { count: 0 });
    out.name = name;
    out.frustumCulled = false;
    out.visible = false;
    out.layers.enable(LAYER_REFLECT);
    this.scene.add(out);
    return out;
  }

  /** A speck in each material, there while shaders are compiled, so that the first car to appear stalls nothing. */
  private makeSpecks(): Mesh[] {
    const attributes = {
      position: new BufferAttribute(new Float32Array(9), 3), normal: new BufferAttribute(new Int16Array(12), 4, true), facts: new BufferAttribute(new Uint32Array(3), 1), uv: new BufferAttribute(new Uint16Array(6), 2, true),
      who: new InstancedBufferAttribute(new Uint32Array(1), 1),
    };
    return [this.body, this.glass].map((m, i) => Object.assign(this.mesh(attributes, new BufferAttribute(new Uint32Array([0, 1, 2]), 1), [0, 3], m, 'vehicle speck'), { count: 1, visible: true, castShadow: !i }));
  }

  private take(model: Model, { info, vertices, index }: Shape): void {
    const n = info.vertices;
    const [short, bytes, uvs] = [new Int16Array(vertices), new Uint8Array(vertices), new Uint16Array(vertices)];
    const share = (v: number, from: number, to: number) => Math.round((v / from) * to);
    const place = new Float32Array(n * 3);
    const normal = new Int16Array(n * 4);
    const facts = new Uint32Array(n);
    const uv = new Uint16Array(n * 2);
    for (let i = 0; i < n; i++) {
      const [s, b] = [i * (STRIDE / 2), i * STRIDE];
      for (let c = 0; c < 3; c++) place[i * 3 + c] = short[s + c]! * info.step;
      normal.set(unfold(short[s + 4]!, short[s + 5]!), i * 4);
      facts[i] = (bytes[b + 6]! | (share(bytes[b + 12]!, 31, 127) << 5) | (share(bytes[b + 13]!, 31, 127) << 12) | (share(bytes[b + 14]!, 31, 63) << 19) | (bytes[b + 7]! << 25)) >>> 0;
      uv[i * 2] = uvs[s + 8]!;
      uv[i * 2 + 1] = uvs[s + 9]!;
    }
    const shared = { position: new BufferAttribute(place, 3), normal: new BufferAttribute(normal, 4, true), facts: new BufferAttribute(facts, 1), uv: new BufferAttribute(uv, 2, true) };
    const triangles = new BufferAttribute(index, 1);
    for (const a of [...Object.values(shared), triangles]) handOver(this.gi.renderer, a, 'Vehicle geometry');
    const kind = this.kinds.get(model) ?? { info, radius: Math.hypot(...info.size) / 2, throws: paired(info.lamps), each: info.lamps.map((lamp) => ({ lamp, count: 1 })), meshes: new Map() };
    info.levels.forEach(({ solid, glass }, i) => {
      const level = info.first + i;
      const who = new Uint32Array(COPIES);
      const slots = new InstancedBufferAttribute(who, 1);
      const attributes = { ...shared, who: slots };
      const body = this.mesh(attributes, triangles, solid, this.body, `vehicle:${model}:${level}`);
      body.castShadow = true;
      body.userData.dynamic = true;
      kind.meshes.set(level, { body, glass: glass[1] ? this.mesh(attributes, triangles, glass, this.glass, `vehicle glass:${model}:${level}`) : null, who, slots });
    });
    this.kinds.set(model, kind);
  }
}
