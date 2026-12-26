import { type Anchor, type AnchorKind, type Drawing, type Emitter, type Engine, Mat, type MeshChunk, MeshWriter, type NeonName, type ScreenProgramme, STEPS } from '../../engine';
import {
  type CornerKind,
  cornerInset,
  DECK_Y,
  edgeNormal,
  type Edit,
  footprint,
  hash,
  homely,
  LEVELS,
  levelBase,
  levelTop,
  lived,
  outlineAt,
  roomHue,
  roomStyle,
  roomSwatch,
  type Town,
  TURNS,
  turnsOf,
  type Wall,
  WALL_INSET,
  walls,
} from '../../model';
import type { Beside, DeckCtx, EdgeKind, RoomCtx, StyleBuilder, WallCtx } from './context';
import { porch, stovepipe } from './parts/common/homely';
import { buildingOf, leadOf } from './parts/common/variety';
import { runOf } from './plan/run';
import type { Drafter } from './drafter';
import { doorsteps, type Footing, overStreet } from './floor';
import { backs, floors, type Front, panes, windows } from './outlook';
import { floorsAt, Ground, isStreet, type Lamp, lampsAt, overhung } from './streetPlan';
import { STYLE_BUILDERS } from './styles';
import { type Patch, survey } from './underfoot';
import { FILMS, type Hung, NEONS, neonSuits, Uniques } from './uniques';

/** Props and lamps are handed over in square groups of this many metres. */
const CHUNK_SIZE = 36;
const CHUNKS_PER_ROW = 9;
/** Steps of `opposite`; coarse so that distant edits rarely touch a room, and none beyond what a style tells apart. */
const OPPOSITE = [16, 12, 9, 7.5, 6, 4.5, 3];
const RAY_STEP = 1.5;
/** Steps that fall short of the first. */
const RAY = 10;
/** Metres between the middles of two cells that may be in view of each other, by a wall of their own or one it continues. */
const SIGHT = 25;
/** Edits whose surroundings come before anything else. */
const AT_ONCE = 6;
/** More edits than this at once mean another city. */
export const MANY = 200;
/** Highest storey that looks different in a small town, but for the topmost. */
const LOW = 3;
/** At most so many places on a roof, on the balconies of a storey and at its windows, and how far apart. */
const ON_ROOF = [12, 0.8] as const;
const ON_BALCONIES = [3, 1] as const;
const AT_WINDOWS = 2;
/** Metres behind the line of a wall at the street that its foot may still be seen. */
const BEHIND = 0.1;
/** Metres between two who lean on a wall. */
const AT_WALLS = 0.8;
/** The style of the towers, whose windows do not open. */
const SEALED = 2;

/** What of a drawing `Architecture.places` looks at; the drawing itself goes to a worker. */
const copyOf = ({ core, detail }: Drawing['chunks']): Drawing['chunks'] => {
  const copy = (m: MeshChunk | undefined) => m && { ...m, position: m.position.slice(), normal: m.normal.slice(), data: m.data.slice(), index: m.index.slice() };
  return { core: copy(core), detail: copy(detail) } as Drawing['chunks'];
};

type Edges = [EdgeKind, EdgeKind, EdgeKind, EdgeKind];

interface Room extends Omit<Drawing, 'chunks'> {
  /** Hash of everything the geometry depends on. */
  key: number;
  /** See `DeckCtx.standing` and `doorsteps`. */
  footing: Footing;
  doorsteps: Footing;
  /** Hash of both. */
  feet: number;
  /** Where people can be seen from outside: on the roof, on balconies, at windows, with their back to its wall in the street. */
  outlooks: readonly Anchor[];
  /** See `panes`. */
  panes: readonly Anchor[];
}

/** Who takes what is drawn. */
interface Taker {
  geometry: Pick<Engine['geometry'], 'set'>;
  props: Pick<Engine['props'], 'set' | 'expect'>;
  lights: Pick<Engine['lights'], 'set'>;
  invalidateShadows(): void;
}

/** A whole town to be drawn on another thread. */
export interface Commission {
  rooms: Uint8Array;
  reserved: ReadonlySet<number>;
  others: Hung<ScreenProgramme>['others'];
}

/** Some of it, drawn; what hangs where comes with the last. */
export interface Draft {
  rooms: (readonly [id: number, room: Room, chunks: Drawing['chunks'], patch: Patch | null])[];
  hung?: readonly [Hung<NeonName>, Hung<ScreenProgramme>];
}

/** Turns the town into geometry, one cached drawing per room. */
export class Architecture {
  private readonly rooms = new Map<number, Room>();
  private readonly writer = new MeshWriter();
  private readonly chunkCells: number[][] = Array.from({ length: CHUNKS_PER_ROW ** 2 }, () => []);
  /** Per cell: itself and every cell sharing a vertex. */
  private readonly rings: number[][];
  /** Per cell and edge, lazily: the cells met when marching outwards in RAY_STEPs. */
  private readonly rays: (Int16Array | undefined)[];
  /** Rooms to look at again first, and those that can wait a few frames. */
  private readonly urgent = new Set<number>();
  private readonly dirty = new Set<number>();
  /** Cells of the former that are redrawn and not yet handed over. */
  private readonly near = new Set<number>();
  /** Cells redrawn since `flush` last returned any. */
  private readonly changed = new Set<number>();
  /** Searches for `Room.outlooks` that have not ended. */
  private readonly searches = new Map<number, Generator<void, Anchor[]>>();
  /** Another city is being drawn, so nobody waits for a click. */
  private whole = false;
  /** A room could not be drawn, and it was said. */
  private failed = false;
  /** `RoomCtx.homely` of the rooms as drawn. */
  private homely = 1;
  /** `RoomCtx.lived` in thirds, per cell, and `DeckCtx.lamps`, per corner of the grid. */
  private lived: ArrayLike<number>;
  private lamps: Uint8Array;
  /** Houses may have come or gone since. */
  private moved = true;
  /** Wall offsets asked for since the last edit. */
  private readonly offsets = new Map<number, number>();
  private readonly neon = new Uniques(NEONS, neonSuits);
  private readonly films = new Uniques(FILMS, () => 0, 600, true);
  /** See `StyleBuilder.machines`. */
  private machines: ReadonlyMap<number, unknown> = new Map();
  /** Decks (level 0) and roofs claimed by formations, as cell * LEVELS + level. */
  reserved: ReadonlySet<number> = new Set();
  /** Height of the streets and what stands on them, for everyone who walks there. */
  readonly ground: Ground;

  constructor(
    private readonly engine: Taker,
    private readonly town: Town,
    private readonly drafter?: Drafter,
  ) {
    const { grid } = town;
    this.lived = new Uint8Array(grid.cellCount);
    this.lamps = new Uint8Array(grid.vertCount);
    this.ground = new Ground(town, (c) => this.reserved.has(c * LEVELS), () => this.anchors('block'));
    this.rays = Array.from({ length: grid.cellCount * 4 });
    this.rings = Array.from({ length: grid.cellCount }, (_, c) => {
      const ring = new Set([c]);
      for (let k = 0; k < 4; k++) for (const n of grid.vertCells[grid.quads[c * 4 + k]!]!) ring.add(n);
      return [...ring];
    });
    for (let c = 0; c < grid.cellCount; c++) this.chunkCells[this.chunkOf(c)]!.push(c);
  }

  /** Adverts that set-pieces put up, which no wall is to repeat nearby. */
  heed(adverts: readonly { cell: number; edge: number; what: ScreenProgramme }[]): void {
    this.films.heed(adverts.map(({ cell, edge, what }) => ({ what, ...this.lookout(cell, edge) })));
  }

  /** The middle of a cell and which way one of its sides looks. */
  private lookout(cell: number, edge: number): { x: number; z: number; yaw: number } {
    const { centers, quads, verts } = this.town.grid;
    const [a, b] = [edge, (edge + 1) % 4].map((k) => quads[cell * 4 + k]! * 2) as [number, number];
    return { x: centers[cell * 2]!, z: centers[cell * 2 + 1]!, yaw: Math.atan2(verts[a + 1]! - verts[b + 1]!, verts[b]! - verts[a]!) };
  }

  /** Mark everything whose geometry depends on these edits. */
  invalidate(edits: readonly Edit[]): void {
    const { centers, cellCount } = this.town.grid;
    if (this.drafter?.busy) this.dismiss();
    const { machines } = this;
    this.machines = new Map(STYLE_BUILDERS.flatMap((style) => [...(style.machines?.(this.town) ?? [])]));
    for (const id of new Set([...machines.keys(), ...this.machines.keys()]))
      if (machines.get(id) !== this.machines.get(id)) for (const c of this.rings[Math.floor(id / LEVELS)]!) for (let l = 0; l < LEVELS; l++) this.dirty.add(c * LEVELS + l);
    this.moved = true;
    if (edits.length > MANY) {
      this.whole = true;
      for (let p = 0; p < cellCount * LEVELS; p++) this.dirty.add(p);
      return;
    }
    edits.forEach(({ cell, level, to }, i) => {
      const set = i < AT_ONCE ? this.urgent : this.dirty;
      const own = cell * LEVELS + level;
      // What is built comes first and what is taken away goes last, so that no house is ever seen without a wall.
      if (to) set.add(own);
      for (const l of [level - 1, level + 1]) if (l >= 0 && l < LEVELS) set.add(cell * LEVELS + l);
      for (let k = 0; k < 4; k++) {
        const n = this.town.neighbor(cell, k);
        if (n >= 0) set.add(n * LEVELS + level);
      }
      if (to) return;
      set.delete(own);
      set.add(own);
    });
    for (const { cell, level } of edits) {
      const x = centers[cell * 2]!;
      const z = centers[cell * 2 + 1]!;
      for (const c of this.rings[cell]!) for (let l = 0; l < LEVELS; l++) this.dirty.add(c * LEVELS + l);
      for (let c = 0; c < cellCount; c++) if ((centers[c * 2]! - x) ** 2 + (centers[c * 2 + 1]! - z) ** 2 < SIGHT ** 2) this.dirty.add(c * LEVELS + level);
    }
  }

  invalidateCells(cells: Iterable<number>): void {
    this.moved = true;
    for (const c of cells) {
      for (let l = 0; l < LEVELS; l++) this.urgent.add(c * LEVELS + l);
      for (const n of this.rings[c]!) for (let l = 0; l < LEVELS; l++) this.dirty.add(n * LEVELS + l);
    }
  }

  /** See who lives where, and mark the platforms that this changes. */
  private settle(): void {
    const { town, lived: before, lamps: lit } = this;
    const { quads, cellCount } = town.grid;
    this.lived = lived(town).map((v) => Math.round(v * 3));
    this.lamps = lampsAt(town, this.lived);
    this.moved = false;
    for (let c = 0; c < cellCount; c++) if (before[c] !== this.lived[c] || [0, 1, 2, 3].some((k) => lit[quads[c * 4 + k]!] !== this.lamps[quads[c * 4 + k]!])) this.dirty.add(c * LEVELS);
  }

  /** Redraw what changed for up to `budget` milliseconds, rooms next to the edits first and one of them at least. Returns all cells that changed once nothing is left. */
  flush(budget = Infinity): ReadonlySet<number> | null {
    const { town, drafter } = this;
    if (drafter?.busy && !drafter.failed && budget < Infinity) return this.adopt(drafter, budget);
    this.offsets.clear();
    const now = Math.ceil(homely(town.roomCount()) * 3) / 3;
    if (now !== this.homely) {
      this.homely = now;
      for (let c = 0; c < town.grid.cellCount; c++) for (let l = 0; l <= town.top(c); l++) if (l <= LOW || !town.has(c, l + 1)) this.dirty.add(c * LEVELS + l);
    }
    if (this.moved) this.settle();
    if (drafter?.busy) this.dismiss();
    else if (drafter && !drafter.failed && this.whole && budget < Infinity) {
      this.commission(drafter);
      return null;
    }
    const { near } = this;
    const redraw = (p: number, cells: Set<number>): void => {
      const cell = Math.floor(p / LEVELS);
      // What stands on a street keeps clear of what its walls put there.
      if (p % LEVELS === 0)
        for (const q of this.fronts(cell)) if (this.urgent.delete(q) || this.dirty.delete(q)) redraw(q, cells);
      try {
        if (this.refresh(cell, p % LEVELS)) cells.add(cell);
      } catch (error) {
        if (!this.failed) console.error(`Room ${cell}/${p % LEVELS} cannot be drawn`, error);
        this.failed = true;
      }
    };
    const end = performance.now() + budget;
    for (const p of this.urgent) {
      this.urgent.delete(p);
      this.dirty.delete(p);
      redraw(p, near);
      if (performance.now() >= end) break;
    }
    if (this.pressing) return null;
    do {
      for (const p of this.dirty) {
        if (performance.now() >= end) break;
        this.dirty.delete(p);
        redraw(p, this.changed);
      }
      if (!this.behind) for (const p of [...this.neon.settle(), ...this.films.settle()]) this.dirty.add(p);
    } while (this.behind && performance.now() < end);
    if (this.behind) {
      this.handOver(near);
      for (const c of near) this.changed.add(c);
      near.clear();
      return null;
    }
    this.whole = false;
    const changed = new Set([...near, ...this.changed]);
    near.clear();
    this.changed.clear();
    this.handOver(changed);
    return changed;
  }

  /** Have another thread draw the whole town. */
  private commission(drafter: Drafter): void {
    const { rooms } = this.town;
    drafter.draw({ rooms, reserved: this.reserved, others: this.films.hung.others });
    this.searches.clear();
    this.urgent.clear();
    for (const c of this.near) this.changed.add(c);
    this.near.clear();
    for (const id of this.rooms.keys()) if (!rooms[id] && this.refresh(Math.floor(id / LEVELS), id % LEVELS)) this.changed.add(Math.floor(id / LEVELS));
  }

  /** Take over what that has drawn. Returns what `flush` does. */
  private adopt(drafter: Drafter, budget: number): ReadonlySet<number> | null {
    const { engine, changed } = this;
    const end = performance.now() + budget;
    for (let part = drafter.parts[0]; part && performance.now() < end; part = drafter.parts[0]) {
      const next = part.rooms.pop();
      if (next) {
        const [id, room, chunks, patch] = next;
        this.rooms.set(id, room);
        this.ground.lay(id, patch);
        engine.props.expect(room.props);
        engine.geometry.set(id, chunks);
        changed.add(Math.floor(id / LEVELS));
        continue;
      }
      drafter.parts.shift();
      if (!part.hung) continue;
      this.neon.adopt(part.hung[0]);
      this.films.adopt(part.hung[1]);
      drafter.stop();
      this.dirty.clear();
      this.whole = false;
      const all = new Set(changed);
      changed.clear();
      this.handOver(all);
      return all;
    }
    return null;
  }

  /** The other thread is too late or no help: whatever it has drawn is drawn again here. */
  private dismiss(): void {
    this.drafter!.stop();
    this.rooms.clear();
    this.whole = false;
  }

  /** Begin a town for another thread. */
  begin({ reserved, others }: Commission): void {
    this.reserved = reserved;
    this.films.heed(others);
    this.whole = true;
    for (let p = 0; p < this.town.rooms.length; p++) this.dirty.add(p);
  }

  /** What that is to adopt; `drawn` since the last time. */
  draft(drawn: ReadonlyMap<number, Drawing['chunks']>): Draft {
    const rooms = [...drawn].map(([id, chunks]) => [id, this.rooms.get(id)!, chunks, this.ground.patch(id)] as const);
    return this.behind ? { rooms } : { rooms, hung: [this.neon.hung, this.films.hung] };
  }

  /** Some rooms still show how things were before the last edits. */
  get behind(): boolean {
    return this.pressing || this.dirty.size > 0;
  }

  /** Some of them are next to the edits. */
  get pressing(): boolean {
    return this.urgent.size > 0;
  }

  /** Looks for places above the streets in what was redrawn, for up to `budget` milliseconds. True once there is nothing left. */
  search(budget = Infinity): boolean {
    const end = performance.now() + budget;
    for (const [id, places] of this.searches) {
      let step = places.next();
      while (!step.done && performance.now() < end) step = places.next();
      if (!step.done) return false;
      this.rooms.get(id)!.outlooks = step.value;
      this.searches.delete(id);
      if (performance.now() >= end) break;
    }
    return !this.searching;
  }

  get searching(): boolean {
    return this.searches.size > 0;
  }

  get outlooks(): Anchor[] {
    return [...[...this.rooms.values()].flatMap((r) => r.outlooks.filter((a) => a.kind !== 'back')), ...this.anchors('hall')];
  }

  /** Walls along the streets that somebody can lean on. */
  get backs(): Anchor[] {
    return [...this.rooms.values()].flatMap((r) => r.outlooks.filter((a) => a.kind === 'back'));
  }

  private handOver(changed: ReadonlySet<number>): void {
    if (!changed.size) return;
    this.ground.reset();
    for (const id of new Set([...changed].map((c) => this.chunkOf(c)))) this.group(id);
    this.engine.invalidateShadows();
  }

  emitters(): Emitter[] {
    const out: Emitter[] = [];
    for (const r of this.rooms.values()) for (const e of r.emitters) out.push(e);
    return out;
  }

  /** Windows of a room, the best side first, and whether a door leads in from the street. Null before it is drawn. */
  home(cell: number, level: number): { windows: readonly Anchor[]; door: Anchor | null } | null {
    const room = this.rooms.get(cell * LEVELS + level);
    return room ? { windows: room.panes, door: room.anchors.find((a) => a.kind === 'door') ?? null } : null;
  }

  /** Points of interest of the given kinds: vents for the weather, doors, lamps, seats and gathering places for life. */
  anchors<K extends AnchorKind>(...kinds: K[]): (Anchor & { kind: K })[] {
    const out: (Anchor & { kind: K })[] = [];
    const wanted = (a: Anchor): a is Anchor & { kind: K } => (kinds as AnchorKind[]).includes(a.kind) && !(a.kind === 'door' && this.behindStall(a));
    for (const r of this.rooms.values()) for (const a of r.anchors) if (wanted(a)) out.push(a);
    return out;
  }

  /** Bring one room's geometry up to date. True if anything changed. */
  private refresh(cell: number, level: number): boolean {
    const id = cell * LEVELS + level;
    const old = this.rooms.get(id);
    if (!this.town.has(cell, level)) {
      this.release(id);
      this.engine.geometry.set(id, null);
      this.ground.lay(id, null);
      return this.rooms.delete(id);
    }
    const key = this.keyOf(cell, level);
    if (old?.key === key) return false;
    this.release(id);
    const { chunks, ...rest } = this.build(cell, level);
    const footing = level === 1 ? overStreet(this.town, cell, { chunks, ...rest }) : [];
    const steps = level === 1 ? doorsteps(rest.anchors) : [];
    const feet = [...footing, ...steps].reduce((h, v) => (Math.imul(h, 31) + Math.round(v * 20)) | 0, 0);
    if (feet !== (old?.feet ?? 0)) for (let k = 0; k < 4; k++) if (isStreet(this.town, this.town.neighbor(cell, k))) this.dirty.add(this.town.neighbor(cell, k) * LEVELS);
    const roof = !this.town.has(cell, level + 1);
    this.rooms.set(id, { key, footing, doorsteps: steps, feet, outlooks: old?.outlooks.filter((a) => roof || a.y < levelTop(level) - 1) ?? [], panes: level ? panes(chunks, id) : [], ...rest });
    const floor = isStreet(this.town, cell) || this.streetFronts(cell, level).length > 0;
    if (!floor) this.ground.lay(id, null);
    if (floor || level > 1 || (level && roof)) this.searches.set(id, this.places(cell, level, { chunks: this.whole ? chunks : copyOf(chunks), props: rest.props }));
    if (this.whole) {
      this.search();
      this.engine.props.expect(rest.props);
    }
    // Takes the arrays along.
    this.engine.geometry.set(id, chunks);
    return true;
  }

  /** See `Room.outlooks`. Tells the ground on the way what lies on it. */
  private *places(cell: number, level: number, drawing: Pick<Drawing, 'chunks' | 'props'>): Generator<void, Anchor[]> {
    const { town } = this;
    const part = cell * LEVELS + level;
    const fronts = this.streetFronts(cell, level);
    if (isStreet(town, cell) || fronts.length) {
      const outside = ({ x, z, dx, dz }: Front, u: number, v: number): boolean => (u - x) * dz - (v - z) * dx > -BEHIND;
      this.ground.lay(part, yield* survey(drawing, DECK_Y, level ? (x, z) => fronts.some((f) => outside(f, x, z)) : undefined));
    }
    if (!level) return [];
    const foot = this.outline(cell, level);
    const around = (by: number): [number, number, number, number] => [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...[0, 1, 2, 3].map((k) => foot[k * 2 + (i & 1)]!)) + (i < 2 ? -by : by)) as [number, number, number, number];
    return [
      ...(town.has(cell, level + 1) || this.reserved.has(part) ? [] : yield* floors(drawing, part, levelTop(level), around(0), ON_ROOF[1], ON_ROOF[0])),
      ...(level > 1 ? yield* floors(drawing, part, levelBase(level), around(1.6), ON_BALCONIES[1], ON_BALCONIES[0]) : []),
      ...(level > 1 && roomStyle(town.rooms[part]!) !== SEALED ? yield* windows(drawing, part, levelBase(level), AT_WINDOWS) : []),
      ...(yield* backs(drawing, part, levelBase(level), fronts, AT_WALLS)),
    ];
  }

  /** Walls of a storey that stand along a street. */
  private streetFronts(cell: number, level: number): Front[] {
    if (level !== 1) return [];
    const foot = this.outline(cell, level);
    return [0, 1, 2, 3].filter((k) => isStreet(this.town, this.town.neighbor(cell, k))).map((k) => {
      const [x, z] = [foot[k * 2]!, foot[k * 2 + 1]!];
      const [dx, dz] = [foot[((k + 1) & 3) * 2]! - x, foot[((k + 1) & 3) * 2 + 1]! - z];
      const length = Math.hypot(dx, dz);
      return { x, z, dx: dx / length, dz: dz / length, length };
    });
  }

  private release(id: number): void {
    this.searches.delete(id);
    this.neon.clear(id);
    this.films.clear(id);
  }

  /** Storeys at the height of a street that stand beside it. */
  private fronts(cell: number): number[] {
    return isStreet(this.town, cell) ? [0, 1, 2, 3].map((k) => this.town.neighbor(cell, k)).filter((n) => this.town.has(n, 1)).map((n) => n * LEVELS + 1) : [];
  }

  /** What these leave of it. */
  private pavement(cell: number): Pick<DeckCtx, 'standing' | 'doorsteps'> {
    const rooms = this.fronts(cell).flatMap((p) => this.rooms.get(p) ?? []);
    return { standing: rooms.flatMap((r) => r.footing), doorsteps: rooms.flatMap((r) => r.doorsteps) };
  }

  /** A stall stands before that door: nobody uses it. */
  private behindStall(door: Anchor): boolean {
    const cell = Math.floor(door.part / LEVELS);
    return door.part % LEVELS === 1 && this.town.grid.neighbors.subarray(cell * 4, cell * 4 + 4).some((n) => this.rooms.get(n * LEVELS)?.anchors.some((a) => a.kind === 'block' && Math.hypot(a.x - door.x, a.z - door.z) < a.size) ?? false);
  }

  private keyOf(cell: number, level: number): number {
    const { town } = this;
    const { rooms } = town;
    let a = 0x811c9dc5;
    let b = 0x1b873593;
    const mix = (v: number) => {
      a = Math.imul(a ^ v, 0x01000193);
      b = Math.imul(b ^ (v + 0x9e37), 0x5bd1e995);
      b ^= b >>> 15;
    };
    const own = cell * LEVELS + level;
    const [low, high] = [Math.max(0, level - 1), Math.min(LEVELS - 1, level + 1)];
    let [top, foot] = [level, level];
    while (town.has(cell, top + 1)) top++;
    while (foot > 0 && town.has(cell, foot - 1)) foot--;
    const [open, hangs] = [top === level, foot === level && level > 0];
    for (let l = low; l <= high; l++) mix(rooms[own - level + l]!);
    // Which of the rooms around it touches shows in its outline, which of those above in the ledge between the two.
    for (const l of open || STYLE_BUILDERS[roomStyle(rooms[own + 1]!)]!.seals ? [level] : [level, level + 1])
      for (let k = 0; k < 4; k++) for (const e of outlineAt(town, cell, l, k) ?? [-1]) mix(e);
    const nextDoor = [0, 1, 2, 3].map((k) => town.neighbor(cell, k));
    const under = town.below(cell, level);
    // Higher ones have no posts, which rooms around share.
    const props = hangs && level - under <= 4;
    for (const n of this.rings[cell]!) {
      const i = n * LEVELS;
      // Roofs and streets go by which of those around are taken.
      let h = open && this.reserved.has(i + level) ? 1 : 0;
      if (props) h += (rooms[i + level] ? 4 : 0) + (rooms[i + level - 1] ? 8 : 0);
      if (nextDoor.includes(n)) {
        // A building in several cells has one roof.
        if (open && rooms[i + level]) h += (rooms[i + level] === rooms[own] && leadOf(town.grid, n) === leadOf(town.grid, cell) ? 16 : 0) + (rooms[i + high] ? 32 : 0);
        if (level > 0 && rooms[i + level - 1] && (hangs || !rooms[i + level])) h += 64 + (level > 1 && !this.reserved.has(i + level - 1) ? 128 * Math.round(512 * this.pitchOf(n, level - 1)) : 0);
      }
      mix(h);
      if (level > 0 || !open) continue;
      // Streets go by the district of those around and where houses stand, pavements by the house that laid them.
      mix(rooms[i] ? roomStyle(rooms[i]!) + 1 : 0);
      mix(nextDoor.includes(n) ? rooms[i + 1]! : rooms[i + 1] ? 1 : 0);
    }
    if (level === 0 && open)
      for (let k = 0; k < 4; k++) {
        const v = town.grid.quads[cell * 4 + k]!;
        mix(floorsAt(town, v) * 2 + (overhung(town, v) ? 1 : 0));
      }
    const { id, from, to } = buildingOf(town, cell, level);
    for (const v of [id, from, to]) mix(v);
    // Of a column counts whether it stands on a platform, whether another building sits on this one, and little of its height.
    mix(Math.min(3, top - level) * 32 + Math.min(3, level - foot) * 4 + (foot === 0 ? 2 : 0) + (top > to ? 1 : 0));
    if (open) {
      // No room asks how much is free above 25 m.
      const lid = this.lid(cell, level);
      mix(lid === LEVELS ? 0 : Math.min(8, lid - level));
    }
    if (hangs) for (const n of nextDoor) mix(under * 2 + (town.has(n, 1) ? 1 : 0));
    for (let k = 0; k < 4; k++) {
      if (!level || town.has(town.neighbor(cell, k), level)) continue;
      mix(this.opposite(cell, k, level) * 2 + (this.seaside(cell, k) ? 1 : 0));
      for (const b of this.beside(cell, k, level)) mix(b ? b.opposite * 4096 + b.from * 64 + b.to * 2 + (b.walkOut ? 1 : 0) : 0), b && mix(b.offset * 512);
      for (const side of [0, 1] as const) mix(this.further(cell, k, level, side) * 512);
    }
    for (let k = 0; k < 4; k++) for (let l = Math.max(1, level - 1); l <= level + 1; l++) mix(this.offset(cell, k, l) * 512);
    if (open || level <= LOW) mix(this.homely * 3);
    if (level === 0) {
      mix(this.lived[cell]!);
      if (open) for (const lamp of this.lampsOf(cell)) mix(lamp);
    }
    for (const u of [this.neon, this.films]) mix(u.key(cell * LEVELS + level));
    if (level === 0) for (const p of this.fronts(cell)) mix(this.rooms.get(p)?.feet ?? 0);
    mix(STYLE_BUILDERS[roomStyle(town.get(cell, level))]!.key?.(town, cell, level) ?? 0);
    return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff);
  }

  private lampsOf(cell: number): Lamp[] {
    return [0, 1, 2, 3].map((k) => this.lamps[this.town.grid.quads[cell * 4 + k]!] as Lamp);
  }

  /** The next room above an open one, or `LEVELS`. */
  private lid(cell: number, level: number): number {
    let lid = level + 1;
    while (lid < LEVELS && !this.town.has(cell, lid)) lid++;
    return lid;
  }

  private chunkOf(cell: number): number {
    const { centers } = this.town.grid;
    const half = CHUNKS_PER_ROW / 2;
    const i = Math.max(0, Math.min(CHUNKS_PER_ROW - 1, Math.floor(centers[cell * 2]! / CHUNK_SIZE + half)));
    const j = Math.max(0, Math.min(CHUNKS_PER_ROW - 1, Math.floor(centers[cell * 2 + 1]! / CHUNK_SIZE + half)));
    return j * CHUNKS_PER_ROW + i;
  }

  /** Hand over the props and lamps of one square. */
  private group(id: number): void {
    const rooms: Room[] = [];
    for (const c of this.chunkCells[id]!)
      for (let l = 0; l < LEVELS; l++) {
        const r = this.rooms.get(c * LEVELS + l);
        if (r) rooms.push(r);
      }
    this.engine.props.set(`city:${id}`, rooms.flatMap((r) => r.props));
    this.engine.lights.set(`city:${id}`, rooms.flatMap((r) => r.lights));
  }

  private build(cell: number, level: number): Drawing {
    const { town, writer: w } = this;
    w.part = cell * LEVELS + level;
    const ctx = this.roomCtx(cell, level);
    const style = STYLE_BUILDERS[ctx.style]!;
    const open = !town.has(cell, level + 1);

    const turn = turnsOf(town.grid)[cell]!;
    let first = true;
    w.signs.names.clear();
    for (const found of walls(town, cell, level)) {
      // The drawn signs belong on the first wall of the two lowest storeys.
      w.signs.next = turn + TURNS * (first && level > 0 && level < 3 ? level - 1 : 2 + ((level * 7 + found.edge * 8) % (STEPS - 2)));
      first = false;
      const wall = this.placed(found, ctx.foot);
      const lk = (wall.edge + 1) % 4;
      const rk = wall.edge;
      const side = (k: number) => ctx.out[k * 2]! * wall.rx + ctx.out[k * 2 + 1]! * wall.rz;
      const offset = this.offset(cell, wall.edge, level);
      const landing = wall.walkOut ? (level > 1 && !this.reserved.has(wall.outCell * LEVELS + level - 1) && this.pitchOf(wall.outCell, level - 1)) || 0 : 0;
      const wc: WallCtx = {
        ...ctx,
        wall,
        w: wall.width,
        h: wall.y1 - wall.y0,
        opposite: this.opposite(cell, wall.edge, level),
        seaside: this.seaside(cell, wall.edge),
        offset,
        flush: { down: this.offset(cell, wall.edge, level - 1) === offset, up: this.offset(cell, wall.edge, level + 1) === offset },
        beside: this.beside(cell, wall.edge, level),
        ml: -side(lk),
        mr: side(rk),
        door: wall.walkOut && landing === 0,
        rise: landing,
        leftCorner: lk,
        rightCorner: rk,
      };
      w.stream('core').wallFrame(wall);
      if (level === 0) style.quay(w, wc);
      else style.wall(w, wc);
      if (level) this.flanks(style, wc);
      if (level === 1 && wc.door) porch(w, wc);
    }

    const y = levelTop(level);
    if (open) {
      const edges = this.edges(cell, level, (n) => town.has(n, level + 1));
      const reserved = this.reserved.has(w.part);
      const lid = this.lid(cell, level);
      const covered = lid < LEVELS;
      const headroom = covered ? levelBase(lid) - y : 100;
      w.stream('core').frame(ctx.cx, y, ctx.cz);
      w.signs.next = turn + TURNS * (2 + ((level * 7 + 5) % (STEPS - 2)));
      if (level === 0) {
        style.deck(w, { ...ctx, edges, covered, headroom, reserved, lamps: this.lampsOf(cell), ...this.pavement(cell) });
      } else {
        const roof = { ...ctx, y, edges, headroom, reserved };
        style.roof(w, roof);
        if (level <= LOW) stovepipe(w, roof);
      }
    } else if (!STYLE_BUILDERS[roomStyle(town.get(cell, level + 1))]!.seals) {
      w.stream('core').surface(level === 0 ? Mat.paving : Mat.concrete, level === 0 ? 0x5b6066 : ctx.swatch.trim);
      style.ledge?.(w, ctx);
      // Below the pavement that the street outside lays up to the wall.
      this.ledge(ctx.foot, this.outline(cell, level + 1), (k) => (level ? y : y - (town.has(town.neighbor(cell, k), 0) ? 0.09 : 0.02)));
    }

    if (level > 0 && !town.has(cell, level - 1)) {
      const b = town.below(cell, level);
      const base = levelBase(level);
      const edges = this.edges(cell, level, (n) => town.has(n, level - 1));
      w.stream('core').frame(ctx.cx, base, ctx.cz);
      style.under(w, { ...ctx, y: base, edges, below: b < 0 ? 'sea' : b === 0 ? 'deck' : 'roof', gap: base - (b < 0 ? 0 : levelTop(b)) });
    }
    return w.finish();
  }

  /** Close the strip between two storeys whose outlines differ. */
  private ledge(lower: Float32Array, upper: Float32Array, height: (edge: number) => number): void {
    const w = this.writer.frame(0, 0, 0);
    let y = 0;
    const tri = (...p: number[]) => {
      const area = (p[2]! - p[0]!) * (p[5]! - p[1]!) - (p[4]! - p[0]!) * (p[3]! - p[1]!);
      if (Math.abs(area) < 0.02) return;
      const up = area > 0;
      const i = w.vertex(p[0]!, y, p[1]!, 0, up ? 1 : -1, 0, p[0]!, p[1]!);
      w.vertex(p[2]!, y, p[3]!, 0, up ? 1 : -1, 0, p[2]!, p[3]!);
      w.vertex(p[4]!, y, p[5]!, 0, up ? 1 : -1, 0, p[4]!, p[5]!);
      w.tri(i, i + 2, i + 1);
    };
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      y = height(k);
      const [ax, az, bx, bz] = [lower[k * 2]!, lower[k * 2 + 1]!, lower[j * 2]!, lower[j * 2 + 1]!];
      const [cx, cz, dx, dz] = [upper[j * 2]!, upper[j * 2 + 1]!, upper[k * 2]!, upper[k * 2 + 1]!];
      const side = (x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
      const [c, d] = [side(cx, cz), side(dx, dz)];
      if (c * d < 0) {
        // The outlines cross: one storey stands out at one end, the other at the other.
        const t = d / (d - c);
        const [x, z] = [dx + (cx - dx) * t, dz + (cz - dz) * t];
        tri(ax, az, x, z, dx, dz);
        tri(x, z, bx, bz, cx, cz);
        continue;
      }
      tri(ax, az, bx, bz, cx, cz);
      tri(ax, az, cx, cz, dx, dz);
    }
  }

  private edges(cell: number, level: number, abuts: (n: number) => boolean): Edges {
    return [0, 1, 2, 3].map((k): EdgeKind => {
      const n = this.town.neighbor(cell, k);
      return !this.town.has(n, level) ? 'open' : abuts(n) ? 'abuts' : 'joined';
    }) as Edges;
  }

  /** Whether something can settle on the roof of a room. */
  flat(cell: number, level: number): boolean {
    return STYLE_BUILDERS[roomStyle(this.town.get(cell, level))]!.flat?.(this.town, cell, level) ?? false;
  }

  /** Height of the roof on a room above its walls; 0 when flat. */
  private pitchOf(cell: number, level: number): number {
    return STYLE_BUILDERS[roomStyle(this.town.get(cell, level))]!.pitch?.(this.town, cell, level) ?? 0;
  }

  private roomCtx(cell: number, level: number): RoomCtx {
    const { town } = this;
    const room = town.get(cell, level);
    const [id, home] = [cell * LEVELS + level, leadOf(town.grid, cell)];
    const foot = this.outline(cell, level);
    const out = new Float32Array(8);
    const corners: CornerKind[] = [];
    for (let k = 0; k < 4; k++) {
      const o = cornerInset(town, cell, level, k, WALL_INSET);
      out[k * 2] = -o.x / WALL_INSET;
      out[k * 2 + 1] = -o.z / WALL_INSET;
      corners.push(o.kind);
    }
    let above = 0;
    while (town.has(cell, level + above + 1)) above++;
    let under = 0;
    while (level - under > 1 && town.has(cell, level - under - 1)) under++;
    return {
      town,
      cell,
      level,
      style: roomStyle(room),
      hue: roomHue(room),
      swatch: roomSwatch(room),
      building: buildingOf(town, cell, level),
      foot,
      out,
      corners: corners as RoomCtx['corners'] & CornerKind[],
      cx: (foot[0]! + foot[2]! + foot[4]! + foot[6]!) / 4,
      cz: (foot[1]! + foot[3]! + foot[5]! + foot[7]!) / 4,
      rnd: (salt) => hash(cell, level, salt, 1),
      crnd: (salt) => hash(cell, salt, 77),
      frnd: (edge, salt) => hash(cell, edge, salt, 33),
      isReserved: (c, l) => this.reserved.has(c * LEVELS + l),
      above,
      under,
      grounded: level - under <= 1 && town.has(cell, 0),
      homely: this.homely,
      lived: this.lived[cell]! / 3,
      neon: (edge, field) => this.neon.ask(id, edge, { site: id * 4 + edge, x: field.x, z: field.z, field }),
      film: (edge, piece = 0) => this.films.ask(id, edge, { site: home + piece * town.grid.cellCount, ...this.lookout(home, edge) }) ?? FILMS[0]!,
    };
  }

  /** How far a wall stands out of its lot: as its building was designed, unless something is in the way. */
  private offset(cell: number, edge: number, level: number): number {
    const { town } = this;
    if (level < 2 || !town.has(cell, level)) return 0;
    const style = STYLE_BUILDERS[roomStyle(town.get(cell, level))]!;
    if (!style.massing) return 0;
    const id = (cell * 4 + edge) * LEVELS + level;
    const done = this.offsets.get(id);
    if (done !== undefined) return done;
    const out = town.neighbor(cell, edge);
    const held = town.below(out, level) === level - 1 || town.has(out, level) || this.reserved.has(cell * LEVELS + level) || [edge, (edge + 1) % 4].some((k) => cornerInset(town, cell, level, k, 1).kind === 'concave');
    const d = held ? 0 : style.massing(town, buildingOf(town, cell, level), cell, edge, level);
    this.offsets.set(id, d);
    return d;
  }

  /** A room's outline, its walls standing where they were designed to. */
  private outline(cell: number, level: number): Float32Array {
    const { town } = this;
    const foot = footprint(town, cell, level);
    const d = [0, 1, 2, 3].map((k) => this.offset(cell, k, level));
    if (d.every((v) => !v)) return foot;
    for (let k = 0; k < 4; k++) {
      const [a, b] = [d[(k + 3) % 4]!, d[k]!];
      if (!a && !b) continue;
      if (!town.has(town.neighbor(cell, k), level) && !town.has(town.neighbor(cell, (k + 3) % 4), level)) {
        // A corner of our own: where the two walls meet.
        const [p, q] = [edgeNormal(town.grid, cell, (k + 3) % 4), edgeNormal(town.grid, cell, k)];
        const det = p.x * q.z - p.z * q.x;
        foot[k * 2]! += (a * q.z - b * p.z) / det;
        foot[k * 2 + 1]! += (b * p.x - a * q.x) / det;
      } else {
        const o = cornerInset(town, cell, level, k, 1);
        foot[k * 2]! -= o.x * (a || b);
        foot[k * 2 + 1]! -= o.z * (a || b);
      }
    }
    return foot;
  }

  private placed(wall: Wall, foot: Float32Array): Wall {
    const { edge, rx, rz } = wall;
    const [l, r] = [((edge + 1) % 4) * 2, edge * 2];
    const [lx, lz] = [foot[l]!, foot[l + 1]!];
    return { ...wall, lx, lz, width: (foot[r]! - lx) * rx + (foot[r + 1]! - lz) * rz };
  }

  /** How much further out a wall stands than the next one beyond its left (0) or right (1) end. Never below 0. */
  private further(cell: number, edge: number, level: number, side: 0 | 1): number {
    const own = this.offset(cell, edge, level);
    const { town } = this;
    const { quads } = town.grid;
    const v = quads[cell * 4 + ((edge + 1 - side) % 4)]!;
    let c = cell;
    let e = (edge + (side ? 3 : 1)) % 4;
    // Around the corner to the next wall that is open to the air; at a corner of our own the two walls simply meet.
    if (!town.has(town.neighbor(c, e), level)) return 0;
    for (let i = 0; i < 8 && town.has(town.neighbor(c, e), level); i++) {
      c = town.neighbor(c, e);
      const k = [0, 1, 2, 3].find((j) => quads[c * 4 + j] === v)!;
      e = side ? (k + 3) % 4 : k;
    }
    return Math.max(0, own - this.offset(c, e, level));
  }

  /** Close the ends of a wall that stands further out than the ones beside it. */
  private flanks(style: StyleBuilder, c: WallCtx): void {
    const [l, r] = [0, 1].map((side) => this.further(c.cell, c.wall.edge, c.level, side as 0 | 1)) as [number, number];
    if (!l && !r) return;
    const w = this.writer.stream('core').surface(Mat.concrete, c.swatch.wall);
    style.flank?.(w, c);
    if (l) w.quad([c.ml * l, 0, -l], [0, 0, 0], [0, c.h, 0], [c.ml * l, c.h, -l]);
    if (r) w.quad([c.w, 0, 0], [c.w - c.mr * r, 0, -r], [c.w - c.mr * r, c.h, -r], [c.w, c.h, 0]);
  }

  /** What continues the wall on edge k to the left and right. */
  private beside(cell: number, k: number, level: number): readonly [Beside | null, Beside | null] {
    const { town } = this;
    if (level === 0) return [null, null];
    const { walls } = runOf(town.grid, cell, k);
    const i = walls.findIndex((s) => s.cell === cell && s.edge === k);
    const at = (j: number): Beside | null => {
      const s = walls[j];
      if (!s || town.get(s.cell, level) !== town.get(cell, level)) return null;
      const out = town.neighbor(s.cell, s.edge);
      if (town.has(out, level)) return null;
      const { from, to } = buildingOf(town, s.cell, level);
      return { opposite: this.opposite(s.cell, s.edge, level), walkOut: town.below(out, level) === level - 1, offset: this.offset(s.cell, s.edge, level), from, to };
    };
    return [at(i - 1), at(i + 1)];
  }

  private seaside(cell: number, edge: number): boolean {
    const out = this.town.neighbor(cell, edge);
    return out < 0 || this.town.top(out) < 0;
  }

  /** Free distance in front of a wall until another room at this level blocks the view. */
  private opposite(cell: number, edge: number, level: number): number {
    const ray = (this.rays[cell * 4 + edge] ??= this.castRay(cell, edge));
    const hit = ray.findIndex((c) => this.town.has(c, level));
    return hit < 0 ? OPPOSITE[0]! : (OPPOSITE.find((d) => d <= (hit + 1) * RAY_STEP) ?? 3);
  }

  private castRay(cell: number, edge: number): Int16Array {
    const { grid } = this.town;
    const a = grid.quads[cell * 4 + edge]! * 2;
    const b = grid.quads[cell * 4 + ((edge + 1) % 4)]! * 2;
    const dx = grid.verts[b]! - grid.verts[a]!;
    const dz = grid.verts[b + 1]! - grid.verts[a + 1]!;
    const l = Math.hypot(dx, dz);
    const x = (grid.verts[a]! + grid.verts[b]!) / 2;
    const z = (grid.verts[a + 1]! + grid.verts[b + 1]!) / 2;
    return Int16Array.from({ length: RAY }, (_, i) => {
      const d = (i + 1) * RAY_STEP;
      return grid.cellAt(x + (dz / l) * d, z - (dx / l) * d);
    });
  }
}
