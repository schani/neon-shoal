import { Matrix4, Vector3 } from 'three/webgpu';
import { BOATS, type BoatModel, boatGeometry, type Emitter, type Engine, Fleet, G, HELM, linear, type View } from '../../engine';
import { hash, Rng, type Town } from '../../model';
import type { Anchor } from '../formations/anchors';
import { attitude, type Point, Spring, wrap } from './motion';
import { type Chart, loop, type Route } from './routes';

/** Where somebody sits aboard, feet at `y`. */
export interface Helm extends Point {
  yaw: number;
  seat: number;
}

interface Boat {
  model: BoatModel;
  key: number;
  size: number;
  body: readonly number[];
  accent: readonly number[];
  glow: readonly number[];
  seed: number;
  route: Route | null;
  s: number;
  speed: number;
  cruise: number;
  x: number;
  z: number;
  yaw: number;
  dx: number;
  dz: number;
  heave: Spring;
  pitch: Spring;
  roll: Spring;
  wake: number;
  presence: number;
  turn: number;
  /** Seconds of dawdling left; the curious skiff stops to look. */
  linger: number;
  /** Set when somebody is aboard. */
  helm: Helm | null;
}

const HULLS: Record<BoatModel, { half: number; beam: number; cruise: number; draught: number; room: number }> = {
  sampan: { half: 3, beam: 0.8, cruise: 1.7, draught: 0.32, room: 0 },
  barge: { half: 10, beam: 3, cruise: 3.2, draught: 0.1, room: 3 },
  foil: { half: 5.5, beam: 1.7, cruise: 14, draught: 0.15, room: 3 },
  skiff: { half: 2, beam: 0.8, cruise: 3.4, draught: 0.24, room: 1 },
  lantern: { half: 0.5, beam: 0.3, cruise: 0.35, draught: 0, room: 0 },
};
const PAINT = [0xb8452f, 0x2f6f78, 0xd8c9a8, 0x3c4a63, 0x7a8a4a, 0xc9812e];
const LAMP = [0xffa850, 0xff6a4a, 0xffd27a, 0x5ad8ff];
const MOORED = 26;
const FLOATS = 64;

/** Everything that floats: river boats, freighters, the ferry, and what is tied up at the quays. */
export class Boats {
  private readonly fleets: Record<BoatModel, Fleet>;
  private readonly moving: Boat[] = [];
  private moored: Boat[] = [];
  private readonly lanterns: Boat[] = [];
  private readonly rng = new Rng(31);
  private planning: Generator<void, void> | null = null;
  private readonly m = new Matrix4();
  private readonly p: Point = { x: 0, y: 0, z: 0 };
  private readonly q: Point = { x: 0, y: 0, z: 0 };
  private keys = 0;
  private readonly spot = new Vector3();
  /** Seats of everybody afloat. */
  readonly crew: Helm[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
    private readonly chart: Chart,
  ) {
    const cap: Record<BoatModel, number> = { sampan: 48, barge: 4, foil: 4, skiff: 24, lantern: FLOATS };
    this.fleets = Object.fromEntries(BOATS.map((b) => [b, new Fleet(engine.scene, engine.gi, boatGeometry[b](), cap[b], `boat:${b}`, true)])) as Record<BoatModel, Fleet>;
  }

  private make(model: BoatModel, seed: number, route: Route | null): Boat {
    const r = new Rng(Math.floor(seed * 1e9) + 3);
    const hull = HULLS[model];
    const manned = (model === 'sampan' || model === 'skiff') && (route !== null || hash(Math.floor(seed * 1e6), 21) < 0.3);
    return {
      model,
      key: this.keys++,
      size: model === 'sampan' || model === 'skiff' ? r.range(0.92, 1.1) : 1,
      body: linear(model === 'foil' ? 0xe2e4e0 : model === 'lantern' ? r.pick([0xf0dcc0, 0xf0c0b0, 0xd8e0f0]) : r.pick(PAINT)),
      accent: linear(r.pick(PAINT)),
      glow: linear(model === 'foil' ? 0x46e8ff : r.pick(LAMP)),
      seed: r.next(),
      route,
      s: route ? r.next() * route.length : 0,
      speed: 0,
      cruise: hull.cruise * r.range(0.9, 1.1),
      x: 0,
      z: 0,
      yaw: 0,
      dx: 0,
      dz: 0,
      heave: new Spring(),
      pitch: new Spring(),
      roll: new Spring(),
      wake: 0,
      presence: 0,
      turn: 0,
      linger: 0,
      helm: manned ? { x: 0, y: -9, z: 0, yaw: 0, seat: HELM[model].seat } : null,
    };
  }

  replan(tier: number, places: readonly Anchor[]): void {
    this.moor(tier, places);
    this.planning = this.plan(tier);
  }

  private *plan(tier: number): Generator<void, void> {
    const { chart } = this;
    const rng = new Rng(5);
    const near = Math.max(17, chart.radius);
    const wanted: { model: BoatModel; radius: number; wobble: number; stops: number }[] = [{ model: 'skiff', radius: near + 9, wobble: 0.08, stops: 6 }];
    if (tier >= 1) wanted.push({ model: 'sampan', radius: near * 0.8, wobble: 0.5, stops: 5 }, { model: 'sampan', radius: near + 13, wobble: 0.1, stops: 6 });
    if (tier >= 2) wanted.push({ model: 'barge', radius: near + 32, wobble: 0.06, stops: 6 }, { model: 'sampan', radius: near * 0.6, wobble: 0.7, stops: 5 });
    if (tier >= 3) wanted.push({ model: 'foil', radius: near + 24, wobble: 0.1, stops: 6 }, { model: 'sampan', radius: near * 0.7, wobble: 0.6, stops: 6 }, { model: 'skiff', radius: near * 0.8, wobble: 0.4, stops: 5 });
    if (tier >= 4) wanted.push({ model: 'foil', radius: near + 42, wobble: 0.1, stops: 6 }, { model: 'barge', radius: near + 40, wobble: 0.05, stops: 7 }, { model: 'sampan', radius: near + 8, wobble: 0.2, stops: 6 }, { model: 'sampan', radius: near + 18, wobble: 0.2, stops: 6 });
    const old = [...this.moving];
    const next: Boat[] = [];
    for (const [i, w] of wanted.entries()) {
      const cost = chart.seaCost(HULLS[w.model].room);
      yield;
      const stops = loop(rng, chart.cx, chart.cz, w.radius, w.stops, w.wobble, i % 2 === 0);
      const route = yield* chart.plan(cost, stops, () => 0);
      if (!route || route.length < 30) continue;
      const k = old.findIndex((b) => b.model === w.model);
      const b = k >= 0 ? old.splice(k, 1)[0]! : this.make(w.model, hash(i, 71), route);
      const fresh = k < 0;
      b.route = route;
      if (fresh) b.s = rng.next() * route.length;
      else b.s = route.nearest(b.x, b.z);
      route.sample(b.s, this.p);
      if (fresh) Object.assign(b, { x: this.p.x, z: this.p.z });
      else Object.assign(b, { dx: b.x - this.p.x, dz: b.z - this.p.z });
      route.sample(b.s + 1, this.q);
      if (fresh) b.yaw = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z);
      next.push(b);
      yield;
    }
    this.moving.splice(0, this.moving.length, ...next);
  }

  /** Tie boats up along piers, then along quays with room. Same spot, same boat. */
  private moor(tier: number, places: readonly Anchor[]): void {
    const { town } = this;
    const { quads, verts, neighbors, cellCount } = town.grid;
    const spots: { x: number; z: number; yaw: number; id: number }[] = [];
    for (const a of places) if (a.kind === 'berth') spots.push({ x: a.x, z: a.z, yaw: a.yaw + Math.PI, id: Math.round(a.x * 7) * 1000 + Math.round(a.z * 7) });
    const share = [0.02, 0.05, 0.07, 0.08, 0.1][tier]!;
    for (let c = 0; c < cellCount && spots.length < MOORED; c++) {
      if (!town.has(c, 0) || town.has(c, 1)) continue;
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n < 0 || town.top(n) >= 0 || hash(c, k, 13) > share) continue;
        const a = quads[c * 4 + k]! * 2;
        const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
        const ex = verts[b]! - verts[a]!;
        const ez = verts[b + 1]! - verts[a + 1]!;
        const l = Math.hypot(ex, ez) || 1;
        const x = (verts[a]! + verts[b]!) / 2 + (ez / l) * 1.5;
        const z = (verts[a + 1]! + verts[b + 1]!) / 2 - (ex / l) * 1.5;
        if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 8)) continue;
        spots.push({ x, z, yaw: Math.atan2(ex, ez) + (hash(c, 3) < 0.5 ? 0 : Math.PI), id: c * 4 + k });
      }
    }
    const before = new Map(this.moored.map((b) => [b.s, b]));
    this.moored = spots.slice(0, MOORED).map((s) => {
      const b = before.get(s.id) ?? this.make(hash(s.id, 8) < 0.55 ? 'sampan' : 'skiff', hash(s.id, 4), null);
      return Object.assign(b, { x: s.x, z: s.z, yaw: s.yaw, s: s.id });
    });
  }

  update(dt: number, tier: number, emitters: Emitter[], view: View): void {
    if (this.planning?.next().done) this.planning = null;
    const night = G.night.value;
    for (const b of this.moving) this.sail(b, dt);
    this.drift(dt, tier === 4 && night > 0.45);
    const counts: Record<BoatModel, number> = { sampan: 0, barge: 0, foil: 0, skiff: 0, lantern: 0 };
    for (const f of Object.values(this.fleets)) f.begin();
    this.crew.length = 0;
    for (const list of [this.moving, this.moored, this.lanterns])
      for (const b of list) {
        b.presence = Math.min(1, b.presence + dt * 0.7);
        const hull = HULLS[b.model];
        const { half, beam } = hull;
        const { water } = this.engine;
        const key = counts[b.model]++;
        if (b.helm) this.crew.push(b.helm);
        if (night > 0.3 && b.model !== 'lantern') {
          const k = (b.model === 'sampan' ? 4 : 3) * night;
          emitters.push({ x: b.x, y: b.heave.value + hull.draught + 1.6, z: b.z, r: b.glow[0]! * k, g: b.glow[1]! * k, b: b.glow[2]! * k, mode: 0 });
        }
        if (!view.sees(b.x, 1, b.z, half + 4)) {
          this.fleets[b.model].forget(key);
          continue;
        }
        const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
        const bow = water.heightAt(b.x + s * half, b.z + c * half);
        const tiny = b.model === 'lantern';
        const stern = tiny ? bow : water.heightAt(b.x - s * half, b.z - c * half);
        const left = tiny ? bow : water.heightAt(b.x + c * beam, b.z - s * beam);
        const right = tiny ? bow : water.heightAt(b.x - c * beam, b.z + s * beam);
        // A hull is a damped spring on the water: small boats bob, freight barely stirs.
        const quick = b.model === 'barge' ? 1.6 : 4.5;
        const lift = b.model === 'foil' ? 1.35 * Math.min(1, b.speed / 11) : 0;
        const y = b.heave.update((bow + stern + left + right) / 4 + lift, dt, quick, 0.5);
        const pitch = b.pitch.update(Math.atan2(bow - stern, half * 2) * (lift > 0.6 ? 0.25 : 1) + b.speed * (b.model === 'foil' ? 0.004 : 0.014), dt, quick, 0.4);
        const heel = b.model === 'foil' ? -0.32 : 0.12;
        const roll = b.roll.update(Math.atan2(left - right, beam * 2) * 0.8 + b.turn * heel, dt, quick, 0.35);
        const sway = b.route ? 0 : Math.sin(G.time.value * 0.45 + b.seed * 30) * 0.12;
        const grow = b.presence * b.presence * (3 - 2 * b.presence);
        attitude(this.m, b.x + c * sway, y + hull.draught, b.z - s * sway, b.yaw + sway * 0.25, pitch, roll, b.size * grow);
        this.fleets[b.model].add(key, this.m, b.body, b.accent, b.glow, b.seed, b.route || b.model === 'lantern' ? 1 : 0.75);
        if (b.helm && (b.model === 'sampan' || b.model === 'skiff')) {
          const { x, y: at, z } = this.spot.set(0, HELM[b.model].y, HELM[b.model].z).applyMatrix4(this.m);
          Object.assign(b.helm, { x, y: at, z, yaw: b.yaw + sway * 0.25 });
        }
      }
    for (const f of Object.values(this.fleets)) f.end();
  }

  private sail(b: Boat, dt: number): void {
    const { p, q } = this;
    const route = b.route!;
    if (b.model === 'skiff' && b.linger <= 0 && this.rng.chance(dt * 0.03)) b.linger = 5 + this.rng.next() * 8;
    b.linger -= dt;
    route.sample(b.s + 6, q);
    route.sample(b.s, p);
    const heading = Math.atan2(q.x - p.x, q.z - p.z);
    const off = wrap(heading - b.yaw);
    let want = b.linger > 0 ? 0 : b.cruise * (1 - 0.5 * Math.min(1, Math.abs(off) * 1.4));
    // Give way to a boat ahead.
    for (const o of this.moving) {
      if (o === b) continue;
      const ox = o.x - b.x;
      const oz = o.z - b.z;
      const d = Math.hypot(ox, oz);
      const reach = HULLS[b.model].half + HULLS[o.model].half + 4;
      if (d < reach && ox * Math.sin(b.yaw) + oz * Math.cos(b.yaw) > 0.6 * d && b.seed > o.seed) want *= Math.max(0, (d - reach * 0.6) / (reach * 0.4));
    }
    b.speed += (want - b.speed) * (1 - Math.exp(-dt * (b.model === 'barge' ? 0.25 : 0.6)));
    b.s = (b.s + b.speed * dt) % route.length;
    const rate = b.model === 'barge' ? 0.4 : 1.1;
    const turn = Math.max(-rate, Math.min(rate, off * 1.2)) * Math.min(1, 0.15 + b.speed / b.cruise);
    b.turn += (turn - b.turn) * (1 - Math.exp(-dt * 2));
    b.yaw = wrap(b.yaw + b.turn * dt);
    const k = Math.exp(-dt * 0.35);
    b.dx *= k;
    b.dz *= k;
    route.sample(b.s, p);
    b.x = p.x + b.dx;
    b.z = p.z + b.dz;
    b.wake += b.speed * dt;
    const { half, beam } = HULLS[b.model];
    if (b.wake > Math.max(0.9, beam * 0.9) && b.speed > 0.5) {
      b.wake = 0;
      const power = Math.min(0.55, 0.05 + b.speed * 0.035 + beam * 0.05);
      const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      const { water, weather } = this.engine;
      for (const side of [-1, 1]) water.splash(b.x + s * half * 0.8 + c * beam * side * 0.8, b.z + c * half * 0.8 - s * beam * side * 0.8, power * 0.6);
      water.splash(b.x - s * half, b.z - c * half, power);
      if (b.model === 'foil' && b.speed > 8 && this.rng.chance(0.3)) weather.burst('spray', b.x - s * half, 0.3, b.z - c * half, 0xcfe8ff);
    }
  }

  /** Festival night: paper boats drift on the ebb around the city. */
  private drift(dt: number, lit: boolean): void {
    const { chart, lanterns, rng } = this;
    if (lit && lanterns.length < FLOATS && rng.chance(0.3)) {
      const a = rng.next() * Math.PI * 2;
      const r = chart.radius * rng.range(0.3, 1.25) + 5;
      const [x, z] = [chart.cx + Math.cos(a) * r, chart.cz + Math.sin(a) * r];
      const room = chart.seaRoom(x, z);
      if (room > 4 && room < 40) lanterns.push(Object.assign(this.make('lantern', rng.next(), null), { x, z, yaw: a }));
    }
    for (let i = lanterns.length - 1; i >= 0; i--) {
      const b = lanterns[i]!;
      if (!lit) b.presence -= dt * 1.1;
      const wind = G.wind.value;
      const t = G.time.value * 0.1 + b.seed * 20;
      let vx = wind.x * 0.07 + Math.sin(t) * 0.16;
      let vz = wind.y * 0.07 + Math.cos(t * 1.3) * 0.16;
      // Slide along the shore rather than onto it.
      const gx = chart.seaRoom(b.x + 5, b.z) - chart.seaRoom(b.x - 5, b.z);
      const gz = chart.seaRoom(b.x, b.z + 5) - chart.seaRoom(b.x, b.z - 5);
      if (chart.seaRoom(b.x, b.z) <= 5) {
        const l = Math.hypot(gx, gz) || 1;
        vx += (gx / l) * 0.5;
        vz += (gz / l) * 0.5;
      }
      b.x += vx * dt;
      b.z += vz * dt;
      b.yaw = wrap(b.yaw + Math.sin(t * 2) * 0.1 * dt);
      if (b.presence < -0.05 || chart.seaRoom(b.x, b.z) > 70) lanterns.splice(i, 1);
    }
  }
}
