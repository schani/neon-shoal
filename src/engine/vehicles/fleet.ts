import { type Color, type ExternalTexture, Frustum, Matrix4, type NodeMaterial, type PerspectiveCamera, type Scene, Sphere, StorageBufferAttribute } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { Emitter } from '../geometry/meshWriter';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { LAYER_CASTER, LAYER_REFLECT } from '../layers';
import type { Light } from '../lights/light';
import { gpuDevice } from '../materials/bake';
import type { SurfaceLibrary } from '../materials/library';
import type { N } from '../nodes';
import { PictureQueue } from '../textures/pictureQueue';
import type { Sight } from '../textures/sight';
import { TextureArray } from '../textures/textureArray';
import { traffic } from '../weather/draught';
import { ART, type Block, GRIME, type Lamp, LATE, type Model, modelFile, type ModelInfo, MODELS, type Parts, type Run } from './assets';
import { Exhaust, SHIMMER } from './exhaust';
import { dirtOf } from './grime';
import { Hangar, type Line } from './hangar';
import { beaconAt, paired, place, seenFrom, strobesAt, throwLight } from './lamps';
import { bodyMaterial, glassMaterial, Row, ROWS } from './material';
import { COAT_SCANS } from './shade.wgsl';
import { Sparks } from './sparks';
import type { ModelAnswer } from './unpack.worker';
import { Wash } from './wash';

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
  /** Finest first; the fine ones arrive later. */
  levels: Level[];
}

/** Where a level's triangles are, and who is drawn with them: those in the picture, whole or dissolving, those in the sea's mirror, and those who throw a shadow. */
interface Level {
  off: number;
  runs: Block['runs'];
  whole: number[];
  fading: number[];
  mirrored: number[];
  shading: number[];
}

const MOST = 72;
/** Lists somebody can be in at once. */
const LISTS = 3;
/** Runs that a level has at most. */
const RUNS = 6;
const AFLOAT: ReadonlySet<Model> = new Set(['sampan', 'tourSampan', 'freightSampan', 'kitchenSampan', 'tug', 'waterTaxi', 'ferry', 'barge']);
/** Where a funnel ends, and how much smoke it makes. */
const FUNNELS: Partial<Record<Model, readonly [number, number, number, number]>> = { ferry: [0, 9.35, 0.6, 1.1], tug: [0.16, 5.7, -1.8, 0.7] };
/** Metres from which one sees the air move behind somebody who passes. */
const DRAUGHT = 26;
/** Pixels of screen height a level's largest error may cover. */
const TOLERANCE = 0.6;
/** How much further off is good enough for shadows and for the sea's mirror. */
const ECHO = 4;
/** Metres within which a pair of lamps is two lights. */
const APART = 16;
/** Metres within which lamps have them throw shadows. */
const SHADED = 80;
const NOWHERE = [[1, 1, 1], [0, 0, 0]] as const;

/** Every vehicle of the city: a few models, each at four or five levels of detail, drawn by three materials. */
export class Fleet {
  private readonly vehicles: (Vehicle | null)[] = Array.from({ length: MOST }, () => null);
  private readonly fresh = new Uint8Array(MOST).fill(1);
  private readonly data = new Float32Array(MOST * ROWS * 4);
  private readonly table = new StorageBufferAttribute(this.data, 4);
  private readonly kinds = new Map<Model, Kind>();
  private readonly body: NodeMaterial;
  private readonly firm: NodeMaterial;
  private readonly glass: NodeMaterial;
  private readonly hangar: Hangar;
  private readonly lines: Record<'firm' | 'body' | 'glass' | 'mirrored' | 'panes' | 'shade', Line>;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly ball = new Sphere();
  private readonly sparks: Sparks;
  private readonly exhaust: Exhaust;
  private readonly wash = new Wash();
  private readonly later: N = uniform(0);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    fog: Fog,
    private readonly surfaces: SurfaceLibrary,
    film: ExternalTexture,
  ) {
    const art = new TextureArray(gi.renderer, { label: 'vehicle art', kind: 'color', size: 2048, layers: 2, flipY: true, bare: true });
    const inputs = { gi, fog, surfaces, art, film, table: this.table, later: this.later };
    this.body = bodyMaterial(inputs);
    this.firm = bodyMaterial(inputs, true);
    this.glass = glassMaterial(inputs);
    this.sparks = new Sparks(fog, this.later);
    this.exhaust = new Exhaust(fog, this.later);
    scene.add(this.sparks.mesh, this.exhaust.mesh);
    const hangar = (this.hangar = new Hangar(gi.renderer, scene, 6, MOST * RUNS, MOST * LISTS));
    this.lines = {
      firm: hangar.line('firm', this.firm), body: hangar.line('body', this.body), glass: hangar.line('glass', this.glass),
      mirrored: hangar.line('mirrored', this.body), panes: hangar.line('panes', this.glass), shade: hangar.line('shade', this.body),
    };
    const { glass, mirrored, panes, shade } = this.lines;
    glass.mesh.renderOrder = panes.mesh.renderOrder = 1;
    for (const { mesh } of [mirrored, panes]) mesh.layers.set(LAYER_REFLECT);
    shade.mesh.layers.set(LAYER_CASTER);
    Object.assign(shade.mesh, { castShadow: true, userData: { dynamic: true } });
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
      // The streak of a boat's lamp on the water is seen from much further off than its light on anything else.
      throwLight(v, away < APART ? kind.each : kind.throws, AFLOAT.has(v.model) ? away / 4 : away, G.time.value, night, lights, emitters);
    }
  }

  /** For a still: everything `frames` further along its way, until the next update. */
  drift(frames: number): void {
    this.later.value = frames;
  }

  /** Hand this frame's places to the GPU. `height` is that of the picture in pixels, `loose` how many times the tolerance levels get. */
  update(camera: PerspectiveCamera, height: number, loose: number): void {
    const { data, frustum } = this;
    this.later.value = 0;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const eye = camera.position;
    // Metres of error per metre of distance that stay under the tolerance.
    const angle = Math.tan((camera.fov * Math.PI) / 360);
    const pixel = (2 * angle) / Math.max(1, height);
    const fine = TOLERANCE * loose * pixel;
    const shaded = Math.max(...(G.sunColor.value as Color).toArray()) > 0 ? Infinity : SHADED;
    const time = G.time.value;
    const dt = G.dt.value;
    const seen = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 };
    this.sparks.begin(pixel);
    this.exhaust.begin();
    this.wash.begin();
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
      data.set([...low, (kind?.info.step ?? 0) * 32767, ...high, 0, ...(kind?.info.size ?? NOWHERE[0]), dirtOf(v.model)], o + Row.low * 4);
      if (!kind || v.presence <= 0.002) return;
      this.ball.center.set(e[12]!, e[13]!, e[14]!);
      const away = Math.max(0.5, this.ball.center.distanceTo(eye) - kind.radius * 0.6);
      const funnel = FUNNELS[v.model];
      if (funnel) {
        const [x, y, z] = place(v.matrix, [funnel[0], funnel[1], funnel[2]], 1);
        traffic.funnels.push({ by: v, x, y, z, size: funnel[3], strength: v.presence });
      }
      const lift = kind.throws.find(({ lamp }) => lamp.kind === 'lift');
      if (lift) this.wash.add(place(v.matrix, lift.lamp.at, 1), v.thrust * v.presence, away);
      this.ball.radius = kind.radius * 1.2;
      const visible = frustum.intersectsSphere(this.ball);
      // Out of the picture it still throws shadows and stands in the water's mirror.
      this.ball.radius = kind.radius * (away < 60 ? 3 : 1.5);
      if (!frustum.intersectsSphere(this.ball)) return;
      const way = [3, 7, 11].map((i) => data[o + i]! - data[o + Row.before * 4 + i]!) as [number, number, number];
      if (away < DRAUGHT && dt > 0) traffic.movers.push({ x: e[12]!, y: e[13]!, z: e[14]!, vx: way[0] / dt, vz: way[2] / dt, wide: kind.info.size[0] / 2, tall: kind.info.size[1] });
      if (away > 12) for (const l of kind.info.lamps) if (seenFrom(v, l, [eye.x, eye.y, eye.z], time, seen)) this.sparks.add(seen, l.r, way);
      if (away * angle < SHIMMER) for (const l of kind.info.lamps) if (l.kind === 'lift' || l.kind === 'jet') this.exhaust.add(place(v.matrix, l.at, 1), place(v.matrix, l.dir, 0), l.r, v.thrust * v.presence, v.glow, way);
      const level = (most: number) => kind.levels.findLast((l) => l.off < most) ?? kind.levels[0]!;
      if (visible) level(away * fine)[v.presence < 0.998 ? 'fading' : 'whole'].push(slot);
      const echo = level(away * fine * ECHO);
      echo.mirrored.push(slot);
      if (away > shaded) return;
      echo.shading.push(slot);
      this.gi.lamps.shadows.stir(this.lines.shade.mesh, e[12]!, e[13]!, e[14]!, kind.radius);
    });
    this.table.needsUpdate = true;
    this.sparks.end();
    this.exhaust.end();
    this.wash.end();
    const { hangar, lines } = this;
    hangar.begin();
    const draw = (who: number[], ...parts: readonly (readonly [Line, readonly Run[]])[]): void => {
      if (!who.length) return;
      const from = hangar.list(who);
      for (const [line, runs] of parts) line.add(runs, from, who.length);
      who.length = 0;
    };
    for (const { levels } of this.kinds.values())
      for (const { runs: { firm, holed, glass }, whole, fading, mirrored, shading } of levels) {
        draw(whole, [lines.firm, firm], [lines.body, holed], [lines.glass, glass]);
        draw(fading, [lines.body, firm], [lines.body, holed], [lines.glass, glass]);
        draw(mirrored, [lines.mirrored, firm], [lines.mirrored, holed], [lines.panes, glass]);
        draw(shading, [lines.shade, firm], [lines.shade, holed]);
      }
    for (const line of Object.values(lines)) line.end();
    hangar.end();
  }

  private async load(art: TextureArray): Promise<void> {
    [ART, GRIME].forEach((page, i) => void art.load(i, page).catch((e: unknown) => console.warn(e)));
    const worker = new Worker(new URL('./unpack.worker.ts', import.meta.url), { type: 'module' });
    const unpacked = (url: string): Promise<Parts> =>
      new Promise((done, fail) => {
        worker.onmessage = ({ data }: MessageEvent<ModelAnswer>) => ('error' in data ? fail(new Error(data.error)) : done(data));
        worker.postMessage(new URL(url, location.href).href);
      });
    const [soon, late] = [false, true].map((l) => MODELS.filter((m) => LATE.has(m) === l)) as [Model[], Model[]];
    for (const [tier, models] of [['far', soon], ['far', late], ['near', MODELS]] as const) {
      if (models !== soon) await PictureQueue.of(gpuDevice(this.gi.renderer)).shown;
      for (const model of models) await unpacked(modelFile(model, tier)).then((parts) => this.take(model, parts)).catch((e: unknown) => console.warn(`vehicle ${model}.${tier} is missing:`, e));
    }
    worker.terminate();
  }

  private take(model: Model, { info, levels }: Parts): void {
    const kind = this.kinds.get(model) ?? { info, radius: Math.hypot(...info.size) / 2, throws: paired(info.lamps), each: info.lamps.map((lamp) => ({ lamp, count: 1 })), levels: [] };
    this.hangar.park(levels).forEach((runs, i) => kind.levels.push({ off: info.levels[i]!.off, runs, whole: [], fading: [], mirrored: [], shading: [] }));
    kind.levels.sort((a, b) => a.off - b.off);
    this.kinds.set(model, kind);
  }
}
