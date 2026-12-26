import { type NodeId, nodeCell, Rng, roomStyle, STYLE_COUNT, type Town, WALL_INSET } from '../../model';
import type { Walkmesh } from './walkmesh';
import { facing, type World } from './world';

/** Something in the way: a stall, a scooter, a planter. */
interface Solid {
  x: number;
  z: number;
  r: number;
}

/** A place to stand. `next` is the place in front in a queue, or -1; `mates` are the places of a ring of friends, this one among them. */
export interface Post {
  x: number;
  z: number;
  yaw: number;
  pose: number;
  cell: number;
  next: number;
  mates: readonly number[];
}

/** What somebody who stands does there: `host` and `guest` are looked at (see tableau.ts), the last ones are indoors. */
export const Pose = { wait: 0, phone: 1, talk: 2, queue: 3, watch: 4, lean: 5, eat: 6, work: 7, host: 8, guest: 9, sill: 10, hall: 11, chat: 12 } as const;
export const indoors = (pose: number): boolean => pose >= Pose.sill;

/** Places to walk to that people know. */
export const GOALS = 24;
/** Metres between two places to stand, and to those of the cast. */
const APART = 0.65;
/** Share of the places by a wall where two talk, and metres between them. */
const PAIRS = 0.3;
const TALK = 0.8;
/** Metres from a wall to the feet of whoever leans on it, and how far along they go to find one. */
const LEANS = 0.32;
const ALONG = 0.7;
/** Ways between streets that are longer than this many times the straight line are none. */
const DETOUR = 2.2;
/** Metres to the room to walk from a place where somebody may stand. */
const STEP = 0.9;
/** Room a person takes when a street is packed, square metres. */
const PACKED = 1.5;

/** The street decks as a crowd sees them: flat tables over the open cells, rebuilt with the town. */
export class Pavement {
  /** Open cells. */
  readonly count: number;
  readonly nodes: Int32Array;
  /** Number of a cell, or -1. */
  readonly of: Int32Array;
  /** Per cell and side: the cell behind it or -1; its start, its direction times length; outward normal and offset of its line. */
  readonly link: Int32Array;
  readonly sx: Float32Array;
  readonly sz: Float32Array;
  readonly dx: Float32Array;
  readonly dz: Float32Array;
  readonly nx: Float32Array;
  readonly nz: Float32Array;
  readonly off: Float32Array;
  readonly length: Float32Array;
  /** Metres that people keep from a side: a wall stands inside its cell. */
  readonly keep: Float32Array;
  /** How many fit, and how many there should be at the busiest hour. */
  readonly room: Float32Array;
  readonly wish: Float32Array;
  /** Style of most houses around each. */
  readonly quarter: Uint8Array;
  /** Sides that nobody gets through for what stands there, and streets from which one only gets back. */
  readonly shut: Uint8Array;
  readonly blind: Uint8Array;
  /** Steps to each goal, GOALS per cell; -1 out of reach. */
  far: Int16Array = new Int16Array(0);
  /** What stands in each cell. */
  readonly solids: Solid[][];
  /** Places to stand, by cell. */
  readonly posts: Post[] = [];
  readonly postsAt: number[][];
  /** See `pass`. */
  readonly way = { x: 0, z: 0 };

  constructor(world: World, solids: readonly Solid[]) {
    const { town, nav, streets } = world;
    const { quads, verts, cellCount } = town.grid;
    const n = (this.count = streets.length);
    this.nodes = Int32Array.from(streets);
    this.of = new Int32Array(cellCount).fill(-1);
    streets.forEach((node, s) => (this.of[nodeCell(node)] = s));
    this.link = new Int32Array(n * 4).fill(-1);
    [this.sx, this.sz, this.dx, this.dz, this.nx, this.nz, this.off, this.length, this.keep] = Array.from({ length: 9 }, () => new Float32Array(n * 4)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    this.shut = new Uint8Array(n * 4);
    this.blind = new Uint8Array(n);
    this.room = new Float32Array(n);
    this.wish = new Float32Array(n);
    this.solids = Array.from({ length: n }, () => []);
    this.postsAt = Array.from({ length: n }, () => []);
    streets.forEach((node, s) => {
      const c = nodeCell(node);
      let area = 0;
      for (let k = 0; k < 4; k++) {
        const e = s * 4 + k;
        const a = quads[c * 4 + k]! * 2;
        const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
        const [ax, az, ex, ez] = [verts[a]!, verts[a + 1]!, verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
        const l = Math.hypot(ex, ez) || 1;
        const next = nav.links[node * 4 + k]!;
        this.link[e] = next < 0 ? -1 : this.of[nodeCell(next)]!;
        this.sx[e] = ax;
        this.sz[e] = az;
        this.dx[e] = ex;
        this.dz[e] = ez;
        this.nx[e] = ez / l;
        this.nz[e] = -ex / l;
        this.off[e] = (ax * ez - az * ex) / l;
        this.length[e] = l;
        this.keep[e] = next >= 0 ? 0 : town.has(town.neighbor(c, k), 1) ? WALL_INSET + 0.02 : 0.45;
        area += ax * verts[b + 1]! - verts[b]! * az;
      }
      this.room[s] = Math.abs(area) / 2 / PACKED;
    });
    this.quarter = this.quarters(town);
    for (let s = 0; s < n; s++) this.wish[s] = this.room[s]! * PACKED * density(world.heat[streets[s]!]!, this.quarter[s]!) * world.lived[streets[s]!]!;
    for (const o of solids) {
      const s = this.at(town, o.x, o.z);
      if (s < 0) continue;
      // Those near an edge are in the way next door too, a pond even round the corner.
      const reach = new Set([s]);
      for (const m of reach) {
        this.solids[m]!.push(o);
        for (let k = 0; k < 4; k++) if (this.link[m * 4 + k]! >= 0 && this.beyond(m * 4 + k, o.x, o.z) > -o.r - 0.3) reach.add(this.link[m * 4 + k]!);
      }
    }
  }

  /** Finds out which streets lead where. */
  private *lead(world: World, mesh: Walkmesh): Generator<void> {
    const { link, shut, blind, nodes } = this;
    const exits = new Uint8Array(this.count);
    for (let s = 0; s < this.count; s++) {
      if (s % 40 === 39) yield;
      const [a, from] = [world.center(nodes[s]!), s * 4];
      for (let e = from; e < from + 4; e++) {
        const n = link[e]!;
        if (n < s) continue;
        const b = world.center(nodes[n]!);
        const way = mesh.way(a.x, a.z, b.x, b.z);
        let long = 0;
        for (let k = 0, [x, z] = [a.x, a.z]; way && k < way.length; k += 2) [long, x, z] = [long + Math.hypot(way[k]! - x, way[k + 1]! - z), way[k]!, way[k + 1]!];
        if (way && long < DETOUR * Math.hypot(b.x - a.x, b.z - a.z)) [exits[s]!, exits[n]!] = [exits[s]! + 1, exits[n]! + 1];
        else for (const k of [e, ...[0, 1, 2, 3].map((o) => n * 4 + o).filter((o) => link[o] === s)]) shut[k] = 1;
      }
    }
    yield;
    const ends = [...exits.keys()].filter((s) => exits[s]! < 2);
    for (const s of ends) {
      blind[s] = 1;
      for (let e = s * 4; e < s * 4 + 4; e++) if (link[e]! >= 0 && !shut[e] && !blind[link[e]!] && --exits[link[e]!]! === 1) ends.push(link[e]!);
    }
    this.far = this.goals(world);
  }

  at(town: Town, x: number, z: number): number {
    const c = town.grid.cellAt(x, z);
    return c < 0 ? -1 : this.of[c]!;
  }

  /** Metres past a side. */
  beyond(e: number, x: number, z: number): number {
    return x * this.nx[e]! + z * this.nz[e]! - this.off[e]!;
  }

  /** How what stands in a cell turns somebody who wants to go along (ux, uz), so many metres per second: `way` tells. */
  pass(s: number, x: number, z: number, ux: number, uz: number, want: number): void {
    const { way } = this;
    way.x = way.z = 0;
    for (const o of this.solids[s]!) {
      const ox = x - o.x;
      const oz = z - o.z;
      const wide = o.r + 0.42;
      const d2 = ox * ox + oz * oz;
      if (d2 >= wide * wide) continue;
      const d = Math.sqrt(d2) + 1e-3;
      const deep = wide - d;
      // Slide round on the side that leads on.
      const round = (oz * ux - ox * uz > 0 ? 1 : -1) * Math.min(1, deep * 3) * want * 0.7;
      way.x += (ox * deep * 4 + oz * round) / d;
      way.z += (oz * deep * 4 - ox * round) / d;
    }
  }

  /** Inside the cell, clear of walls, but for the one at side `but`, and of what stands there. */
  free(s: number, x: number, z: number, gap: number, but = -1): boolean {
    for (let e = s * 4; e < s * 4 + 4; e++) if (e !== but && this.beyond(e, x, z) > (this.link[e]! < 0 ? -this.keep[e]! - gap : -0.05)) return false;
    return this.solids[s]!.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + gap);
  }

  private quarters(town: Town): Uint8Array {
    const { count: n, nodes, link } = this;
    let votes = new Float32Array(n * STYLE_COUNT);
    for (let s = 0; s < n; s++)
      for (let k = 0; k < 4; k++) {
        const c = town.neighbor(nodeCell(nodes[s]!), k);
        const room = c < 0 ? 0 : town.get(c, 1);
        if (room) votes[s * STYLE_COUNT + roomStyle(room)]! += 1;
      }
    for (let pass = 0; pass < 2; pass++) {
      const next = votes.slice();
      for (let e = 0; e < n * 4; e++) if (link[e]! >= 0) for (let q = 0; q < STYLE_COUNT; q++) next[(e >> 2) * STYLE_COUNT + q]! += votes[link[e]! * STYLE_COUNT + q]! * 0.5;
      votes = next;
    }
    return Uint8Array.from({ length: n }, (_, s) => {
      const own = votes.subarray(s * STYLE_COUNT, (s + 1) * STYLE_COUNT);
      return own.indexOf(Math.max(...own));
    });
  }

  /** Bright places far from each other, and the way there from everywhere. */
  private goals({ heat, lived }: World): Int16Array {
    const { count: n, nodes } = this;
    const out = new Int16Array(n * GOALS).fill(-1);
    if (!n) return out;
    const gap = new Float32Array(n).fill(40);
    for (let g = 0; g < GOALS; g++) {
      let best = 0;
      let score = -1;
      for (let s = 0; s < n; s++) {
        const v = (1 + Math.min(12, heat[nodes[s]!]!)) * gap[s]! * lived[nodes[s]!]!;
        if (v > score) [best, score] = [s, v];
      }
      const queue = [best];
      out[best * GOALS + g] = 0;
      for (let q = 0; q < queue.length; q++) {
        const s = queue[q]!;
        const d = out[s * GOALS + g]!;
        gap[s] = Math.min(gap[s]!, d);
        for (let k = 0; k < 4; k++) {
          const m = this.link[s * 4 + k]!;
          if (m < 0 || this.shut[s * 4 + k] || out[m * GOALS + g]! >= 0) continue;
          out[m * GOALS + g] = d + 1;
          queue.push(m);
        }
      }
    }
    return out;
  }

  /** Finds room to walk and places to stand, a few streets at a time. */
  *furnish(world: World, mesh: Walkmesh): Generator<void> {
    yield* this.lead(world, mesh);
    yield;
    const add = (cell: number, x: number, z: number, yaw: number, pose: number, next = -1): number => {
      this.postsAt[cell]!.push(this.posts.length);
      return this.posts.push({ x, z, yaw, pose, cell, next, mates: [] }) - 1;
    };
    const clear = (x: number, z: number, o: { x: number; z: number }): boolean => Math.hypot(o.x - x, o.z - z) > APART;
    const open = (s: number, x: number, z: number, but = -1): boolean => {
      if (!this.free(s, x, z, 0.28, but) || !mesh.near(x, z, STEP)) return false;
      for (let k = -1; k < 4; k++) {
        const c = k < 0 ? s : this.link[s * 4 + k]!;
        if (c >= 0 && !(this.postsAt[c]!.every((p) => clear(x, z, this.posts[p]!)) && (world.spotsAt.get(this.nodes[c]!) ?? []).every((o) => clear(x, z, o)))) return false;
      }
      return true;
    };
    const stalls = world.spots.filter((o) => o.kind === 'stall');
    for (let s = 0; s < this.count; s++) {
      if (s % 100 === 99) yield;
      const node: NodeId = this.nodes[s]!;
      const r = new Rng(node * 7919 + 3);
      const busy = Math.min(1, world.heat[node]! / 6);
      const doors = world.doorsAt.get(node) ?? [];
      const backs = world.backsAt.get(node) ?? [];
      const c = world.center(node);
      const food = stalls.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 7);

      // Queues first: from the customer's place at a stall along its front.
      for (const spot of world.spotsAt.get(node) ?? []) {
        if (spot.kind !== 'browse') continue;
        if (!r.chance(0.35 + busy * 0.4)) {
          // Or customers side by side, who look at the same things.
          for (const side of [-1, 1]) {
            const by = side * r.range(0.72, 0.9);
            const [x, z] = [spot.x + Math.cos(spot.yaw) * by - Math.sin(spot.yaw) * 0.1, spot.z - Math.sin(spot.yaw) * by - Math.cos(spot.yaw) * 0.1];
            const cell = this.at(world.town, x, z);
            if (cell >= 0 && r.chance(0.75) && open(cell, x, z)) add(cell, x, z, spot.yaw - side * r.range(0, 0.3), Pose.queue);
          }
          continue;
        }
        const side = r.chance(0.5) ? 1 : -1;
        const [ax, az] = [Math.cos(spot.yaw) * side, -Math.sin(spot.yaw) * side];
        let ahead = -1;
        const length = 2 + r.int(5);
        for (let i = 1; i <= length; i++) {
          const x = spot.x - Math.sin(spot.yaw) * 0.45 + ax * 0.72 * i + r.range(-0.08, 0.08);
          const z = spot.z - Math.cos(spot.yaw) * 0.45 + az * 0.72 * i + r.range(-0.08, 0.08);
          const cell = this.at(world.town, x, z);
          if (cell < 0 || !open(cell, x, z)) break;
          ahead = add(cell, x, z, Math.atan2(-ax, -az) + r.range(-0.25, 0.25), Pose.queue, ahead);
        }
      }

      for (let k = 0; k < 4; k++) {
        const e = s * 4 + k;
        if (this.link[e]! >= 0) continue;
        const wall = this.keep[e]! < 0.44;
        const slots = Math.floor(this.length[e]! / 1.3);
        for (let i = 0; i < slots; i++) {
          if (!r.chance(wall ? 0.22 + busy * 0.4 : 0.35)) continue;
          const t = (i + r.range(0.3, 0.7)) / slots;
          const on = (o: number, inset: number): [number, number] => [this.sx[e]! + this.dx[e]! * (t + o) - this.nx[e]! * inset, this.sz[e]! + this.dz[e]! * (t + o) - this.nz[e]! * inset];
          if (wall && r.chance(PAIRS)) {
            // Two who talk, out of the way.
            const two = [-1, 1].map((side) => [...on((side * TALK) / 2 / this.length[e]!, this.keep[e]! + 0.45), Math.atan2(-this.dx[e]! * side, -this.dz[e]! * side) + r.range(-0.3, 0.3)] as const);
            if (two.some(([x, z]) => !open(s, x, z) || doors.some((d) => Math.hypot(d.x - x, d.z - z) < 1))) continue;
            const mates = two.map(([x, z, yaw]) => add(s, x, z, yaw, Pose.talk));
            for (const p of mates) this.posts[p]!.mates = mates;
            continue;
          }
          let [x, z] = on(0, this.keep[e]! + (wall ? r.range(0.34, 0.5) : 0.25));
          const eats = food && r.chance(0.5);
          // Backs to a wall that is there, or faces to the water.
          const back = !wall || eats ? undefined : backs.find((b) => b.dx * this.nx[e]! + b.dz * this.nz[e]! < -0.9 && Math.abs((b.x - x) * this.nz[e]! - (b.z - z) * this.nx[e]!) < ALONG);
          if (back) [x, z] = [back.x + back.dx * LEANS, back.z + back.dz * LEANS];
          if (!open(s, x, z, back ? e : -1) || doors.some((d) => Math.hypot(d.x - x, d.z - z) < 1)) continue;
          const out = wall ? Math.atan2(-this.nx[e]!, -this.nz[e]!) : Math.atan2(this.nx[e]!, this.nz[e]!);
          if (back) add(s, x, z, facing(back.dx, back.dz), Pose.lean);
          else add(s, x, z, out + r.range(-0.6, 0.6), !wall ? Pose.watch : r.chance(0.06) ? Pose.work : eats ? Pose.eat : Pose.wait);
        }
      }

      // Rings of friends off the middle, where there is width.
      const rings = Math.round(r.range(0, 0.9) + busy * 1.3);
      for (let i = 0; i < rings; i++) {
        const [u, v] = [r.range(0.22, 0.78), r.range(0.22, 0.78)];
        const c = nodeCell(node);
        const { quads, verts } = world.town.grid;
        const at = (o: number): number => {
          const q = (j: number): number => verts[quads[c * 4 + j]! * 2 + o]!;
          return (q(0) * (1 - u) + q(1) * u) * (1 - v) + (q(3) * (1 - u) + q(2) * u) * v;
        };
        const [x, z] = [at(0), at(1)];
        if (!this.free(s, x, z, 0.8)) continue;
        const n = 2 + r.int(3);
        const turn = r.range(0, 6.28);
        const reach = 0.4 + n * 0.07;
        const mates: number[] = [];
        for (let j = 0; j < n; j++) {
          const a = turn + (j / n) * Math.PI * 2 + r.range(-0.2, 0.2);
          const [px, pz] = [x + Math.sin(a) * reach, z + Math.cos(a) * reach];
          if (open(s, px, pz)) mates.push(add(s, px, pz, a + Math.PI + r.range(-0.3, 0.3), Pose.talk));
        }
        for (const p of mates) this.posts[p]!.mates = mates;
      }
    }
  }
}

/** People per square metre at the busiest hour: by style where nothing attracts them, most among the offices and the works, and where much does. */
const QUIET = [0.17, 0.17, 0.36, 0.24, 0.12, 0.17];
const BUSY = 0.43;
const density = (heat: number, quarter: number): number => QUIET[quarter]! + (BUSY - QUIET[quarter]!) * Math.min(1, heat / 7) ** 0.8;
