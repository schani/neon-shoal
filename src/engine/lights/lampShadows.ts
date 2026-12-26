import { DepthTexture, Frustum, LessEqualCompare, LinearFilter, Matrix4, type Object3D, PerspectiveCamera, RenderTarget, type Scene, Sphere, type StorageBufferAttribute, UnsignedShortType, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import { G } from '../globals';
import { castsStill, DepthPass } from '../pipeline/depthPass';
import { MAX_MOVING, MAX_SHADOWS, SHADOW_BASE, SHADOW_SIZE, SHADOW_STRIDE } from './lamps.wgsl';
import { type Light, peakIntensity } from './light';

/** Lamps further from the camera than this do without. */
const REACH = 75;
/** Seconds to fade a map in or out. */
const FADE = 0.45;
/** Maps of the still city drawn per frame: usually, and when most are missing. */
const PACE = 2;
const HASTE = 6;
/** Metres from the camera within which lamps throw shadows of what moves. */
const LIVELY = 45;
/** Maps per frame that movers are drawn into. The lamps that matter most have their turn more often. */
const TURNS = 2;
/** Metres a mover's shadow may reach into the picture from outside. */
const STRETCH = 3;
/** Frames between two elections. */
const TERM = 5;

interface Mover {
  mesh: Object3D;
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface Slot {
  /** Lamp id, or -1. */
  id: number;
  fade: number;
  wanted: boolean;
  /** The still city must be drawn again. */
  dirty: boolean;
  drawn: boolean;
  /** Movers are in the map. */
  peopled: boolean;
  score: number;
  /** Score, added up over the frames since movers were last drawn. */
  due: number;
  camera: PerspectiveCamera;
}

function depthArray(name: string): RenderTarget {
  const map = new DepthTexture(SHADOW_SIZE, SHADOW_SIZE, UnsignedShortType, undefined, undefined, undefined, undefined, undefined, undefined, undefined, MAX_SHADOWS);
  map.name = name;
  map.compareFunction = LessEqualCompare;
  map.minFilter = map.magFilter = LinearFilter;
  const target = new RenderTarget(SHADOW_SIZE, SHADOW_SIZE, { count: 0, depth: MAX_SHADOWS, depthTexture: map } as never);
  (target as unknown as { useArrayDepthTexture: boolean }).useArrayDepthTexture = true;
  return target;
}

/** Shadow maps for the lamps that matter most to this view. The still city is cached; what moves is drawn over a copy of it. */
export class LampShadows {
  /** What materials sample. */
  private readonly target = depthArray('Lamp shadows');
  private readonly still = depthArray('Lamp shadows, still');
  private slots: Slot[] = [];
  private pass: DepthPass | null = null;
  private frame = 0;
  private readonly frustum = new Frustum();
  private readonly ball = new Sphere();
  private readonly matrix = new Matrix4();
  /** What moves this frame. */
  private movers: Mover[] = [];
  /** Maps in use. */
  private count = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    /** Holds the shadow cameras behind the lamps. */
    private readonly buffer: StorageBufferAttribute,
    /** Shadow slot + fade of a lamp has changed. */
    private readonly publish: (id: number, value: number) => void,
  ) {}

  get map(): DepthTexture {
    return this.target.depthTexture as DepthTexture;
  }

  /** Room for `most` maps, `count` of them in use. */
  fit(most: number, count: number): void {
    this.count = count;
    if (most === this.slots.length) return;
    for (const s of this.slots) if (s.id >= 0) this.publish(s.id, -1);
    this.slots = Array.from({ length: most }, () => {
      const camera = new PerspectiveCamera(90, 1, 0.2, 20);
      camera.coordinateSystem = WebGPUCoordinateSystem;
      camera.layers.enableAll();
      return { id: -1, fade: 0, wanted: false, dirty: false, drawn: false, peopled: false, score: 0, due: 0, camera };
    });
    for (const t of [this.target, this.still]) {
      t.setSize(SHADOW_SIZE, SHADOW_SIZE, most);
      this.renderer.initRenderTarget(t);
    }
  }

  bind(scene: Scene): void {
    this.pass = new DepthPass(this.renderer, scene);
  }

  /** Have the shaders ready. */
  rehearse(): void {
    this.pass?.rehearse(this.target, this.slots[0]!.camera);
    this.refresh();
  }

  /** Geometry changed inside a sphere: redraw what sees it. */
  invalidate(near: (l: Light) => boolean, lights: readonly (Light | null)[]): void {
    for (const s of this.slots) if (s.id >= 0 && lights[s.id] && near(lights[s.id]!)) s.dirty = true;
  }

  /** Something moves here whose shadow `mesh` casts. Said anew every frame. */
  stir(mesh: Object3D, x: number, y: number, z: number, radius: number): void {
    this.movers.push({ mesh, x, y, z, radius });
  }

  /** Things that cast shadows changed anywhere. */
  refresh(): void {
    for (const s of this.slots) s.dirty = s.id >= 0;
  }

  /** What stands around this lamp was made anew. */
  redraw(id: number): void {
    for (const s of this.slots) if (s.id === id) s.dirty = true;
  }

  /** A lamp is gone, or another one took its id. */
  release(id: number): void {
    for (const s of this.slots)
      if (s.id === id) {
        s.id = -1;
        s.fade = 0;
      }
  }

  update(dt: number, camera: PerspectiveCamera, lights: readonly (Light | null)[]): void {
    const { movers } = this;
    this.movers = [];
    if (!this.pass) return;
    if (this.frame++ % TERM === 0) this.elect(camera, lights);
    const missing = this.slots.filter((s) => s.id >= 0 && !s.drawn).length;
    let quota = missing > 4 ? HASTE : PACE;
    for (const s of [...this.slots].sort((a, b) => b.score - a.score)) {
      if (s.id < 0 || !s.dirty || !s.wanted) continue;
      if (quota-- <= 0) break;
      this.drawStill(this.slots.indexOf(s), lights[s.id]!);
    }
    this.drawMoving(camera, lights, movers);
    const step = dt / FADE;
    this.slots.forEach((s, i) => {
      if (s.id < 0) return;
      const to = s.wanted && s.drawn ? 1 : 0;
      if (s.fade === to && s.wanted) return;
      s.fade = to > s.fade ? Math.min(to, s.fade + step) : Math.max(to, s.fade - step);
      this.publish(s.id, s.fade > 0 ? i + Math.min(0.998, s.fade) : -1);
      if (!s.wanted && s.fade === 0) s.id = -1;
    });
  }

  private elect(camera: PerspectiveCamera, lights: readonly (Light | null)[]): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const { x, y, z } = camera.position;
    const held = new Set(this.slots.filter((s) => s.wanted).map((s) => s.id));
    const ranked: { id: number; score: number }[] = [];
    for (let id = MAX_MOVING; id < lights.length; id++) {
      const l = lights[id];
      if (!l || l.shadow <= 0) continue;
      const d = Math.sqrt((l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2);
      if (d * G.lens.value - l.range > REACH) continue;
      this.ball.center.set(l.x, l.y, l.z);
      this.ball.radius = l.range * 0.7;
      const seen = this.frustum.intersectsSphere(this.ball) ? 1 : 0.15;
      ranked.push({ id, score: ((l.shadow * Math.sqrt(peakIntensity(l)) * l.range * seen) / (d + 5) ** 1.5) * (held.has(id) ? 1.35 : 1) });
    }
    ranked.sort((a, b) => b.score - a.score);
    const chosen = new Map(ranked.slice(0, this.count).map((r) => [r.id, r.score]));
    for (const s of this.slots) {
      s.wanted = chosen.has(s.id);
      if (!s.wanted) continue;
      s.score = chosen.get(s.id)!;
      chosen.delete(s.id);
    }
    for (const s of this.slots) {
      if (s.id >= 0) continue;
      const [next] = chosen;
      if (!next) break;
      chosen.delete(next[0]);
      Object.assign(s, { id: next[0], score: next[1], wanted: true, dirty: true, drawn: false, peopled: false, fade: 0 });
    }
  }

  private drawStill(i: number, l: Light): void {
    const s = this.slots[i]!;
    const { camera } = s;
    const spread = l.kind === 'spot' ? Math.min(2.5, l.angle * 2.1) : l.kind === 'point' ? 2.3 : 2.45;
    camera.fov = (spread * 180) / Math.PI;
    camera.near = l.kind === 'point' ? Math.max(0.3, l.w * 0.75 + 0.1) : l.kind === 'spot' ? Math.max(0.2, l.w * 0.6) : 0.12;
    camera.far = l.range + 0.5;
    camera.updateProjectionMatrix();
    camera.position.set(l.x, l.y, l.z);
    const steep = Math.abs(l.dir[1]) > 0.95;
    camera.up.set(0, steep ? 0 : 1, steep ? 1 : 0);
    camera.lookAt(l.x + l.dir[0], l.y + l.dir[1], l.z + l.dir[2]);
    camera.updateMatrixWorld();
    this.pass!.draw(this.still, camera, castsStill, i);
    this.copy(i);
    s.dirty = s.peopled = false;
    s.drawn = true;
    const at = (SHADOW_BASE + i * SHADOW_STRIDE) * 4;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(this.buffer.array as never, at);
    (this.buffer.array as Float32Array).set([camera.near, camera.far, Math.tan(spread / 2), 0], at + 16);
    this.buffer.addUpdateRange(at, SHADOW_STRIDE * 4);
  }

  private drawMoving({ position: eye }: PerspectiveCamera, lights: readonly (Light | null)[], movers: readonly Mover[]): void {
    const seen = movers.filter((m) => {
      this.ball.center.set(m.x, m.y, m.z);
      this.ball.radius = m.radius + STRETCH;
      return this.frustum.intersectsSphere(this.ball);
    });
    const waiting: { s: Slot; i: number; casts: Set<Object3D> }[] = [];
    this.slots.forEach((s, i) => {
      const l = lights[s.id];
      if (!l || !s.drawn || !s.wanted) return;
      const casts = new Set<Object3D>();
      if (Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z) * G.lens.value < LIVELY)
        for (const m of seen) {
          const x = m.x - l.x;
          const y = m.y - l.y;
          const z = m.z - l.z;
          const reach = l.range + m.radius;
          if (x * x + y * y + z * z < reach * reach && x * l.dir[0] + y * l.dir[1] + z * l.dir[2] > -m.radius) casts.add(m.mesh);
        }
      if (casts.size) {
        s.due += s.score;
        waiting.push({ s, i, casts });
      } else if (s.peopled) {
        this.copy(i);
        s.peopled = false;
        this.date(i, 0);
      }
    });
    for (const { s, i, casts } of waiting.sort((a, b) => b.s.due - a.s.due).slice(0, TURNS)) {
      if (s.peopled) this.copy(i);
      this.pass!.draw(this.target, s.camera, (o) => casts.has(o), i, true);
      s.peopled = true;
      s.due = 0;
      this.date(i, G.frame.value);
    }
  }

  /** Tell the shaders the frame that the movers in a map are from. */
  private date(layer: number, frame: number): void {
    const at = (SHADOW_BASE + layer * SHADOW_STRIDE) * 4 + 19;
    (this.buffer.array as Float32Array)[at] = frame;
    this.buffer.addUpdateRange(at, 1);
    this.buffer.needsUpdate = true;
  }

  /** Still city → sampled map. */
  private copy(layer: number): void {
    const backend = this.renderer.backend as unknown as { device: GPUDevice; get(o: object): { texture: GPUTexture } };
    const encoder = backend.device.createCommandEncoder({ label: 'Lamp shadow copy' });
    const from = { texture: backend.get(this.still.depthTexture!).texture, origin: { x: 0, y: 0, z: layer } };
    const to = { texture: backend.get(this.map).texture, origin: { x: 0, y: 0, z: layer } };
    encoder.copyTextureToTexture(from, to, [SHADOW_SIZE, SHADOW_SIZE, 1]);
    backend.device.queue.submit([encoder.finish()]);
  }
}
