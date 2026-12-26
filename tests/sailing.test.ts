import { Vector3 } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LEVELS, Rng } from '../src/model';
import type { Boat } from '../src/scene/life/boats';
import type { Hull } from '../src/scene/life/hulls';
import { grid, Harbour } from './afloat';

vi.setConfig({ hookTimeout: 240_000 });

/** Two and a half minutes at one town; ten at three with `npm run test:long`. */
const { LONG } = process.env;
const SECONDS = LONG ? 600 : 150;
const TOWNS = LONG ? (['metropolis', 'title', 'formations'] as const) : (['metropolis'] as const);
const DT = 1 / 30;
/** Frames between two looks at who is close to what. */
const LOOK = 10;
const DEG = 180 / Math.PI;

/** What hulls of that size do at most: degrees a second round, metres a second squared ahead and to the side, degrees of heel; and what rolls and heaves them: least seconds from side to side and back. */
const LIMITS: Record<Hull, { turn: number; surge: number; sway: number; heel: number; period: number }> = {
  sampan: { turn: 12, surge: 0.45, sway: 0.35, heel: 9, period: 2 },
  waterTaxi: { turn: 13, surge: 0.85, sway: 0.8, heel: 8, period: 2.2 },
  tug: { turn: 9.5, surge: 0.4, sway: 0.55, heel: 5, period: 3 },
  ferry: { turn: 5.5, surge: 0.2, sway: 0.35, heel: 4, period: 4 },
  barge: { turn: 3, surge: 0.1, sway: 0.15, heel: 3, period: 4 },
};

/** Counts how long a value takes from one rise through its mean to the next. */
class Beat {
  private mean = 0;
  private was = 0;
  private n = 0;
  private from = 0;
  private beats = 0;
  private time = 0;
  square = 0;
  add(v: number): void {
    this.n++;
    this.mean += (v - this.mean) * Math.max(1 / this.n, 0.002);
    const now = v - this.mean;
    this.square += now * now;
    if (this.was < 0 && now >= 0 && this.n > 300) {
      if (this.from) {
        this.beats++;
        this.time += (this.n - this.from) * DT;
      }
      this.from = this.n;
    }
    this.was = now;
  }
  get period(): number {
    return this.time / Math.max(1, this.beats);
  }
  get rms(): number {
    return Math.sqrt(this.square / this.n);
  }
}

interface Trace {
  boat: Boat;
  /** Time and metres on its way, without what it spends at a berth. */
  seconds: number;
  run: number;
  x: number; z: number; yaw: number;
  vx: number; vz: number; rate: number;
  surge: number; sway: number; spin: number;
  most: { turn: number; surge: number; sway: number; spin: number; heel: number; drift: number };
  /** Seconds in which it slid outwards or inwards in a turn. */
  out: number;
  in: number;
  heave: Beat;
  roll: Beat;
  /** The least it was away from others. */
  near: number;
  ashore: number;
}

/** Points along the keel. */
const KEEL = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9];

describe.each(TOWNS)('on the water at the %s', (town) => {
  const traces = new Map<Boat, Trace>();
  /** Those who came towards each other, by the side on which they passed. */
  const passed = { port: 0, starboard: 0 };
  const wakes = { still: 0, moving: 0 };
  /** Metres a second sideways and ahead at which they came to rest at the steps. */
  const touches: number[] = [];
  let sails = 0;

  beforeAll(() => {
    const harbour = new Harbour(town, 4);
    const [f, l, p] = [new Vector3(), new Vector3(), new Vector3()];
    const met = new Map<string, number>();
    harbour.stirred = (x, z, power) => {
      const by = harbour.fleet.reduce((a, b) => (Math.hypot(a.pose.x - x, a.pose.z - z) < Math.hypot(b.pose.x - x, b.pose.z - z) ? a : b));
      if (Math.hypot(by.ship.ahead, by.ship.aside) < 0.05 && Math.abs(by.ship.power) < 0.05 && power > 0.03) wakes.still++;
      else wakes.moving++;
    };
    const lay = new Map<Boat, boolean>();
    let frame = 0;
    harbour.run(SECONDS, () => {
      const looks = frame++ % LOOK === 0;
      for (const boat of harbour.fleet) {
        if (boat.berth !== null && frame > 1 && !looks) continue;
        const m = boat.craft.matrix;
        p.setFromMatrixPosition(m);
        f.set(0, 0, 1).transformDirection(m);
        l.set(1, 0, 0).transformDirection(m);
        const yaw = Math.atan2(f.x, f.z);
        const t = traces.get(boat);
        if (!t) {
          traces.set(boat, { boat, seconds: 0, x: p.x, z: p.z, yaw, vx: NaN, vz: NaN, rate: NaN, surge: 0, sway: 0, spin: 0, most: { turn: 0, surge: 0, sway: 0, spin: 0, heel: 0, drift: 0 }, out: 0, in: 0, heave: new Beat(), roll: new Beat(), run: 0, near: Infinity, ashore: 0 });
          continue;
        }
        const [vx, vz] = [(p.x - t.x) / DT, (p.z - t.z) / DT];
        const rate = Math.atan2(Math.sin(yaw - t.yaw), Math.cos(yaw - t.yaw)) / DT;
        const { most } = t;
        if (!Number.isNaN(t.vx)) {
          const [ax, az] = [(vx - t.vx) / DT, (vz - t.vz) / DT];
          t.surge += ((ax * f.x + az * f.z) - t.surge) * 0.2;
          t.sway += ((ax * l.x + az * l.z) - t.sway) * 0.2;
          t.spin += ((rate - t.rate) / DT - t.spin) * 0.2;
          most.surge = Math.max(most.surge, Math.abs(t.surge));
          most.sway = Math.max(most.sway, Math.abs(t.sway));
          most.spin = Math.max(most.spin, Math.abs(t.spin) * DEG);
        }
        most.turn = Math.max(most.turn, Math.abs(rate) * DEG);
        most.heel = Math.max(most.heel, Math.abs(Math.asin(l.y)) * DEG);
        t.heave.add(p.y);
        t.roll.add(l.y);
        const speed = Math.hypot(vx, vz);
        if (boat.legs[0]?.do === 'sail') {
          t.seconds += DT;
          t.run += speed * DT;
        }
        const aside = vx * l.x + vz * l.z;
        if (speed > 1.2) most.drift = Math.max(most.drift, Math.abs(Math.asin(aside / speed)) * DEG);
        if (speed > 1.2 && Math.abs(rate) * DEG > 1.2) t[aside * rate < 0 ? 'out' : 'in'] += DT;
        Object.assign(t, { x: p.x, z: p.z, yaw, vx, vz, rate });
        const lies = boat.legs[0]?.do === 'lie';
        if (lies && !lay.get(boat)) touches.push(speed);
        if (!lies && lay.get(boat)) sails++;
        lay.set(boat, lies);
        if (!looks) continue;
        const { length, beam } = boat.build.how;
        for (const k of KEEL) for (const side of k > 0.7 || k < -0.7 ? [0] : [-1, 1]) {
          const cell = grid.cellAt(p.x + f.x * k * (length / 2) + l.x * side * (beam / 2), p.z + f.z * k * (length / 2) + l.z * side * (beam / 2));
          if (cell >= 0 && harbour.town.has(cell, 0)) t.ashore++;
        }
        if (boat.berth !== null || boat.craft.presence < 1) continue;
        for (const o of harbour.fleet) {
          if (o === boat || o.craft.presence < 1) continue;
          const [dx, dz] = [o.pose.x - p.x, o.pose.z - p.z];
          if (Math.hypot(dx, dz) > 40) continue;
          const their = o.build.how;
          for (const i of KEEL) for (const j of KEEL) {
            const [a, b] = [i * (length - beam) * 0.5, j * (their.length - their.beam) * 0.5];
            const d = Math.hypot(dx + Math.sin(o.pose.yaw) * b - f.x * a, dz + Math.cos(o.pose.yaw) * b - f.z * a) - (beam + their.beam) / 2;
            t.near = Math.min(t.near, d);
          }
          // They come towards each other, and are abeam now.
          const against = Math.cos(o.pose.yaw - yaw) < -0.5;
          const front = dx * f.x + dz * f.z;
          const pair = `${traces.get(boat)!.boat.craft.seed}/${o.craft.seed}`;
          if (against && (met.get(pair) ?? -1) > 0 && front <= 0 && speed > 0.8 && o.ship.ahead > 0.8) passed[dx * l.x + dz * l.z > 0 ? 'port' : 'starboard']++;
          met.set(pair, front);
        }
      }
    }, DT);
  });

  const sailing = (): Trace[] => [...traces.values()].filter((t) => t.boat.berth === null);
  const all = (say: (t: Trace) => number, limit: (t: Trace) => number): void => {
    for (const t of sailing()) expect(say(t), t.boat.hull).toBeLessThanOrEqual(limit(t));
  };

  it('has every hull under way', () => {
    expect(new Set(sailing().map((t) => t.boat.hull))).toEqual(new Set(Object.keys(LIMITS)));
    for (const t of sailing()) expect(t.run / t.seconds, t.boat.hull).toBeGreaterThan(t.boat.build.cruise * 0.45);
  });
  it('turns no faster than a rudder can turn a hull, and never all at once', () => {
    all((t) => t.most.turn, (t) => LIMITS[t.boat.hull].turn);
    all((t) => t.most.spin, (t) => LIMITS[t.boat.hull].turn * 0.75);
  });
  it('gathers and loses way by its engines, and is pushed aside no more than people can stand', () => {
    all((t) => t.most.surge, (t) => LIMITS[t.boat.hull].surge);
    all((t) => t.most.sway, (t) => LIMITS[t.boat.hull].sway);
  });
  it('slides outwards in a turn with the bow in it, a few degrees', () => {
    for (const t of sailing()) {
      expect(t.most.drift, t.boat.hull).toBeGreaterThan(1.5);
      expect(t.most.drift, t.boat.hull).toBeLessThan(10);
      expect(t.out, t.boat.hull).toBeGreaterThan(t.in * 6);
    }
  });
  it('heels, heaves and rolls at its own pace: small hulls lively, large ones hardly', () => {
    all((t) => t.most.heel, (t) => LIMITS[t.boat.hull].heel);
    for (const t of sailing()) {
      expect(t.heave.period, `${t.boat.hull} heaves`).toBeGreaterThan(LIMITS[t.boat.hull].period);
      expect(t.roll.period, `${t.boat.hull} rolls`).toBeGreaterThan(LIMITS[t.boat.hull].period);
      expect(t.heave.period, `${t.boat.hull} heaves`).toBeLessThan(12);
    }
    const mean = (hull: Hull, of: 'heave' | 'roll') => sailing().filter((t) => t.boat.hull === hull).reduce((sum, t, _, all) => sum + t[of].rms / all.length, 0);
    for (const of of ['heave', 'roll'] as const) expect(mean('ferry', of), of).toBeLessThan(mean('sampan', of) * (LONG ? 0.85 : 1));
  });
  it('stays afloat and clear of the others', () => {
    for (const t of traces.values()) expect(t.ashore, t.boat.hull).toBe(0);
    for (const t of sailing()) expect(t.near, t.boat.hull).toBeGreaterThan(0.5);
  });
  it('passes port to port', () => {
    expect(passed.port).toBeGreaterThan(4);
    expect(passed.port).toBeGreaterThan(passed.starboard * 4);
  });
  it('comes alongside gently, and leaves again', () => {
    for (const v of touches) expect(v).toBeLessThan(0.15);
    // The islets have no steps with room for a boat.
    if (town === 'formations') return;
    expect(touches.length).toBeGreaterThan(0);
    if (LONG) expect(sails).toBeGreaterThan(0);
  });
  it('leaves no wake where it lies still', () => {
    expect(wakes.moving).toBeGreaterThan(1000);
    expect(wakes.still).toBe(0);
  });
});

it('finds ways round small and odd towns, or stays away', () => {
  const rng = new Rng(3);
  for (let k = 0; k < 8; k++) {
    const rooms = new Uint8Array(grid.cellCount * LEVELS);
    const [x, z] = [rng.range(-70, 70), rng.range(-70, 70)];
    for (let c = 0; c < grid.cellCount; c++) if (Math.hypot(grid.centers[c * 2]! - x, grid.centers[c * 2 + 1]! - z) < 4 + k * 5 && rng.chance(0.75)) rooms[c * LEVELS] = 1;
    const harbour = new Harbour(rooms, 4);
    harbour.run(8);
    for (const b of harbour.fleet) expect(harbour.town.top(Math.max(0, grid.cellAt(b.pose.x, b.pose.z))), b.hull).toBeLessThan(0);
  }
});
