import { Birds, type ContactShadows, type Engine, G, linear, Plume, type View } from '../../engine';
import { edgeMid, groundAt, nodeCell, type NodeId, nodeLevel, Rng, skylineAt } from '../../model';
import type { Point } from './motion';
import { wrap } from './motion';
import type { Chart } from './routes';
import { damp, type World } from './world';

interface Bird extends Point {
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  bank: number;
  beat: number;
  flap: number;
  fold: number;
  peck: number;
  seed: number;
  size: number;
  /** Where it sits when the flock comes down. */
  site: Point;
  presence: number;
}

interface Flock {
  gull: boolean;
  birds: Bird[];
  flying: boolean;
  timer: number;
  /** What they circle, and how wide and high. */
  home: Point;
  radius: number;
  angle: number;
  spin: number;
  /** Resting on the sea instead of on something built. */
  afloat: boolean;
  /** Pecking about rather than lined up on an edge. */
  busy: boolean;
}

const MAX = 112;

/** Gulls over the water, pigeons over the roofs. They circle, settle, peck, and burst into the air when startled. */
export class Flocks {
  private readonly bodies: Birds;
  private readonly flocks: Flock[] = [];
  private readonly rng = new Rng(2077);
  private tick = 0;

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
    private readonly chart: Chart,
  ) {
    this.bodies = new Birds(engine.renderer, engine.scene, engine.gi, MAX);
    engine.await(this.bodies);
  }

  replan(tier: number): void {
    const { rooms } = this.world;
    const wanted: boolean[] = [true];
    if (rooms > 30) wanted.push(false);
    if (tier >= 1) wanted.push(true, false);
    if (tier >= 2) wanted.push(false);
    if (tier >= 3) wanted.push(true, false);
    const { flocks, rng } = this;
    while (flocks.length > wanted.length) flocks.pop();
    let used = flocks.reduce((n, f) => n + f.birds.length, 0);
    for (let i = flocks.length; i < wanted.length; i++) {
      const gull = wanted[i]!;
      const n = Math.min(MAX - used, gull ? 7 + rng.int(4) : 14 + rng.int(8));
      const f: Flock = { gull, birds: [], flying: true, timer: rng.range(12, 40), home: { x: 0, y: 0, z: 0 }, radius: 14, angle: rng.next() * 6.28, spin: rng.chance(0.5) ? 1 : -1, afloat: false, busy: false };
      this.circle(f);
      for (let j = 0; j < n; j++) {
        const a = f.angle + rng.range(-0.6, 0.6);
        f.birds.push({
          x: f.home.x + Math.cos(a) * f.radius + rng.range(-3, 3),
          y: f.home.y + rng.range(-2, 2),
          z: f.home.z + Math.sin(a) * f.radius + rng.range(-3, 3),
          vx: -Math.sin(a) * 7 * f.spin,
          vy: 0,
          vz: Math.cos(a) * 7 * f.spin,
          yaw: 0,
          pitch: 0,
          bank: 0,
          beat: rng.next(),
          flap: 1,
          fold: 0,
          peck: 0,
          seed: rng.next(),
          size: gull ? rng.range(1.55, 1.75) : rng.range(1.0, 1.12),
          site: { x: 0, y: 0, z: 0 },
          presence: 0,
        });
      }
      used += n;
      flocks.push(f);
    }
    let i = 0;
    for (const f of flocks) for (const b of f.birds) this.dress(i++, f.gull, b.seed);
  }

  private dress(i: number, gull: boolean, seed: number): void {
    const { rig } = this.bodies;
    this.bodies.gull[i] = gull ? 1 : 0;
    const dark = !gull && seed < 0.4;
    rig.paint(i, Plume.body, linear(gull ? 0x8f8d87 : dark ? 0x2f3338 : 0x4e545b));
    rig.paint(i, Plume.wing, linear(gull ? 0x50565c : dark ? 0x35393f : 0x5e646c));
    rig.paint(i, Plume.tip, linear(gull ? 0x1c1d20 : 0x24272c));
    rig.paint(i, Plume.beak, linear(gull ? 0xa8782c : 0x7a4a42));
    rig.paint(i, Plume.neck, linear(gull ? 0x93918b : 0x3a3346));
  }

  /** Take to the air around something worth circling. */
  private circle(f: Flock): void {
    const { rng, chart, world } = this;
    f.flying = true;
    f.timer = rng.range(18, 45);
    if (f.gull || !world.streets.length) {
      const a = rng.next() * 6.28;
      const out = chart.radius * 0.7;
      Object.assign(f.home, { x: chart.cx + Math.cos(a) * out, y: rng.range(9, 15) + Math.min(14, chart.radius * 0.12), z: chart.cz + Math.sin(a) * out });
      f.radius = rng.range(13, 22);
      return;
    }
    // Round the tallest of a few towers.
    let best = rng.pick(world.nav.nodes);
    for (let i = 0; i < 6; i++) {
      const n = rng.pick(world.nav.nodes);
      if (nodeLevel(n) > nodeLevel(best)) best = n;
    }
    const c = world.center(best);
    Object.assign(f.home, { x: c.x, y: Math.max(9, c.y + rng.range(-4, 5)), z: c.z });
    f.radius = rng.range(9, 17);
  }

  /** Pick somewhere to sit and give every bird a place. */
  private settle(f: Flock): void {
    const { rng, world, chart } = this;
    f.flying = false;
    f.timer = rng.range(14, 45);
    f.afloat = f.gull && (!world.streets.length || rng.chance(0.4));
    f.busy = false;
    if (f.afloat) {
      const cx = f.home.x;
      const cz = f.home.z;
      const open = chart.seaRoom(cx, cz) > 5;
      if (!open) return this.circle(f);
      f.birds.forEach((b, i) => {
        const a = i * 2.4;
        const r = 1.3 * Math.sqrt(i + 0.5);
        Object.assign(b.site, { x: cx + Math.cos(a) * r, y: 0, z: cz + Math.sin(a) * r });
      });
      return;
    }
    const { town, nav } = world;
    const node = this.roost(f.gull);
    if (node < 0) return this.circle(f);
    const cell = nodeCell(node);
    const c = world.center(node);
    let edge = -1;
    for (let k = 0; k < 4 && edge < 0; k++) if (nav.links[node * 4 + k]! < 0) edge = k;
    f.busy = !f.gull && (edge < 0 || rng.chance(0.45));
    if (edge < 0) edge = rng.int(4);
    const e = edgeMid(town, cell, edge);
    f.birds.forEach((b, i) => {
      const lane = f.busy ? 0 : ((i % 11) - 5) * 0.34 + rng.range(-0.08, 0.08);
      const row = 0.3 + Math.floor(i / 11) * 0.5;
      let x = f.busy ? c.x + rng.range(-1.8, 1.8) : e.x - e.nx * row - e.nz * lane;
      let z = f.busy ? c.z + rng.range(-1.8, 1.8) : e.z - e.nz * row + e.nx * lane;
      // Keep to the surface.
      for (let j = 0; j < 4 && groundAt(town, x, z, c.y, 0.1) !== c.y; j++) {
        x += (c.x - x) * 0.35;
        z += (c.z - z) * 0.35;
      }
      [x, z] = world.shore(x, c.y, z) ?? [x, z];
      Object.assign(b.site, { x, y: c.y, z });
    });
  }

  private roost(gull: boolean): NodeId {
    const { streets, roofs } = this.world;
    const from = !roofs.length || this.rng.chance(gull ? 0.15 : 0.35) ? streets : roofs;
    return from.length ? this.rng.pick(from) : -1;
  }

  /** The town changed: building is loud, and what they sat on may be gone. */
  rebuild(): void {
    const { town, touched } = this.world;
    for (const e of touched) this.startle(e.x, e.y, e.z, 26);
    const lost = (f: Flock) => f.birds.some(({ site: { x, y, z } }) => (f.afloat ? town.top(town.grid.cellAt(x, z)) >= 0 : groundAt(town, x, z, y, 0.1) !== y));
    for (const f of this.flocks) if (!f.flying && lost(f)) this.circle(f);
  }

  /** Something loud happened here. */
  private startle(x: number, y: number, z: number, radius: number): void {
    for (const f of this.flocks) {
      if (f.flying) continue;
      if (!f.birds.some((b) => Math.hypot(b.x - x, b.y - y, b.z - z) < radius)) continue;
      this.circle(f);
      f.timer = this.rng.range(9, 20);
      for (const b of f.birds) {
        const dx = b.x - x;
        const dz = b.z - z;
        const d = Math.hypot(dx, dz) || 1;
        const kick = this.rng.range(3, 6);
        b.vx = (dx / d) * kick + this.rng.range(-1.5, 1.5);
        b.vz = (dz / d) * kick + this.rng.range(-1.5, 1.5);
        b.vy = this.rng.range(3.5, 6.5);
        b.flap = 1;
      }
    }
  }

  update(dt: number, scares: readonly Point[], view: View, contact: ContactShadows): void {
    this.tick++;
    const h = Math.min(dt, 0.05);
    for (const s of scares) this.startle(s.x, s.y, s.z, 2.6);
    let i = 0;
    const m = this.bodies.rig.motion;
    for (const f of this.flocks) {
      f.timer -= dt;
      f.angle += (f.spin * dt * (f.gull ? 6.5 : 9)) / f.radius;
      if (f.timer <= 0) {
        if (f.flying) this.settle(f);
        else this.circle(f);
      }
      for (let j = 0; j < f.birds.length; j++) {
        const b = f.birds[j]!;
        this.fly(f, b, j, h);
        const k = i++ * 12;
        m[k] = b.x;
        m[k + 1] = b.y;
        m[k + 2] = b.z;
        m[k + 3] = b.yaw;
        m[k + 4] = b.beat;
        m[k + 5] = b.flap;
        m[k + 6] = b.fold;
        m[k + 7] = b.seed;
        m[k + 8] = b.pitch;
        m[k + 9] = b.bank;
        m[k + 10] = b.size * b.presence;
        m[k + 11] = b.peck;
      }
    }
    this.bodies.update(i, this.engine.camera, view, contact);
  }

  private fly(f: Flock, b: Bird, j: number, dt: number): void {
    const { town } = this.world;
    const t = G.time.value;
    b.presence = Math.min(1, b.presence + dt * 1.5);
    const top = f.gull ? 9 : 12;
    let ax = 0;
    let ay = 0;
    let az = 0;
    let landing = false;
    if (f.flying) {
      const a = f.angle + Math.sin(b.seed * 40 + t * 0.13) * 0.55;
      const r = f.radius * (0.8 + b.seed * 0.5);
      const gx = f.home.x + Math.cos(a) * r - b.x;
      const gz = f.home.z + Math.sin(a) * r - b.z;
      const gy = f.home.y + Math.sin(t * 0.21 + b.seed * 9) * 3 + b.seed * 3 - b.y;
      const l = Math.hypot(gx, gz) + 1e-3;
      ax = (gx / l) * Math.min(9, l) * 0.9;
      az = (gz / l) * Math.min(9, l) * 0.9;
      ay = Math.max(-3, Math.min(5, gy * 0.6)) - b.vy * 0.7;
      // Flockmates: keep apart, fly alike, stay together. A few at a time is enough.
      const n = f.birds.length;
      for (let s = 1; s <= 6; s++) {
        const o = f.birds[(j + s * 3 + (this.tick % 3)) % n]!;
        if (o === b) continue;
        const dx = o.x - b.x;
        const dy = o.y - b.y;
        const dz = o.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz + 0.01;
        const push = d2 < 6 ? -7 / d2 : 0.05;
        ax += dx * push + (o.vx - b.vx) * 0.16;
        ay += dy * push + (o.vy - b.vy) * 0.1;
        az += dz * push + (o.vz - b.vz) * 0.16;
      }
    } else {
      const lift = f.afloat ? this.engine.water.heightAt(b.site.x, b.site.z) - 0.06 : b.site.y;
      const dx = b.site.x - b.x;
      const dz = b.site.z - b.z;
      const flat = Math.hypot(dx, dz);
      const dy = lift - b.y;
      if (flat < 0.3 && Math.abs(dy) < 0.35) return this.perch(f, b, lift, dt);
      landing = flat < 12;
      const d = Math.hypot(flat, dy);
      const v = Math.min(top, 1 + d * 0.8);
      // Come in over the top, then drop.
      const high = Math.min(3, flat * 0.4);
      ax = ((dx / (d || 1)) * v - b.vx) * 3;
      az = ((dz / (d || 1)) * v - b.vz) * 3;
      ay = (((dy + high) / (d || 1)) * v - b.vy) * 3;
    }
    // Walls: climb over what lies ahead.
    if ((this.tick + j) % 2 === 0 || b.y < 8) {
      const cell = town.grid.cellAt(b.x + b.vx * 0.7, b.z + b.vz * 0.7);
      const roof = cell < 0 ? 0 : skylineAt(town, cell);
      if (!landing && b.y < roof + 1.5) ay += Math.min(30, (roof + 2.5 - b.y) * 9);
    }
    b.vx += ax * dt;
    b.vy += ay * dt;
    b.vz += az * dt;
    const speed = Math.hypot(b.vx, b.vz) + 1e-4;
    const slow = landing ? 0 : f.gull ? 5.5 : 8;
    const fix = speed > top ? top / speed : speed < slow ? slow / speed : 1;
    b.vx *= 1 + (fix - 1) * damp(dt, 5);
    b.vz *= 1 + (fix - 1) * damp(dt, 5);
    b.vy = Math.max(-7, Math.min(7, b.vy));
    b.x += b.vx * dt;
    b.y = Math.max(0.3, b.y + b.vy * dt);
    b.z += b.vz * dt;

    const want = Math.atan2(b.vx, b.vz);
    const off = speed > 0.4 ? wrap(want - b.yaw) : 0;
    b.yaw = wrap(b.yaw + off * damp(dt, 9));
    b.bank += (Math.max(-1, Math.min(1, off * 2.6)) - b.bank) * damp(dt, 5);
    const flare = landing && speed < 5 ? 0.7 : 0;
    b.pitch += (Math.max(-0.6, Math.min(0.8, b.vy * 0.09 + flare)) - b.pitch) * damp(dt, 6);
    // Climbing takes work; gulls otherwise glide between short bouts.
    const bout = Math.sin(t * 0.5 + b.seed * 50) > (f.gull ? 0.55 : -0.55) ? 1 : 0;
    const effort = Math.min(1, Math.max(bout * 0.75, b.vy * 0.35, landing ? 1 : 0));
    b.flap += (effort - b.flap) * damp(dt, 5);
    b.beat = (b.beat + dt * (f.gull ? 2.6 : 6) * (0.7 + 0.5 * b.flap)) % 1;
    b.fold += (0 - b.fold) * damp(dt, 14);
    b.peck *= Math.exp(-dt * 8);
  }

  private perch(f: Flock, b: Bird, y: number, dt: number): void {
    const t = G.time.value;
    const k = damp(dt, 6);
    b.x += (b.site.x - b.x) * k;
    b.z += (b.site.z - b.z) * k;
    b.y += (y - b.y) * damp(dt, 9);
    b.vx = b.vy = b.vz = 0;
    b.bank *= 1 - k;
    b.pitch *= 1 - k;
    b.flap *= 1 - k;
    b.fold += (1 - b.fold) * damp(dt, 7);
    const spell = Math.sin(t * 0.8 + b.seed * 60);
    b.peck += ((f.busy && spell > 0.1 ? 1 : 0) - b.peck) * damp(dt, 9);
    if (f.busy && spell < -0.35) {
      // A few steps to the next crumb.
      b.yaw = wrap(b.yaw + Math.sin(b.seed * 90 + Math.floor(t * 0.3)) * dt * 2.5);
      const go = 0.35 * dt;
      const x = b.site.x + Math.sin(b.yaw) * go;
      const z = b.site.z + Math.cos(b.yaw) * go;
      if (groundAt(this.world.town, x, z, b.site.y, 0.1) === b.site.y && !this.world.shore(x, b.site.y, z)) Object.assign(b.site, { x, z });
      else b.yaw = wrap(b.yaw + 2.4);
    }
  }
}
