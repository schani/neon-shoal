import { Matrix4 } from 'three/webgpu';
import { type Engine, Fleet, droneGeometry, G, type Light, linear, parcelGeometry } from '../../engine';
import { nodeCell, type NodeId, nodeLevel, Rng } from '../../model';
import { attitude, beam, smooth, Spring, wrap } from './motion';
import type { Chart } from './routes';
import type { World } from './world';

const MAX = 8;
/** Linear RGB. */
const SEARCHLIGHT = [0.86, 0.94, 1] as const;

interface Drone {
  key: number;
  seed: number;
  glow: readonly number[];
  body: readonly number[];
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  top: number;
  time: number;
  t: number;
  loaded: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: Spring;
  roll: Spring;
  presence: number;
}

/** Parcel drones hopping from roof to roof. */
export class Drones {
  private readonly fleet: Fleet;
  private readonly parcels: Fleet;
  private readonly drones: Drone[] = [];
  private readonly rng = new Rng(8);
  private roofs: NodeId[] = [];
  private readonly m = new Matrix4();

  constructor(
    engine: Engine,
    private readonly world: World,
    private readonly chart: Chart,
  ) {
    this.fleet = new Fleet(engine.scene, engine.gi, droneGeometry(), MAX, 'drone');
    this.parcels = new Fleet(engine.scene, engine.gi, parcelGeometry(), MAX, 'parcel');
  }

  replan(): void {
    this.roofs = this.world.roofs.filter((n) => nodeLevel(n) >= 2);
  }

  private pickRoof(near?: { x: number; z: number }): { x: number; y: number; z: number } | null {
    let best = null;
    let score = -1e9;
    for (let i = 0; i < 8 && this.roofs.length; i++) {
      const n = this.rng.pick(this.roofs);
      if (this.world.nav.region[n]! < 0) continue;
      const c = this.world.center(n);
      const d = near ? Math.abs(Math.hypot(c.x - near.x, c.z - near.z) - 32) : 0;
      const s = -d + this.rng.next() * 20 + (nodeCell(n) % 7);
      if (s > score) [score, best] = [s, c];
    }
    return best;
  }

  private send(d: Drone): void {
    const to = this.pickRoof(d.to);
    if (!to) return;
    d.from = { ...d.to };
    d.to = to;
    const span = Math.hypot(to.x - d.from.x, to.z - d.from.z);
    d.top = Math.max(this.chart.roofAlong(d.from.x, d.from.z, to.x, to.z), d.from.y, to.y) + 3.5 + d.seed * 4;
    d.time = 3.5 + span / 7.5 + (d.top * 2 - d.from.y - to.y) / 9;
    d.t = 0;
  }

  update(dt: number, tier: number, beams: Light[]): void {
    const { drones, rng } = this;
    const goal = this.roofs.length < 3 ? 0 : Math.min(MAX, Math.round([0, 2, 3, 6, 8][tier]! * Math.min(1, this.roofs.length / 30 + 0.2) * (1 - 0.5 * G.rain.value)));
    if (drones.length < goal && rng.chance(0.1)) {
      const c = this.pickRoof();
      if (c) {
        const used = new Set(drones.map((d) => d.key));
        let key = 0;
        while (used.has(key)) key++;
        this.fleet.forget(key);
        this.parcels.forget(key);
        const d: Drone = {
          key,
          seed: rng.next(),
          glow: linear(rng.pick([0x46e8ff, 0x7dffb0, 0xffd24a, 0xff4fa0])),
          body: linear(rng.pick([0xd9d6cc, 0xe0a526, 0x4a5563, 0xc8432f])),
          from: c,
          to: c,
          top: c.y,
          time: 1,
          t: 1,
          loaded: rng.chance(0.5),
          ...c,
          vx: 0,
          vz: 0,
          yaw: rng.range(-3, 3),
          pitch: new Spring(),
          roll: new Spring(),
          presence: 0,
        };
        this.send(d);
        drones.push(d);
      }
    }
    this.fleet.begin();
    this.parcels.begin();
    for (let i = drones.length - 1; i >= 0; i--) {
      const d = drones[i]!;
      d.presence += (i >= goal ? -dt : dt) * 1.2;
      d.presence = Math.min(1, d.presence);
      if (d.presence < 0) {
        drones.splice(i, 1);
        continue;
      }
      d.t += dt;
      const t = Math.min(1, d.t / d.time);
      const go = smooth((t - 0.16) / 0.68);
      const [x, z] = [d.from.x + (d.to.x - d.from.x) * go, d.from.z + (d.to.z - d.from.z) * go];
      const climb = smooth(t / 0.3);
      const sink = smooth((t - 0.72) / 0.28);
      const hover = 1.5 + 0.12 * Math.sin(G.time.value * 2.3 + d.seed * 30);
      const y = (d.from.y + (d.top - d.from.y) * climb) * (1 - sink) + d.to.y * sink + hover;
      if (d.t > d.time + 1.2 && d.t - dt <= d.time + 1.2) d.loaded = !d.loaded;
      if (d.t > d.time + 2.5 + d.seed * 4) this.send(d);

      const vx = (x - d.x) / dt;
      const vz = (z - d.z) / dt;
      const ax = (vx - d.vx) * 5;
      const az = (vz - d.vz) * 5;
      const k = 1 - Math.exp(-dt * 5);
      d.vx += (vx - d.vx) * k;
      d.vz += (vz - d.vz) * k;
      Object.assign(d, { x, y, z });
      if (Math.hypot(d.vx, d.vz) > 0.5) d.yaw = wrap(d.yaw + wrap(Math.atan2(d.vx, d.vz) - d.yaw) * (1 - Math.exp(-dt * 3)));
      const [s, c] = [Math.sin(d.yaw), Math.cos(d.yaw)];
      // Rotors push along their own axis, so it leans into thrust and drag.
      const fwd = (ax + d.vx * 0.6) * s + (az + d.vz * 0.6) * c;
      const left = (ax + d.vx * 0.6) * c - (az + d.vz * 0.6) * s;
      d.pitch.update(Math.max(-0.5, Math.min(0.5, -fwd * 0.05)), dt, 7, 0.6);
      d.roll.update(Math.max(-0.5, Math.min(0.5, -left * 0.05)), dt, 7, 0.6);
      attitude(this.m, x, y, z, d.yaw, d.pitch.value, d.roll.value, 1.25 * smooth(d.presence));
      this.fleet.add(d.key, this.m, d.body, d.body, d.glow, d.seed);
      if (d.loaded) {
        // The parcel hangs on its cord and lags the airframe.
        attitude(this.m, x, y, z, d.yaw, d.pitch.value * -0.6, d.roll.value * -0.6, 1.25 * smooth(d.presence));
        this.parcels.add(d.key, this.m, CARD, TAPE, d.glow, d.seed);
      } else this.parcels.forget(d.key);
      if (G.night.value > 0.3) beams.push(beam(x, y - 0.3, z, d.yaw, -1.25, SEARCHLIGHT, 900, 0.3, 18));
    }
    this.fleet.end();
    this.parcels.end();
  }
}

const CARD = linear(0xb08a5c);
const TAPE = linear(0x2d6f78);
