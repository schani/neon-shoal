import type { Drawing, Engine, Light, PropRef } from '../src/engine';
import { type Edit, findFormations, type Grid, LEVELS, Town } from '../src/model';
import { Architecture, MANY } from '../src/scene/architecture/architecture';
import { FormationView } from '../src/scene/formations/formationView';

type Chunks = Drawing['chunks'];

/** An architecture drawing into tables instead of the GPU, told about edits the way `CityScene.onEdits` does. */
export class City {
  readonly geometry = new Map<number, Chunks>();
  readonly props = new Map<string, readonly PropRef[]>();
  readonly lights = new Map<string, readonly Light[]>();
  readonly architecture: Architecture;
  /** Rooms drawn since this was last emptied. */
  readonly drawn = new Set<number>();
  private reservedKey = '';

  constructor(readonly town: Town) {
    const engine = {
      geometry: {
        set: (id: number, chunks: Chunks | null) => {
          if (chunks) this.geometry.set(id, chunks), this.drawn.add(id);
          else this.geometry.delete(id);
          return true;
        },
      },
      props: { set: (group: string, refs: readonly PropRef[]) => void this.props.set(group, refs) },
      lights: { set: (group: string, lights: readonly Light[]) => void this.lights.set(group, lights) },
      invalidateShadows: () => {},
    } as unknown as Engine;
    this.architecture = new Architecture(engine, town);
  }

  private reserve(): ReadonlySet<number> {
    return FormationView.prototype.reserve.call({ town: this.town } as FormationView, findFormations(this.town));
  }

  /** The same steps as `CityScene.onEdits`. */
  edited(edits: readonly Edit[]): void {
    this.architecture.invalidate(edits);
    const reserved = this.reserve();
    const key = [...reserved].sort((a, b) => a - b).join();
    if (key !== this.reservedKey) {
      const before = this.architecture.reserved;
      const moved = new Set<number>();
      for (const p of reserved) if (!before.has(p)) moved.add(Math.floor(p / LEVELS));
      for (const p of before) if (!reserved.has(p)) moved.add(Math.floor(p / LEVELS));
      this.architecture.reserved = reserved;
      if (edits.length <= MANY) this.architecture.invalidateCells(moved);
      this.reservedKey = key;
    }
    this.architecture.flush(0);
  }

  /** One frame of catching up, or all of it. */
  settle(budget = Infinity): void {
    while (this.architecture.behind) {
      this.architecture.flush(budget);
      if (budget < Infinity) return;
    }
  }

  /** Everything drawn anew, whatever was there. */
  static fresh(town: Town, order: Iterable<number> = Array(town.grid.cellCount).keys()): City {
    const city = new City(town);
    city.architecture.reserved = city.reserve();
    city.architecture.invalidateCells(order);
    city.architecture.flush();
    const missing = town.rooms.findIndex((room, id) => room > 0 && !city.geometry.has(id));
    if (missing >= 0) throw new Error(`${Math.floor(missing / LEVELS)}/${missing % LEVELS} is missing`);
    return city;
  }

  /** What a room consists of, by kind. */
  room(id: number): Record<string, unknown> {
    const rooms = (this.architecture as unknown as { rooms: Map<number, Omit<Drawing, 'chunks'>> }).rooms;
    const { emitters, anchors, props, lights } = rooms.get(id) ?? {};
    return { ...this.geometry.get(id), emitters, anchors, props, lights };
  }
}

/** Whether two drawings, or parts of them, are the same to the last bit. */
export const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    const [p, q] = [a as unknown as ArrayLike<unknown>, b as unknown as ArrayLike<unknown>];
    if (p.length !== q.length) return false;
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i] && !same(p[i], q[i])) return false;
    return true;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

export interface Difference {
  cell: number;
  level: number;
  /** Streams and lists that differ. */
  what: string[];
}

/** Rooms that look different in two pictures of the same town. */
export function differences(a: City, b: City): Difference[] {
  const out: Difference[] = [];
  const { rooms } = a.town;
  for (let id = 0; id < rooms.length; id++) {
    if (!rooms[id] && !a.geometry.has(id) && !b.geometry.has(id)) continue;
    const [p, q] = [a.room(id), b.room(id)];
    const what = [...new Set([...Object.keys(p), ...Object.keys(q)])].filter((k) => !same(p[k], q[k]));
    if (what.length) out.push({ cell: Math.floor(id / LEVELS), level: id % LEVELS, what });
  }
  return out;
}

/** Groups handed to the engine that do not hold what the rooms hold. */
export function strays(a: City, b: City): string[] {
  const list = (m: ReadonlyMap<string, readonly unknown[]>, k: string) => (m.get(k) ?? []).map((v) => JSON.stringify(v)).sort();
  const out: string[] = [];
  for (const what of ['props', 'lights'] as const)
    for (const k of new Set([...a[what].keys(), ...b[what].keys()])) if (list(a[what], k).join() !== list(b[what], k).join()) out.push(`${what} ${k}`);
  return out;
}

export const copyOf = (town: Town, grid: Grid = town.grid): Town => {
  const t = new Town(grid);
  t.load(town.rooms.slice());
  return t;
};
