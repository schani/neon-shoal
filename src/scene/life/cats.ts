import { type Beasts, Fur, G, linear, pawStrideOf } from '../../engine';
import { groundAt, hash, nodeCell, type NodeId, nodeLevel, Rng, slide } from '../../model';
import type { Point } from './motion';
import { wrap } from './motion';
import { damp, facing, type World } from './world';

type Mood = 'sleep' | 'sit' | 'stretch' | 'stroll' | 'flee' | 'greet';

interface Cat extends Point {
  node: NodeId;
  /** On furniture: stays put. */
  perched: boolean;
  yaw: number;
  tx: number;
  tz: number;
  speed: number;
  turn: number;
  phase: number;
  mood: Mood;
  timer: number;
  seed: number;
  size: number;
  sit: number;
  lie: number;
  reach: number;
  wag: number;
  lookYaw: number;
  lookPitch: number;
  presence: number;
}

/** `striped` and `pale` 0..1: how strong the stripes are, how white the bib and paws. */
const COATS: readonly { base: number; light: number; mark: number; striped: number; pale: number }[] = [
  { base: 0x1d1b1b, light: 0x6b645c, mark: 0x100f0f, striped: 0, pale: 0 },
  { base: 0x5c4e3e, light: 0xa39682, mark: 0x2c241c, striped: 0.65, pale: 0.35 },
  { base: 0x565452, light: 0x9a948b, mark: 0x2a2928, striped: 0.6, pale: 0.2 },
  { base: 0x201e1f, light: 0xc9c1b4, mark: 0x121111, striped: 0, pale: 1 },
  { base: 0x8a5a34, light: 0xc4ae90, mark: 0x5b341b, striped: 0.6, pale: 0.6 },
  { base: 0x57534f, light: 0x8d877f, mark: 0x3d3a37, striped: 0.2, pale: 0 },
];
const EYES = [0xa8a038, 0xb07a24, 0x7d9a58, 0x93a03c];
export const CATS_MAX = 44;

/** Street cats: they sleep on kerbs and roofs, sit and stare, stretch, wander, and decide for themselves about people. */
export class Cats {
  private readonly cats: Cat[] = [];
  private readonly rng = new Rng(99);

  constructor(
    private readonly beasts: Beasts,
    private readonly world: World,
  ) {}

  get count(): number {
    return this.cats.length;
  }

  rebuild(tier: number): void {
    const { world, cats } = this;
    const { town, nav } = world;
    for (let i = cats.length - 1; i >= 0; i--) {
      const c = cats[i]!;
      const held = c.perched ? world.perches.some((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < 0.05) : groundAt(town, c.x, c.z, c.y) !== null;
      if (nav.region[c.node]! < 0 || !held) cats.splice(i, 1);
    }
    const goal = world.rooms < 12 ? 0 : Math.min(CATS_MAX, Math.round((3 + nav.nodes.length * 0.075) * (0.6 + 0.12 * tier)));
    cats.length = Math.min(cats.length, goal);
    const homes = world.streets.length ? [...world.streets, ...world.roofs] : [];
    for (let tries = 0; cats.length < goal && homes.length && tries < goal * 6; tries++) {
      const node = homes[this.rng.int(homes.length)]!;
      if (cats.some((c) => c.node === node)) continue;
      const cat = this.settle(node);
      if (cat) cats.push(cat);
    }
    cats.forEach((c, i) => this.dress(i, c));
  }

  /** Somewhere along an edge of the surface, looking out. */
  private settle(node: NodeId): Cat | null {
    const { town } = this.world;
    const { quads, verts, centers } = town.grid;
    const { rng } = this;
    const c = nodeCell(node);
    const y = this.world.center(node).y;
    const perch = this.world.perches.find((p) => this.world.nodeAt(p.x, p.y, p.z) === node);
    const k = rng.int(4);
    const a = quads[c * 4 + k]! * 2;
    const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
    const t = rng.range(0.25, 0.75);
    const inset = rng.range(0.18, 0.4);
    const ex = verts[a]! + (verts[b]! - verts[a]!) * t;
    const ez = verts[a + 1]! + (verts[b + 1]! - verts[a + 1]!) * t;
    let x = ex + (centers[c * 2]! - ex) * inset;
    let z = ez + (centers[c * 2 + 1]! - ez) * inset;
    if (perch) [x, z] = [perch.x, perch.z];
    else if (groundAt(town, x, z, y) !== y) return null;
    const seed = rng.next();
    const mood: Mood = rng.chance(0.45) ? 'sleep' : 'sit';
    return {
      node,
      perched: !!perch,
      x,
      y: perch?.y ?? y,
      z,
      yaw: Math.atan2(ex - x, ez - z) + rng.range(-0.7, 0.7),
      tx: x,
      tz: z,
      speed: 0,
      turn: 0,
      phase: 0,
      mood,
      timer: rng.range(4, 30),
      seed,
      size: seed < 0.15 ? 0.72 : rng.range(1.05, 1.25),
      sit: mood === 'sit' ? 1 : 0,
      lie: mood === 'sleep' ? 1 : 0,
      reach: 0,
      wag: 0,
      lookYaw: 0,
      lookPitch: 0,
      presence: 0,
    };
  }

  private dress(i: number, c: Cat): void {
    const { rig } = this.beasts;
    const coat = COATS[Math.floor(hash(Math.floor(c.seed * 1e6), 1) * COATS.length)]!;
    rig.paint(i, Fur.base, linear(coat.base), coat.striped);
    rig.paint(i, Fur.light, linear(coat.light), coat.pale);
    rig.paint(i, Fur.mark, linear(coat.mark));
    rig.paint(i, Fur.eye, linear(EYES[Math.floor(hash(Math.floor(c.seed * 1e6), 2) * EYES.length)]!));
  }

  private wander(c: Cat): void {
    const { nav, town } = this.world;
    const { rng } = this;
    c.mood = 'stroll';
    const k = rng.int(4);
    const n = rng.chance(0.6) ? nav.links[c.node * 4 + k]! : -1;
    const to = n >= 0 && nodeLevel(n) === nodeLevel(c.node) ? n : c.node;
    const { quads, verts } = town.grid;
    const cell = nodeCell(to);
    const v = quads[cell * 4 + rng.int(4)]! * 2;
    const m = this.world.center(to);
    const t = rng.range(0.1, 0.62);
    c.tx = m.x + (verts[v]! - m.x) * t;
    c.tz = m.z + (verts[v + 1]! - m.z) * t;
    c.timer = 14;
  }

  private next(c: Cat): void {
    const { rng } = this;
    const wet = G.rain.value > 0.3;
    if (c.mood === 'sleep') {
      c.mood = 'stretch';
      c.timer = 2.4;
    } else if (c.perched) {
      c.mood = rng.chance(0.5) ? 'sleep' : 'sit';
      c.timer = rng.range(12, 50);
    } else if (c.mood === 'stretch' || (c.mood === 'sit' && rng.chance(wet ? 0.8 : 0.55))) this.wander(c);
    else {
      c.mood = rng.chance(wet ? 0.15 : 0.45) ? 'sleep' : 'sit';
      c.timer = c.mood === 'sleep' ? rng.range(20, 70) : rng.range(6, 22);
    }
  }

  update(dt: number, player: Point | null): void {
    for (const c of this.cats) this.step(c, dt, player);
    const m = this.beasts.rig.motion;
    for (let i = 0; i < this.cats.length; i++) {
      const c = this.cats[i]!;
      const k = i * 20;
      m[k] = c.x;
      m[k + 1] = c.y + (c.perched ? 0 : this.world.ground.relief(c.x, c.y, c.z));
      m[k + 2] = c.z;
      m[k + 3] = c.yaw;
      m[k + 4] = c.phase;
      m[k + 5] = Math.max(c.speed, Math.min(0.25, Math.abs(c.turn) * 0.09 * (1 - c.sit) * (1 - c.lie)));
      m[k + 6] = c.turn;
      m[k + 7] = c.seed;
      m[k + 8] = c.lookYaw;
      m[k + 9] = c.lookPitch;
      m[k + 10] = c.size;
      m[k + 11] = c.presence;
      m[k + 12] = c.sit;
      m[k + 13] = c.lie;
      m[k + 14] = c.reach;
      m[k + 15] = 0;
      m[k + 16] = c.wag;
      m[k + 17] = 0;
      m[k + 18] = 0;
      m[k + 19] = c.mood === 'flee' ? 0.5 : 0;
    }
  }

  private step(c: Cat, dt: number, player: Point | null): void {
    c.presence = Math.min(1, c.presence + dt * 2);
    c.timer -= dt;
    let look = 0;
    let pitch = 0;
    const px = player ? player.x - c.x : 0;
    const pz = player ? player.z - c.z : 0;
    const pd = player && Math.abs(player.y - c.y) < 2.2 ? Math.hypot(px, pz) : 1e3;
    const friendly = c.seed > 0.45;
    if (pd < 6) {
      look = wrap(facing(px, pz) - c.yaw);
      pitch = -0.35 * Math.min(1, 2.5 / pd);
      if (Math.abs(look) > 1.5) look = 0;
      if (c.mood === 'sleep' && pd < 2.2) this.next(c);
      if (!c.perched && !friendly && pd < 1.7 && c.mood !== 'flee') {
        // Shy ones bolt, away from the feet.
        c.mood = 'flee';
        c.timer = 1.4;
        c.tx = c.x - (px / (pd || 1)) * 5;
        c.tz = c.z - (pz / (pd || 1)) * 5;
      } else if (!c.perched && friendly && pd < 4.5 && (c.mood === 'sit' || c.mood === 'stroll') && c.timer < 8) {
        c.mood = 'greet';
        c.timer = 9;
      }
    }
    if (c.mood === 'greet') {
      // Trot over, then sit by their feet looking up.
      const l = pd || 1;
      const near = pd < 1.05;
      [c.tx, c.tz] = near || pd > 9 ? [c.x, c.z] : [c.x + (px / l) * (pd - 0.8), c.z + (pz / l) * (pd - 0.8)];
      if (pd > 9 || c.timer <= 0) this.next(c);
    } else if (c.timer <= 0) this.next(c);

    const dx = c.tx - c.x;
    const dz = c.tz - c.z;
    const left = Math.hypot(dx, dz);
    const moving = c.mood === 'stroll' || c.mood === 'flee' || c.mood === 'greet';
    if (c.mood === 'stroll' && left < 0.15) this.next(c);
    let want = moving && left > 0.12 ? (c.mood === 'flee' ? 3.4 : c.mood === 'greet' ? 1.1 : 0.55) : 0;
    let off = 0;
    if (want) off = wrap(facing(dx, dz) - c.yaw);
    else if (c.mood === 'greet' && pd < 1.6) off = wrap(facing(px, pz) - c.yaw) * 0.6;
    if (Math.abs(off) > 1.2) want *= 0.3;
    if (c.lie > 0.25 || c.sit > 0.35 || c.reach > 0.3) want = 0;
    c.turn += (Math.max(-5, Math.min(5, off * 5)) - c.turn) * damp(dt, 8);
    if (!moving) c.turn *= Math.exp(-dt * 6);
    c.yaw = wrap(c.yaw + c.turn * dt);
    c.speed += (want - c.speed) * damp(dt, 5);
    if (c.speed > 0.01) {
      const { town } = this.world;
      const go = Math.min(c.speed * dt, left);
      const to = slide(town, c.x, c.z, c.y, 0.16, Math.sin(c.yaw) * go, Math.cos(c.yaw) * go, 0.4);
      // Cats do not fall off things.
      if (groundAt(town, to.x, to.z, c.y, 0.1) === c.y) {
        c.x = to.x;
        c.z = to.z;
        const node = this.world.nodeAt(c.x, c.y, c.z);
        if (node >= 0) c.node = node;
      } else {
        c.speed = 0;
        c.tx = c.x;
        c.tz = c.z;
      }
    }
    // Nor do they like water.
    [c.x, c.z] = this.world.shore(c.x, c.y, c.z) ?? [c.x, c.z];
    const gait = Math.max(c.speed, Math.min(0.25, Math.abs(c.turn) * 0.09)) / c.size;
    c.phase = (c.phase + (gait * dt) / pawStrideOf(gait)) % 1;
    const settle = damp(dt, 3.5);
    const rest = moving && (c.mood !== 'greet' || left > 0.12);
    c.sit += ((c.mood === 'sit' || (c.mood === 'greet' && !rest) ? 1 : 0) - c.sit) * settle;
    c.lie += ((c.mood === 'sleep' ? 1 : 0) - c.lie) * damp(dt, 2.2);
    c.reach += ((c.mood === 'stretch' ? 1 : 0) - c.reach) * damp(dt, 3);
    c.wag += ((c.mood === 'greet' ? 0.12 : 0) - c.wag) * settle;
    c.lookYaw += (look - c.lookYaw) * damp(dt, 4);
    c.lookPitch += (pitch - c.lookPitch) * damp(dt, 4);
  }
}
