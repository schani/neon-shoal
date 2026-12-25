import { AdditiveBlending, BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import type { Engine } from '../engine';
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

/** Glowing beams between points, a constant few pixels thick at any distance. Bright in the open, faint through walls. */
class Struts {
  private readonly front: InstancedMesh;
  private readonly behind: InstancedMesh;
  private readonly matrix = new Matrix4();
  private count = 0;

  constructor(
    private readonly engine: Engine,
    private readonly capacity: number,
  ) {
    const make = (depthTest: boolean) => {
      const m = new MeshBasicNodeMaterial({ transparent: true, depthTest, depthWrite: false, blending: AdditiveBlending });
      const mesh = new InstancedMesh(new BoxGeometry(), m, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.renderOrder = 50;
      mesh.visible = false;
      engine.scene.add(mesh);
      return mesh;
    };
    this.front = make(true);
    this.behind = make(false);
  }

  begin(): void {
    this.count = 0;
  }

  /** `weight` 1 is about three pixels at 1080p. */
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, weight = 1): void {
    if (this.count >= this.capacity) return;
    A.set(ax, ay, az);
    B.set(bx, by, bz);
    X.subVectors(B, A);
    const len = X.length();
    if (len < 1e-3) return;
    X.divideScalar(len);
    Y.crossVectors(X, Math.abs(X.y) > 0.9 ? SIDE : UP).normalize();
    Z.crossVectors(X, Y);
    A.add(B).multiplyScalar(0.5);
    const cam = this.engine.camera;
    const w = Math.max(0.05, A.distanceTo(cam.position) * Math.tan((cam.fov * Math.PI) / 360) * 0.0088) * weight;
    this.matrix.makeBasis(X.multiplyScalar(len + w), Y.multiplyScalar(w), Z.multiplyScalar(w)).setPosition(A);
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
    for (const [mesh, k] of [[this.front, 2.6], [this.behind, 0.5]] as const) {
      mesh.visible = this.count > 0 && strength > 0.01;
      mesh.count = this.count;
      mesh.instanceMatrix.needsUpdate = true;
      (mesh.material as MeshBasicNodeMaterial).color.copy(color).multiplyScalar(k * strength);
    }
  }
}

const RED = new Color(0xff1428);
const WHITE = new Color(0xffffff);
const HINT = new Color(0xffe2a0);
const TRACE_SECONDS = 1.3;

/** Blueprint of the room under the cursor. It slides between cells and shows at a glance what a click will do. */
export class Ghost {
  private readonly struts: Struts;
  private readonly hint: Struts;
  private readonly fill: Mesh<BoxGeometry, MeshBasicNodeMaterial>;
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
    engine: Engine,
    private readonly town: Town,
  ) {
    this.struts = new Struts(engine, 40);
    this.hint = new Struts(engine, 256);
    this.fill = new Mesh(new BoxGeometry(), new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }));
    this.fill.frustumCulled = false;
    this.fill.renderOrder = 49;
    this.fill.visible = false;
    engine.scene.add(this.fill);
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
    this.draw(dt);
    this.drawHint(dt);
  }

  private draw(dt: number): void {
    const { struts, state, now, time } = this;
    struts.begin();
    if (this.show < 0.02) {
      struts.end(this.color, 0);
      this.fill.visible = false;
      return;
    }
    const mode = state?.mode ?? 'add';
    const shake = this.denied > 0 ? Math.sin(time * 70) * this.denied * 0.9 : 0;
    const p = new Float32Array(8);
    for (let i = 0; i < 8; i++) p[i] = now[i]! + (i % 2 ? 0 : shake);
    const swell = state?.calling ? 0.5 + 0.5 * Math.sin(time * 3.2) : 0;
    const y0 = now[8]! + swell * 0.12;
    const y1 = now[9]! + swell * 0.4;
    const thin = mode === 'paint' ? 0.7 : 1;
    struts.loop(p, y0, thin);
    struts.loop(p, y1, thin);
    for (let k = 0; k < 4; k++) struts.add(p[k * 2]!, y0, p[k * 2 + 1]!, p[k * 2]!, y1, p[k * 2 + 1]!, thin);
    if (mode === 'remove') {
      struts.add(p[0]!, y1, p[1]!, p[4]!, y1, p[5]!, 0.8);
      struts.add(p[2]!, y1, p[3]!, p[6]!, y1, p[7]!, 0.8);
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        struts.add(p[k * 2]!, y0, p[k * 2 + 1]!, p[j * 2]!, y1, p[j * 2 + 1]!, 0.45);
        struts.add(p[k * 2]!, y1, p[k * 2 + 1]!, p[j * 2]!, y0, p[j * 2 + 1]!, 0.45);
      }
    } else if (mode === 'paint') {
      for (const o of [0, 0.5]) {
        const t = (time * 0.7 + o) % 1;
        struts.loop(p, y0 + (y1 - y0) * easeInOut(t), 1.5 * Math.sin(Math.PI * t));
      }
    } else {
      // A plus on the footprint: this is where it lands.
      const mid = (a: number, b: number) => (p[a]! + p[b]!) / 2;
      const [ax, az, bx, bz] = [mid(0, 2), mid(1, 3), mid(4, 6), mid(5, 7)];
      const [cx, cz, dx, dz] = [mid(2, 4), mid(3, 5), mid(6, 0), mid(7, 1)];
      const s = 0.3 + Math.sin(time * 4) * 0.03;
      const inner = (a: number, b: number, k: number) => a + (b - a) * k;
      struts.add(inner(ax, bx, s), y0, inner(az, bz, s), inner(ax, bx, 1 - s), y0, inner(az, bz, 1 - s), 0.9);
      struts.add(inner(cx, dx, s), y0, inner(cz, dz, s), inner(cx, dx, 1 - s), y0, inner(cz, dz, 1 - s), 0.9);
    }
    // Red alone means "takes away": a new room is drawn in near-white, only tinted by its neon.
    if (state) this.tint.set(state.color).lerp(WHITE, mode === 'add' ? 0.6 : 0);
    this.color.lerp(this.denied > 0 || mode === 'remove' ? RED : this.tint, 1 - Math.exp(-dt * 20));
    const pulse = state?.calling ? 0.55 + 0.75 * swell : 0.88 + 0.12 * Math.sin(time * 5);
    struts.end(this.color, this.show * pulse);
    this.box(p, y0, y1);
    this.fill.material.color.copy(this.color).multiplyScalar(0.09 * this.show);
    this.fill.visible = true;
  }

  /** Bend the unit box to the footprint. */
  private box(p: Float32Array, y0: number, y1: number): void {
    const pos = this.fill.geometry.attributes.position!;
    const unit = (this.fill.userData.unit ??= Float32Array.from(pos.array)) as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const u = unit[i * 3]! > 0;
      const v = unit[i * 3 + 2]! > 0;
      const k = u ? (v ? 2 : 1) : v ? 3 : 0;
      pos.setXYZ(i, p[k * 2]!, unit[i * 3 + 1]! > 0 ? y1 : y0, p[k * 2 + 1]!);
    }
    pos.needsUpdate = true;
  }

  private drawHint(dt: number): void {
    const { hint, hinted, found } = this;
    if (hinted) this.hintShow = clamp01(this.hintShow + dt * 3);
    hint.begin();
    if (found) {
      this.outline(found.formation);
      const t = found.left / TRACE_SECONDS;
      hint.end(HINT, Math.min(1, t * 2.5) * 1.1);
      found.left -= dt;
      if (found.left <= 0) this.found = null;
      return;
    }
    if (hinted && this.hintShow > 0) this.outline(hinted);
    hint.end(HINT, this.hintShow * (0.45 + 0.25 * Math.sin(this.time * 6)));
  }

  private outline(f: Formation): void {
    const y = (f.level < 0 ? 0 : levelTop(f.level)) + 0.12;
    const { grid } = this.town;
    const inside = new Set(f.cells);
    for (const c of f.cells.slice(0, 60)) {
      for (let k = 0; k < 4; k++) {
        if (inside.has(this.town.neighbor(c, k))) continue;
        const a = grid.quads[c * 4 + k]! * 2;
        const b = grid.quads[c * 4 + ((k + 1) % 4)]! * 2;
        this.hint.add(grid.verts[a]!, y, grid.verts[a + 1]!, grid.verts[b]!, y, grid.verts[b + 1]!, 0.7);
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
