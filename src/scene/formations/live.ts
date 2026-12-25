import type { Camera } from 'three/webgpu';
import type { Engine, HoloKit, WhalePose } from '../../engine';
import { hash, type Town } from '../../model';
import type { LiveSpec } from './stage';

/** A moving part of a set-piece. `presence` eases 0 → 1 when found and back to 0 when broken. */
export interface Live {
  update(dt: number, presence: number, camera: Camera): void;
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
    case 'orbiters':
      return koi.add(new Orbiters(spec));
    case 'halo': {
      const halo = kit.halo(spec.radius, spec.hue, spec.hue2);
      halo.group.position.set(spec.x, spec.y, spec.z);
      engine.scene.add(halo.group);
      return {
        update: (dt, presence) => {
          halo.presence.value = ease(presence);
          halo.group.scale.setScalar(0.35 + 0.65 * ease(presence));
          halo.update(dt);
        },
        dispose: () => {
          halo.group.removeFromParent();
          halo.dispose();
        },
      };
    }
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

const GLIDE = 19;
const SINK = 3.2;
const LURK = 1.5;
const LEAP = 3.7;
const RISE = 3.6;
const CYCLE = GLIDE + SINK + LURK + LEAP + RISE;
const DEPTH = -7;

/** Laps around an island: a long glide in the air, a dive, a breath of nothing, then a leap. */
class WhaleSwim implements Live {
  private readonly whale;
  private angle: number;
  private clock: number;
  private phase = 0;
  private pitch = 0;
  private roll = 0;
  private lastY = 0;
  private readonly pose: WhalePose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, lift: 0, phase: 0, beat: 0.5, presence: 0 };

  constructor(
    private readonly spec: LiveSpec & { kind: 'whale' },
    private readonly engine: Engine,
    kit: HoloKit,
  ) {
    this.whale = kit.whale(spec.length, spec.hue, spec.hue2);
    engine.scene.add(this.whale.mesh);
    this.angle = hash(Math.round(spec.x * 7), Math.round(spec.z * 7)) * 6.28;
    this.clock = GLIDE * 0.35;
  }

  /** Height and tail effort at a moment of the cycle. */
  private act(t: number): { y: number; beat: number; roll: number } {
    const { height, length } = this.spec;
    const cruise = height + Math.sin(this.clock * 0.42) * 0.8;
    if (t < GLIDE) return { y: cruise, beat: 0.42, roll: 0 };
    t -= GLIDE;
    if (t < SINK) return { y: cruise + (DEPTH - cruise) * ease(t / SINK), beat: 0.75, roll: 0 };
    t -= SINK;
    if (t < LURK) return { y: DEPTH, beat: 1, roll: 0 };
    t -= LURK;
    if (t < LEAP) {
      const k = t / LEAP;
      const top = height + length * 0.55;
      return { y: DEPTH + (top - DEPTH) * 4 * k * (1 - k), beat: k < 0.4 ? 1 : 0.15, roll: ease((k - 0.25) * 1.6) * 1.9 };
    }
    t -= LEAP;
    const k = t / RISE;
    return { y: DEPTH + (cruise - DEPTH) * ease(k * 1.15 - 0.15), beat: 0.8, roll: 1.9 * (1 - ease(k * 2.5)) };
  }

  update(dt: number, presence: number): void {
    const { spec, pose } = this;
    this.clock += dt;
    const { y, beat, roll } = this.act(this.clock % CYCLE);
    const speed = spec.length * (0.17 + beat * 0.09);
    this.angle += (speed / spec.orbit) * dt;
    this.phase += dt * (1.1 + beat * 2.2);
    const climb = Math.atan2((y - this.lastY) / Math.max(dt, 1e-3), speed);
    this.lastY = y;
    const before = this.pitch;
    this.pitch += (Math.max(-1.15, Math.min(1.2, climb)) - this.pitch) * (1 - Math.exp(-dt * 4.5));
    this.roll += (roll - this.roll) * (1 - Math.exp(-dt * 5));
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    pose.x = spec.x + c * spec.orbit;
    pose.z = spec.z + s * spec.orbit;
    pose.y = y;
    pose.yaw = -this.angle;
    pose.pitch = this.pitch;
    pose.roll = this.roll + 0.16;
    pose.turn = -0.75 / spec.orbit;
    pose.lift = Math.max(-0.05, Math.min(0.05, (this.pitch - before) / Math.max(dt, 1e-3) / Math.max(speed, 1) / 2.5));
    pose.phase = this.phase;
    pose.beat += (beat - pose.beat) * (1 - Math.exp(-dt * 2.5));
    pose.presence = presence;
    const reach = Math.sin(pose.pitch) * spec.length * 0.36;
    const crossed = (a: number, b: number) => a * b < 0;
    const nose = pose.y + reach;
    if (this.noseY !== undefined && crossed(nose, this.noseY) && presence > 0.5) this.splash(nose > this.noseY ? 2.4 : 3.2);
    this.noseY = nose;
    this.whale.pose(pose);
  }

  private noseY: number | undefined;

  private splash(strength: number): void {
    const { x, z } = this.pose;
    this.engine.water.splash(x, z, strength);
    for (let i = 0; i < 4; i++) this.engine.weather.burst('spray', x + Math.sin(i * 2.1) * 1.6, 0.2, z + Math.cos(i * 2.1) * 1.6, this.spec.hue);
  }

  dispose(): void {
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
      this.fish.push({
        x: (spec.round?.x ?? centers[c * 2]!) + (r(0) - 0.5) * size,
        y: spec.y[0] + (spec.y[1] - spec.y[0]) * r(1),
        z: (spec.round?.z ?? centers[c * 2 + 1]!) + (r(2) - 0.5) * size,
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

/** Giants circling a building, climbing and sinking as they go. */
class Orbiters implements Shoal {
  readonly fish: Fish[];
  presence = 0;
  private clock = 0;

  constructor(private readonly spec: LiveSpec & { kind: 'orbiters' }) {
    this.fish = Array.from({ length: spec.count }, (_, i) => ({ x: spec.x, y: spec.y[0], z: spec.z, yaw: 0, speed: 0, turn: 0, phase: i * 2, size: spec.size * (1 - i * 0.18), seed: 0.21 + i * 0.37 }));
  }

  update(dt: number, presence: number): void {
    this.presence = ease(presence);
    this.clock += dt;
    const { x, z, radius, y, size } = this.spec;
    const pace = (size * 0.3) / radius;
    this.fish.forEach((f, i) => {
      const a = this.clock * pace + (i * 6.2832) / this.fish.length;
      const r = radius * (1 + 0.05 * Math.sin(this.clock * 0.7 + i * 2));
      f.x = x + Math.cos(a) * r;
      f.z = z + Math.sin(a) * r;
      f.y = y[0] + (y[1] - y[0]) * (0.5 - 0.5 * Math.cos(this.clock * 0.11 + i * 2.4));
      f.yaw = -a;
      f.turn = -pace;
      f.phase += dt * 3.4;
    });
  }
}

const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
