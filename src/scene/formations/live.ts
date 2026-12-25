import { type Engine, G, type HoloKit, type Light, linear, type WhalePose } from '../../engine';
import { hash, type Town } from '../../model';
import type { LiveSpec } from './stage';

/** A moving part of a set-piece. `presence` eases 0 → 1 when found and back to 0 when broken. */
export interface Live {
  update(dt: number, presence: number): void;
  dispose(): void;
}

const ease = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

export function createLive(spec: LiveSpec, engine: Engine, kit: HoloKit, town: Town, koi: KoiPond): Live {
  switch (spec.kind) {
    case 'whale':
      return new WhaleSwim(spec, engine, kit);
    case 'koi':
      return koi.add(new School(spec, town));
    case 'figure':
      return new Performance(spec, engine, kit);
    case 'beam': {
      const beams = [0, 1].map((i) => {
        const b = kit.beam(spec.length * (i ? 0.7 : 1), spec.color);
        b.mesh.position.set(spec.x, spec.y, spec.z);
        b.mesh.rotation.order = 'YXZ';
        engine.scene.add(b.mesh);
        return b;
      });
      let angle = hash(Math.round(spec.x), Math.round(spec.z)) * 6.28;
      return {
        update: (dt, presence) => {
          angle += dt * 0.32;
          beams.forEach((b, i) => {
            b.mesh.rotation.y = angle + i * Math.PI;
            b.mesh.rotation.x = 0.045;
            b.power.value = ease(presence) * (i ? 0.55 : 1);
          });
        },
        dispose: () => {
          for (const b of beams) {
            b.mesh.removeFromParent();
            b.dispose();
          }
        },
      };
    }
  }
}

/** A giant over the roofs, whose light moves with them. */
class Performance implements Live {
  private readonly figure;
  private readonly lamps: Light[];

  constructor(
    private readonly spec: LiveSpec & { kind: 'figure' },
    private readonly engine: Engine,
    kit: HoloKit,
  ) {
    const figure = (this.figure = kit.figure(spec));
    figure.root.position.set(spec.x, spec.y, spec.z);
    figure.root.rotation.y = spec.yaw;
    engine.scene.add(figure.root, figure.air);
    this.lamps = [0.3, 0.45].map((w) => ({ kind: 'point', x: spec.x, y: spec.y, z: spec.z, dir: [0, -1, 0], along: [1, 0, 0], r: 0, g: 0, b: 0, range: spec.height * 1.5, angle: 1, w: spec.height * w, h: 1, mode: 1, shadow: 0, part: 0 }));
    for (const l of this.lamps) engine.lights.floating.add(l);
  }

  update(_dt: number, presence: number): void {
    const { figure, spec } = this;
    figure.update(G.time.value, ease(presence));
    const power = figure.brightness * spec.height ** 2;
    this.lamps.forEach((l, i) => {
      const p = i ? figure.hem : figure.chest;
      const gain = i ? 6 : 9;
      const [r, g, b] = linear(spec.hue);
      Object.assign(l, { x: p.x, y: p.y, z: p.z, r: r * power * gain, g: g * power * gain, b: b * power * gain });
    });
  }

  dispose(): void {
    for (const l of this.lamps) this.engine.lights.floating.delete(l);
    this.figure.root.removeFromParent();
    this.figure.air.removeFromParent();
    this.figure.dispose();
  }
}

/** Slow laps around an island, rising and sinking with every few strokes. */
class WhaleSwim implements Live {
  private readonly whale;
  private readonly lamp: Light;
  private angle: number;
  private clock: number;
  private phase = 0;
  private lastY: number;
  private readonly pose: WhalePose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, lift: 0, phase: 0, beat: 0.4, presence: 0 };

  constructor(
    private readonly spec: LiveSpec & { kind: 'whale' },
    private readonly engine: Engine,
    kit: HoloKit,
  ) {
    this.whale = kit.whale(spec.length, spec.hue);
    engine.scene.add(this.whale.mesh);
    this.angle = hash(Math.round(spec.x * 7), Math.round(spec.z * 7)) * 6.28;
    this.clock = this.angle * 9;
    this.lastY = spec.height;
    const [r, g, b] = linear(spec.hue);
    this.lamp = { kind: 'point', x: 0, y: 0, z: 0, dir: [0, -1, 0], along: [1, 0, 0], r, g, b, range: spec.length * 1.4, angle: 1, w: spec.length * 0.2, h: 1, mode: 1, shadow: 0, part: 0 };
    engine.lights.floating.add(this.lamp);
  }

  update(dt: number, presence: number): void {
    const { spec, pose, lamp } = this;
    this.clock += dt;
    // Three strokes, then a long glide.
    const effort = ease(Math.sin(this.clock * 0.17) * 1.6 + 0.4);
    const speed = spec.length * (0.055 + effort * 0.035);
    this.angle += (speed / spec.orbit) * dt;
    this.phase += dt * (0.45 + effort * 0.75);
    const y = spec.height + Math.sin(this.clock * 0.11) * spec.length * 0.09;
    const pitch = Math.atan2((y - this.lastY) / Math.max(dt, 1e-3), speed);
    this.lastY = y;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    pose.x = spec.x + c * spec.orbit;
    pose.z = spec.z + s * spec.orbit;
    pose.y = y;
    pose.yaw = -this.angle;
    pose.pitch += (pitch - pose.pitch) * (1 - Math.exp(-dt * 1.2));
    pose.roll = 0.16 + Math.sin(this.clock * 0.07) * 0.22;
    pose.turn = -0.75 / spec.orbit;
    pose.phase = this.phase;
    pose.beat += (0.2 + effort * 0.35 - pose.beat) * (1 - Math.exp(-dt));
    pose.presence = presence;
    this.whale.pose(pose);
    [lamp.x, lamp.y, lamp.z] = [pose.x, pose.y - spec.length * 0.06, pose.z];
    const power = ease(presence) * spec.length ** 2 * 5;
    const [r, g, b] = linear(spec.hue);
    [lamp.r, lamp.g, lamp.b] = [r * power, g * power, b * power];
  }

  dispose(): void {
    this.engine.lights.floating.delete(this.lamp);
    this.whale.mesh.removeFromParent();
    this.whale.dispose();
  }
}

interface Fish {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  turn: number;
  phase: number;
  size: number;
  seed: number;
}

interface Shoal {
  readonly fish: readonly Fish[];
  presence: number;
  update(dt: number, presence: number): void;
}

/** All koi: every school is simulated here and drawn by one instanced mesh. */
export class KoiPond {
  private readonly shoals = new Set<Shoal>();

  constructor(private readonly kit: HoloKit) {}

  add(shoal: Shoal): Live {
    this.shoals.add(shoal);
    return { update: (dt, presence) => shoal.update(dt, presence), dispose: () => this.shoals.delete(shoal) };
  }

  /** Write every fish to the GPU. */
  commit(): void {
    const { place, swim } = this.kit.koi;
    this.kit.koi.begin();
    let n = 0;
    for (const s of this.shoals)
      for (const f of s.fish) {
        if ((n + 1) * 4 > place.length) break;
        place.set([f.x, f.y, f.z, f.yaw], n * 4);
        swim.set([f.phase, f.turn, f.size * s.presence, f.seed], n * 4);
        n++;
      }
    if (n || this.kit.koi.mesh.visible) this.kit.koi.commit(n);
  }
}

/** Boids kept inside a set of cells: they follow each other, keep apart, and turn away from the shore. */
class School implements Shoal {
  readonly fish: Fish[] = [];
  presence = 0;
  private readonly home: Set<number>;
  private clock = 0;

  constructor(
    private readonly spec: LiveSpec & { kind: 'koi' },
    private readonly town: Town,
  ) {
    this.home = new Set(spec.cells);
    const { centers } = town.grid;
    for (let i = 0; i < spec.count; i++) {
      const c = spec.cells[Math.floor((i / spec.count) * spec.cells.length)]!;
      const r = (k: number) => hash(c, i, k, 77);
      const size = spec.size[0] + (spec.size[1] - spec.size[0]) * r(3);
      // All over a pond, or by the middle of a cell.
      const [a, d] = [r(0) * 6.28, spec.round ? spec.round.r * 0.9 * Math.sqrt(r(2)) : size * 0.5];
      this.fish.push({
        x: (spec.round?.x ?? centers[c * 2]!) + Math.cos(a) * d,
        y: spec.y[0] + (spec.y[1] - spec.y[0]) * r(1),
        z: (spec.round?.z ?? centers[c * 2 + 1]!) + Math.sin(a) * d,
        yaw: r(4) * 6.28,
        speed: size * 0.5,
        turn: 0,
        phase: r(5) * 6.28,
        size,
        seed: r(6),
      });
    }
  }

  update(dt: number, presence: number): void {
    this.presence = ease(presence);
    this.clock += dt;
    const { grid } = this.town;
    const { round } = this.spec;
    const inside = round
      ? (x: number, z: number) => (x - round.x) ** 2 + (z - round.z) ** 2 < round.r ** 2
      : (x: number, z: number) => this.home.has(grid.cellAt(x, z));
    for (const [i, f] of this.fish.entries()) {
      const L = f.size;
      let want = Math.sin(this.clock * 0.23 + f.seed * 40) * 0.5;
      let rush = 0;
      let ax = 0;
      let az = 0;
      for (const o of this.fish) {
        if (o === f) continue;
        const dx = o.x - f.x;
        const dz = o.z - f.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        if (d > L * 5) continue;
        if (d < L * 1.1) {
          ax -= (dx / d) * (1.6 - d / L);
          az -= (dz / d) * (1.6 - d / L);
        } else {
          ax += Math.sin(o.yaw) * 0.3 + (dx / d) * 0.12;
          az += Math.cos(o.yaw) * 0.3 + (dz / d) * 0.12;
        }
      }
      if (ax || az) want += wrap(Math.atan2(ax, az) - f.yaw) * Math.min(1.4, Math.hypot(ax, az));
      // Whiskers: steer to whichever side stays in the water.
      const feel = (a: number, d: number) => inside(f.x + Math.sin(f.yaw + a) * d, f.z + Math.cos(f.yaw + a) * d);
      if (!feel(0, L * 1.3) || !feel(0.5, L) || !feel(-0.5, L)) {
        const left = +feel(0.9, L * 1.2) + +feel(0.5, L * 1.6);
        const right = +feel(-0.9, L * 1.2) + +feel(-0.5, L * 1.6);
        want = left === right ? (i % 2 ? 2.6 : -2.6) : left > right ? 2.8 : -2.8;
        rush = -0.25;
      }
      f.turn += (Math.max(-2.8, Math.min(2.8, want)) - f.turn) * (1 - Math.exp(-dt * 3.5));
      const dart = Math.max(0, Math.sin(this.clock * 0.5 + f.seed * 90) - 0.86) * 5;
      const goal = L * (0.42 + f.seed * 0.18 + rush * 0.4 + dart * 0.6);
      f.speed += (goal - f.speed) * (1 - Math.exp(-dt * 1.8));
      f.yaw += f.turn * dt;
      f.phase += dt * (2.6 + (f.speed / L) * 9 + Math.abs(f.turn) * 0.8);
      const nx = f.x + Math.sin(f.yaw) * f.speed * dt;
      const nz = f.z + Math.cos(f.yaw) * f.speed * dt;
      if (inside(nx, nz)) {
        f.x = nx;
        f.z = nz;
      } else f.yaw += (i % 2 ? 1 : -1) * dt * 4;
      const [lo, hi] = this.spec.y;
      f.y = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(this.clock * 0.31 + f.seed * 30));
    }
  }
}

const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
