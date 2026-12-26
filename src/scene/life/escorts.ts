import { Vector3 } from 'three/webgpu';
import { type Engine, G, linear, type Vehicle } from '../../engine';
import { Rng } from '../../model';
import type { Folk } from '../voices';
import { attitude, Spring, wrap } from './motion';

/** How many follow somebody at once in a town of each tier. */
const MOST = [0, 1, 2, 3, 4] as const;
/** Metres from the eye within which somebody gets one, and beyond which it is let go. */
const [FROM, TO, FAR] = [9, 32, 55];
/** Seconds before another sets off. */
const EVERY = 2.5;
/** Its size as a share of a freight drone, how high it keeps over the ground, over whoever has an umbrella up, and how it follows. */
const SIZE = { courier: 0.42, watcher: 0.34 } as const;
const [HIGH, OVER] = [2.05, 2.45];
const FOLLOWS = 2.2;
const BEHIND = 0.4;
/** Metres per second of somebody on their way. */
const WALKS = 0.5;
/** Seconds to appear and to leave, and how fast it climbs away. */
const FADES = 1.2;
const CLIMBS = 2.2;

const size = new Vector3();

interface Escort {
  craft: Vehicle;
  size: number;
  /** Whom it follows, or -1 once it leaves. */
  who: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: Spring;
  roll: Spring;
}

/** Small drones that go where somebody goes: a parcel behind whoever bought it, a camera behind whoever is worth guarding. */
export class Escorts {
  private readonly list: Escort[] = [];
  private readonly rng = new Rng(2080);
  private wait = 0;

  constructor(private readonly engine: Engine) {}

  update(dt: number, tier: number, { walkers: w, present }: Folk): void {
    const { engine, list } = this;
    const { x, z } = engine.camera.position;
    const away = (i: number): number => Math.hypot(w.x[i]! - x, w.z[i]! - z);
    this.wait -= dt;
    if (this.wait < 0 && list.length < MOST[tier as 0] && w.high) {
      this.wait = EVERY;
      this.send(this.rng.int(w.high), w, (i) => present(i) && w.speed[i]! > WALKS && away(i) > FROM && away(i) < TO);
    }
    for (const e of [...list]) {
      if (e.who >= 0 && (!present(e.who) || away(e.who) > FAR || Math.hypot(w.x[e.who]! - e.x, w.z[e.who]! - e.z) > 6)) e.who = -1;
      const { craft } = e;
      craft.presence = Math.max(0, Math.min(1, craft.presence + (e.who < 0 ? -dt : dt) / FADES));
      if (e.who < 0 && !craft.presence) {
        engine.fleet.remove(craft);
        list.splice(list.indexOf(e), 1);
        continue;
      }
      this.fly(e, dt, w);
    }
  }

  private send(from: number, w: Folk['walkers'], fits: (i: number) => boolean): void {
    const { rng, engine, list } = this;
    for (let k = 0; k < w.high; k += 7) {
      const i = (from + k) % w.high;
      if (!fits(i) || list.some((e) => e.who === i)) continue;
      const model = rng.chance(0.6) ? 'courier' : 'watcher';
      const craft = engine.fleet.add(model, { seed: rng.next(), dirt: rng.range(0.2, 0.7), paint: linear(rng.pick([0x1a1d20, 0x8f8c82, 0x9a5a14, 0x32383c])), paint2: linear(0x202326), spin: 1 });
      if (craft) list.push({ craft, size: SIZE[model] * rng.range(0.9, 1.1), who: i, x: w.x[i]!, y: w.y[i]! + HIGH, z: w.z[i]!, vx: 0, vz: 0, yaw: rng.range(-3, 3), pitch: new Spring(), roll: new Spring() });
      return;
    }
  }

  /** It is drawn after them along the way they came, and hovers over their shoulder when they stand. */
  private fly(e: Escort, dt: number, w: Folk['walkers']): void {
    const { who, craft } = e;
    const k = 1 - Math.exp(-dt * FOLLOWS);
    const [wasX, wasZ] = [e.x, e.z];
    if (who >= 0) {
      const [tx, tz] = [w.x[who]! - e.x, w.z[who]! - e.z];
      const off = Math.hypot(tx, tz);
      const go = off > BEHIND ? ((off - BEHIND) / off) * k : 0;
      e.x += tx * go;
      e.z += tz * go;
      e.y += (w.y[who]! + (w.open[who]! > 0.1 ? OVER : HIGH) - e.y) * k;
      if (off > BEHIND) e.yaw = wrap(e.yaw + wrap(Math.atan2(tx, tz) - e.yaw) * k);
    } else e.y += CLIMBS * dt;
    const [vx, vz] = [(e.x - wasX) / Math.max(dt, 1e-3), (e.z - wasZ) / Math.max(dt, 1e-3)];
    const [ax, az] = [(vx - e.vx) * 5, (vz - e.vz) * 5];
    const [s, c] = [Math.sin(e.yaw), Math.cos(e.yaw)];
    const ease = 1 - Math.exp(-dt * 5);
    [e.vx, e.vz] = [e.vx + (vx - e.vx) * ease, e.vz + (vz - e.vz) * ease];
    // It leans into its way.
    e.pitch.update(Math.max(-0.35, Math.min(0.35, -((ax + vx * 1.6) * s + (az + vz * 1.6) * c) * 0.045)), dt, 7, 0.6);
    e.roll.update(Math.max(-0.35, Math.min(0.35, -((ax + vx * 1.6) * c - (az + vz * 1.6) * s) * 0.045)), dt, 7, 0.6);
    const t = G.time.value + craft.seed * 40;
    attitude(craft.matrix, e.x, e.y + 0.05 * Math.sin(t * 2.1), e.z, e.yaw, e.pitch.value, e.roll.value + 0.02 * Math.sin(t * 1.3));
    craft.matrix.scale(size.setScalar(e.size));
  }
}
