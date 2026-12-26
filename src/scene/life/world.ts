import type { AnchorKind, Anchor as StreetAnchor } from '../../engine';
import { buildNav, DECK_Y, type Fields, type Formation, levelTop, type Nav, nodeCell, type NodeId, nodeId, nodeLevel, type Town } from '../../model';
import type { Disc } from '../architecture/floor';
import type { Ground } from '../architecture/streetPlan';
import type { Anchor as PlaceAnchor } from '../formations/anchors';
import { bustling } from './abroad';

/** What the city offers its inhabitants, gathered by the scene after each edit. */
export interface Surroundings {
  fields: Fields;
  /** Doors, lamps, perches and places to stop at, built into the architecture. */
  street: readonly StreetAnchor[];
  /** Where people can be seen above the streets. */
  outlooks: readonly StreetAnchor[];
  /** Walls along the streets that somebody can lean on. */
  backs?: readonly StreetAnchor[];
  /** Spots furnished by formations. */
  places: readonly PlaceAnchor[];
  /** What stands in the streets. */
  solids: readonly Disc[];
  /** Whether something can settle on the roof of a room. */
  flat(cell: number, level: number): boolean;
}

export type SpotKind = 'seat' | 'browse' | 'stall' | 'counter' | 'angler' | 'wait';

/** Somewhere a person can be, with what to do there. */
export interface Spot {
  kind: SpotKind;
  id: string;
  node: NodeId;
  x: number;
  /** Ground under the feet. */
  y: number;
  z: number;
  /** Facing (sin yaw, cos yaw), as actors do. */
  yaw: number;
  /** Seat height above the ground. */
  seat: number;
  /** What the street offers here, where that says more than the kind. */
  why: AnchorKind | null;
  taken: boolean;
}

/** A point on somebody's way, and the surface they are on from there; -1 for what is none. */
export interface Step {
  x: number;
  y: number;
  z: number;
  node: NodeId;
}

/** Facing used by actors: yaw 0 looks along +z. */
export const facing = (dx: number, dz: number): number => Math.atan2(dx, dz);

/** Places where people stand about, each for its own reason. */
const WAITS = new Set<AnchorKind>(['queue', 'lean', 'shelter', 'smokers', 'game', 'stop', 'drop', 'guard']);

/** The town as its inhabitants see it. Rebuilt after edits. */
export class World {
  nav: Nav;
  /** Attraction per node: lights, markets, stalls. */
  heat = new Float32Array(0);
  /** Open street decks. */
  streets: NodeId[] = [];
  /** Per node: 0 far from any house to 1, see bustling. */
  lived: Float32Array = new Float32Array(0);
  /** Roofs without anything built on top that have room for a cat, a flock or a parcel. */
  roofs: NodeId[] = [];
  spots: Spot[] = [];
  readonly spotsAt = new Map<NodeId, Spot[]>();
  /** Spots of those who sell food. */
  stalls: Spot[] = [];
  doors: StreetAnchor[] = [];
  readonly doorsAt = new Map<NodeId, StreetAnchor[]>();
  /** Room on roofs, on balconies and at windows. */
  outlooks: readonly StreetAnchor[] = [];
  /** Walls to lean on. */
  readonly backsAt = new Map<NodeId, StreetAnchor[]>();
  lamps: StreetAnchor[] = [];
  perches: StreetAnchor[] = [];
  /** Along the quays: moorings, rocks, and steps down to the water. */
  berths: StreetAnchor[] = [];
  rocks: StreetAnchor[] = [];
  landings: StreetAnchor[] = [];
  places: readonly PlaceAnchor[] = [];
  ponds: readonly PlaceAnchor[] = [];
  solids: readonly Disc[] = [];
  rooms = 0;
  /** Rooms that are not decks. */
  houses = 0;
  /** Where the last edits were; empty when a whole town was loaded. */
  touched: { x: number; y: number; z: number }[] = [];
  private seen = new Uint8Array(0);

  constructor(
    readonly town: Town,
    /** Camber, kerbs and what stands in the way. Everyone moves on flat decks; the relief is added when they are drawn. */
    readonly ground: Ground,
  ) {
    this.nav = buildNav(town);
  }

  rebuild(formations: readonly Formation[], around: Surroundings | undefined): void {
    const { town } = this;
    const nav = buildNav(town);
    this.nav = nav;
    this.compare();
    this.rooms = town.roomCount();
    this.houses = town.rooms.reduce((n, r, node) => n + (r && nodeLevel(node) ? 1 : 0), 0);
    this.streets = nav.nodes.filter((n) => nodeLevel(n) === 0);
    this.lived = bustling(town, nav, this.streets);
    const furnished = new Set(formations.filter((f) => f.level > 0).flatMap((f) => f.cells.map((c) => nodeId(c, f.level))));
    this.roofs = nav.nodes.filter((n) => nodeLevel(n) > 0 && !furnished.has(n) && around?.flat(nodeCell(n), nodeLevel(n)));
    this.places = around?.places ?? [];
    this.solids = around?.solids ?? [];
    this.ponds = this.places.filter((a) => a.kind === 'pool');
    this.heat = new Float32Array(town.rooms.length);
    if (around) for (const n of nav.nodes) this.heat[n] = around.fields.glow[n]!;
    for (const f of formations) {
      const extra = f.kind === 'nightmarket' ? 9 : f.kind === 'arch' || f.kind === 'canyon' ? 4 : f.kind === 'pier' ? 3 : 0;
      if (extra && f.level >= 0) for (const c of f.cells) this.heat[c * (town.rooms.length / town.grid.cellCount) + f.level]! += extra;
    }

    const street = around?.street ?? [];
    this.outlooks = around?.outlooks ?? [];
    this.backsAt.clear();
    for (const a of around?.backs ?? []) push(this.backsAt, this.nodeAt(a.x + a.dx, a.y, a.z + a.dz), a);
    this.lamps = street.filter((a) => a.kind === 'lamp');
    this.perches = street.filter((a) => a.kind === 'perch');
    this.berths = street.filter((a) => a.kind === 'berth');
    this.rocks = street.filter((a) => a.kind === 'rocks');
    this.landings = street.filter((a) => a.kind === 'landing');
    this.doors = [];
    this.doorsAt.clear();
    for (const a of street) {
      const node = a.kind === 'door' ? this.nodeAt(a.x, a.y, a.z) : -1;
      if (node < 0) continue;
      this.doors.push(a);
      push(this.doorsAt, node, a);
    }

    const taken = new Set(this.spots.filter((s) => s.taken).map((s) => s.id));
    this.spots = [];
    this.spotsAt.clear();
    const add = (kind: SpotKind, id: string, x: number, y: number, z: number, yaw: number, seated: boolean, why: AnchorKind | null = null) => {
      let node = this.nodeAt(x, y, z);
      // A jetty reaches out over the water: it belongs to the deck behind it. Whoever works indoors belongs to the street before them.
      const [way, far] = kind === 'angler' ? [-1, 11] : kind === 'stall' || why === 'guard' ? [1, 6] : [0, 0];
      for (let k = 1; node < 0 && k <= far; k++) node = this.nodeAt(x + Math.sin(yaw) * k * way, y, z + Math.cos(yaw) * k * way);
      if (node < 0) return;
      const ground = kind === 'angler' ? y : levelTop(nodeLevel(node));
      const s: Spot = { kind, id, node, x, y: ground, z, yaw, seat: seated ? y - ground : 0, why, taken: taken.has(id) };
      this.spots.push(s);
      push(this.spotsAt, node, s);
    };
    const id = (a: StreetAnchor) => `${a.kind}:${Math.round(a.x * 10)}:${Math.round(a.y * 10)}:${Math.round(a.z * 10)}`;
    for (const a of street) {
      if (a.kind === 'seat') add('seat', id(a), a.x, a.y, a.z, facing(a.dx, a.dz), true);
      // Customers stand in front of a shop counter and look at it.
      else if (a.kind === 'counter') add('browse', id(a), a.x + a.dx * 0.35, a.y, a.z + a.dz * 0.35, facing(-a.dx, -a.dz), false);
      else if (a.kind === 'stall') add('stall', id(a), a.x, a.y, a.z, facing(a.dx, a.dz), false);
      else if (WAITS.has(a.kind)) add('wait', id(a), a.x, a.y, a.z, facing(a.dx, a.dz), false, a.kind);
    }
    for (const a of this.places) {
      if (a.kind === 'seat' || a.kind === 'browse' || a.kind === 'stall' || a.kind === 'counter' || a.kind === 'angler') add(a.kind, a.id, a.x, a.y, a.z, a.yaw + Math.PI, a.kind === 'seat');
    }
    this.stalls = this.spots.filter((s) => s.kind === 'stall' || s.kind === 'counter');
  }

  private compare(): void {
    const { rooms, grid } = this.town;
    this.touched = [];
    if (this.seen.length === rooms.length) {
      for (let n = 0; n < rooms.length && this.touched.length <= 12; n++) if (rooms[n] !== this.seen[n]) this.touched.push({ x: grid.centers[nodeCell(n) * 2]!, y: levelTop(nodeLevel(n)), z: grid.centers[nodeCell(n) * 2 + 1]! });
      if (this.touched.length > 12) this.touched = [];
    }
    this.seen = rooms.slice();
  }

  /** Walkable node under a point, or -1. */
  nodeAt(x: number, y: number, z: number): NodeId {
    const { town } = this;
    const cell = town.grid.cellAt(x, z);
    if (cell < 0) return -1;
    const level = Math.round((y - 0.35 - DECK_Y) / (levelTop(1) - levelTop(0)));
    const levels = town.rooms.length / town.grid.cellCount;
    if (level < 0 || level >= levels) return -1;
    const node = cell * levels + level;
    return this.nav.region[node]! >= 0 ? node : -1;
  }

  /** Height of the paving of a street above its deck. */
  rise(node: NodeId, x: number, z: number): number {
    return this.ground.rise(nodeCell(node), x, z);
  }

  /** The nearest dry point for someone who stands in a pond, null for everyone else. */
  shore(x: number, y: number, z: number): [number, number] | null {
    for (const a of this.ponds) {
      const [dx, dz] = [x - a.x, z - a.z];
      const d = Math.hypot(dx, dz) || 1;
      const r = a.radius * 1.22 + 0.3;
      if (d < r && Math.abs(y - a.y) < 1) return [a.x + (dx / d) * r, a.z + (dz / d) * r];
    }
    return null;
  }

  /** On foot from one surface to another: across the middle of every edge between. Empty when there is no way. */
  route(from: NodeId, to: NodeId): Step[] {
    const { links } = this.nav;
    const { quads, verts } = this.town.grid;
    const came = new Map<NodeId, number>([[from, -1]]);
    const queue = [from];
    for (let q = 0; q < queue.length && !came.has(to); q++)
      for (let k = 0; k < 4; k++) {
        const n = links[queue[q]! * 4 + k]!;
        if (n < 0 || came.has(n)) continue;
        came.set(n, queue[q]! * 4 + k);
        queue.push(n);
      }
    const out: Step[] = [];
    for (let e = came.get(to) ?? -1; e >= 0; e = came.get(Math.floor(e / 4))!) {
      const node = Math.floor(e / 4);
      const [a, b] = [quads[nodeCell(node) * 4 + (e & 3)]! * 2, quads[nodeCell(node) * 4 + ((e + 1) & 3)]! * 2];
      out.unshift({ x: (verts[a]! + verts[b]!) / 2, y: levelTop(nodeLevel(node)), z: (verts[a + 1]! + verts[b + 1]!) / 2, node: links[e]! });
    }
    return out;
  }

  center(node: NodeId): { x: number; y: number; z: number } {
    const c = nodeCell(node);
    const { centers } = this.town.grid;
    return { x: centers[c * 2]!, y: levelTop(nodeLevel(node)), z: centers[c * 2 + 1]! };
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}

export const damp = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);

/** `Math.hypot` takes ten times as long. */
export const dist = (x: number, z: number): number => Math.sqrt(x * x + z * z);
