import { Matrix4 } from 'three/webgpu';
import { type ContactShadows, type Emitter, type Engine, Fleet, FLYERS, flyerGeometry, G, linear, TRAIL_POINTS, Trails } from '../../engine';
import { Rng } from '../../model';
import type { Anchor } from '../formations/anchors';
import { attitude, hermite, type Point, smooth, Spring, wrap } from './motion';
import { type Chart, loop, type Route } from './routes';

const MAX = 84;
/** Trail samples are laid this far apart. */
const CRUMB = 1.5;

interface Flyer {
  key: number;
  model: number;
  body: readonly number[];
  accent: readonly number[];
  glow: readonly number[];
  seed: number;
  lane: number;
  /** Distance along the lane. */
  s: number;
  speed: number;
  cruise: number;
  side: number;
  lift: number;
  /** Leftover of the last lane, fading out, so replanning never snaps. */
  dx: number;
  dy: number;
  dz: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  roll: Spring;
  pitch: Spring;
  presence: number;
  /** Set for shuttles that serve a landing pad. */
  pad: Anchor | null;
  phase: 'cruise' | 'approach' | 'parked' | 'depart';
  t: number;
  from: Point;
  fv: Point;
  crumbs: Float32Array;
  crumbed: number;
}

interface Lane {
  route: Route;
  altitude: number;
  clockwise: boolean;
}

const PAINTS: readonly (readonly [body: number, accent: number])[] = [[0xe0a526, 0x1a1c20], [0xd9d6cc, 0xc2402f], [0x2d333d, 0x47c7d8], [0x8c2f35, 0xe8dcc8], [0x2c5f66, 0xe8b04a], [0x6a4a86, 0xd8d0e8], [0x9aa3a8, 0x2c3640], [0xc85a2a, 0x20242a]];
const GLOWS = [0x46e8ff, 0xff4fa0, 0xffb347, 0xa06aff, 0x7dffb0];

/** Flying cars on lanes threaded between the towers. */
export class Traffic {
  private readonly fleets: Fleet[];
  private readonly trails: Trails;
  private readonly flyers: Flyer[] = [];
  private lanes: Lane[] = [];
  private planning: Generator<void, void> | null = null;
  private readonly free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
  private readonly rng = new Rng(99);
  private pads: Anchor[] = [];
  private readonly m = new Matrix4();
  private readonly p: Point = { x: 0, y: 0, z: 0 };
  private readonly q: Point = { x: 0, y: 0, z: 0 };

  constructor(
    engine: Engine,
    private readonly chart: Chart,
  ) {
    this.fleets = FLYERS.map((f) => new Fleet(engine.scene, engine.gi, flyerGeometry[f](), MAX, `flyer:${f}`, true));
    this.trails = new Trails(engine.scene, engine.fog, MAX);
  }

  /** Draw new lanes for the city as it is now, a little each frame. */
  replan(tier: number, places: readonly Anchor[]): void {
    this.pads = places.filter((a) => a.kind === 'pad');
    for (const f of this.flyers) if (f.pad) f.pad = this.pads.find((p) => p.id === f.pad!.id) ?? null;
    this.planning = this.plan(tier);
  }

  private *plan(tier: number): Generator<void, void> {
    const { chart } = this;
    const count = [0, 0, 2, 6, 7][tier]!;
    const next: Lane[] = [];
    const rng = new Rng(17);
    const tall = Math.max(16, chart.height);
    for (let i = 0; i < count; i++) {
      const inner = i % 2 === 0;
      const altitude = Math.min(tall + 8, 13 + i * Math.min(9, Math.max(5, (tall - 8) / count)));
      const radius = Math.max(22, chart.radius) * (inner ? 0.5 + 0.08 * (i % 3) : 0.95);
      const clockwise = i % 4 < 2;
      const roll = rng.next() * 6.28;
      for (let attempt = 0; attempt < 2; attempt++) {
        const stops = loop(rng, chart.cx, chart.cz, radius + attempt * 14, 5, inner ? 0.35 : 0.12, clockwise);
        const cost = chart.skyCost(altitude);
        yield;
        const route = yield* chart.plan(cost, stops, (_x, _z, t) => altitude + 1.6 * Math.sin(t * Math.PI * 4 + roll));
        if (route && route.length > 60) {
          next.push({ route, altitude, clockwise });
          break;
        }
      }
    }
    this.adopt(next);
  }

  private adopt(lanes: Lane[]): void {
    this.lanes = lanes;
    for (const f of this.flyers) {
      if (!lanes.length) continue;
      f.lane %= lanes.length;
      const { route } = lanes[f.lane]!;
      f.s = route.nearest(f.x, f.z);
      route.sample(f.s, this.p);
      if (f.phase === 'cruise') Object.assign(f, { dx: f.x - this.p.x, dy: f.y - this.p.y, dz: f.z - this.p.z });
    }
  }

  private add(lane: number, pad: Anchor | null): void {
    const key = this.free.pop();
    if (key === undefined) return;
    const r = this.rng;
    const { route } = this.lanes[lane]!;
    const [body, accent] = r.pick(PAINTS);
    const model = pad ? 0 : r.chance(0.4) ? 0 : r.chance(0.4) ? 2 : r.chance(0.6) ? 1 : 3;
    const s = r.next() * route.length;
    const f: Flyer = {
      key,
      model,
      body: linear(model === 0 && r.chance(0.6) ? 0xe0a526 : body),
      accent: linear(accent),
      glow: linear(r.pick(GLOWS)),
      seed: r.next(),
      lane,
      s,
      speed: 0,
      cruise: [12, 10.5, 17, 9][model]! * r.range(0.9, 1.12),
      side: r.range(-1.6, 1.6),
      lift: r.range(-1.1, 1.1),
      dx: 0,
      dy: 0,
      dz: 0,
      ...this.p,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      roll: new Spring(),
      pitch: new Spring(),
      presence: 0,
      pad,
      phase: 'cruise',
      t: r.range(5, 25),
      from: { x: 0, y: 0, z: 0 },
      fv: { x: 0, y: 0, z: 0 },
      crumbs: new Float32Array(TRAIL_POINTS * 3),
      crumbed: 0,
    };
    f.speed = f.cruise;
    this.onLane(f, f.s, this.p);
    Object.assign(f, this.p);
    this.onLane(f, f.s + 1, this.q);
    f.yaw = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z);
    for (let i = 0; i < TRAIL_POINTS; i++) f.crumbs.set([f.x, f.y, f.z], i * 3);
    this.fleets[model]!.forget(key);
    this.flyers.push(f);
  }

  /** Lane position with this driver's own offset. */
  private onLane(f: Flyer, s: number, out: Point): void {
    const { route } = this.lanes[f.lane]!;
    route.sample(s + 1.5, out);
    const [ax, az] = [out.x, out.z];
    route.sample(s, out);
    const l = Math.hypot(ax - out.x, az - out.z) || 1;
    out.x += ((az - out.z) / l) * f.side;
    out.z -= ((ax - out.x) / l) * f.side;
    out.y += f.lift;
  }

  update(dt: number, tier: number, emitters: Emitter[], contact: ContactShadows): void {
    // One planning step per frame.
    if (this.planning?.next().done) this.planning = null;
    const { flyers, lanes, rng } = this;
    const night = G.night.value;
    const share = G.hour.value > 1.5 && G.hour.value < 5.5 ? 0.4 : 1;
    const per = [0, 0, 7, 11, 11][tier]!;
    const goal = Math.min(MAX - 6, Math.round(lanes.length * per * share));
    const shuttles = Math.min(6, this.pads.length);
    if (lanes.length) {
      if (flyers.length < goal + shuttles && rng.chance(0.2)) this.add(rng.int(lanes.length), null);
      for (const pad of this.pads.slice(0, 6)) if (!flyers.some((f) => f.pad?.id === pad.id)) this.add(this.closest(pad), pad);
    }
    let surplus = lanes.length ? flyers.length - goal - shuttles : flyers.length;
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]!;
      const leaving = surplus > 0 && !f.pad && f.phase === 'cruise';
      if (leaving) surplus--;
      f.presence = Math.max(0, Math.min(1, f.presence + (leaving ? -dt : dt) * 0.8));
      if (leaving && f.presence === 0) {
        this.free.push(f.key);
        flyers.splice(i, 1);
        continue;
      }
      if (lanes.length) this.steer(f, dt);
    }

    for (const f of this.fleets) f.begin();
    for (let i = 0; i < flyers.length; i++) {
      const f = flyers[i]!;
      const bob = Math.sin(G.time.value * 1.7 + f.seed * 40) * 0.09 * (f.phase === 'parked' ? 0.1 : 1);
      attitude(this.m, f.x, f.y + bob - 0.6, f.z, f.yaw, f.pitch.value, f.roll.value, 0.92 * smooth(f.presence));
      const idle = f.phase === 'parked' ? 0.35 : 1;
      this.fleets[f.model]!.add(f.key, this.m, f.body, f.accent, f.glow, f.seed, f.presence * idle);
      const near = f.pad ? f.y - f.pad.y : 99;
      if (near < 9) contact.add(f.pad!.x, f.pad!.y, f.pad!.z, f.yaw, 1.7, 2.8, 0.55 * (1 - near / 9));
      this.streak(i, f, night * idle);
      if (night > 0.3 && f.presence > 0.5) {
        const k = 5 * night * idle;
        emitters.push({ x: f.x, y: f.y - 0.9, z: f.z, r: f.glow[0]! * k, g: f.glow[1]! * k, b: f.glow[2]! * k, mode: 0 });
        const h = 7 * night * idle;
        emitters.push({ x: f.x + Math.sin(f.yaw) * 4, y: f.y - 0.6, z: f.z + Math.cos(f.yaw) * 4, r: h, g: h * 0.85, b: h * 0.62, mode: 0 });
      }
    }
    for (const f of this.fleets) f.end();
    this.trails.end(flyers.length);
  }

  private closest(pad: Anchor): number {
    let best = 0;
    let bd = 1e9;
    this.lanes.forEach((l, i) => {
      l.route.sample(l.route.nearest(pad.x, pad.z), this.p);
      const d = Math.hypot(this.p.x - pad.x, this.p.z - pad.z) + Math.abs(l.altitude - pad.y - 8) * 0.8;
      if (d < bd) [bd, best] = [d, i];
    });
    return best;
  }

  private steer(f: Flyer, dt: number): void {
    const { p, q } = this;
    const [ox, oy, oz] = [f.x, f.y, f.z];
    const { route } = this.lanes[f.lane]!;
    let want = f.cruise;
    if (f.phase === 'cruise') {
      // Hold back from whoever is in front.
      for (const o of this.flyers) {
        if (o === f || o.lane !== f.lane || o.phase !== 'cruise') continue;
        const gap = (o.s - f.s + route.length) % route.length;
        if (gap < 13 && Math.abs(o.side - f.side) < 2.4) want = Math.min(want, o.speed * Math.max(0.2, (gap - 4) / 9));
      }
      // Ease off into tight bends.
      this.onLane(f, f.s + 9, p);
      const ahead = Math.abs(wrap(Math.atan2(p.x - f.x, p.z - f.z) - f.yaw));
      want *= 1 - 0.45 * Math.min(1, ahead);
      f.speed += (want - f.speed) * (1 - Math.exp(-dt * 1.4));
      f.s = (f.s + f.speed * dt) % route.length;
      this.onLane(f, f.s, p);
      const k = Math.exp(-dt * 0.9);
      f.dx *= k;
      f.dy *= k;
      f.dz *= k;
      f.x = p.x + f.dx;
      f.y = p.y + f.dy;
      f.z = p.z + f.dz;
      if (f.pad) {
        f.t -= dt;
        const near = Math.hypot(f.x - f.pad.x, f.z - f.pad.z);
        if (f.t <= 0 && (near < 34 || f.t < -25)) this.begin(f, 'approach');
      }
    } else if (f.pad) {
      f.t += dt;
      const { pad } = f;
      if (f.phase === 'approach') {
        const over: Point = { x: pad.x, y: pad.y + 6, z: pad.z };
        const time = 3 + Math.hypot(f.from.x - pad.x, f.from.z - pad.z) / 9;
        if (f.t < time) {
          const t = f.t / time;
          // Slows to a hover: the curve's end speed is zero.
          hermite(f.from, { x: f.fv.x * time, y: f.fv.y * time, z: f.fv.z * time }, over, { x: 0, y: -1, z: 0 }, t, q);
          const clear = this.chart.roofAlong(f.from.x, f.from.z, pad.x, pad.z) + 4;
          q.y = Math.max(q.y, Math.min(clear, q.y + Math.sin(t * Math.PI) * 12));
        } else {
          const t = smooth((f.t - time) / 3.2);
          Object.assign(q, { x: pad.x, y: pad.y + 0.6 + 5.4 * (1 - t), z: pad.z });
          if (f.t > time + 3.2) {
            f.phase = 'parked';
            f.t = -7 - f.seed * 9;
          }
        }
        Object.assign(f, q);
      } else if (f.phase === 'parked') {
        f.y = pad.y + 0.6;
        if (f.t > 0) this.begin(f, 'depart');
      } else {
        const up = smooth(f.t / 2.6);
        if (f.t < 2.6) Object.assign(f, { x: pad.x, y: pad.y + 0.6 + 7 * up, z: pad.z });
        else {
          const time = 5;
          const t = (f.t - 2.6) / time;
          const s = route.nearest(pad.x, pad.z) + 34;
          this.onLane(f, s + (t - 1) * 0, p);
          this.onLane(f, s + 1, q);
          const end = { x: (q.x - p.x) * f.cruise * time, y: 0, z: (q.z - p.z) * f.cruise * time };
          hermite({ x: pad.x, y: pad.y + 7.6, z: pad.z }, { x: 0, y: 4, z: 0 }, p, end, Math.min(1, t), f);
          if (t >= 1) {
            Object.assign(f, { phase: 'cruise', s, dx: 0, dy: 0, dz: 0, speed: f.cruise, t: 22 + f.seed * 30 });
          }
        }
      }
    } else Object.assign(f, { phase: 'cruise', dx: f.x - ox, dy: 0, dz: f.z - oz });

    // Attitude follows from the motion itself: nose along the path, roll from lateral pull, pitch from thrust.
    const vx = (f.x - ox) / dt;
    const vy = (f.y - oy) / dt;
    const vz = (f.z - oz) / dt;
    const k = 1 - Math.exp(-dt * 6);
    const ax = (vx - f.vx) * 6;
    const az = (vz - f.vz) * 6;
    f.vx += (vx - f.vx) * k;
    f.vy += (vy - f.vy) * k;
    f.vz += (vz - f.vz) * k;
    const flat = Math.hypot(f.vx, f.vz);
    if (flat > 0.8) f.yaw = wrap(f.yaw + wrap(Math.atan2(f.vx, f.vz) - f.yaw) * (1 - Math.exp(-dt * Math.min(7, flat))));
    const pull = ax * Math.cos(f.yaw) - az * Math.sin(f.yaw);
    const push = ax * Math.sin(f.yaw) + az * Math.cos(f.yaw);
    f.roll.update(Math.max(-0.75, Math.min(0.75, -pull * 0.075)), dt, 5, 0.75);
    f.pitch.update(Math.max(-0.35, Math.min(0.35, Math.atan2(f.vy, Math.max(4, flat)) * 0.8 - push * 0.02)), dt, 5, 0.8);
  }

  private begin(f: Flyer, phase: 'approach' | 'depart'): void {
    f.phase = phase;
    f.t = 0;
    f.from = { x: f.x, y: f.y, z: f.z };
    f.fv = { x: f.vx, y: f.vy, z: f.vz };
  }

  /** Ribbon along the last few metres of the tail light. */
  private streak(i: number, f: Flyer, power: number): void {
    const { crumbs: c } = f;
    const back = f.model === 3 ? 4 : 2;
    const tx = f.x - Math.sin(f.yaw) * back;
    const ty = f.y;
    const tz = f.z - Math.cos(f.yaw) * back;
    const step = Math.hypot(tx - c[0]!, ty - c[1]!, tz - c[2]!);
    if (step > CRUMB) {
      c.copyWithin(3, 0, (TRAIL_POINTS - 1) * 3);
      c[0] = tx;
      c[1] = ty;
      c[2] = tz;
    }
    const out = this.trails.points;
    const o = i * TRAIL_POINTS * 4;
    const slide = Math.min(1, step > CRUMB ? 0 : step / CRUMB);
    for (let j = 0; j < TRAIL_POINTS; j++) {
      const a = Math.max(0, j - 1) * 3;
      const b = j * 3;
      // Head follows the car; the rest glides between crumbs instead of hopping.
      out[o + j * 4] = j ? c[b]! + (c[a]! - c[b]!) * slide : tx;
      out[o + j * 4 + 1] = j ? c[b + 1]! + (c[a + 1]! - c[b + 1]!) * slide : ty;
      out[o + j * 4 + 2] = j ? c[b + 2]! + (c[a + 2]! - c[b + 2]!) * slide : tz;
      out[o + j * 4 + 3] = 0.2 * (1 - (j / TRAIL_POINTS) * 0.7);
    }
    const col = this.trails.colors;
    col[i * 4] = 1.0 * 0.7 + f.glow[0]! * 0.35;
    col[i * 4 + 1] = 0.06 + f.glow[1]! * 0.35;
    col[i * 4 + 2] = 0.05 + f.glow[2]! * 0.35;
    col[i * 4 + 3] = 1.5 * f.presence * power * Math.min(1, Math.hypot(f.vx, f.vz) / 10);
  }
}
