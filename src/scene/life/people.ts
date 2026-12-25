import { Crowd, CROWD_MAX, type ContactShadows, type Engine, G, linear, type Outfit, outfitId, OUTFITS, strideOf, type View, Wear } from '../../engine';
import { doors, hash, LEVELS, levelTop, nodeCell, nodeId, type NodeId, nodeLevel, Rng } from '../../model';
import type { Actor } from './life';
import { damp, facing, type Spot, type World, wrapAngle } from './world';

type Doing = 'walk' | 'idle' | 'sit' | 'dangle' | 'eat' | 'talk' | 'phone' | 'serve' | 'fish' | 'leave' | 'fall';

/** Blend weights in the order of the pose channels. */
const W = { sit: 0, rail: 1, talk: 2, eat: 3, wave: 4, slump: 5, umbrella: 6, phone: 7, carry: 8, dangle: 9 } as const;
const WEIGHTS = 10;

interface Person {
  outfit: number;
  seed: number;
  size: number;
  head: number;
  pace: number;
  brolly: boolean;
  /** Which side of the pavement they keep to, -1..1. */
  lane: number;
  node: NodeId;
  /** Surface being walked to, or -1. */
  next: NodeId;
  came: number;
  tx: number;
  tz: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Facing wanted when standing; NaN when it does not matter. */
  face: number;
  speed: number;
  phase: number;
  turn: number;
  lookYaw: number;
  lookPitch: number;
  doing: Doing;
  timer: number;
  spot: Spot | null;
  mate: Person | null;
  presence: number;
  fallSpeed: number;
  target: Float32Array;
  weight: Float32Array;
  /** Set for named residents, who stay near home. */
  actor: Actor | null;
  home: NodeId;
  greeted: number;
}

const COATS = [0xe8b92e, 0xc8432f, 0x2f7f86, 0x3c4a63, 0x7a4a7c, 0xd8d2c4, 0x4f6b4a, 0x26292f, 0xd9732e, 0x5f7fa8, 0x9c3350, 0x8a8f96];
const LEGS = [0x23262c, 0x34302c, 0x2b3a4a, 0x4a463f, 0x3d2f3a, 0x59626a];
const SHOES = [0x16171a, 0x2d2320, 0xc9c4b8, 0x7b2f2a, 0xd8b23a];
const HAIR = [0x17130f, 0x2a1c14, 0x55341f, 0x8f8b86, 0xe6e0d6, 0x2fd0c8, 0xe0489a, 0xc98a3a];
const SKIN = [0xd9a07a, 0xc98d64, 0xa86c48, 0x8a5638, 0x5f3b28, 0xe0ae8c];
const TRIMS = [0x35e6ff, 0xff4fa0, 0xffb347, 0x8dff5a, 0xb98aff, 0xff5a3c, 0xeaf6ff];
const PACKS = [0x3a3f47, 0xb5472f, 0x2e6b66, 0xcaa23a, 0x5b4b7a];

/** Share of the evening crowd still out, by hour. */
const HOURS: readonly (readonly [number, number])[] = [[0, 0.7], [3, 0.2], [5, 0.25], [8, 0.75], [12, 0.85], [16, 0.8], [20, 1], [22, 1], [24, 0.7]];
function hourShare(h: number): number {
  for (let i = 1; i < HOURS.length; i++) {
    const [b, sb] = HOURS[i]!;
    const [a, sa] = HOURS[i - 1]!;
    if (h <= b) return sa + ((sb - sa) * (h - a)) / (b - a);
  }
  return 0.7;
}

const TIER_SHARE = [0.35, 0.6, 0.8, 1, 1.15];

/** Pedestrians: where they are, what they are up to. Bodies are the engine's. */
export class People {
  private readonly crowd: Crowd;
  private readonly people: Person[] = [];
  private readonly rng = new Rng(4711);
  private actors: readonly Actor[] = [];
  /** Who is on each surface, refreshed every frame. */
  private readonly onNode = new Map<NodeId, Person[]>();
  private tick = 0;

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
  ) {
    this.crowd = new Crowd(engine.renderer, engine.scene, engine.gi, engine.fog);
  }

  rebuild(tier: number, fresh: boolean): void {
    const { world } = this;
    const { nav } = world;
    for (const p of this.people) {
      if (p.spot) p.spot = world.spots.find((s) => s.id === p.spot!.id) ?? null;
      const stands = nav.region[p.node]! >= 0;
      if (stands && (p.next < 0 || nav.region[p.next]! >= 0)) continue;
      if (!stands) {
        const cell = nodeCell(p.node);
        const level = nodeLevel(p.node);
        if (!world.town.has(cell, level)) {
          p.doing = 'fall';
          p.fallSpeed = 0;
          continue;
        }
        // Someone built here: step aside.
        const free = [0, 1, 2, 3].map((k) => nodeId(world.town.neighbor(cell, k), level)).find((n) => n >= 0 && nav.region[n]! >= 0);
        if (free === undefined) {
          p.presence = 0;
          p.doing = 'leave';
          continue;
        }
        const c = world.center(free);
        Object.assign(p, { node: free, x: (p.x + c.x * 2) / 3, z: (p.z + c.z * 2) / 3, y: c.y });
      }
      this.stroll(p);
    }
    this.staff();
    this.settleActors();
    if (fresh) {
      const goal = this.goal(tier);
      while (this.people.length < goal && this.spawn(true));
    }
  }

  setActors(actors: readonly Actor[]): void {
    this.actors = actors;
    this.settleActors();
  }

  nearestActor(x: number, y: number, z: number, reach: number): Actor | null {
    let best: Actor | null = null;
    let bd = reach;
    for (const p of this.people) {
      if (!p.actor || Math.abs(p.y - y) > 2) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) [best, bd] = [p.actor, d];
    }
    return best;
  }

  /** Where a resident is right now. */
  whereIs(id: string): { x: number; y: number; z: number } | null {
    return this.people.find((p) => p.actor?.id === id) ?? null;
  }

  private goal(tier: number): number {
    const street = this.world.streets.length;
    if (!street) return 0;
    const base = Math.min(300, street * 0.75 + this.world.rooms * 0.05) * TIER_SHARE[tier]!;
    return Math.min(CROWD_MAX - 30, Math.round(base * hourShare(G.hour.value) * (1 - 0.25 * G.rain.value)));
  }

  private make(node: NodeId, seed: number, outfit: Outfit): Person {
    const r = new Rng(Math.floor(seed * 1e9) + 1);
    const kid = outfit === 'kid';
    const c = this.world.center(node);
    return {
      outfit: outfitId(outfit),
      seed: r.next(),
      size: kid ? r.range(0.62, 0.72) : outfit === 'elder' ? r.range(0.9, 0.96) : r.range(0.95, 1.08),
      head: kid ? 1.28 : r.range(1.02, 1.12),
      pace: outfit === 'elder' ? r.range(0.5, 0.65) : kid ? r.range(0.9, 1.3) : outfit === 'courier' ? r.range(1.2, 1.45) : r.range(0.8, 1.15),
      brolly: outfit === 'raincoat' ? r.chance(0.12) : outfit === 'elder' || outfit === 'courier' ? false : r.chance(0.72),
      lane: r.range(-1, 1),
      node,
      next: -1,
      came: -1,
      tx: c.x,
      tz: c.z,
      ...c,
      yaw: r.range(-3, 3),
      face: NaN,
      speed: 0,
      phase: r.next(),
      turn: 0,
      lookYaw: 0,
      lookPitch: 0,
      doing: 'walk',
      timer: 0,
      spot: null,
      mate: null,
      presence: 0,
      fallSpeed: 0,
      target: new Float32Array(WEIGHTS),
      weight: new Float32Array(WEIGHTS),
      actor: null,
      home: -1,
      greeted: 0,
    };
  }

  private dress(i: number, p: Person): void {
    const { rig } = this.crowd;
    const r = new Rng(Math.floor(p.seed * 1e9) + 77);
    const outfit = OUTFITS[p.outfit]!;
    const old = outfit === 'elder';
    const coat = p.actor?.color ?? r.pick(outfit === 'raincoat' ? [0xf0bd28, 0xe0452e, 0x2f8f8a, 0xe8e2d4, 0x3f5f9c, 0xf07a2a] : COATS);
    this.crowd.outfit[i] = p.outfit;
    const set = (slot: number, hex: number) => rig.paint(i, slot, linear(hex));
    set(Wear.skin, r.pick(SKIN));
    set(Wear.hair, old ? r.pick([0xd9d6d0, 0xa8a49e]) : outfit === 'runner' ? r.pick(HAIR) : HAIR[r.int(r.chance(0.25) ? 8 : 4)]!);
    set(Wear.coat, coat);
    set(Wear.lining, r.pick(outfit === 'kid' || old ? [0xc9b28c, 0x8f3f36, 0x405a6b] : [0x2a2d33, 0xd8cfbe, 0x6b3a34, 0x33474a]));
    set(Wear.legs, r.pick(LEGS));
    set(Wear.shoes, r.pick(outfit === 'kid' ? [0xe0452e, 0xf0bd28, 0x2f8f8a] : SHOES));
    set(Wear.trim, r.pick(TRIMS));
    set(Wear.extra, outfit === 'elder' ? 0xb8955a : outfit === 'courier' ? 0xb08a5c : r.pick(PACKS));
  }

  private spawn(instant: boolean, at?: NodeId): boolean {
    const { world, rng } = this;
    if (this.people.length >= CROWD_MAX || !world.streets.length) return false;
    let node = at ?? -1;
    let door: { x: number; y: number; z: number; dx: number; dz: number } | null = null;
    if (node < 0) {
      // Best of a few random picks: brighter places fill first.
      let best = -1;
      for (let i = 0; i < 4; i++) {
        const from = !instant && world.doors.length ? rng.pick(world.doors) : null;
        const n = from ? world.nodeAt(from.x, from.y, from.z) : rng.pick(world.streets);
        const crowd = this.onNode.get(n)?.length ?? 0;
        const score = (1 + world.heat[n]!) * rng.next() - crowd * 2;
        if (score > best) [best, node, door] = [score, n, from];
      }
    }
    if (node < 0) return false;
    const roll = rng.next();
    const outfit: Outfit = roll < 0.24 ? 'raincoat' : roll < 0.44 ? 'bomber' : roll < 0.6 ? 'runner' : roll < 0.7 ? 'elder' : roll < 0.8 ? 'kid' : roll < 0.87 ? 'courier' : 'robe';
    const p = this.make(node, rng.next(), outfit);
    if (door) Object.assign(p, { x: door.x, z: door.z, yaw: facing(door.dx, door.dz) });
    else {
      const c = nodeCell(node);
      const v = world.town.grid.quads[c * 4 + rng.int(4)]! * 2;
      const t = rng.next() * 0.55;
      p.x += (world.town.grid.verts[v]! - p.x) * t;
      p.z += (world.town.grid.verts[v + 1]! - p.z) * t;
    }
    if (instant) p.presence = 1;
    this.enter(p);
    this.stroll(p);
    if (instant) p.speed = p.pace;
    return true;
  }

  private enter(p: Person): void {
    this.people.push(p);
    this.dress(this.people.length - 1, p);
  }

  private remove(p: Person): void {
    const i = this.people.indexOf(p);
    if (i < 0) return;
    this.release(p);
    const last = this.people.pop()!;
    if (last !== p) {
      this.people[i] = last;
      this.dress(i, last);
    }
  }

  private release(p: Person): void {
    if (p.spot) p.spot.taken = false;
    p.spot = null;
    if (p.mate) p.mate.mate = null;
    p.mate = null;
  }

  /** Vendors and cooks belong to their stall. */
  private staff(): void {
    for (const s of this.world.spots) {
      if ((s.kind !== 'stall' && s.kind !== 'counter') || s.taken || this.people.length >= CROWD_MAX - 20) continue;
      const seed = hash(Math.round(s.x * 10), Math.round(s.z * 10), 5);
      const p = this.make(s.node, seed, seed < 0.4 ? 'robe' : seed < 0.7 ? 'bomber' : 'runner');
      s.taken = true;
      Object.assign(p, { x: s.x, y: s.y, z: s.z, tx: s.x, tz: s.z, yaw: s.yaw, face: s.yaw, doing: 'serve', spot: s, timer: 1e9, presence: 1, brolly: false });
      this.enter(p);
    }
    for (const p of [...this.people]) if (p.doing === 'serve' && !p.spot) this.remove(p);
  }

  private settleActors(): void {
    const wanted = new Map(this.actors.map((a) => [a.id, a]));
    for (const p of [...this.people]) {
      if (!p.actor) continue;
      const a = wanted.get(p.actor.id);
      if (!a) this.remove(p);
      else {
        p.actor = a;
        p.home = this.homeNode(a);
        wanted.delete(a.id);
      }
    }
    for (const a of wanted.values()) {
      const home = this.homeNode(a);
      if (home < 0) continue;
      let h = 7;
      for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) | 0;
      const outfit = (['raincoat', 'bomber', 'runner', 'elder', 'robe', 'courier'] as const)[Math.floor(hash(h, 3) * 6)]!;
      const p = this.make(home, hash(h, 9), outfit);
      Object.assign(p, { actor: a, home, presence: 0 });
      this.enter(p);
      this.stroll(p);
      const last = this.people.length - 1;
      this.crowd.rig.paint(last, Wear.trim, linear(a.color));
    }
  }

  /** The surface outside a resident's door: their own floor if it has one, else the street below. */
  private homeNode(a: Actor): NodeId {
    const { town, nav } = this.world;
    const own = doors(town, a.cell);
    const door = own.find((d) => d.level === a.level) ?? own[0];
    if (door) return door.node;
    const seen = new Set([a.cell]);
    const queue = [a.cell];
    for (let q = 0; q < queue.length && q < 200; q++) {
      const n = queue[q]! * LEVELS;
      if (nav.region[n]! >= 0) return n;
      for (let k = 0; k < 4; k++) {
        const c = town.neighbor(queue[q]!, k);
        if (c >= 0 && !seen.has(c)) {
          seen.add(c);
          queue.push(c);
        }
      }
    }
    return -1;
  }

  /** Pick the next surface and head for the shared edge. */
  private stroll(p: Person): void {
    const { nav, heat, town } = this.world;
    this.release(p);
    p.doing = 'walk';
    p.face = NaN;
    let best = -1;
    let edge = -1;
    for (let k = 0; k < 4; k++) {
      const n = nav.links[p.node * 4 + k]!;
      if (n < 0) continue;
      if (p.home >= 0 && this.steps(n, p.home) > 2) continue;
      let w = (1 + heat[n]! * 0.35) * (n === p.came ? 0.06 : 1) * (0.25 + this.rng.next());
      w /= 1 + (this.onNode.get(n)?.length ?? 0) * 0.35;
      if (w > best) [best, edge] = [w, k];
    }
    if (edge < 0) {
      this.pause(p, 'idle', 3 + this.rng.next() * 8);
      return;
    }
    const { quads, verts } = town.grid;
    const c = nodeCell(p.node);
    const a = quads[c * 4 + edge]! * 2;
    const b = quads[c * 4 + ((edge + 1) & 3)]! * 2;
    const t = 0.5 + p.lane * 0.26 + (this.rng.next() - 0.5) * 0.08;
    p.next = nav.links[p.node * 4 + edge]!;
    p.tx = verts[a]! + (verts[b]! - verts[a]!) * t;
    p.tz = verts[a + 1]! + (verts[b + 1]! - verts[a + 1]!) * t;
  }

  /** Rough distance between surfaces in cells. */
  private steps(a: NodeId, b: NodeId): number {
    const { centers } = this.world.town.grid;
    const [ca, cb] = [nodeCell(a) * 2, nodeCell(b) * 2];
    return Math.hypot(centers[ca]! - centers[cb]!, centers[ca + 1]! - centers[cb + 1]!) / 6;
  }

  private pause(p: Person, doing: Doing, seconds: number): void {
    p.doing = doing;
    p.timer = seconds;
    p.next = -1;
    p.target.fill(0);
    if (doing === 'idle') {
      p.tx = p.x;
      p.tz = p.z;
    }
  }

  /** Just walked onto a new surface: maybe there is something to do here. */
  private arrive(p: Person): void {
    const { world, rng } = this;
    const { town } = world;
    p.came = p.node;
    p.node = p.next;
    const here = this.onNode.get(p.node);
    const slow = p.actor ? 2.2 : 1;
    const outfit = OUTFITS[p.outfit]!;
    if (outfit === 'courier' && !p.actor) return this.stroll(p);

    const spots = world.spotsAt.get(p.node);
    if (spots && rng.chance(0.4)) {
      const s = spots[rng.int(spots.length)]!;
      if (!s.taken && (s.kind === 'seat' || s.kind === 'browse' || s.kind === 'angler')) {
        this.pause(p, s.kind === 'seat' ? 'sit' : s.kind === 'angler' ? 'fish' : 'eat', 14 + rng.next() * 30);
        s.taken = true;
        Object.assign(p, { spot: s, tx: s.x, tz: s.z, face: s.yaw });
        return;
      }
    }
    const friend = here?.find((o) => (o.doing === 'idle' || o.doing === 'phone') && !o.mate && o !== p);
    if (friend && rng.chance(0.55)) {
      const a = rng.range(0, 6.28);
      const t = 8 + rng.next() * 16;
      this.pause(p, 'talk', t);
      friend.doing = 'talk';
      friend.timer = t;
      p.mate = friend;
      friend.mate = p;
      Object.assign(p, { tx: friend.x + Math.sin(a) * 0.95, tz: friend.z + Math.cos(a) * 0.95 });
      return;
    }
    const cell = nodeCell(p.node);
    const level = nodeLevel(p.node);
    if (rng.chance(0.16 * slow)) {
      // An edge with a view.
      for (let i = 0, k = rng.int(4); i < 4; i++, k = (k + 1) & 3) {
        const n = town.neighbor(cell, k);
        if (level !== 0 || n < 0 || town.has(n, 0)) continue;
        const { quads, verts } = town.grid;
        const a = quads[cell * 4 + k]! * 2;
        const b = quads[cell * 4 + ((k + 1) & 3)]! * 2;
        const t = rng.range(0.25, 0.75);
        const ex = verts[b]! - verts[a]!;
        const ez = verts[b + 1]! - verts[a + 1]!;
        const l = Math.hypot(ex, ez) || 1;
        const [nx, nz] = [ez / l, -ex / l];
        const sit = G.wet.value < 0.4 && outfit !== 'elder' && rng.chance(0.5);
        this.pause(p, sit ? 'dangle' : 'idle', 12 + rng.next() * 25);
        const inset = sit ? 0.06 : 0.75;
        Object.assign(p, { tx: verts[a]! + ex * t - nx * inset, tz: verts[a + 1]! + ez * t - nz * inset, face: facing(nx, nz) });
        return;
      }
    }
    if (rng.chance(0.07 * slow)) {
      this.pause(p, rng.chance(0.55) && !p.brolly ? 'phone' : 'idle', 5 + rng.next() * 12);
      const c = world.center(p.node);
      Object.assign(p, { tx: p.x + (c.x - p.x) * rng.range(0.2, 0.7), tz: p.z + (c.z - p.z) * rng.range(0.2, 0.7) });
      return;
    }
    this.stroll(p);
  }

  update(dt: number, player: { x: number; y: number; z: number } | null, tier: number, view: View, contact: ContactShadows): void {
    const { people } = this;
    this.tick++;
    this.onNode.clear();
    for (const p of people) {
      const list = this.onNode.get(p.node);
      if (list) list.push(p);
      else this.onNode.set(p.node, [p]);
    }
    if (this.tick % 12 === 0) {
      const goal = this.goal(tier) + this.actors.length;
      if (people.length < goal) this.spawn(false);
      else if (people.length > goal + 6) {
        const p = people[this.rng.int(people.length)]!;
        if (!p.actor && p.doing === 'walk') this.retire(p);
      }
    }
    const rain = G.rain.value > 0.2;
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i]!;
      this.step(p, dt, player, rain);
      if (p.presence <= 0 && (p.doing === 'leave' || p.y < -2)) this.remove(p);
    }
    for (let i = 0; i < people.length; i++) this.write(i, people[i]!);
    this.crowd.update(people.length, this.engine.camera, view, contact);
  }

  /** Head indoors through the nearest door, or slip away if there is none. */
  private retire(p: Person): void {
    const door = this.world.doorsAt.get(p.node)?.[0];
    this.pause(p, 'leave', door ? 6 : 0);
    if (door) Object.assign(p, { tx: door.x - door.dx * 0.4, tz: door.z - door.dz * 0.4 });
  }

  private step(p: Person, dt: number, player: { x: number; y: number; z: number } | null, rain: boolean): void {
    const t = p.target;
    if (p.doing === 'fall') {
      p.fallSpeed += 12 * dt;
      p.y -= p.fallSpeed * dt;
      if (p.y < 0 && p.presence > 0) {
        this.engine.water.splash(p.x, p.z, 0.4);
        this.engine.weather.burst('spray', p.x, 0.2, p.z, 0xbfe8ff);
        p.presence = 0;
        p.y = -5;
      }
      return;
    }

    // Goal: where to, how fast, facing where.
    let dx = p.tx - p.x;
    let dz = p.tz - p.z;
    let left = Math.hypot(dx, dz);
    const walking = p.doing === 'walk';
    if (walking && left < 0.45) {
      this.arrive(p);
      dx = p.tx - p.x;
      dz = p.tz - p.z;
      left = Math.hypot(dx, dz);
    }
    const settled = p.doing !== 'walk' && left < 0.12;
    let want = settled ? 0 : p.pace * (p.doing === 'walk' ? 1 : Math.min(1, 0.25 + left));
    if (p.actor && !p.actor.happy) want *= 0.6;
    let heading = settled || left < 1e-3 ? p.yaw : facing(dx, dz);
    if (settled && !Number.isNaN(p.face)) heading = p.face;
    if (settled && p.mate) heading = facing(p.mate.x - p.x, p.mate.z - p.z);

    let lookYaw = 0;
    let lookPitch = 0;
    let waving = 0;
    let talking = p.doing === 'talk' && settled ? 1 : 0;
    if (player && Math.abs(player.y - p.y) < 2) {
      const px = player.x - p.x;
      const pz = player.z - p.z;
      const pd = Math.hypot(px, pz);
      if (p.actor && pd < 4.5 && p.doing !== 'leave') {
        want = 0;
        heading = facing(px, pz);
        if (pd < 2.4) talking = 1;
      }
      if (p.actor && pd < 9) p.greeted += dt;
      else if (pd > 14) p.greeted = 0;
      if (p.actor?.happy && p.greeted > 0.2 && p.greeted < 3) waving = 1;
      if (pd < 5) {
        lookYaw = wrapAngle(facing(px, pz) - p.yaw);
        lookPitch = p.size < 0.8 ? -0.25 : 0;
        if (Math.abs(lookYaw) > 1.7) lookYaw = 0;
      }
      // Make way: sidestep, on whichever side they already are.
      if (pd < 1.15 && pd > 1e-3 && p.doing !== 'sit' && p.doing !== 'serve') {
        const k = ((1.15 - pd) * 3.2 * dt) / pd;
        p.x -= px * k;
        p.z -= pz * k;
      }
    }

    if (walking || !settled) {
      for (const o of this.onNode.get(p.node) ?? []) {
        if (o === p) continue;
        const ox = o.x - p.x;
        const oz = o.z - p.z;
        const od = Math.hypot(ox, oz);
        const gap = o === p.mate ? 0.7 : 0.75;
        if (od > gap || od < 1e-3) continue;
        const ahead = (ox * Math.sin(p.yaw) + oz * Math.cos(p.yaw)) / od;
        // Keep right of whoever is in the way, and never bunch up behind.
        const k = ((gap - od) * 2 * dt) / od;
        p.x += (-ox + (ahead > 0.3 ? -oz : 0)) * k;
        p.z += (-oz + (ahead > 0.3 ? ox : 0)) * k;
        if (ahead > 0.6) want *= 0.75;
      }
    }

    if (walking) {
      // Around the stalls, not through them.
      for (const s of this.world.spotsAt.get(p.node) ?? []) {
        if (s.kind !== 'stall') continue;
        const ox = p.x - s.x - Math.sin(s.yaw) * 0.6;
        const oz = p.z - s.z - Math.cos(s.yaw) * 0.6;
        const od = Math.hypot(ox, oz);
        if (od > 1.7 || od < 1e-3) continue;
        const k = ((1.7 - od) * 2.5 * dt) / od;
        p.x += (ox - oz * 0.4) * k;
        p.z += (oz + ox * 0.4) * k;
      }
    }

    // Jetties lie a little off deck height.
    p.y += ((p.spot?.kind === 'angler' ? p.spot.y : levelTop(nodeLevel(p.node))) - p.y) * damp(dt, 5);

    const off = wrapAngle(heading - p.yaw);
    const rate = Math.max(-4.2, Math.min(4.2, off * 5));
    p.turn += (rate - p.turn) * damp(dt, 9);
    p.yaw = wrapAngle(p.yaw + p.turn * dt);
    if (Math.abs(off) > 1) want *= Math.abs(off) > 2 ? 0.05 : 0.4;
    p.speed += (want - p.speed) * damp(dt, want > p.speed ? 3.5 : 7);
    if (p.speed < 0.01) p.speed = 0;
    const go = Math.min(p.speed * dt, walking ? 1 : left + 0.02);
    p.x += Math.sin(p.yaw) * go;
    p.z += Math.cos(p.yaw) * go;
    if (!walking && left < 0.5) {
      // Ease onto the mark.
      const k = damp(dt, 4);
      p.x += (p.tx - p.x) * k;
      p.z += (p.tz - p.z) * k;
    }
    const gait = Math.max(p.speed, Math.abs(p.turn) * 0.12 * (p.speed < 0.3 && !settled ? 1 : 0.6));
    p.phase = (p.phase + (gait * dt) / (strideOf(gait / p.size) * p.size)) % 1;

    if (p.doing !== 'walk' && settled) {
      p.timer -= dt;
      if (p.timer <= 0) {
        if (p.doing === 'leave') p.presence -= dt * 3;
        else if (p.doing !== 'serve') this.stroll(p);
      }
    }
    if (p.doing !== 'leave') p.presence = Math.min(1, p.presence + dt * 3);

    t.fill(0);
    const d = p.doing;
    if (settled) {
      if (d === 'sit') t[W.sit] = 1;
      else if (d === 'dangle') t[W.dangle] = 1;
      else if (d === 'eat') t[W.eat] = p.spot?.kind === 'browse' && p.seed > 0.45 ? 1 : 0;
      else if (d === 'phone') t[W.phone] = 1;
      else if (d === 'serve') t[W.talk] = 0.75;
    }
    t[W.talk] = Math.max(t[W.talk]!, talking * (p.mate && Math.sin(G.time.value * 0.6 + p.seed * 6) * (p.seed > p.mate.seed ? 1 : -1) < 0 ? 0.15 : 1));
    t[W.wave] = waving;
    t[W.slump] = p.actor && !p.actor.happy ? 1 : 0;
    t[W.carry] = OUTFITS[p.outfit] === 'courier' || (d === 'fish' && settled) ? 1 : 0;
    const busy = t[W.eat]! + t[W.sit]! + t[W.wave]! + t[W.dangle]! > 0 || d === 'serve';
    t[W.umbrella] = rain && p.brolly && !busy && G.time.value % 1000 > p.seed * 0.01 ? 1 : 0;
    const w = p.weight;
    const fast = damp(dt, 7);
    const slow = damp(dt, 2 + p.seed * 3);
    for (let i = 0; i < WEIGHTS; i++) w[i]! += (t[i]! - w[i]!) * (i === W.umbrella ? slow : fast);
    if (p.mate && settled) lookYaw = wrapAngle(facing(p.mate.x - p.x, p.mate.z - p.z) - p.yaw);
    p.lookYaw += (Math.max(-1.1, Math.min(1.1, lookYaw)) - p.lookYaw) * damp(dt, 5);
    p.lookPitch += (lookPitch - p.lookPitch) * damp(dt, 5);
  }

  private write(i: number, p: Person): void {
    const m = this.crowd.rig.motion;
    const w = p.weight;
    const seat = p.spot?.kind === 'seat' ? (p.spot.seat - 0.45) * w[W.sit]! : 0;
    const k = i * 24;
    m[k] = p.x;
    m[k + 1] = p.y + seat;
    m[k + 2] = p.z;
    m[k + 3] = p.yaw;
    const gait = Math.max(p.speed, Math.min(0.4, Math.abs(p.turn) * 0.12));
    m[k + 4] = p.phase;
    m[k + 5] = gait / p.size;
    m[k + 6] = p.turn;
    m[k + 7] = p.seed;
    m[k + 8] = p.lookYaw;
    m[k + 9] = p.lookPitch;
    m[k + 10] = p.size;
    m[k + 11] = p.head;
    m[k + 12] = w[W.sit]!;
    m[k + 13] = w[W.rail]!;
    m[k + 14] = w[W.talk]!;
    m[k + 15] = w[W.eat]!;
    m[k + 16] = w[W.wave]!;
    m[k + 17] = w[W.slump]!;
    m[k + 18] = w[W.umbrella]!;
    m[k + 19] = w[W.phone]!;
    m[k + 20] = w[W.carry]!;
    m[k + 21] = w[W.dangle]!;
    m[k + 22] = OUTFITS[p.outfit] === 'elder' ? 1 : 0;
    m[k + 23] = p.presence;
  }
}
