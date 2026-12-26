import { type Beast, type Beasts, type Breed, type Coat, G, linear } from '../../engine';
import { DECK_Y, nodeCell, type NodeId, Rng } from '../../model';
import { Bearing, type Manner } from './bearing';
import type { Footing } from './footing';
import type { Point } from './motion';
import { wrap } from './motion';
import { Roamer } from './roamer';
import type { Pose } from './stride';
import { facing, type World } from './world';

type Mood = 'sleep' | 'rest' | 'sit' | 'groom' | 'stand' | 'stretch' | 'stroll' | 'sniff' | 'away' | 'greet';

/** How each mood looks. */
const WAYS: Readonly<Record<Mood, { hold: Pose; manner: Partial<Manner> }>> = {
  sleep: { hold: 'loaf', manner: { neck: -1, nod: -0.1, closed: 1, breath: 0.3 } },
  rest: { hold: 'lie', manner: { neck: -0.1, closed: 0.25, breath: 0.35 } },
  sit: { hold: 'sit', manner: {} },
  groom: { hold: 'sit', manner: { lick: 1, nod: -0.8, neck: -0.55, closed: 0.5 } },
  stand: { hold: 'stand', manner: {} },
  stretch: { hold: 'bow', manner: { lift: 0.5, neck: 0.1, closed: 0.4 } },
  stroll: { hold: 'stand', manner: {} },
  sniff: { hold: 'crouch', manner: { neck: -0.7, nod: -0.55 } },
  away: { hold: 'stand', manner: { ears: 0.7, neck: -0.15, lift: -0.3 } },
  greet: { hold: 'sit', manner: { lift: 0.4, wag: 0.5 } },
};

const dyed = (dark: number, base: number, pale: number): Coat['dyed'] => ({ dark: linear(dark), base: linear(base), pale: linear(pale) });
const [AMBER, GREEN, YELLOW, COPPER, BLUE] = [0xa8741c, 0x6f8a3c, 0xa39a30, 0x9c5a1c, 0x6f94a8].map(linear);
/** Cats: as photographed, ginger and white or a grey kitten, and dyed. */
const CATS: readonly { breed: Breed; coat: Coat; share: number }[] = [
  { breed: 'frip', coat: { iris: AMBER }, share: 3 },
  // Tabbies, with and without white.
  { breed: 'frip', coat: { dyed: dyed(0x1c1712, 0x7a6a55, 0x8f806a), iris: GREEN }, share: 4 },
  { breed: 'frip', coat: { dyed: dyed(0x201f1f, 0x7d7a76, 0xd2cdc4), iris: YELLOW }, share: 3 },
  // Black, black and white, cream, smoke.
  { breed: 'frip', coat: { dyed: dyed(0x0c0b0b, 0x1d1b1a, 0x201d1c), iris: YELLOW }, share: 4 },
  { breed: 'frip', coat: { dyed: dyed(0x0d0c0c, 0x201e1d, 0xdcd8d0), iris: GREEN }, share: 4 },
  { breed: 'frip', coat: { dyed: dyed(0xa88560, 0xd9c4a2, 0xe4dccf), iris: BLUE }, share: 1.5 },
  { breed: 'frip', coat: { dyed: dyed(0x3a3d42, 0x6d7077, 0x787a80), iris: COPPER }, share: 2 },
  { breed: 'kitten', coat: { iris: BLUE }, share: 1.5 },
  { breed: 'kitten', coat: { dyed: dyed(0x5a2c10, 0xb9743a, 0xc99a68), iris: AMBER }, share: 1 },
  { breed: 'kitten', coat: { dyed: dyed(0x0c0b0b, 0x24211f, 0x3a3634), iris: GREEN }, share: 1 },
];
const DOGS: readonly { breed: Breed; coat: Coat; share: number }[] = [
  { breed: 'doberman', coat: {}, share: 2 },
  { breed: 'boxer', coat: {}, share: 2 },
  { breed: 'doberman', coat: { tint: [3.2, 1.7, 0.95] }, share: 1 },
  { breed: 'boxer', coat: { tint: [0.42, 0.34, 0.3] }, share: 1 },
  { breed: 'shepherd', coat: { tint: [0.62, 0.58, 0.56] }, share: 1 },
  { breed: 'doberman', coat: { gear: 'leg', paint: linear(0x9a4a22), light: [1, 0.45, 0.08, 6] }, share: 1 },
  { breed: 'doberman', coat: { tint: [3.2, 1.7, 0.95], gear: 'leg', paint: linear(0x8d9298), light: [0.1, 0.75, 1, 6] }, share: 0.6 },
  { breed: 'robot', coat: { paint: linear(0xa89468), light: [1, 0.36, 0.06, 6] }, share: 0.9 },
];
/** Lights of collars and tags. */
const LIGHTS = ([[0.1, 0.75, 1], [1, 0.25, 0.08], [0.35, 1, 0.3], [1, 0.1, 0.45]] as const).map(([r, g, b]) => [r, g, b, 5] as const);
/** One dog in so many wears a collar with a light, and one cat in so many a tag. */
const [LIT_DOGS, LIT_CATS] = [3, 6];

/** Metres from the camera within which they walk about, from which on one can come without being seen, to which they do, and where they are too far to matter. */
const [AWAKE, FAR, ROUND, GONE] = [60, 45, 95, 180];
/** Metres at which they notice the player, and shy ones get up. */
const [NOTICE, SHY] = [6, 1.7];

/** A cat or dog that belongs to nobody. */
interface Stray extends Beast {
  roam: Roamer;
  bearing: Bearing;
  breed: Breed;
  coat: Coat;
  cat: boolean;
  mood: Mood;
  timer: number;
  /** 0..1, below a half shy. */
  heart: number;
  /** Where it looks when nothing is going on. */
  glance: { look: number; nod: number; timer: number };
}

/** Street cats and dogs: they sleep by the walls, sit and stare, wash, wander, and decide for themselves about people. */
export class Strays {
  /** As the picture numbers them. */
  readonly all: (Stray | null)[];
  private readonly rng = new Rng(99);
  private goal = 0;
  private eye: Point | null = null;

  /** They are the first `most` of `beasts`. */
  constructor(private readonly beasts: Beasts, private readonly world: World, private readonly footing: Footing, private readonly most: number) {
    this.all = Array.from({ length: most }, () => null);
  }

  /** The town changed: whoever has lost their ground is gone. */
  rebuild(tier: number): void {
    const { world, all } = this;
    this.goal = world.rooms < 12 ? 0 : Math.min(this.most, Math.round((3 + world.streets.length * 0.13) * (0.6 + 0.12 * tier)));
    this.settle();
    all.forEach((s, i) => i >= this.goal && (all[i] = null));
  }

  /** The ground is known now, or lies differently. */
  settle(): void {
    const { all, footing } = this;
    all.forEach((s, i) => {
      if (!s) return;
      const { roam, mood } = s;
      const { x, z, yaw } = roam.stride.pose;
      const still = !roam.going && mood !== 'stroll' && mood !== 'away';
      if (still ? footing.fits(roam.rig, roam.size, x, z, yaw, roam) : footing.passable(x, z, roam.girth)) roam.stride.land();
      else all[i] = null;
    });
    for (let i = 0; i < this.goal; i++) all[i] ??= this.arrive(i);
  }

  /** Somebody new where nobody looks. */
  private arrive(i: number): Stray | null {
    const { rng, beasts } = this;
    const cat = i % 6 !== 5;
    // There is one machine at most.
    const pool = cat ? CATS : DOGS.filter(({ breed }) => breed !== 'robot' || !this.all.some((s) => s?.breed === breed));
    let pick = rng.next() * pool.reduce((s, p) => s + p.share, 0);
    const { breed, coat } = pool.find((p) => (pick -= p.share) < 0)!;
    const size = breed === 'kitten' ? rng.range(0.8, 0.95) : cat ? rng.range(0.92, 1.12) : rng.range(0.92, 1.04);
    const roam = new Roamer(beasts.rigs[breed], this.footing, size, cat ? 1 : 0);
    const at = this.spot(roam, this.eye ? { ...this.eye, from: FAR, to: ROUND } : null);
    if (!at) return null;
    const mood: Mood = rng.pick(cat ? ['sleep', 'sleep', 'sit', 'rest', 'groom'] : ['rest', 'rest', 'sit', 'stand']);
    const lit = !coat.gear && breed !== 'robot' && rng.chance(1 / (cat ? LIT_CATS : LIT_DOGS));
    const worn: Coat = { ...coat, ...(lit && { gear: cat ? 'tag' : 'collar', light: rng.pick(LIGHTS) }) };
    beasts.cast(i, breed, worn);
    roam.place(at.x, at.z, at.yaw, WAYS[mood].hold);
    const heart = rng.next();
    const s: Stray = { roam, pose: roam.stride.pose, closed: 0, bearing: new Bearing(heart, cat), breed, coat: worn, cat, mood, timer: rng.range(3, 40), heart, glance: { look: 0, nod: 0, timer: 0 } };
    s.bearing.set(WAYS[mood].manner);
    return s;
  }

  /** A place to rest: along a wall or a quay, seldom in the open; so many metres from a point, or anywhere. */
  private spot(roam: Roamer, near: { x: number; z: number; from: number; to: number } | null): { x: number; z: number; yaw: number } | null {
    const { rng, world, footing } = this;
    const { town, nav, streets } = world;
    const { quads, verts, centers } = town.grid;
    const about: NodeId[] = near ? streets.filter((n) => Math.hypot(centers[nodeCell(n) * 2]! - near.x, centers[nodeCell(n) * 2 + 1]! - near.z) < near.to + 4) : streets;
    if (!about.length) return null;
    for (let tries = 0; tries < (near ? 24 : 14); tries++) {
      const node = about[rng.int(about.length)]!;
      const c = nodeCell(node);
      const k = rng.int(4);
      const wall = nav.links[node * 4 + k]! < 0;
      if (!wall && !rng.chance(0.12)) continue;
      const [a, b] = [quads[c * 4 + k]! * 2, quads[c * 4 + ((k + 1) & 3)]! * 2];
      const [dx, dz] = [verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
      const l = Math.hypot(dx, dz) || 1;
      const [t, inset] = [rng.range(0.12, 0.88), rng.range(0.35, 1.5) + roam.girth];
      let [nx, nz] = [-dz / l, dx / l];
      if (nx * (centers[c * 2]! - verts[a]!) + nz * (centers[c * 2 + 1]! - verts[a + 1]!) < 0) [nx, nz] = [-nx, -nz];
      const [x, z] = [verts[a]! + dx * t + nx * inset, verts[a + 1]! + dz * t + nz * inset];
      const off = near ? Math.hypot(x - near.x, z - near.z) : 0;
      if (near && (off < near.from || off > near.to)) continue;
      // Back to the wall or along it.
      const yaw = facing(nx, nz) + rng.pick([0, 0, 1.4, -1.4]) + rng.range(-0.3, 0.3);
      if (footing.fits(roam.rig, roam.size, x, z, yaw, roam)) return { x, z, yaw };
    }
    return null;
  }

  update(dt: number, player: Point | null, eye: Point): void {
    this.eye = eye;
    const calm = G.rain.value > 0.3 ? 0.35 : 1;
    this.all.forEach((s, i) => {
      if (!s) {
        // One at a time, and now and then.
        if (i < this.goal && this.rng.chance(dt * 0.05)) this.all[i] = this.arrive(i);
        return;
      }
      if (Math.hypot(s.pose.x - eye.x, s.pose.z - eye.z) > GONE && this.rng.chance(dt * 0.05)) {
        this.all[i] = this.arrive(i) ?? s;
        return;
      }
      this.step(s, dt, player, eye, calm);
    });
  }

  /** What it does next. */
  private turn(s: Stray, mood: Mood, timer: number): void {
    s.mood = mood;
    s.timer = timer;
    if (mood !== 'stroll' && mood !== 'away') s.roam.halt();
  }

  /** Off to somewhere else, or not. */
  private leave(s: Stray, mood: 'stroll' | 'away', from: number, to: number, shun?: Point): boolean {
    const { roam } = s;
    const at = this.spot(roam, { x: roam.x, z: roam.z, from, to });
    if (!at || (shun && Math.hypot(at.x - shun.x, at.z - shun.z) < Math.hypot(roam.x - shun.x, roam.z - shun.z) + 0.5) || !roam.head(at.x, at.z)) return false;
    this.turn(s, mood, 25);
    if (!roam.going) roam.head(at.x, at.z);
    return true;
  }

  private next(s: Stray, near: boolean, calm: number): void {
    const { rng } = this;
    const { mood, cat } = s;
    if (mood === 'sleep' && near) return this.turn(s, cat ? 'stretch' : 'stand', rng.range(1.8, 2.6));
    if (near && rng.chance((mood === 'stretch' || mood === 'stand' || mood === 'sniff' ? 0.7 : 0.35) * calm) && this.leave(s, 'stroll', 2, 9)) return;
    const { x, z, yaw } = s.roam.stride.pose;
    // Lies down only where all of it has room.
    const lies = this.footing.fits(s.roam.rig, s.roam.size, x, z, yaw, s.roam);
    const then: Mood = rng.pick(!lies ? ['stand', 'sniff'] : cat ? ['sit', 'sit', 'groom', 'rest', 'sleep'] : s.breed === 'robot' ? ['sit', 'rest', 'stand', 'stand'] : ['sit', 'rest', 'rest', 'stand', 'sleep']);
    this.turn(s, then, then === 'sleep' ? rng.range(25, 80) : then === 'stand' || then === 'sniff' ? rng.range(2, 5) : rng.range(7, 26));
  }

  private step(s: Stray, dt: number, player: Point | null, eye: Point, calm: number): void {
    const { roam, bearing, glance } = s;
    const { pose: p } = roam.stride;
    const off = Math.hypot(p.x - eye.x, p.z - eye.z);
    const near = off < AWAKE;
    const { rng } = this;
    s.timer -= dt;
    const [px, pz] = player ? [player.x - p.x, player.z - p.z] : [1e3, 0];
    const pd = player && Math.abs(player.y - DECK_Y) < 0.6 ? Math.hypot(px, pz) : 1e3;
    // Somebody all but steps on it.
    const pushed = near && s.mood !== 'away' && this.footing.gap(p.x, p.z, roam.r * 0.55, roam) < 0.12;
    const shy = s.heart < 0.5;
    if (s.mood !== 'away' && (pushed || (shy && pd < SHY))) {
      if (!this.leave(s, 'away', 2.5, 10, pd < 4 ? player! : undefined) && s.mood === 'sleep') this.turn(s, 'sit', 6);
    } else if (!shy && pd < 4.5 && pd > 1.1 && s.timer < 6 && (s.mood === 'sit' || s.mood === 'stroll' || s.mood === 'stand')) {
      const d = 0.75 + roam.r;
      if (roam.head(player!.x - (px / pd) * d, player!.z - (pz / pd) * d, 0.35)) [s.mood, s.timer] = ['greet', 14];
    }
    if (s.mood === 'greet' && pd > 5) s.timer = 0;
    if (s.timer <= 0) this.next(s, near, calm);

    const going = roam.going;
    const manner: Partial<Manner> = { ...WAYS[s.mood].manner };
    if (going) roam.stride.hold = 'stand';
    else roam.stride.hold = WAYS[s.mood].hold;
    if (near || !roam.stride.still) {
      const fast = s.mood === 'away' ? (s.cat ? 2 : 2.6) : s.mood === 'greet' ? 1.1 : s.cat ? 0.55 : 0.95;
      const face = s.mood === 'greet' && pd < 3 ? facing(px, pz) : null;
      if (going && !roam.update(dt, fast * p.size)) {
        // There, or no way on.
        if (s.mood === 'stroll' || s.mood === 'away') this.turn(s, 'stand', rng.range(0.6, 2));
      } else if (!going) roam.update(dt, 0, face);
    }

    // Eyes on whoever is near, else here and there.
    const seen = pd < NOTICE && s.mood !== 'groom' && (s.mood !== 'sleep' || pd < 2.6);
    const towards = seen ? wrap(facing(px, pz) - p.yaw) : 0;
    if (seen && Math.abs(towards) < 1.7) {
      manner.look = Math.max(-1.2, Math.min(1.2, towards));
      manner.nod = Math.min(0.5, Math.atan2(player!.y + 1.5 - (p.fore + roam.rig.tall[0] * p.size * 1.3), Math.max(pd, 0.8)) * 0.6);
      manner.closed = 0;
      if (s.mood === 'sleep') manner.neck = -0.3;
      if (!s.cat && !shy) manner.wag = 0.6;
    } else if (s.mood !== 'sleep' && s.mood !== 'groom') {
      if ((glance.timer -= dt) < 0) Object.assign(glance, { look: rng.range(-0.75, 0.75), nod: rng.range(-0.15, 0.12), timer: rng.range(1.2, 5) });
      const k = going ? 0.3 : 1;
      manner.look = (manner.look ?? 0) + glance.look * k;
      manner.nod = (manner.nod ?? 0) + glance.nod * k;
    }
    if (off < 90) bearing.update(dt, roam.stride, manner);
    s.closed = bearing.closed;
  }
}
