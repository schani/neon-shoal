import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../src/game';
import { computeFields, createGrid, encodeTown, type Formation, findFormations, LEVELS, levelTop, packRoom, Town, WORLD_RADIUS } from '../src/model';

vi.setConfig({ testTimeout: 120_000 });

// Just enough of a page for a session to run in node.
type Listener = (e: unknown) => void;
let ears: Record<string, Listener[]> = {};
const on = (type: string, fn: Listener): void => void (ears[type] ??= []).push(fn);
const fire = (type: string, e: unknown = {}): void => ears[type]?.forEach((fn) => fn(e));
class El {
  style: Record<string, string> = {};
  clientWidth = 1280;
  clientHeight = 720;
  addEventListener = on;
  requestPointerLock?: () => Promise<void>;
  closest(): null {
    return null;
  }
  setPointerCapture(): void {}
}
const page = {
  addEventListener: on,
  hidden: false,
  pointerLockElement: null as unknown,
  activeElement: null,
  body: {},
  exitPointerLock: () => {
    page.pointerLockElement = null;
    fire('pointerlockchange');
  },
};
for (const [name, value] of Object.entries({ window: { addEventListener: on }, document: page, addEventListener: on, Element: El, HTMLElement: El, innerWidth: 1280, matchMedia: undefined })) vi.stubGlobal(name, value);
afterAll(() => void vi.unstubAllGlobals());

const { Game } = await import('../src/game/game');
const { Store } = await import('../src/game/store');
const { habitable } = await import('../src/scene');

const grid = createGrid();
const middle = grid.cellAt(0, 0);
const beside = grid.neighbors[middle * 4]!;

/** Local storage with a limit on its characters. */
const disk = (limit = Infinity) => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      let n = v.length;
      for (const [other, kept] of data) if (other !== k) n += kept.length;
      if (n > limit) throw new DOMException('full', 'QuotaExceededError');
      data.set(k, v);
    },
  };
};
type Disk = ReturnType<typeof disk>;
const stored = (d: Disk, key: string) => JSON.parse(d.data.get(`neon-shoal:${key}`) ?? 'null');

/** A scene that draws nothing. `settleAfter` frames pass before a big change stands. */
const stubScene = (town: Town, settleAfter: number) => {
  let left = 0;
  const target = { x: 0, y: 0, z: 0, set: (x: number, y: number, z: number) => void Object.assign(target, { x, y, z }) };
  const nothing = () => {};
  const scene = {
    /** Every cast handed to the streets. */
    casts: [] as { id: string; cell: number; level: number }[][],
    turns: 0,
    rises: 0,
    glides: 0,
    orbit: { target, yaw: 0, pitch: 0.5, distance: 60, tele: 1, drift: 0, snap: nothing, flyTo: nothing, release: nothing, rotate: () => void scene.turns++, pan: nothing, zoom: nothing, drive: nothing, rise: () => void scene.rises++, sink: nothing, glide: () => void scene.glides++, stir: nothing },
    walk: { yaw: 0, sensitivity: 1, sitting: false, riding: false, position: { x: 0, y: 1.6, z: 0 }, body: { swimming: false }, place: nothing, look: nothing },
    free: { focus: 10, fov: 40, look: nothing },
    walkInput: {},
    freeInput: {},
    quality: 'high',
    grades: ['neutral'],
    formations: [] as Formation[],
    fields: computeFields(town, []),
    stats: {},
    travelling: false,
    get settled() {
      return left <= 0;
    },
    life: { atHome: [] as { id: string }[], setActors: (cast: { id: string; cell: number; level: number }[]) => void scene.casts.push(cast), setTier: nothing, expect: nothing, berthed: () => false, holdSeat: nothing, nearestActor: () => null },
    sound: { cue: nothing, setTier: nothing },
    update: () => void left--,
    stage: (cell: number) => [cell],
    ray: () => ({ ox: 0, oy: 200, oz: 0, dx: 0, dy: -1, dz: 0 }),
    project: () => null,
    stalls: () => [],
    nearest: () => null,
    capture: async (): Promise<Blob | null> => null,
    /** Windows and door of a room. */
    home: (_cell: number, _level: number): { windows: { x: number; y: number; z: number; dx: number; dz: number }[]; door: null } | null => null,
    seen: null as { x: number; y: number; z: number } | null,
    ...Object.fromEntries(['look', 'nearRim', 'setVolumes', 'setQuality', 'setHour', 'setWeather', 'ping', 'shake', 'nudge', 'hitStop', 'trace', 'suggest', 'setGhost', 'denyGhost', 'setPhotoLens', 'startAudio', 'go', 'setLens', 'weigh'].map((k) => [k, nothing])),
  };
  town.onChange((edits) => {
    scene.formations = findFormations(town);
    scene.fields = computeFields(town, scene.formations);
    if (edits.length > 200) left = settleAfter;
  });
  return scene;
};

/** A tab with the game open on its title. */
const open = (d: Disk = disk(), settleAfter = 0) => {
  const before = Object.fromEntries(Object.entries(ears).map(([k, v]) => [k, v.length]));
  const town = new Town(grid);
  const scene = stubScene(town, settleAfter);
  const canvas = new El();
  const game = new Game(scene as never, town, canvas as never, new Store(d, grid.cellCount));
  const own = Object.fromEntries(Object.entries(ears).map(([k, v]) => [k, v.slice(before[k] ?? 0)]));
  const mine = (type: string) => own[type] ?? [];
  const events: GameEvent[] = [];
  game.onEvent((e) => events.push(e));
  game.openTitle();
  return {
    town,
    scene,
    canvas,
    game,
    disk: d,
    events,
    notices: () => events.flatMap((e) => (e.type === 'notice' ? [e.text] : [])),
    run: (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) game.update(1 / 60);
    },
    /** Only this tab hears it. */
    leave: () => mine('pagehide').forEach((fn) => fn({})),
    hears: (key: string) => mine('storage').forEach((fn) => fn({ key: `neon-shoal:${key}` })),
  };
};
const playing = (d?: Disk, settleAfter?: number) => {
  const tab = open(d, settleAfter);
  tab.game.begin(true);
  tab.run(2);
  return tab;
};
const tower = (town: Town, cell: number, top: number) => town.apply(Array.from({ length: top + 1 }, (_, level) => ({ cell, level, to: packRoom(0, 0) })));
const code = (...towers: [cell: number, top: number][]): string => {
  const town = new Town(grid);
  for (const [cell, top] of towers) tower(town, cell, top);
  return encodeTown(town.rooms);
};
const pointer = (type: string, id: number, x: number, y: number, more: object = {}): void =>
  fire(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', button: 0, shiftKey: false, altKey: false, movementX: 0, movementY: 0, preventDefault: () => {}, ...more });

beforeEach(() => {
  ears = {};
});

describe('fingers and buttons', () => {
  it('forgets a finger that is lifted in another mode', () => {
    const { game, town, run } = playing();
    tower(town, middle, 0);
    run(3);
    pointer('pointerdown', 2, 100, 600);
    run(0.1);
    game.visit();
    run(1);
    pointer('pointerup', 2, 100, 600);
    game.build();
    run(1);
    const rooms = town.roomCount();
    for (let id = 3; id < 13; id++) {
      pointer('pointerdown', id, 500, 300);
      run(0.05);
      pointer('pointerup', id, 500, 300);
      run(0.05);
    }
    expect(town.roomCount()).toBe(rooms + 10);
  });

  it('forgets a mouse button that is released in another mode', () => {
    const { game, town, run, scene } = playing();
    tower(town, middle, 0);
    run(1);
    const right = { pointerType: 'mouse', button: 2 };
    pointer('pointerdown', 1, 500, 300, right);
    pointer('pointermove', 1, 540, 300, right);
    game.photoMode();
    run(0.5);
    pointer('pointerup', 1, 540, 300, right);
    game.build();
    run(1);
    scene.turns = 0;
    for (let i = 0; i < 10; i++) pointer('pointermove', 1, 600 + i * 5, 300, { pointerType: 'mouse' });
    expect(scene.turns).toBe(0);
  });

  it('brings the camera up for the builder only while the pointer rests', () => {
    const { scene, run } = playing();
    const mouse = { pointerType: 'mouse' };
    ['pointerdown', 'pointermove', 'pointermove', 'pointerup'].forEach((type, i) => pointer(type, 1, 500 + i * 20, 300, { ...mouse, button: 2 }));
    run(2);
    expect(scene.rises).toBe(0);
    for (const type of ['pointermove', 'pointerdown', 'pointerup']) pointer(type, 1, 640, 360, mouse);
    run(0.5);
    pointer('pointermove', 1, 660, 360, mouse);
    run(0.8);
    expect(scene.rises).toBe(0);
    run(0.5);
    expect(scene.rises).toBe(1);
    run(3);
    expect(scene.rises).toBe(1);
  });

  it('looks past a house in the way only after eight seconds without any input, and never once the player has turned the view', () => {
    const mouse = { pointerType: 'mouse' };
    const barred = () => {
      const tab = open();
      tab.game.begin();
      tab.run(2);
      const { orbit } = tab.scene;
      const cell = (along: number, aside: number) => grid.cellAt(Math.sin(0.7) * along + Math.cos(0.7) * aside, Math.cos(0.7) * along - Math.sin(0.7) * aside);
      orbit.yaw = 0.7;
      for (const aside of [-9, -3, 3]) for (const [along, top] of [[0, 0], [-6, 0], [-12, 2]] as const) tower(tab.town, cell(along, aside), top);
      tower(tab.town, cell(9, -3), 6);
      pointer('pointermove', 1, 640, 360, mouse);
      return tab;
    };
    const { run, scene } = barred();
    run(7);
    fire('keydown', { code: 'KeyZ', target: null, preventDefault: () => {} });
    run(7.8);
    expect(scene.glides).toBe(0);
    run(0.4);
    expect(scene.glides).toBe(1);
    run(20);
    expect(scene.glides).toBe(1);
    const turned = barred();
    for (const [i, type] of ['pointerdown', 'pointermove', 'pointermove', 'pointerup'].entries()) pointer(type, 1, 640 + i * 20, 360, { ...mouse, button: 2 });
    turned.run(20);
    expect(turned.scene.glides).toBe(0);
  });

  it('lets a pinch take back its stroke without touching what redo brings', () => {
    const { game, town, run } = playing();
    tower(town, middle, 1);
    game.undo();
    run(1);
    pointer('pointerdown', 1, 500, 300);
    pointer('pointermove', 1, 540, 300);
    run(0.05);
    expect(town.roomCount()).toBeGreaterThan(0);
    pointer('pointerdown', 2, 700, 300);
    expect(town.roomCount()).toBe(0);
    expect(game.view.canRedo).toBe(true);
    game.redo();
    expect(encodeTown(town.rooms)).toBe(code([middle, 1]));
  });

  it('gives back a pointer that was captured too late', () => {
    const { game, town, run, canvas } = playing();
    tower(town, middle, 0);
    run(0.1);
    canvas.requestPointerLock = () => Promise.resolve();
    game.visit();
    game.build();
    page.pointerLockElement = canvas;
    fire('pointerlockchange');
    expect(page.pointerLockElement === null).toBe(true);
    expect(game.view.pointerLocked).toBe(false);
  });
});

describe('the city that is kept', () => {
  it('goes into a slot of its own before a new one starts', () => {
    const first = playing();
    tower(first.town, middle, 20);
    first.run(5);
    first.leave();
    const second = open(first.disk);
    expect(second.game.view.canContinue).toBe(true);
    second.game.begin(true);
    second.run(2);
    second.leave();
    const [slot] = second.game.view.saves;
    expect(slot).toMatchObject({ rooms: 21, name: expect.stringMatching(/^Before /) });
    expect(second.notices()).toEqual([expect.stringContaining(slot!.name)]);
    second.game.load(slot!.id);
    second.run(3);
    expect(encodeTown(second.town.rooms)).toBe(code([middle, 20]));
  });

  it('goes into a slot when another is loaded or built from a code, and at most three of those are kept', async () => {
    const { game, town, run } = playing();
    tower(town, middle, 1);
    await game.save('One');
    tower(town, beside, 3);
    game.load(game.view.saves[0]!.id);
    run(3);
    expect(game.view.saves.map((s) => [s.name.split(' ')[0], s.rooms])).toEqual([['Before', 6], ['One', 2]]);
    for (const top of [4, 5, 6, 7]) {
      game.importCode(code([beside, top]));
      run(3);
    }
    expect(game.view.saves.map((s) => s.rooms)).toEqual([7, 6, 5, 2]);
    expect(new Set(game.view.saves.map((s) => s.name)).size).toBe(4);
  });

  it('is not put into a slot twice, nor when nothing stands in it', async () => {
    const { game, town, run } = playing();
    game.importCode(code([middle, 1]));
    run(12);
    expect(game.view.saves).toEqual([]);
    await game.save('One');
    game.load(game.view.saves[0]!.id);
    run(3);
    expect(game.view.saves.map((s) => s.name)).toEqual(['One']);
    expect(town.roomCount()).toBe(2);
  });

  it('is not given up when no room is left to put it aside', () => {
    const d = disk(3000);
    const first = playing(d);
    tower(first.town, middle, 20);
    first.run(5);
    d.data.set('other', 'x'.repeat(2990 - [...d.data.values()].join('').length));
    const second = open(d);
    second.game.begin(true);
    second.run(3);
    expect(encodeTown(second.town.rooms)).toBe(code([middle, 20]));
    expect(second.notices()).toHaveLength(1);
  });

  it('is not overwritten by a tab in which nothing happened', () => {
    const a = playing();
    tower(a.town, middle, 1);
    a.run(5);
    const b = open(a.disk);
    b.game.begin();
    b.run(2);
    tower(b.town, beside, 20);
    b.run(5);
    const newer = stored(a.disk, 'auto').code;
    a.leave();
    a.run(60);
    a.leave();
    expect(stored(a.disk, 'auto').code).toBe(newer);
    expect(newer).toBe(code([middle, 1], [beside, 20]));
  });

  it('goes into one slot when two tabs build', () => {
    const a = playing();
    tower(a.town, middle, 1);
    a.run(5);
    const b = open(a.disk);
    b.game.begin();
    b.run(2);
    for (let i = 0; i < 4; i++) {
      b.town.apply([{ cell: beside, level: i, to: 1 }]);
      b.run(3);
      a.town.apply([{ cell: middle, level: 2 + i, to: 1 }]);
      a.run(3);
    }
    expect(stored(a.disk, 'auto').code).toBe(encodeTown(a.town.rooms));
    const slots = new Store(a.disk, grid.cellCount).slots();
    expect(slots.map((s) => s.rooms)).toContain(b.town.roomCount());
    expect(slots.length).toBeLessThanOrEqual(2);
  });

  it('shows up on the title and in the menu of another tab', async () => {
    const a = playing();
    const b = open(a.disk);
    expect(b.game.view.canContinue).toBe(false);
    tower(a.town, middle, 1);
    a.run(5);
    await a.game.save('One');
    b.hears('auto');
    b.hears('slots');
    expect(b.game.view.canContinue).toBe(true);
    expect(b.game.view.saves.map((s) => s.name)).toEqual(['One']);
  });

  it('is written while somebody keeps building', () => {
    const { town, run, disk: d } = playing();
    for (let cell = 0; cell < 8; cell++) {
      town.apply([{ cell, level: 0, to: 1 }]);
      run(1.5);
    }
    expect(stored(d, 'auto')).not.toBeNull();
  });

  it('is written although it takes long to stand', () => {
    const { game, town, run, disk: d } = playing(undefined, 1e9);
    tower(town, middle, 2);
    run(4);
    const big = new Uint8Array(town.rooms.length);
    for (let cell = 0; cell < 400; cell++) big[cell * LEVELS] = 1;
    game.importCode(encodeTown(big));
    run(10);
    expect(stored(d, 'auto').code).toBe(encodeTown(big));
  });

  it('is worth more than old thumbnails', () => {
    const city = { v: 1, code: code([middle, 1]), hour: 20, weather: 'mist', style: 0, hue: 0, people: null };
    const slot = (id: string, savedAt: number) => ({ id, name: id, rooms: 2, savedAt, thumb: `data:${'x'.repeat(4000)}`, city });
    const slots = JSON.stringify([slot('new', 2), slot('old', 1)]);
    const d = disk(slots.length + 500);
    d.setItem('neon-shoal:slots', slots);
    const { town, run, notices } = playing(d);
    for (let i = 0; i < 40; i++) tower(town, i * 7, 1 + (i % 5));
    run(3);
    expect(stored(d, 'auto').code).toBe(encodeTown(town.rooms));
    expect(stored(d, 'slots').map((s: { thumb: string | null }) => !!s.thumb)).toEqual([true, false]);
    expect(notices()).toEqual([]);
  });

  it('says once that it cannot be written', () => {
    const { town, run, notices } = playing(disk(700));
    for (let i = 0; i < 60; i++) {
      tower(town, i * 7, 1 + (i % 5));
      run(2.5);
    }
    expect(notices()).toHaveLength(1);
  });

  it('gets a name nobody else has', async () => {
    const { game, town, run } = playing();
    tower(town, middle, 4);
    await game.save('');
    game.clearCity();
    run(2);
    tower(town, 30, 4);
    await game.save('');
    expect(game.view.saves.map((s) => s.name)).toEqual(['City of 5 rooms 2', 'City of 5 rooms']);
  });
});

describe('coming back', () => {
  it('finds the residents in the streets', () => {
    const first = playing();
    tower(first.town, middle, 3);
    first.run(20);
    expect(first.scene.casts.at(-1)!.map((a) => a.id)).toContain('ottoline');
    first.leave();
    const homes = first.scene.casts.at(-1)!.map((a) => a.cell * LEVELS + a.level);
    expect([...first.town.homes]).toEqual(homes);
    const second = open(first.disk);
    // Known before the houses are drawn, which must stay homes.
    second.town.onChange(() => expect([...second.town.homes]).toEqual(homes));
    second.game.begin();
    second.run(1);
    expect(second.scene.casts.at(-1)).toEqual(first.scene.casts.at(-1));
  });

  it('sends the people of the old city away', async () => {
    const { game, town, run, scene } = playing();
    await game.save('Sea');
    tower(town, middle, 3);
    run(20);
    expect(scene.casts.at(-1)).not.toEqual([]);
    game.load(game.view.saves.at(-1)!.id);
    run(1);
    expect(scene.casts.at(-1)).toEqual([]);
  });

  it('repairs what it can and says so when it cannot', () => {
    const good = { v: 1, code: code([middle, 3]), hour: 20, weather: 'drizzle', style: 0, hue: 0, people: null };
    const d = disk();
    d.data.set('neon-shoal:auto', JSON.stringify({ ...good, weather: 'snow', style: 9, hue: -1, hour: null, people: { homes: { ottoline: 1e9 } } }));
    const tab = open(d);
    tab.game.begin();
    tab.run(3);
    expect(tab.town.roomCount()).toBe(4);
    expect(tab.game.view).toMatchObject({ weather: 'drizzle', style: 0, hue: 0, hour: 20 });
    expect(tab.scene.casts.at(-1)).toEqual([]);

    const bad = disk();
    bad.data.set('neon-shoal:auto', JSON.stringify({ ...good, code: 'NS1.garbage' }));
    bad.data.set('neon-shoal:slots', JSON.stringify([{ id: 'x', name: 'x', rooms: 1, savedAt: 1, thumb: null, city: { ...good, code: 'NS1.bad' } }]));
    const other = open(bad);
    expect(other.game.view.canContinue).toBe(false);
    other.game.begin();
    other.run(3);
    other.game.load('x');
    other.run(3);
    expect(other.notices()).toHaveLength(2);
  });

  it('does not offer steps that history no longer has', async () => {
    const { game, town, run } = playing();
    tower(town, middle, 3);
    await game.save('One');
    game.load(game.view.saves[0]!.id);
    run(3);
    expect([game.view.canUndo, game.view.canRedo]).toEqual([false, false]);
  });
});

it('keeps the camera still when the system asks for it', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(open().game.view.settings.reducedMotion).toBe(true);
  const kept = disk();
  kept.data.set('neon-shoal:settings', JSON.stringify({ reducedMotion: false }));
  expect(open(kept).game.view.settings.reducedMotion).toBe(false);
  vi.stubGlobal('matchMedia', undefined);
});

it('does not take undo for a lesson in removing', () => {
  const { game, town, run, disk: d } = playing();
  tower(town, middle, 0);
  run(1);
  game.undo();
  run(1);
  expect(stored(d, 'lessons')).toEqual(['platform']);
});

it('does not speak of roofs while there is only sea', () => {
  const d = disk();
  d.data.set('neon-shoal:lessons', JSON.stringify(['platform', 'room']));
  const { game, town, run } = playing(d);
  run(20);
  expect(game.view.lesson).toBeNull();
  tower(town, middle, 0);
  run(3);
  expect(game.view.lesson).toBe('street');
});

it('lets nobody move into a machine', () => {
  const { town, scene, run } = playing();
  const works = [middle, ...[0, 1, 2, 3].map((k) => grid.neighbors[middle * 4 + k]!)];
  town.apply(works.flatMap((cell, i) => Array.from({ length: 4 + (i % 3) }, (_, level) => ({ cell, level, to: packRoom(3, 0) }))));
  const machines = town.rooms.reduce((n, room, i) => n + Number(room > 0 && i % LEVELS > 0 && !habitable(town, Math.floor(i / LEVELS), i % LEVELS)), 0);
  expect(machines).toBeGreaterThan(0);
  run(40);
  const cast = scene.casts.at(-1)!;
  expect(cast.length).toBeGreaterThan(1);
  expect(cast.filter((a) => !habitable(town, a.cell, a.level))).toEqual([]);
});

it('teaches nobody to put a house on a platform where a city stands', () => {
  const { game, run } = playing();
  game.importCode(code([middle, 1]));
  run(3);
  expect(game.view.lesson).toBe('street');
});

it('takes no single platform for a street', () => {
  const { game, scene, canvas, run, disk: d } = playing();
  let x = 0;
  scene.ray = () => ({ ox: x, oy: 200, oz: 0, dx: 0, dy: -1, dz: 0 });
  const mouse = (type: string, at: number) => {
    x = at;
    fire(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400 + at, clientY: 300, target: canvas, preventDefault: () => {} });
    run(0.1);
  };
  for (const at of [0, 30]) for (const type of ['pointermove', 'pointerdown', 'pointerup']) mouse(type, at);
  expect(game.view.rooms).toBe(2);
  expect(stored(d, 'lessons')).toEqual(['platform']);
  mouse('pointermove', -10);
  mouse('pointerdown', -10);
  for (let at = -12; at >= -40; at -= 2) mouse('pointermove', at);
  mouse('pointerup', -40);
  expect(stored(d, 'lessons')).toEqual(['platform', 'street']);
});

it('builds nothing more under a button held down while the camera flies', () => {
  const { game, scene, canvas, run } = playing();
  let x = 0;
  scene.ray = () => ({ ox: x, oy: 200, oz: 0, dx: 0, dy: -1, dz: 0 });
  const mouse = (type: string, at: number) => pointer(type, 1, at, 300, { pointerType: 'mouse', target: canvas });
  mouse('pointermove', 400);
  run(0.1);
  mouse('pointerdown', 400);
  for (; x < 30; x += 3) run(0.05);
  expect(game.view.rooms).toBe(1);
  mouse('pointermove', 410);
  run(0.05);
  expect(game.view.rooms).toBeGreaterThan(1);
  mouse('pointerup', 410);
});

it('draws nothing over the town while the interface is hidden or a room is new', () => {
  const { game, scene, canvas, run } = playing();
  const ghosts: unknown[] = [];
  Object.assign(scene, { setGhost: (g: unknown) => void ghosts.push(g) });
  let x = 0;
  scene.ray = () => ({ ox: x, oy: 200, oz: 0, dx: 0, dy: -1, dz: 0 });
  const mouse = (type: string, at: number) => {
    x = at;
    fire(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400 + at * 4, clientY: 300, target: canvas, preventDefault: () => {} });
  };
  const drawn = (seconds: number) => {
    ghosts.length = 0;
    run(seconds);
    return ghosts.some(Boolean);
  };
  mouse('pointermove', 0);
  expect(drawn(0.2)).toBe(true);
  mouse('pointerdown', 0);
  mouse('pointerup', 0);
  expect(drawn(2.3)).toBe(false);
  expect(game.view.lesson).toBeNull();
  mouse('pointermove', 20);
  expect(drawn(0.2)).toBe(true);
  game.toggleUi();
  mouse('pointermove', 30);
  expect(drawn(0.2)).toBe(false);
});

it('builds where the ghost stands, and says before the click why nothing can be built', () => {
  const { town, scene, canvas, run, game } = playing();
  let ghost: { cell: number; level: number } | null = null;
  Object.assign(scene, { setGhost: (g: typeof ghost) => (ghost = g) });
  tower(town, middle, 2);
  run(3);
  const { centers } = grid;
  const at = (type: string, x: number) => fire(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300, target: canvas, preventDefault: () => {} });
  let x = 400;
  const point = (ox: number, oz: number) => {
    scene.ray = () => ({ ox, oy: 200, oz, dx: 0, dy: -1, dz: 0 });
    at('pointermove', (x += 40));
    run(0.1);
  };
  for (const cell of [middle, beside, grid.neighbors[beside * 4 + 1]!]) {
    point(centers[cell * 2]!, centers[cell * 2 + 1]!);
    const { cell: c, level } = ghost!;
    expect(c).toBe(cell);
    expect(town.has(c, level)).toBe(false);
    at('pointerdown', x);
    at('pointerup', x);
    expect(town.has(c, level)).toBe(true);
  }
  // At rest the frame stays, as a reminder.
  run(6);
  expect(ghost).toMatchObject({ faint: true });
  point(WORLD_RADIUS + 5, 0);
  expect(ghost).toBeNull();
  expect(game.view.hint).toMatchObject({ refused: true, text: 'The sea ends here' });
  expect(canvas.style.cursor).toBe('not-allowed');
  at('pointerdown', x);
  at('pointerup', x);
  expect(game.report()).toMatch(/^NS1\S+\n[^]+clicks that built nothing: 1\nbuild rim: no cell at \S+ 0 0, eye /);
  tower(town, middle, LEVELS - 1);
  run(3);
  point(centers[middle * 2]!, centers[middle * 2 + 1]!);
  expect(game.view.hint).toMatchObject({ refused: true, text: 'That is as high as it goes' });
  const built = [...town.rooms];
  game.importCode(game.report());
  expect([...town.rooms]).toEqual(built);
});

it('builds on the roof under a tank that hides the sea behind it', () => {
  const { town, scene, canvas, run } = playing();
  tower(town, middle, 2);
  run(3);
  const ox = grid.centers[middle * 2]! - 100;
  const oz = grid.centers[middle * 2 + 1]!;
  const y = levelTop(2) + 3;
  const [dx, dy] = [100 / Math.hypot(100, 60), -60 / Math.hypot(100, 60)];
  scene.ray = () => ({ ox, oy: y + 60, oz, dx, dy, dz: 0 });
  scene.seen = { x: ox + 100, y, z: oz };
  const at = (type: string, x: number) => fire(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300, target: canvas, preventDefault: () => {} });
  at('pointermove', 500);
  run(0.1);
  at('pointerdown', 500);
  at('pointerup', 500);
  expect(town.has(middle, 3)).toBe(true);
});

it('drops a photo that is ready after its mode has ended', async () => {
  const { game, town, scene, events } = playing();
  tower(town, middle, 1);
  let develop = (_: Blob) => {};
  scene.capture = () => new Promise((done) => (develop = done));
  game.photoMode();
  const taken = game.takePhoto();
  game.build();
  develop(new Blob(['x']));
  await taken;
  expect(events.filter((e) => e.type === 'photo')).toEqual([]);
});
