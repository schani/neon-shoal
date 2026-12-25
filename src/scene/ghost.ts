import { AdditiveBlending, Color, CylinderGeometry, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, type Material, Matrix4, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { type Engine, type Light, steel } from '../engine';
import { footprint, type Formation, KEEL_Y, levelBase, levelTop, type Town } from '../model';
import { clamp01, easeInOut } from './rig/smooth';

export interface GhostState {
  cell: number;
  level: number;
  mode: 'add' | 'remove' | 'paint';
  /** Neon colour of the active swatch. */
  color: number;
  /** Breathes to be noticed, while nobody is pointing. */
  calling?: boolean;
}

const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const A = new Vector3();
const B = new Vector3();
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

/** Scaffold tubes between points, never thinner than the eye can follow. They show faintly through walls. */
class Struts {
  private readonly front: InstancedMesh;
  private readonly behind: InstancedMesh;
  private readonly glow;
  private readonly matrix = new Matrix4();
  private count = 0;

  constructor(
    private readonly engine: Engine,
    private readonly capacity: number,
  ) {
    const { material, glow } = steel(engine.gi);
    this.glow = glow;
    const make = (m: Material) => {
      const mesh = new InstancedMesh(new CylinderGeometry(0.5, 0.5, 1, 8), m, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.visible = false;
      engine.scene.add(mesh);
      return mesh;
    };
    this.front = make(material);
    this.behind = make(new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending }));
    this.behind.renderOrder = 50;
  }

  begin(): void {
    this.count = 0;
  }

  /** `weight` 1 is a tube of ten centimetres, or about two pixels at 1080p. */
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, weight = 1): void {
    if (this.count >= this.capacity) return;
    A.set(ax, ay, az);
    B.set(bx, by, bz);
    Y.subVectors(B, A);
    const len = Y.length();
    if (len < 1e-3) return;
    Y.divideScalar(len);
    X.crossVectors(Y, Math.abs(Y.y) > 0.9 ? SIDE : UP).normalize();
    Z.crossVectors(X, Y);
    A.add(B).multiplyScalar(0.5);
    const w = Math.max(0.1, pixel(this.engine, A) * 2) * weight;
    this.matrix.makeBasis(X.multiplyScalar(w), Y.multiplyScalar(len + w * 1.5), Z.multiplyScalar(w)).setPosition(A);
    this.front.setMatrixAt(this.count, this.matrix);
    this.behind.setMatrixAt(this.count, this.matrix);
    this.count++;
  }

  loop(p: ArrayLike<number>, y: number, weight = 1): void {
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      this.add(p[k * 2]!, y, p[k * 2 + 1]!, p[j * 2]!, y, p[j * 2 + 1]!, weight);
    }
  }

  end(color: Color, strength: number): void {
    for (const mesh of [this.front, this.behind]) {
      mesh.visible = this.count > 0 && strength > 0.01;
      mesh.count = this.count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.glow.value.copy(color).multiplyScalar(0.5 * strength);
    (this.behind.material as MeshBasicNodeMaterial).color.copy(color).multiplyScalar(0.12 * strength);
  }
}

/** Metres that one pixel of a 1080p frame covers at a point. */
const pixel = ({ camera }: Engine, at: Vector3): number => (at.distanceTo(camera.position) * Math.tan((camera.fov * Math.PI) / 360)) / 540;

/** Bare bulbs on a cable. */
class Bulbs {
  private readonly mesh: InstancedMesh;
  private readonly matrix = new Matrix4();
  private count = 0;

  constructor(
    private readonly engine: Engine,
    private readonly capacity: number,
  ) {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshBasicNodeMaterial(), capacity);
    this.mesh.setColorAt(0, LAMP);
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) a.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    engine.scene.add(this.mesh);
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, color: Color, power: number): void {
    if (this.count >= this.capacity) return;
    A.set(x, y, z);
    const r = Math.max(0.07, pixel(this.engine, A) * 1.7);
    this.mesh.setMatrixAt(this.count, this.matrix.makeScale(r, r, r).setPosition(A));
    this.mesh.setColorAt(this.count++, mixed.copy(color).multiplyScalar(0.05 + power * 9));
  }

  end(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

const mixed = new Color();
/** Hazard lamps say "this goes". */
const HAZARD = new Color(0xff3208);
const LAMP = new Color(0xffb46a);
const TRACE_SECONDS = 2.2;
/** Metres between the bulbs strung around a formation. */
const BULB_STEP = 1.5;
/** Candela of the lamp in the frame. */
const POWER = 420;

/** Scaffold of the room under the cursor, with a lamp in it. It slides between cells and shows at a glance what a click will do. */
export class Ghost {
  private readonly struts: Struts;
  private readonly bulbs: Bulbs;
  private readonly lamp: Light = { kind: 'point', x: 0, y: 0, z: 0, dir: [0, -1, 0], along: [1, 0, 0], r: 0, g: 0, b: 0, range: 16, angle: 1, w: 0.3, h: 0.3, mode: 0, shadow: 0, part: 0 };
  private state: GhostState | null = null;
  private hinted: Formation | null = null;
  private found: { formation: Formation; left: number } | null = null;
  /** Four xz corners, then bottom and top. */
  private readonly now = new Float32Array(10);
  private readonly goal = new Float32Array(10);
  private readonly speed = new Float32Array(10);
  private readonly color = new Color(0xffffff);
  private readonly tint = new Color(0xffffff);
  private show = 0;
  private hintShow = 0;
  private time = 0;
  private denied = 0;

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
  ) {
    this.struts = new Struts(engine, 40);
    this.bulbs = new Bulbs(engine, 600);
  }

  set(g: GhostState | null): void {
    const s = this.state;
    if (g && s && g.cell === s.cell && g.level === s.level && g.mode === s.mode && g.color === s.color && g.calling === s.calling) return;
    this.state = g;
    if (g) this.aim();
  }

  /** Cells of a formation this room would complete. */
  suggest(f: Formation | null): void {
    this.hinted = f;
    this.hintShow = 0;
  }

  /** Trace a formation that has just come into being. */
  trace(formation: Formation): void {
    this.found = { formation, left: TRACE_SECONDS };
  }

  /** Shudder: nothing fits here. */
  deny(): void {
    this.denied = 0.35;
  }

  /** The town changed under the ghost. */
  refresh(): void {
    if (this.state) this.aim();
  }

  private aim(): void {
    const g = this.state!;
    const f = footprint(this.town, g.cell, g.level, g.level === 0 ? 0 : 0.2);
    // Match corners so the box slides instead of twisting.
    let best = 0;
    let least = Infinity;
    for (let s = 0; s < 4; s++) {
      let d = 0;
      for (let i = 0; i < 8; i++) d += (f[(i + s * 2) % 8]! - this.now[i]!) ** 2;
      if (d < least) [least, best] = [d, s];
    }
    for (let i = 0; i < 8; i++) this.goal[i] = f[(i + best * 2) % 8]!;
    this.goal[8] = g.level === 0 ? Math.max(KEEL_Y, 0.08) : levelBase(g.level) + 0.04;
    this.goal[9] = levelTop(g.level) + (g.mode === 'add' ? 0 : 0.12);
    if (this.show < 0.05) {
      this.now.set(this.goal);
      this.now[9] = this.goal[8]! + 0.1;
      this.speed.fill(0);
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.denied = Math.max(0, this.denied - dt);
    this.show += ((this.state ? 1 : 0) - this.show) * (1 - Math.exp(-dt * (this.state ? 22 : 14)));
    for (let i = 0; i < 10; i++) {
      // Critically damped, about 90 ms.
      const w = 24;
      const x = this.now[i]! - this.goal[i]!;
      const e = Math.exp(-w * dt);
      const v = this.speed[i]! + w * x;
      this.now[i] = this.goal[i]! + (x + v * dt) * e;
      this.speed[i] = (this.speed[i]! - w * v * dt) * e;
    }
    this.bulbs.begin();
    this.draw(dt);
    this.string(dt);
    this.bulbs.end();
  }

  private draw(dt: number): void {
    const { struts, bulbs, state, now, time, lamp } = this;
    struts.begin();
    if (this.show < 0.02) {
      struts.end(this.color, 0);
      this.engine.lights.floating.delete(lamp);
      return;
    }
    const mode = state?.mode ?? 'add';
    const shake = this.denied > 0 ? Math.sin(time * 70) * this.denied * 0.9 : 0;
    const p = new Float32Array(8);
    for (let i = 0; i < 8; i++) p[i] = now[i]! + (i % 2 ? 0 : shake);
    const swell = state?.calling ? 0.5 + 0.5 * Math.sin(time * 2.6) : 0;
    const y0 = now[8]!;
    const y1 = now[9]!;
    struts.loop(p, y0);
    struts.loop(p, y1);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      struts.add(p[k * 2]!, y0, p[k * 2 + 1]!, p[k * 2]!, y1, p[k * 2 + 1]!);
      if (mode !== 'paint') struts.add(p[k * 2]!, k % 2 ? y0 : y1, p[k * 2 + 1]!, p[j * 2]!, k % 2 ? y1 : y0, p[j * 2 + 1]!, 0.6);
      if (mode === 'remove') struts.add(p[k * 2]!, k % 2 ? y1 : y0, p[k * 2 + 1]!, p[j * 2]!, k % 2 ? y0 : y1, p[j * 2 + 1]!, 0.6);
    }
    const takes = this.denied > 0 || mode === 'remove';
    if (state) this.tint.set(state.color);
    this.color.lerp(takes ? HAZARD : this.tint, 1 - Math.exp(-dt * 20));
    // The painter's lamp travels up and down; hazard lamps turn; a frame that calls breathes.
    const sweep = easeInOut(0.5 + 0.5 * Math.sin(time * 3.4));
    const power = this.show * (takes ? 0.35 + 0.65 * Math.max(0, Math.sin(time * 9)) : state?.calling ? 0.45 + 0.55 * swell : 1);
    const height = mode === 'paint' ? y0 + (y1 - y0) * sweep : y1 - 0.35;
    if (mode === 'paint') struts.loop(p, height, 1.3);
    const own = takes || mode === 'paint';
    let [x, z] = [0, 0];
    for (let k = 0; k < 4; k++) {
      x += p[k * 2]! / 4;
      z += p[k * 2 + 1]! / 4;
      bulbs.add(p[k * 2]!, mode === 'paint' ? height : y1 + 0.12, p[k * 2 + 1]!, own ? this.color : LAMP, power);
    }
    struts.end(this.color, this.show * (state?.calling ? 0.5 + 0.5 * swell : 0.8));
    [lamp.x, lamp.y, lamp.z] = [x, height, z];
    mixed.copy(LAMP).lerp(this.color, own ? 1 : 0.55).multiplyScalar(POWER * power);
    [lamp.r, lamp.g, lamp.b] = [mixed.r, mixed.g, mixed.b];
    this.engine.lights.floating.add(lamp);
  }

  /** Bulbs around a formation: lit one after another when it is found, dim and breathing while it is only possible. */
  private string(dt: number): void {
    const { found, hinted } = this;
    if (hinted) this.hintShow = clamp01(this.hintShow + dt * 3);
    if (found) {
      const age = TRACE_SECONDS - found.left;
      this.outline(found.formation, (t) => clamp01((age - t * 0.7) * 12) * clamp01(found.left * 2.5));
      found.left -= dt;
      if (found.left <= 0) this.found = null;
    } else if (hinted) this.outline(hinted, (t) => this.hintShow * (0.16 + 0.12 * Math.sin(this.time * 4 - t * 12)));
  }

  /** `power` of a bulb by its place on the way around, 0..1. */
  private outline(f: Formation, power: (t: number) => number): void {
    const y = (f.level < 0 ? 0 : levelTop(f.level)) + 0.35;
    const { grid } = this.town;
    const inside = new Set(f.cells);
    for (const c of f.cells.slice(0, 60)) {
      for (let k = 0; k < 4; k++) {
        if (inside.has(this.town.neighbor(c, k))) continue;
        const a = grid.quads[c * 4 + k]! * 2;
        const b = grid.quads[c * 4 + ((k + 1) % 4)]! * 2;
        const [ax, az, bx, bz] = [grid.verts[a]!, grid.verts[a + 1]!, grid.verts[b]!, grid.verts[b + 1]!];
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / BULB_STEP));
        for (let i = 0; i < n; i++) {
          const [x, z] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
          this.bulbs.add(x, y - Math.sin((i / n) * Math.PI) * 0.15, z, LAMP, power(Math.atan2(z - f.z, x - f.x) / (Math.PI * 2) + 0.5));
        }
      }
    }
  }
}

interface Ping {
  x: number;
  z: number;
  corners: Float32Array;
  y0: number;
  y1: number;
  color: Color;
  age: number;
}

const PING_SECONDS = 1.4;

/** Two rings around a room somebody asked about. */
export class Pings {
  private readonly slots: { struts: Struts; ping: Ping | null }[];

  constructor(
    engine: Engine,
    private readonly town: Town,
  ) {
    this.slots = Array.from({ length: 5 }, () => ({ struts: new Struts(engine, 24), ping: null }));
  }

  add(cell: number, level: number, color: number): void {
    const { centers } = this.town.grid;
    const slot = this.slots.reduce((a, b) => ((a.ping ? a.ping.age : 99) >= (b.ping ? b.ping.age : 99) ? a : b));
    slot.ping = {
      x: centers[cell * 2]!,
      z: centers[cell * 2 + 1]!,
      corners: footprint(this.town, cell, Math.max(0, level)),
      y0: level <= 0 ? 0.1 : levelBase(level),
      y1: level < 0 ? 0.4 : levelTop(level),
      color: new Color(color),
      age: 0,
    };
  }

  update(dt: number): void {
    for (const s of this.slots) {
      const p = s.ping;
      if (!p) continue;
      p.age += dt;
      s.struts.begin();
      if (p.age >= PING_SECONDS) s.ping = null;
      else {
        const grown = new Float32Array(8);
        for (let ring = 0; ring < 2; ring++) {
          const t = clamp01((p.age - ring * 0.35) / 1);
          if (t <= 0 || t >= 1) continue;
          const k = 1 + easeInOut(t) * 1.1;
          for (let i = 0; i < 8; i++) {
            const c = i % 2 ? p.z : p.x;
            grown[i] = c + (p.corners[i]! - c) * k;
          }
          s.struts.loop(grown, p.y0 + (p.y1 - p.y0) * (0.5 + 0.5 * t), 1.3 * (1 - t));
        }
      }
      s.struts.end(p.color, s.ping ? 1 : 0);
    }
  }
}
