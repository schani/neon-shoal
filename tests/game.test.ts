import { describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/game/api';
import { Builder } from '../src/game/builder';
import { hourName, WeatherDrift } from '../src/game/clock';
import { Coach } from '../src/game/coach';
import { Focus } from '../src/game/focus';
import { lane } from '../src/game/lane';
import { foresee } from '../src/game/foresight';
import { type GestureSink, Gestures, type Sample } from '../src/game/input/gestures';
import { CAST, type Character } from '../src/game/residents';
import { citySave, DEFAULT_SETTINGS, Store } from '../src/game/store';
import { sight, vantage } from '../src/game/vantage';
import { WishBook, type WishEvent } from '../src/game/wishes';
import { blocked, computeFields, createGrid, DECK_Y, decodeTown, demoTown, encodeTown, FIELD_KINDS, type Fields, FORMATION_KINDS, findFormations, LEVELS, levelTop, packRoom, type Ray, STYLES, Town } from '../src/model';
import { landingStage } from '../src/scene/architecture/parts/common/quay';
import { WalkBody, type WalkInput } from '../src/scene/rig/walkBody';

vi.setConfig({ testTimeout: 240_000 });

const grid = createGrid();
const middle = grid.cellAt(0, 0);
const at = (cell: number) => ({ x: grid.centers[cell * 2]!, z: grid.centers[cell * 2 + 1]! });
const down = (x: number, z: number): Ray => ({ ox: x, oy: 200, oz: z, dx: 0, dy: -1, dz: 0 });
const noFields = (): Fields => Object.fromEntries(FIELD_KINDS.map((k) => [k, new Float32Array(grid.cellCount * LEVELS)])) as Fields;

/** A city of 620 rooms in which all residents found a home. */
const FULL_HOUSE = 'NS1.BwEBAgABAQABBAEADQMQAAMDEAAFAxIAAQQSAAECKgABAioACwUfAAYGKAABAy8AAQEvAAEGKAARBR8AAQEZAAEBGQABBR8ATQMQAAQEEgABBBIAAgcUAAEEAgABAhUEKAABAhUCAgABAwEAAgQSAAEBEQABBxQAFQQpAAEDAAEpAAMBEQABAREAAQUSAAEFEgARBAIAAQMvAAIEAgANAy8AAQEvAAEBLwABBgwAEgEpAAEGDAABBgwAFQEBACUCIQABAiEAAQIhAG0CHQADAhUABQkKAAEJCgABBikAAQYpAC8HBQAqBBIAAQQSAAEEEgABAxEAKgUpAAEFKQBPAwgBEgABBiEAGgYMAAEFCQABBgwAAQYMABEDLwABBgwAAQcJAAIBEQABAREAAQcUAAEHFAAJAiEAAwIhAA0FHwACBR8AAQEZACQCIQAtASkAAQEpAAEFKQABBgwACQEBAAEFEgIFAAEHBQABAQEBIQBFASkAAQIqCygAAQIqAAECKgAmBSkAPwMAAQIAAwQBAEACIQAFBwUAAgIhABYBLwABBigAAQEvAAEBLwABBSkAAQUfAAEFHwAqASkAAQQJAAEECQABASkAIQcSAAIFEgABBRIAFQIdBCgAAQIdAAEBGQABAh0EKABHBxQGEwYGAAEHFAAdBAkAAwEJAgABCQAZBCkAAQMAASkAWgQBAC0GEgABBRIAAQIqAAECKgASBCkAAQQpAEIJCgABCQoAHwMvAAEDLwABAS8AAQYoAAEFIQABBigAAQIdAAECHQALAh0EKAABAREAAQIdABQBAQABBwUAAQQSAAIEEgAXBwUAAQcFAAEBEQABBRIAAQUSABECIQABAiEAAwIhAAEHFAANAiEAMTU';

describe('strokes', () => {
  it('lays a street without gaps and undoes it in one step', () => {
    const town = new Town(grid);
    const b = new Builder(town);
    expect(b.press(down(-30, 2))).toBeNull();
    b.drag(down(0, 3));
    b.drag(down(30, 1));
    expect(b.release()).toMatchObject({ x: 30, z: 1 });
    const n = town.roomCount();
    expect(n).toBeGreaterThan(8);
    for (let x = -30; x <= 30; x += 1.5) expect(town.has(grid.cellAt(x, x < 0 ? 2 + (x + 30) / 30 : 3 - (x * 2) / 30), 0)).toBe(true);
    for (let i = 0; i < town.rooms.length; i++) if (i % LEVELS) expect(town.rooms[i]).toBe(0);
    town.undo();
    expect(town.roomCount()).toBe(0);
    expect(town.canUndo).toBe(false);
    town.redo();
    expect(town.roomCount()).toBe(n);
  });

  it('opens an empty sea with a landing, laid and taken back in one step', () => {
    const town = new Town(grid);
    const b = new Builder(town, (cell) => landingStage(town, cell, { x: 20, z: 30 }));
    b.press(down(0, 0));
    b.release();
    expect(town.roomCount()).toBe(4);
    expect(b.plot).toBe(middle);
    expect(findFormations(town)).toEqual([]);
    const { x, z } = at(middle);
    b.press(down(x, z));
    b.release();
    expect(town.has(middle, 1)).toBe(true);
    town.undo();
    town.undo();
    expect(town.roomCount()).toBe(0);
  });

  it('stays on the level where it began, and on what carries it', () => {
    const town = new Town(grid);
    const b = new Builder(town);
    b.press(down(-12, 0));
    b.drag(down(12, 0));
    b.release();
    const decks = town.roomCount();
    b.press(down(-12, 0));
    b.drag(down(40, 0));
    b.drag(down(-12, 0));
    b.release();
    expect(town.roomCount()).toBe(decks * 2);
    for (let c = 0; c < grid.cellCount; c++) expect(town.top(c)).toBe(town.has(c, 0) ? 1 : -1);
  });

  it('takes a stroke back when it turns into a camera move', () => {
    const town = new Town(grid);
    const b = new Builder(town);
    b.press(down(0, 0));
    b.drag(down(20, 0));
    b.cancel();
    expect(town.roomCount()).toBe(0);
  });

  it('erases along one level and repaints whatever it touches', () => {
    const town = new Town(grid);
    const b = new Builder(town);
    b.press(down(-12, 0));
    b.drag(down(12, 0));
    b.release();
    b.tool = 'paint';
    b.room = packRoom(3, 2);
    b.press(down(-12, 0));
    for (let x = -12; x <= 12; x += 2) b.drag(down(x, 0));
    b.release();
    expect(new Set(town.rooms)).toEqual(new Set([0, packRoom(3, 2)]));
    b.tool = 'erase';
    b.press(down(-12, 0));
    b.drag(down(12, 0));
    b.release();
    expect(town.roomCount()).toBe(0);
  });

  it('refuses to build past the height limit', () => {
    const town = new Town(grid);
    town.apply(Array.from({ length: LEVELS }, (_, level) => ({ cell: middle, level, to: 1 })));
    const { x, z } = at(middle);
    expect(new Builder(town).press(down(x, z))).toBe('limit');
  });
});

describe('gestures', () => {
  const play = () => {
    const log: string[] = [];
    const note = (name: string) => () => void log.push(name);
    const sink: GestureSink = {
      hover: note('hover'),
      press: note('press'),
      drag: note('drag'),
      release: note('release'),
      cancel: note('cancel'),
      secondary: note('secondary'),
      sample: note('sample'),
      orbit: note('orbit'),
      pan: note('pan'),
      zoom: note('zoom'),
      settle: note('settle'),
    };
    const s = (x: number, y: number, o: Partial<Sample> = {}): Sample => ({ id: 1, x, y, touch: false, button: 0, shift: false, alt: false, space: false, ...o });
    return { g: new Gestures(sink), log, s };
  };

  it('tells a right click with a shaky hand from an orbit', () => {
    const { g, log, s } = play();
    g.down(s(10, 10, { button: 2 }));
    g.move(s(12, 11));
    g.move(s(9, 12));
    g.up(s(10, 11, { button: 2 }));
    expect(log).toEqual(['secondary']);
    log.length = 0;
    g.down(s(10, 10, { button: 2 }));
    g.move(s(30, 10));
    g.move(s(10, 10));
    g.up(s(10, 10, { button: 2 }));
    expect(log).toEqual(['orbit', 'settle']);
  });

  it('builds on press, not on release', () => {
    const { g, log, s } = play();
    g.down(s(10, 10));
    expect(log).toEqual(['press']);
    g.move(s(13, 10));
    g.move(s(40, 10));
    g.up(s(40, 10));
    expect(log).toEqual(['press', 'drag', 'release']);
  });

  it('lets a second finger take over without leaving a room behind', () => {
    const { g, log, s } = play();
    const f = (id: number, x: number, y: number) => s(x, y, { id, touch: true });
    g.down(f(1, 100, 100));
    g.down(f(2, 200, 100));
    g.move(f(2, 240, 100));
    g.up(f(2, 240, 100));
    g.move(f(1, 150, 150));
    g.up(f(1, 150, 150));
    expect(log).not.toContain('press');
    expect(log).toContain('zoom');
    log.length = 0;
    g.down(f(1, 100, 100));
    g.up(f(1, 102, 100));
    expect(log).toEqual(['press', 'release']);
    log.length = 0;
    g.down(f(1, 100, 100));
    g.update(0.5);
    g.up(f(1, 100, 100));
    expect(log).toEqual(['secondary']);
  });
});

describe('wishes', () => {
  const cast: Character[] = [
    { ...CAST[0]!, id: 'a', wave: 0, needs: [{ kind: 'floor', min: 3, text: '' }] },
    { ...CAST[0]!, id: 'b', wave: 0, needs: [{ kind: 'near', formation: 'courtyard', within: 10, text: '' }] },
    { ...CAST[0]!, id: 'c', wave: 0, needs: [{ kind: 'field', field: 'glow', min: 5, text: '' }, { kind: 'field', field: 'hush', min: 5, text: '' }] },
  ];
  const run = (book: WishBook, seconds: number): WishEvent[] => {
    const out: WishEvent[] = [];
    for (let t = 0; t < seconds; t += 1 / 60) out.push(...book.update(1 / 60, 1e3));
    return out;
  };
  const tower = (town: Town, cell: number, top: number) => town.apply(Array.from({ length: top + 1 }, (_, level) => ({ cell, level, to: 1 })));

  it('shows the closest room, moves in, frets, and moves on', () => {
    const town = new Town(grid);
    const book = new WishBook(town, cast);
    book.load(null);
    const look = () => book.observe([], noFields, []);
    look();
    run(book, 2);
    expect(book.wishes.map((w) => w.id)).toEqual(['a']);
    tower(town, middle, 2);
    look();
    run(book, 1);
    expect(book.wishes[0]!.conditions[0]!.progress).toBeCloseTo(0.65, 1);
    expect(book.spot('a')).toEqual({ cell: middle, level: 2 });
    town.apply([{ cell: middle, level: 3, to: 1 }]);
    look();
    expect(run(book, 1)).toEqual([]);
    expect(run(book, 3)).toContainEqual({ type: 'moveIn', id: 'a' });
    expect(book.spot('a')).toEqual({ cell: middle, level: 3 });

    town.undo();
    look();
    expect(run(book, 0.8)).toEqual([]);
    expect(run(book, 1)).toContainEqual({ type: 'restless', id: 'a' });
    expect(book.settled()).toHaveLength(0);
    tower(town, grid.neighbors[middle * 4]!, 4);
    look();
    expect(run(book, 6)).toContainEqual({ type: 'moveIn', id: 'a' });
  });

  it('needs every condition in the same room', () => {
    const town = new Town(grid);
    const book = new WishBook(town, [cast[2]!]);
    book.load(null);
    tower(town, middle, 2);
    const fields = noFields();
    fields.glow[middle * LEVELS + 1] = 9;
    fields.hush[middle * LEVELS + 2] = 9;
    book.observe([], () => fields, []);
    run(book, 3);
    expect(book.wishes).toHaveLength(1);
    fields.hush[middle * LEVELS + 1] = 5;
    book.observe([], () => fields, []);
    expect(run(book, 2).map((e) => e.type)).toContain('moveIn');
  });

  it('frets when a save has lost the home', () => {
    const town = new Town(grid);
    const book = new WishBook(town, [cast[0]!]);
    book.load({ tier: 0, homes: { a: -1 }, queue: [], wishing: [] });
    book.observe([], noFields, []);
    expect(run(book, 2)).toContainEqual({ type: 'restless', id: 'a' });
    tower(town, middle, 3);
    book.observe([], noFields, []);
    expect(run(book, 6)).toContainEqual({ type: 'moveIn', id: 'a' });
  });

  it('minds the neighbours, and only the others', () => {
    const town = new Town(grid);
    const [hermit, host]: Character[] = [
      { ...CAST[0]!, id: 'hermit', wave: 0, needs: [{ kind: 'folk', max: 0, within: 14, text: '' }, { kind: 'roof', text: '' }] },
      { ...CAST[0]!, id: 'host', wave: 0, needs: [{ kind: 'folk', min: 1, within: 14, text: '' }] },
    ];
    const book = new WishBook(town, [hermit!, host!]);
    book.load(null);
    tower(town, middle, 2);
    book.observe([], noFields, []);
    const say = (seconds: number) => run(book, seconds).map((e) => `${e.type} ${'id' in e ? e.id : ''}`);
    const events = say(14);
    expect(events).toEqual(['moveIn hermit', 'moveIn host']);
    // One gives a new neighbour a while.
    events.push(...say(90));
    expect(events.slice(0, 3)).toEqual(['moveIn hermit', 'moveIn host', 'restless hermit']);
    expect(book.spot('hermit')).toEqual({ cell: middle, level: 2 });
  });

  it('does not let two people chase each other through the city', () => {
    const town = new Town(grid);
    const book = new WishBook(town, ['ansel', 'dov'].map((id) => ({ ...CAST.find((c) => c.id === id)!, wave: 0 })));
    book.load(null);
    const far = grid.cellAt(40, 0);
    tower(town, middle, 2);
    tower(town, far, 2);
    const fields = noFields();
    for (const cell of [middle, far]) fields.signal[cell * LEVELS + 2] = 9;
    book.observe([], () => fields, []);
    expect(run(book, 600).map((e) => `${e.type} ${'id' in e ? e.id : ''}`)).toEqual(['moveIn ansel', 'moveIn dov', 'restless ansel', 'moveIn ansel', 'restless dov']);
  });

  it('knows who an edit would please or upset, and where one condition is met', () => {
    const town = new Town(grid);
    const book = new WishBook(town, cast);
    book.load(null);
    tower(town, middle, 3);
    const look = () => book.observe(findFormations(town), noFields, []);
    look();
    run(book, 8);
    expect(book.settled().map((s) => s.who.id)).toEqual(['a']);
    const survey = book.survey('a', 0)!;
    expect([1, 2, 3].map((l) => survey.values[middle * LEVELS + l]! >= 1)).toEqual([false, false, true]);
    const trial = new Town(grid);
    tower(trial, middle, 2);
    expect(book.foresee(trial, [], noFields())).toEqual([{ id: 'a', happy: false }]);
    expect(book.foresee(town, findFormations(town), noFields())).toEqual([]);
  });

  it('asks for things that pull apart from the second wave on, yet one city suits nearly everyone', () => {
    const range = (c: Character, field: string) => c.needs.flatMap((n) => (n.kind === 'field' && n.field === field ? [n] : []));
    for (const wave of [1, 2, 3] as const) {
      const here = CAST.filter((c) => c.wave <= wave);
      const loud = here.filter((c) => range(c, 'glow').some((n) => (n.min ?? 0) >= 4));
      const dark = here.filter((c) => range(c, 'glow').some((n) => (n.max ?? 10) <= 2));
      expect(loud.length * dark.length, `wave ${wave}`).toBeGreaterThan(0);
      expect(here.some((c) => c.needs.some((n) => (n.kind === 'folk' && n.max === 0) || n.kind === 'person'))).toBe(true);
    }
    expect(CAST.every((c) => c.needs.length <= 4)).toBe(true);
    const town = new Town(grid);
    town.load(decodeTown(FULL_HOUSE, grid.cellCount)!);
    const book = new WishBook(town);
    book.load(null);
    const f = findFormations(town);
    book.observe(f, () => computeFields(town, f), []);
    for (let t = 0; t < 400; t += 0.1) book.update(0.1, 1e3);
    expect(book.tier.index).toBe(4);
    expect(book.tier.content).toBeGreaterThanOrEqual(28);
  });

  it('never keeps more than three cards, and skipping cycles', () => {
    const town = new Town(grid);
    const book = new WishBook(town);
    book.load({ tier: 2, homes: Object.fromEntries(CAST.slice(0, 8).map((c) => [c.id, -1])), queue: [], wishing: [] });
    book.observe([], noFields, []);
    run(book, 12);
    expect(book.wishes).toHaveLength(3);
    const first = book.wishes[0]!.id;
    book.skip(first);
    run(book, 2);
    expect(book.wishes).toHaveLength(3);
    expect(book.wishes.some((w) => w.id === first)).toBe(false);
  });

  it('climbs a tier at three contented people and never falls back', () => {
    const town = new Town(grid);
    const easy = ['a', 'b', 'c', 'd'].map((id): Character => ({ ...CAST[0]!, id, wave: 0, needs: [{ kind: 'home', text: '' }] }));
    const book = new WishBook(town, easy);
    book.load(null);
    tower(town, middle, 6);
    book.observe([], noFields, []);
    const events = run(book, 30);
    expect(events.filter((e) => e.type === 'tier')).toHaveLength(1);
    expect(book.tier).toMatchObject({ index: 1, name: 'Shoal', content: 4, next: 8, nextRooms: 80 });
    const saved = JSON.parse(JSON.stringify(book.save()));
    town.load(new Uint8Array(town.rooms.length));
    book.observe([], noFields, []);
    run(book, 5);
    expect(book.tier).toMatchObject({ index: 1, content: 0 });
    expect(book.residents.every((r) => r.state === 'restless')).toBe(true);

    const again = new WishBook(town, easy);
    tower(town, middle, 6);
    again.load(saved);
    again.observe([], noFields, []);
    run(again, 1);
    expect(again.tier).toMatchObject({ index: 1, content: 4 });
  });

  it('has enough satisfiable people for every tier', () => {
    expect(new Set(CAST.map((c) => c.id)).size).toBe(CAST.length);
    const upTo = (wave: number) => CAST.filter((c) => c.wave <= wave).length;
    expect([upTo(0), upTo(1), upTo(2), upTo(3)].every((n, i) => n > [3, 8, 15, 24][i]!)).toBe(true);
    for (const c of CAST) for (const n of c.needs) if (n.kind === 'style') expect(n.styles.every((s) => STYLES[s])).toBe(true);
    const asked = new Set(CAST.flatMap((c) => c.needs.flatMap((n) => (n.kind === 'near' ? [n.formation] : []))));
    expect(FORMATION_KINDS.filter((k) => !asked.has(k) && k !== 'relay')).toEqual([]);
  });

  it('teaches with the first three', () => {
    const town = new Town(grid);
    const book = new WishBook(town);
    book.load(null);
    const look = () => {
      const f = findFormations(town);
      book.observe(f, () => computeFields(town, f), []);
    };
    look();
    town.apply([0, 1].map((level) => ({ cell: middle, level, to: 1 })));
    look();
    expect(run(book, 6).map((e) => 'id' in e && e.id)).toContain('ottoline');
    town.apply([2, 3].map((level) => ({ cell: middle, level, to: 1 })));
    look();
    expect(run(book, 6).map((e) => 'id' in e && e.id)).toContain('bexley');
    const ring = new Set([0, 1, 2, 3].flatMap((k) => [...grid.vertCells[grid.quads[middle * 4 + k]!]!]));
    town.apply([...ring].flatMap((cell) => [0, 1, 2].map((level) => ({ cell, level, to: cell === middle && level ? 0 : 1 }))));
    town.apply([{ cell: middle, level: 3, to: 0 }]);
    look();
    expect(run(book, 8).map((e) => 'id' in e && e.id)).toContain('idris');
  });
});

describe('saves', () => {
  const disk = () => {
    const data = new Map<string, string>();
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };
  const people = { tier: 1, queue: ['pim'], homes: { idris: 77 }, wishing: ['dov'] };
  const city = citySave({ code: encodeTown(new Uint8Array(LEVELS)), hour: 20, weather: 'drizzle', style: 2, hue: 3, people });

  it('round-trips a city, its people and named slots', () => {
    const d = disk();
    const s = new Store(d, grid.cellCount);
    s.keepAutosave(city);
    expect(new Store(d, grid.cellCount).autosave()).toMatchObject(city);
    s.keep('One', 5, null, city, 1);
    s.keep('Two', 6, null, city, 2);
    s.keep('One', 7, null, city, 3);
    expect(s.slots().map((x) => [x.name, x.rooms])).toEqual([['One', 7], ['Two', 6]]);
    expect(s.city(s.slots()[1]!.id)).toEqual(city);
    s.forget(s.slots()[0]!.id);
    expect(s.slots()).toHaveLength(1);
  });

  it('survives junk, other versions and storage that throws', () => {
    const d = disk();
    d.setItem('neon-shoal:auto', '{oops');
    d.setItem('neon-shoal:slots', '[1, {"id":"x"}]');
    d.setItem('neon-shoal:settings', '{"shake":"lots","wishes":false}');
    const s = new Store(d, grid.cellCount);
    expect(s.autosave()).toBeUndefined();
    expect(s.slots()).toEqual([]);
    expect(s.settings()).toEqual<Settings>({ ...DEFAULT_SETTINGS, wishes: false });
    d.setItem('neon-shoal:auto', JSON.stringify({ ...city, v: 99 }));
    expect(s.autosave()).toBeUndefined();
    const angry = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); } };
    expect(new Store(angry, grid.cellCount).autosave()).toBeNull();
    expect(new Store(angry, grid.cellCount).keepAutosave(city)).toBe(false);
  });

  it('leaves slots alone that it cannot read', () => {
    const d = disk();
    const later = { id: 'later', name: 'Later', rooms: 9, savedAt: 1, thumb: null, city: { ...city, v: 99 } };
    d.setItem('neon-shoal:slots', JSON.stringify([later, 7]));
    const s = new Store(d, grid.cellCount);
    s.keep('Later', 5, null, city);
    s.forget(s.slots()[0]!.id);
    s.forget('later');
    expect(s.slots()).toEqual([]);
    expect(JSON.parse(d.data.get('neon-shoal:slots')!)).toEqual([later, 7]);
  });

  it('gives a loaded book the people it had', () => {
    const book = new WishBook(new Town(grid));
    book.load(people);
    expect(book.save()).toMatchObject({ tier: 1, homes: { idris: 77 }, wishing: ['dov'] });
    expect(book.save().queue[0]).toBe('pim');
    book.load({ homes: { nobody: 3 }, queue: 'x' as unknown as string[] });
    expect(book.save().homes).toEqual({});
  });
});

describe('walking', () => {
  const still: WalkInput = { forward: 0, strafe: 0, run: false, jump: false };
  const street = () => {
    const town = new Town(grid);
    const b = new Builder(town);
    b.press(down(-40, 0));
    b.drag(down(40, 0));
    b.release();
    return town;
  };
  const walker = (town: Town, x: number, z: number) => {
    const body = new WalkBody(town);
    body.place(x, DECK_Y, z);
    return body;
  };
  /** Yaw that walks towards +x. */
  const EAST = -Math.PI / 2;
  const go = (body: WalkBody, seconds: number, input: Partial<WalkInput>, yaw = EAST) => {
    const events = [];
    for (let t = 0; t < seconds; t += 1 / 60) events.push(...body.update(1 / 60, { ...still, ...input }, yaw));
    return events;
  };

  it('accelerates to a walk, a run, and stops', () => {
    const town = new Town(grid);
    town.apply(Array.from({ length: grid.cellCount }, (_, cell) => ({ cell, level: 0, to: 1 })));
    const body = walker(town, 0, 0);
    go(body, 1, { forward: 1 });
    const walk = body.speed;
    go(body, 1, { forward: 1, run: true });
    expect(body.speed).toBeGreaterThan(walk * 1.5);
    go(body, 0.6, {});
    expect(body.speed).toBeLessThan(0.05);
  });

  it('jumps higher the longer the button is held', () => {
    const peak = (hold: number) => {
      const body = walker(street(), 0, 0);
      let top = 0;
      for (let t = 0; t < 1.2; t += 1 / 60) {
        body.update(1 / 60, { ...still, jump: t < hold }, 0);
        top = Math.max(top, body.y - DECK_Y);
      }
      expect(body.y).toBeCloseTo(DECK_Y);
      return top;
    };
    expect(peak(0.5)).toBeGreaterThan(1);
    expect(peak(0.05)).toBeLessThan(peak(0.5) * 0.6);
  });

  it('forgives a late jump off an edge and remembers an early one before landing', () => {
    const town = street();
    let edge = 0;
    while (town.has(grid.cellAt(edge, 0), 0)) edge += 0.05;
    const late = (delay: number) => {
      const body = walker(town, edge - 1, 0);
      body.vx = 6;
      let since = -1;
      for (let t = 0; t < 1.5; t += 1 / 120) {
        if (since < 0 && !body.grounded) since = 0;
        const events = body.update(1 / 120, { ...still, forward: 1, run: true, jump: since >= delay }, EAST);
        if (events.some((e) => e.type === 'jump')) return true;
        if (since >= 0) since += 1 / 120;
      }
      return false;
    };
    expect(late(0.06)).toBe(true);
    expect(late(0.3)).toBe(false);

    const body = walker(town, 0, 0);
    go(body, 0.05, { jump: true });
    const events = [];
    let pressed = false;
    for (let t = 0; t < 1.5; t += 1 / 120) {
      pressed ||= body.vy < 0 && body.y - DECK_Y < 0.35;
      events.push(...body.update(1 / 120, { ...still, jump: pressed }, 0));
    }
    expect(events.map((e) => e.type).filter((t) => t !== 'step').slice(0, 2)).toEqual(['land', 'jump']);
  });

  it('slides along walls and never ends up inside one', () => {
    const town = new Town(grid);
    const all = demoTown(grid, 'metropolis');
    town.load(all);
    for (let i = 0; i < 5; i++) {
      const spot = vantage(town, [], (i - 2) * 25, ((i * 3) % 5) * 24 - 48)!;
      const body = walker(town, spot.x, spot.z);
      let far = 0;
      for (let k = 0; k < 24; k++) {
        go(body, 0.25, { forward: 1, run: k % 3 === 0 }, spot.yaw + k * 0.7);
        if (body.swimming) body.recover();
        far = Math.max(far, Math.hypot(body.x - spot.x, body.z - spot.z));
        expect(blocked(town, body.x, body.z, body.y)).toBe(false);
      }
      expect(far).toBeGreaterThan(1);
    }
    // Head-on at an angle: the part of the speed along the wall survives.
    const t = street();
    const wall = grid.cellAt(12, 0);
    t.apply([{ cell: wall, level: 1, to: 1 }]);
    const body = walker(t, 0, 0);
    go(body, 4, { forward: 1 });
    expect(grid.cellAt(body.x, body.z)).not.toBe(wall);
  });

  it('stops a walker at the ledge, drops a runner into the sea and brings them back', () => {
    const town = street();
    const body = walker(town, 0, 0);
    go(body, 6, { forward: 1 }, 0);
    expect(body.y).toBeCloseTo(DECK_Y);
    const events = go(body, 3, { forward: 1, run: true }, 0);
    expect(events.some((e) => e.type === 'splash')).toBe(true);
    expect(body.swimming).toBe(true);
    body.recover();
    expect(body.y).toBeCloseTo(DECK_Y);
    expect(town.has(grid.cellAt(body.x, body.z), 0)).toBe(true);
  });

  it('keeps a walker out of the sea behind the corner of a house', () => {
    const { quads, verts, vertCells, neighbors, centers } = grid;
    const beside = (c: number) => [0, 1, 2, 3].map((k) => neighbors[c * 4 + k]!);
    for (const c of [middle, ...beside(middle)]) {
      const v = quads[c * 4]!;
      const [x, z] = [verts[v * 2]!, verts[v * 2 + 1]!];
      const round = vertCells[v]!;
      for (const gap of round)
        for (const house of beside(gap).filter((n) => round.includes(n))) {
          const town = new Town(grid);
          const decks = new Set(round.flatMap((n) => [n, ...beside(n)]));
          decks.delete(gap);
          town.apply([...[...decks].map((cell) => ({ cell, level: 0, to: 1 })), { cell: house, level: 1, to: 1 }]);
          const from = Math.atan2(centers[gap * 2]! - x, centers[gap * 2 + 1]! - z) + Math.PI;
          for (let a = -1; a < 1; a += 0.05) {
            const body = walker(town, x + Math.sin(from + a) * 1.5, z + Math.cos(from + a) * 1.5);
            go(body, 1, { forward: 1 }, from + a);
            expect(body.y).toBe(DECK_Y);
          }
        }
    }
  });

  it('lands on lower roofs', () => {
    const town = street();
    town.apply([1, 2].map((level) => ({ cell: middle, level, to: 1 })));
    const body = new WalkBody(town);
    const p = at(middle);
    body.place(p.x, levelTop(2), p.z);
    const events = go(body, 2.5, { forward: 1, run: true });
    expect(events.some((e) => e.type === 'land' && e.speed > 8)).toBe(true);
    expect(body.y).toBeCloseTo(DECK_Y);
  });
});

describe('extras', () => {
  it('foresees the courtyard one room early', () => {
    const town = new Town(grid);
    const ring = [0, 1, 2, 3].map((k) => grid.neighbors[middle * 4 + k]!);
    town.apply([{ cell: middle, level: 0, to: 1 }, ...ring.map((cell) => ({ cell, level: 0, to: 1 })), ...ring.slice(1).map((cell) => ({ cell, level: 1, to: 1 }))]);
    const now = findFormations(town);
    expect(foresee(town, new Town(grid), { cell: ring[0]!, level: 1, to: 1 }, now).fresh?.kind).toBe('courtyard');
    expect(foresee(town, new Town(grid), { cell: ring[1]!, level: 2, to: 1 }, now).fresh).toBeNull();
  });

  it('names every hour and keeps the weather moving', () => {
    for (let h = 0; h < 24; h += 0.25) expect(hourName(h)).toBeTruthy();
    const drift = new WeatherDrift(1);
    let changes = 0;
    let now: Parameters<WeatherDrift['advance']>[1] = 'clear';
    for (let h = 0; h < 200; h++) {
      const next = drift.advance(1, now);
      if (next) [now, changes] = [next, changes + 1];
    }
    expect(changes).toBeGreaterThan(10);
  });

  it('finds somewhere to stand in any city, and nowhere in the sea', () => {
    const town = new Town(grid);
    expect(vantage(town, [], 0, 0)).toBeNull();
    town.load(demoTown(grid, 'title'));
    const spot = vantage(town, findFormations(town), 0, 0)!;
    const c = grid.cellAt(spot.x, spot.z);
    expect(town.has(c, 0) && !town.has(c, 1)).toBe(true);
  });

  it('opens the walk on a clear street with sky over it, in thirty cities', () => {
    let seed = 5;
    const rnd = (n: number) => Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
    for (let i = 0; i < 30; i++) {
      const town = new Town(grid);
      let cell = middle;
      for (let n = 0; n < 60 + i * 12; n++) {
        const next = grid.neighbors[cell * 4 + rnd(4)]!;
        cell = next < 0 || rnd(25) === 0 ? middle : next;
        const top = rnd(3) === 0 ? 1 + rnd(3 + (i % 5) * 3) : 0;
        for (let level = 0; level <= top; level++) town.rooms[cell * LEVELS + level] = 1;
      }
      const spot = vantage(town, findFormations(town), 0, 0)!;
      const eye = spot.y + 1.68;
      expect(blocked(town, spot.x, spot.z, spot.y), `city ${i}`).toBe(false);
      expect(sight(town, spot.x, eye, spot.z, spot.yaw, 0), `city ${i}`).toBeGreaterThanOrEqual(12);
      expect([-0.3, 0, 0.3].some((t) => sight(town, spot.x, eye, spot.z, spot.yaw + t, 0.33) >= 60), `sky in city ${i}`).toBe(true);
    }
  });

  it('teaches one control at a time, and none twice', () => {
    const c = new Coach(['look']);
    c.start();
    for (let t = 0; t < 60; t++) c.update(1);
    expect(c.current).toBe('platform');
    c.did('platform');
    for (let t = 0; t < 60; t++) c.update(1);
    expect(c.current).toBe('room');
    expect(c.did('higher')).toBe(true);
    c.did('room');
    expect(c.current).toBeNull();
    for (let t = 0; t < 4; t++) c.update(1);
    expect(c.current).toBe('street');
    for (let t = 0; t < 60; t++) c.update(1);
    c.did('street');
    for (let t = 0; t < 60; t++) c.update(1);
    expect(c.known).toEqual(['platform', 'room', 'street', 'higher', 'alley', 'look', 'remove']);
  });

  it('keeps everything off a new room until the player looks elsewhere', () => {
    const f = new Focus();
    const run = (seconds: number, x: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) f.update(1 / 60, { x, y: 100 });
    };
    run(0.1, 100);
    expect([f.seeking, f.admiring]).toEqual([true, false]);
    f.built();
    run(2.3, 110);
    expect([f.seeking, f.admiring]).toEqual([false, true]);
    run(1, 110);
    expect([f.seeking, f.admiring]).toEqual([false, false]);
    run(0.1, 120);
    expect(f.seeking).toBe(true);
    f.built();
    run(0.1, 160);
    expect([f.seeking, f.admiring]).toEqual([true, false]);
    run(3, 160);
    expect(f.seeking).toBe(false);
  });

  it('plans a first street over open sea, from the shore on and within the picture', () => {
    const t = new Town(grid);
    const shore = grid.cellAt(0, 0);
    t.apply([{ cell: shore, level: 0, to: packRoom(0, 0) }]);
    const at = (cell: number) => {
      const [x, y] = [grid.centers[cell * 2]! / 40, grid.centers[cell * 2 + 1]! / 40];
      return Math.abs(x) < 1 && Math.abs(y) < 0.5 ? { x, y } : null;
    };
    const run = lane(t, 5, at);
    expect(run.length).toBe(5);
    let last = shore;
    for (const c of run) {
      expect(t.top(c)).toBe(-1);
      expect(at(c)).not.toBeNull();
      expect([0, 1, 2, 3].map((k) => grid.neighbors[last * 4 + k])).toContain(c);
      last = c;
    }
  });

  it('counts the platforms of the street beside a home', () => {
    const t = new Town(grid);
    const home = grid.cellAt(0, 0);
    const cook: Character = { ...CAST[0]!, id: 'cook', wave: 0, needs: [{ kind: 'street', min: 4, text: '' }] };
    const book = new WishBook(t, [cook]);
    const progress = () => {
      book.observe(findFormations(t), () => computeFields(t, []), []);
      for (let i = 0; i < 4; i++) book.update(0.016, Infinity);
      return book.wishes[0]!.conditions[0]!.progress;
    };
    const path: number[] = [];
    for (let [c, k] = [home, 0]; path.length < 4; ) {
      const next = grid.neighbors[c * 4 + k]!;
      k = (grid.neighborEdges[c * 4 + k]! + 2) % 4;
      path.push((c = next));
    }
    t.apply([0, 1].map((level) => ({ cell: home, level, to: packRoom(0, 0) })));
    t.apply(path.slice(0, 2).map((cell) => ({ cell, level: 0, to: packRoom(0, 0) })));
    expect(progress()).toBeCloseTo(0.5);
    t.apply(path.slice(2).map((cell) => ({ cell, level: 0, to: packRoom(0, 0) })));
    expect(progress()).toBe(1);
  });
});
