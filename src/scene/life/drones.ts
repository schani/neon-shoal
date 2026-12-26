import { type Engine, G, linear, type Vehicle } from '../../engine';
import { nodeCell, type NodeId, nodeLevel, Rng } from '../../model';
import { easeInOut } from '../rig/smooth';
import { type Airspace, CLEAR, Pilot } from './airspace';
import { attitude, type Point, Spring, wrap } from './motion';
import type { World } from './world';

const MAX = 6;
/** Nothing hovers in front of the lens. */
const NEAR = 7;

interface Drone {
  craft: Vehicle;
  pilot: Pilot;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  top: number;
  time: number;
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: Spring;
  roll: Spring;
}

/** Couriers hopping from roof to roof, and a few that only watch. */
export class Drones {
  private readonly drones: Drone[] = [];
  private readonly rng = new Rng(8);
  private roofs: NodeId[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
    private readonly sky: Airspace,
  ) {}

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
    d.top = Math.max(d.from.y, to.y);
    for (let s = 0; s <= span; s += CLEAR) d.top = Math.max(d.top, this.sky.over(d.from.x + ((to.x - d.from.x) * s) / span, d.from.z + ((to.z - d.from.z) * s) / span, CLEAR * 1.5));
    d.top += CLEAR + d.craft.seed * 5;
    d.time = 3.5 + span / 7.5 + (d.top * 2 - d.from.y - to.y) / 9;
    d.t = 0;
  }

  /** Straight up, over, and straight down, `t` seconds into it. */
  private at(d: Drone, t: number): Point {
    const k = Math.min(1, t / d.time);
    const go = easeInOut((k - 0.22) / 0.56);
    const sink = easeInOut((k - 0.72) / 0.28);
    return { x: d.from.x + (d.to.x - d.from.x) * go, y: (d.from.y + (d.top - d.from.y) * easeInOut(k / 0.3)) * (1 - sink) + d.to.y * sink, z: d.from.z + (d.to.z - d.from.z) * go };
  }

  update(dt: number, tier: number): void {
    const { drones, rng, engine } = this;
    const goal = this.roofs.length < 3 ? 0 : Math.min(MAX, Math.round([0, 1, 2, 4, 6][tier]! * Math.min(1, this.roofs.length / 30 + 0.2) * (1 - 0.5 * G.rain.value)));
    if (drones.length < goal && rng.chance(dt * 2)) {
      const c = this.pickRoof();
      const watcher = rng.chance(0.35);
      const craft = c && engine.fleet.add(watcher ? 'watcher' : 'courier', { seed: rng.next(), dirt: rng.range(0.3, 0.9), paint: linear(watcher ? 0x1a1d20 : rng.pick([0x9a978c, 0xa8690f, 0x3a4248, 0x7a2f22])), paint2: linear(0x202326), spin: 1 });
      if (c && craft) {
        const d: Drone = { craft, pilot: new Pilot(), from: c, to: c, top: c.y, time: 1, t: 1, ...c, vx: 0, vz: 0, yaw: rng.range(-3, 3), pitch: new Spring(), roll: new Spring() };
        this.send(d);
        drones.push(d);
      }
    }
    const eye = engine.camera.position;
    for (let i = drones.length - 1; i >= 0; i--) {
      const d = drones[i]!;
      const { craft } = d;
      const near = Math.hypot(d.x - eye.x, d.y - eye.y, d.z - eye.z) < NEAR;
      craft.presence = Math.max(0, Math.min(1, craft.presence + (i >= goal || near ? -dt * 1.8 : dt * 0.8)));
      if (i >= goal && craft.presence === 0) {
        engine.fleet.remove(craft);
        drones.splice(i, 1);
        continue;
      }
      d.t += dt;
      // Built in: on to another roof, unseen.
      const other = this.sky.inside(d, 0.6) && this.pickRoof();
      if (other) {
        craft.presence = 0;
        Object.assign(d, { from: other, to: other, t: d.time });
      }
      // What has been built in its way it climbs over.
      d.pilot.steer((s) => this.at(d, d.t + s), (p) => (Math.min(Math.hypot(p.x - d.from.x, p.z - d.from.z), Math.hypot(p.x - d.to.x, p.z - d.to.z)) < 2 ? this.sky.roof(p) : this.sky.over(p.x, p.z, CLEAR) + CLEAR), dt);
      const { x, y: way, z } = this.at(d, d.t);
      const y = way + d.pilot.up + 1.6 + 0.1 * Math.sin(G.time.value * 2.3 + craft.seed * 30);
      if (d.t > d.time + 3 + craft.seed * 9) this.send(d);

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
      d.pitch.update(Math.max(-0.4, Math.min(0.4, -fwd * 0.045)), dt, 7, 0.6);
      d.roll.update(Math.max(-0.4, Math.min(0.4, -left * 0.045)), dt, 7, 0.6);
      attitude(craft.matrix, x, y, z, d.yaw, d.pitch.value, d.roll.value);
    }
  }
}
