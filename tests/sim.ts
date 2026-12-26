import { readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera } from 'three/webgpu';
import { vi } from 'vitest';
import type { Drawing, Engine, PropRef } from '../src/engine';
import { BREEDS, JOINTS } from '../src/engine/actors/animals/assets';
import { Rig } from '../src/engine/actors/animals/rig';
import { Walkers } from '../src/engine/actors/people/walkers';
import { MeshWriter, STREAMS } from '../src/engine/geometry/meshWriter';
import { matsOf } from '../src/engine/scene-gpu/cityGeometry';
import { computeFields, createGrid, DECK_Y, demoTown, type Edit, findFormations, type Formation, LEVELS, packRoom, Town } from '../src/model';
import type { Disc } from '../src/scene/architecture/floor';

const read = (name: string) => JSON.parse(readFileSync(`public/assets/people/${name}`, 'utf8'));
/** Takes every call and answers with itself. */
const mute: never = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : mute), set: () => true, apply: () => mute, construct: () => mute }) as never;

/** Bodies that nobody draws. */
class Crowd {
  readonly loaded = true;
  readonly walkers = new Walkers();
  readonly avatars = read('cast/bodies.json').avatars;
  readonly early = this.avatars.length;
  readonly known = this.early;
  readonly clips = read('acts.json').clips;
  readonly show = () => -1;
  readonly begin = () => {};
  readonly end = this.begin;
  readonly walk = this.begin;
  readonly paint = this.begin;
  readonly wear = this.begin;
}

/** Cats and dogs that nobody draws. */
class Beasts {
  readonly rigs = Object.fromEntries(BREEDS.map((b) => [b, new Rig(JOINTS[b])]));
  readonly cast = () => {};
  readonly spray = this.cast;
  readonly update = this.cast;
}

// Files may share their modules, and the others want the real ones.
vi.resetModules();
vi.doMock('../src/engine', async (actual) => ({ ...(await actual<object>()), Crowd, Beasts, Moths: mute, Birds: mute, ContactShadows: mute }));

const { Architecture } = await import('../src/scene/architecture/architecture');
const { discs, footing } = await import('../src/scene/architecture/floor');
const { billing } = await import('../src/scene/formations/billboard');
const { BUILDERS } = await import('../src/scene/formations/builders');
const { FormationView } = await import('../src/scene/formations/formationView');
const { Stage } = await import('../src/scene/formations/stage');
const { survey } = await import('../src/scene/architecture/underfoot');
const { Life } = await import('../src/scene/life/life');
export const { G } = await import('../src/engine');
vi.doUnmock('../src/engine');
vi.resetModules();

export const grid = createGrid();
export const room = packRoom(0, 1);
/** Rooms of the title city no further than 55 m from its baths. */
export const quarter = (): Uint8Array => demoTown(grid, 'title').map((v, k) => (Math.hypot(grid.centers[Math.floor(k / LEVELS) * 2]! - 44, grid.centers[Math.floor(k / LEVELS) * 2 + 1]! + 45) < 55 ? v : 0));

/** Set-pieces are drawn under numbers from here on. */
const PIECES = grid.cellCount * LEVELS;

/** Vehicles without a picture, as many as there may be. */
class Fleet {
  readonly slots: (object | null)[] = Array(72).fill(null);
  readonly shine = () => {};
  add(model: string, look: object = {}): object | null {
    const k = this.slots.indexOf(null);
    return k < 0 ? null : (this.slots[k] = { model, matrix: new Matrix4(), presence: 0, lamps: 1, brake: 0, signal: 0, thrust: 0, cabin: 0, spin: 0, gear: 0, alarm: 0, seed: 0.5, ...look });
  }
  remove(v: object): void {
    const k = this.slots.indexOf(v);
    if (k < 0) throw new Error('removed twice');
    this.slots[k] = null;
  }
  get used(): number {
    return this.slots.filter(Boolean).length;
  }
}

/** A town and those who live in it, without a picture: architecture and set-pieces say where they can be. */
export class Sim {
  readonly fleet = new Fleet();
  readonly camera = new PerspectiveCamera(40, 1.6, 0.1, 2000);
  readonly town = new Town(grid);
  readonly architecture;
  readonly life;
  /** What stands there: geometry by room, props by group, and the set-pieces. */
  readonly drawn = new Map<number, Drawing['chunks']>();
  readonly placed = new Map<string, readonly PropRef[]>();
  sets: Pick<Drawing, 'chunks' | 'props'>[] = [];
  /** Boxes around what is drawn, by unit. */
  protected readonly boxes = new Map<number, Float32Array>();
  private readonly geometry = {
    set: (id: number, chunks: Drawing['chunks'] | null): boolean => {
      if (!chunks) return this.drawn.delete(id) && this.boxes.delete(id);
      this.box(id, chunks);
      return !!this.drawn.set(id, chunks);
    },
    boxes: (each: (boxes: Float32Array) => void): void => this.boxes.forEach(each),
  };
  private readonly writer = new MeshWriter();
  /** Set-pieces the ground knows of. */
  private laid: string[] = [];

  constructor(tier: number, demo?: Parameters<typeof demoTown>[1]) {
    this.camera.position.set(120, 90, 120);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld(true);
    const nothing = () => {};
    const engine = {
      renderer: mute, scene: mute, gi: mute, fog: mute, feature: nothing, lights: { set: nothing, floating: new Set(), brightest: () => null }, tally: nothing,
      camera: this.camera, fleet: this.fleet, farShore: { roofAt: () => 0 }, water: { heightAt: () => 0, splash: nothing, plough: nothing }, weather: { burst: nothing }, props: { set: (group: string, refs: readonly PropRef[]) => void this.placed.set(group, refs) }, geometry: this.geometry,
      await: nothing, invalidateShadows: nothing, spare: { run: (work: (ms: number) => void) => work(1e6) },
    } as unknown as Engine;
    this.architecture = new Architecture(engine, this.town);
    this.life = new Life(engine, this.town, this.architecture.ground);
    // The same town lives the same way every time, however busy the machine is.
    const { people } = this.life as unknown as { people: Record<'throng' | 'aloft' | 'wardrobe', object> };
    for (const who of [people.throng, people.aloft, people.wardrobe]) Object.assign(who, { clock: () => 0 });
    this.life.setTier(tier);
    if (demo) this.load(demoTown(grid, demo));
    else this.edit([]);
  }

  private box(id: number, chunks: Drawing['chunks']): void {
    this.boxes.set(id, matsOf(STREAMS.map((s) => chunks[s])).boxes);
  }

  load(rooms: Uint8Array): void {
    this.town.load(rooms);
    this.settle(Array(grid.cellCount).keys());
  }

  edit(edits: readonly Edit[] | readonly Omit<Edit, 'from'>[]): void {
    this.town.apply(edits);
    this.settle(edits.flatMap((e) => [e.cell, ...grid.vertCells.filter((c) => c.includes(e.cell)).flat()]));
  }

  protected settle(cells: Iterable<number>): void {
    const { town, architecture, writer } = this;
    const found = findFormations(town);
    architecture.reserved = FormationView.prototype.reserve.call({ town }, found);
    architecture.invalidateCells(cells);
    architecture.flush();
    architecture.search();
    const sharing = new Map<number, Formation[]>();
    for (const f of found) for (const c of f.cells) sharing.set(c, [...(sharing.get(c) ?? []), f]);
    const bills = billing(town, found);
    const solids: Disc[] = [];
    this.sets = [];
    const laid: string[] = [];
    for (const id of this.boxes.keys()) if (id >= PIECES) this.boxes.delete(id);
    const places = found.flatMap((f, i) => {
      const stage = new Stage(town, writer, f, sharing, bills.get(f.id) ?? []);
      stage.beat(0, f.x, f.y, f.z);
      const steps = BUILDERS[f.kind](stage);
      while (steps && !steps.next().done);
      const drawing = writer.finish();
      this.sets.push(drawing);
      if (!f.level) {
        solids.push(...discs(footing(drawing, DECK_Y)));
        const steps = survey(drawing, DECK_Y);
        let step = steps.next();
        while (!step.done) step = steps.next();
        architecture.ground.lay(f.id, step.value);
        laid.push(f.id);
      }
      this.box(PIECES + i, drawing.chunks);
      return stage.spots;
    });
    for (const id of this.laid) if (!laid.includes(id)) architecture.ground.lay(id, null);
    this.laid = laid;
    this.life.rebuild(found, { fields: computeFields(town, found), street: architecture.anchors('door', 'lamp', 'perch', 'seat', 'counter', 'stall', 'queue', 'lean', 'shelter', 'smokers', 'game', 'stop', 'drop', 'guard', 'berth', 'rocks', 'landing'), outlooks: architecture.outlooks, backs: architecture.backs, places, solids: [...architecture.anchors('block', 'solid').filter((a) => a.y < DECK_Y + 1), ...solids], flat: (cell, level) => architecture.flat(cell, level) });
  }

  run(seconds: number, each: () => void = () => {}, dt = 1 / 30): void {
    for (let t = 0; t < seconds; t += dt) {
      this.life.update(dt);
      each();
    }
  }
}
