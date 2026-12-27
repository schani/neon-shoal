import {
  computeFields,
  decodeTown,
  type DemoName,
  demoTown,
  TITLE_YAW,
  DEMOS,
  type Edit,
  encodeTown,
  FIELD_KINDS,
  type FieldKind,
  type Formation,
  FORMATION_KINDS,
  type FormationKind,
  HUE_COUNT,
  LEVELS,
  levelTop,
  packRoom,
  pick,
  type Ray,
  roomHue,
  roomStyle,
  roomSwatch,
  STYLE_COUNT,
  STYLES,
  type StyleId,
  touch,
  Town,
  WORLD_RADIUS,
} from '../model';
import { type CityScene, type GhostState, habitable } from '../scene';
import { type CodexEntry, type GameApi, type GameEvent, type GameView, type Hint, LENSES, type Nameplate, type PhotoState, type Probe, SCOPE, type Settings, type Tool, type WeatherId } from './api';
import { Builder, type Point, type Refusal, type Target } from './builder';
import { hourName, HOURS_PER_SECOND, WeatherDrift } from './clock';
import { Coach, type Lesson } from './coach';
import { CODEX } from './codex';
import { type CreditChapter, readCredits } from './credits';
import { Evening, FIRST_WEATHER } from './evening';
import { foresee, Foresight, type Trial } from './foresight';
import { Focus } from './focus';
import { facing, framing, glimpse, heading, portrait } from './framing';
import { Gestures } from './input/gestures';
import { Keys } from './input/keys';
import { Pad } from './input/pad';
import { Pointer, type PointerMode, stickAxes } from './input/pointer';
import { lane } from './lane';
import { type CitySave, citySave, Store } from './store';
import { Stroll } from './stroll';
import { vantage } from './vantage';
import { floorName, WishBook } from './wishes';

const TRAVEL = 1.5;
const AUTOSAVE_AFTER = 2;
const TOOLS: readonly Tool[] = ['build', 'erase', 'paint'];
const HOME_YAW = 0.7;
/** Metres from which a home in a narrow lane is shown, and radians down at which a view still shows its front. */
const LANE = 17;
/** Metres from which somebody's window is shown. */
const ACROSS = 20;
/** Seconds that a name hangs by a window, that a place for a room is marked, and from one mark to the next. */
const NAMED = 8;
const MARKED = 25;
const MARK = 1.6;
const LEVEL_ENOUGH = 0.5;
/** Radians per second: behind the title, and while the sea waits for the first platform. */
const DRIFT = { title: 0.01, opening: 0.012 };
/** Seconds the pointer rests on a room before its name appears. */
const REST = 0.45;
/** Seconds the pointer rests before the camera goes where the town is seen best, and before it comes down from building. */
const PAUSE = 1;
const GAZE = 7;
/** Refused clicks that are remembered. */
const MISSES = 20;
/** Seconds without any input before the camera looks past a house in the way, and seconds it takes to turn. */
const STILL = 8;
const GLIDE = 3;
/** Hour of the first evening. */
const FIRST_HOUR = 20.15;
/** Seconds that the outline of a street to be laid stays on each platform. */
const STRIDE = 0.45;
/** Platforms of that street. */
const STREET = 5;
/** Platforms in one stroke that make a street. */
const PACES = 3;
/** Lessons that show where to drag. */
const WAYS: readonly (Lesson | null)[] = ['street', 'alley'];
/** Pixels around the first platform and house that count as pointing at them. */
const MAGNET = 90;
/** Radians by which the pointer may have moved on from what was seen under it. */
const ASTRAY = 0.016;
/** Seconds after the last move or edit in which what one sees may still change. */
const FRESH = 1.5;
/** Frames the screen stays black over a new city, so that its people are in place. */
const SETTLE = 6;
const NO_ROOM = 'No room left to save in this browser';
/** History steps of more rooms than this happen in the dark. */
const MANY = 200;
/** Rooms built and taken back before anybody looks. */
const REHEARSALS = 4;

/** Vertical degrees of a lens on a frame 24 mm tall. */
const angle = (mm: number): number => (Math.atan(12 / mm) * 360) / Math.PI;

const REFUSALS: Record<Exclude<Refusal, 'none'>, string> = { limit: 'That is as high as it goes', rim: 'The sea ends here' };

/** Session state and input. The only layer that edits the town. */
export class Game implements GameApi {
  view: GameView;
  private readonly subs = new Set<(v: GameView) => void>();
  private readonly events = new Set<(e: GameEvent) => void>();
  private readonly builder: Builder;
  private readonly foresight: Foresight;
  private readonly book: WishBook;
  private readonly stroll: Stroll;
  private readonly gestures: Gestures;
  private readonly pointer: Pointer;
  private readonly keys: Keys;
  private readonly pad = new Pad();
  private readonly drift = new WeatherDrift();
  /** The first one, until it is over or the player takes clock or weather in hand. */
  private evening: Evening | null = null;
  private readonly coach: Coach;

  /** Pointer over the canvas in CSS pixels, or null when it left. */
  private cursor: { x: number; y: number } | null = null;
  private target: Target | Refusal = 'none';
  private hinted: Formation | null = null;
  /** How people would take the edit under the pointer. */
  private people: Hint['people'] = [];
  private readonly focus = new Focus();
  /** The view is being moved with keys or sticks. */
  private turning = false;
  /** Platforms that would make a street, once that is wanted. */
  private course: readonly number[] | null = null;
  /** The same once the camera has come to rest with them in sight. */
  private lane: readonly number[] | null = null;
  /** Where somebody would like a room, for so many seconds more. */
  private wanted: { cell: number; level: number; color: number; text: string; left: number } | null = null;
  /** Whose name hangs where, for so many seconds more. */
  private named: { id: string; x: number; y: number; z: number; left: number } | null = null;
  /** Residents on their first way home. */
  private readonly arriving = new Set<string>();
  /** This stroke has laid enough platforms for a street. */
  private paved = false;
  /** Seconds since the last input of any kind. */
  private still = 0;
  /** The camera is still ours to move. */
  private framed = false;
  private readonly found: Set<FormationKind>;
  private known = new Set<string>();
  private readonly discoveries: FormationKind[] = [];
  private discoverIn = 0;
  private readonly shown = new Map<string, number>();
  private saveIn = Infinity;
  /** The city differs from its autosave; `edited`: by the player's hand. */
  private unsaved = false;
  private edited = false;
  /** The last autosave found no room. */
  private full = false;
  /** The city has outgrown the graphics chip. */
  private outgrown = false;
  private statsIn = 0;
  /** Loading a city: nothing in it counts as news. */
  private quiet = false;
  /** Going back or forth in history teaches nothing. */
  private retracing = false;
  private blackout: { t: number; frames: number; then: (() => void) | null } | null = null;
  /** Opened by name for a look; never saved, never discovered. */
  private demo = false;
  private resume: { yaw: number; pitch: number; distance: number } | null = null;

  constructor(
    private readonly scene: CityScene,
    private readonly town: Town,
    private readonly canvas: HTMLElement,
    private readonly store: Store,
  ) {
    this.found = store.found();
    this.book = new WishBook(town, undefined, (t, cell, level) => this.unfit(t, cell, level));
    this.book.load(null);
    this.builder = new Builder(town, (cell) => scene.stage(cell));
    this.foresight = new Foresight(town);
    this.coach = new Coach(store.lessons());
    this.stroll = new Stroll(scene, town, this.book, (then) => this.curtain(then));
    const settings = store.settings(scene.quality);
    this.view = {
      mode: 'title',
      tool: 'build',
      style: 0,
      hue: 0,
      hour: 20,
      hourName: hourName(20),
      clockRuns: false,
      weather: 'drizzle',
      lens: null,
      canUndo: false,
      canRedo: false,
      rooms: 0,
      tier: this.book.tier,
      wishes: [],
      residents: this.book.residents,
      codex: this.writeCodex([]),
      settings,
      photo: { aperture: 2.8, focus: 60, exposure: 0, lens: 35, scope: false, roll: 0, grade: scene.grades[0]!, grades: scene.grades },
      saves: store.slots(),
      probe: null,
      prompt: null,
      speech: null,
      stats: { fps: 0, gpuMs: 0, triangles: 0 },
      uiHidden: false,
      device: 'mouse',
      hint: null,
      nameplate: null,
      pointerLocked: false,
      stick: null,
      lesson: null,
      canContinue: !!store.autosave(),
    };
    this.gestures = new Gestures(this.gestureSink());
    this.keys = new Keys(window, (code) => this.keyPressed(code));
    this.pointer = new Pointer(canvas, {
      gestures: this.gestures,
      pointerMode: () => this.pointerMode(),
      spaceHeld: () => this.keys.has('Space'),
      look: (dx, dy) => this.look(dx, dy),
      tap: (x, y, touch) => this.tap(x, y, touch),
      leave: () => (this.cursor = null),
      wheel: (amount, x, y, shift) => this.wheel(amount, x, y, shift),
      used: (device) => this.set({ device }),
      locked: (pointerLocked) => this.set({ pointerLocked }),
    });
    for (const type of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup']) addEventListener(type, () => this.stir(), { capture: true, passive: true });
    addEventListener('pagehide', () => this.leaving());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.leaving();
    });
    store.onOther((key) => {
      if (key === 'slots') this.set({ saves: store.slots() });
      if (key === 'auto' && this.view.mode === 'title') this.set({ canContinue: !!store.autosave() });
    });
    town.onChange((e) => this.townChanged(e));
    this.applySettings(settings);
    scene.setHour(this.view.hour);
    scene.setWeather(this.view.weather);
  }

  // ---------------------------------------------------------------- opening

  /** Show a built-in city by name. `play` skips the title screen. */
  openDemo(name: string, play: boolean): boolean {
    if (!DEMOS.includes(name as DemoName)) return false;
    this.demo = true;
    this.replaceTown(demoTown(this.town.grid, name as DemoName));
    for (const f of this.scene.formations) this.found.add(f.kind);
    this.set({ codex: this.writeCodex(this.scene.formations), ...(play ? { mode: 'build' } : {}) });
    if (!play) this.pose();
    return true;
  }

  /** Any town but the showcase behind the title: from the water, right of the lettering. */
  private pose(): void {
    const { orbit } = this.scene;
    const { x, y, z, distance, yaw, pitch } = portrait(this.town, this.aspect);
    const aside = this.aspect > 1.2 ? -0.16 * distance : 0;
    orbit.target.set(x + aside * Math.cos(yaw), y, z - aside * Math.sin(yaw));
    Object.assign(orbit, { yaw, pitch, distance, tele: 1, drift: this.view.settings.reducedMotion ? 0 : DRIFT.title });
    orbit.snap();
  }

  /** Build and take back a few rooms while nobody is looking, so that the player's first ones are as quick as the rest. */
  rehearse(): void {
    const { town } = this;
    const { cellCount, centers } = town.grid;
    const off = (cell: number) => Math.hypot(centers[cell * 2]!, centers[cell * 2 + 1]!);
    const built = Array.from({ length: cellCount }, (_, cell) => cell).filter((cell) => town.top(cell) >= 0 && town.top(cell) < LEVELS - 1);
    const sites = built.sort((a, b) => off(a) - off(b)).slice(0, REHEARSALS);
    this.quiet = true;
    sites.forEach((cell, i) => {
      const at = { cell, level: town.top(cell) + 1, to: packRoom((i % STYLE_COUNT) as StyleId, i) };
      this.foresight.update(0, at, this.scene.formations);
      const trial = this.foresight.update(1, at, this.scene.formations);
      const tried = this.foresight.update(1, at, this.scene.formations) ?? trial;
      if (tried?.fields) this.book.foresee(tried.town, tried.formations, tried.fields);
      town.apply([at]);
      town.withdraw();
    });
    this.quiet = false;
  }

  /** The showcase city behind the title. */
  openTitle(): void {
    this.replaceTown(demoTown(this.town.grid, 'title'));
    const { orbit } = this.scene;
    // Over the roofs at the giant on the crown: right of the lettering, or above it on a tall screen.
    const wide = this.aspect > 1.2;
    const [u, v] = [wide ? -13.5 : 0, -33];
    const [cos, sin] = [Math.cos(TITLE_YAW), Math.sin(TITLE_YAW)];
    orbit.target.set(u * cos + v * sin, 38, v * cos - u * sin);
    Object.assign(orbit, { yaw: TITLE_YAW, pitch: 0.01, distance: wide ? 95 : 135, tele: 1, drift: this.view.settings.reducedMotion ? 0 : DRIFT.title });
    orbit.snap();
    this.openSky(20.2, 'drizzle');
  }

  /** Clock and weather at once, for when nobody is watching them change. */
  private openSky(hour: number, weather: WeatherId): void {
    this.setHour(hour);
    this.setWeather(weather);
    this.scene.setHour(hour, true);
  }

  begin(fresh = false): void {
    if (this.view.mode !== 'title') return;
    this.scene.startAudio();
    this.scene.sound.cue('open');
    this.scene.orbit.drift = 0;
    this.set({ mode: 'build' });
    if (this.demo) return;
    const saved = this.store.autosave();
    this.curtain(() => {
      if (saved && !(fresh && this.putAside(saved))) {
        this.restore(saved);
        if (fresh) this.emit({ type: 'notice', text: `${NO_ROOM}, so the old city stays` });
      } else this.startFresh();
      if (saved === undefined) this.emit({ type: 'notice', text: 'The last city is damaged and cannot be opened' });
    });
  }

  private startFresh(): void {
    this.replaceTown(new Uint8Array(this.town.rooms.length));
    this.scene.life.expect(HOME_YAW);
    this.book.load(null);
    this.placeActors();
    this.openSky(FIRST_HOUR, FIRST_WEATHER);
    this.evening = new Evening();
    this.adoptTier();
    this.arrive();
    this.framed = true;
    this.scene.orbit.drift = this.view.settings.reducedMotion ? 0 : DRIFT.opening;
    this.coach.start();
  }

  private restore(city: CitySave): void {
    this.replaceTown(decodeTown(city.code, this.town.grid.cellCount)!, true, Object.values(city.people?.homes ?? {}));
    this.book.load(city.people);
    this.placeActors();
    this.set({ style: city.style, hue: city.hue });
    this.openSky(city.hour, city.weather);
    this.adoptTier();
    this.arrive();
    this.skipLessons();
    this.coach.start();
  }

  /** Bring the streets and the band up to the size of a city that was not grown before our eyes. */
  private adoptTier(): void {
    const { tier } = this.book;
    this.scene.life.setTier(tier.index);
    this.scene.sound.setTier(tier.index);
    this.set({ tier });
  }

  /** Load a city without treating its contents as the player's doing. `homes`: rooms that somebody lives in. */
  private replaceTown(rooms: Uint8Array, rising = false, homes: readonly number[] = []): void {
    this.quiet = true;
    this.town.homes = new Set(homes);
    this.scene.life.expect(null);
    this.scene.flourish = rising;
    this.town.load(rooms);
    this.scene.flourish = false;
    this.quiet = false;
    this.set({ canUndo: false, canRedo: false });
  }

  /** Start wide and settle in. */
  private arrive(): void {
    const { orbit } = this.scene;
    const { x, y, z, distance, pitch } = framing(this.town, this.aspect, HOME_YAW);
    orbit.target.set(x, y, z);
    Object.assign(orbit, { yaw: HOME_YAW - 0.3, pitch: pitch * 0.8, distance: distance * 1.5, tele: 0, drift: 0 });
    orbit.snap();
    orbit.flyTo(x, y, z, distance, HOME_YAW, pitch);
  }

  /** Width of the window over its height. */
  private get aspect(): number {
    return this.canvas.clientWidth / this.canvas.clientHeight;
  }

  /** Fade to black, run, fade back. A second call while dark runs at once. */
  private curtain(then: () => void): void {
    if (this.blackout && !this.blackout.then) then();
    else {
      const first = this.blackout?.then;
      if (first) {
        this.blackout!.then = null;
        first();
      }
      this.blackout = { t: 0, frames: 0, then };
    }
  }

  // ---------------------------------------------------------------- the frame

  update(dt: number): void {
    this.still += dt;
    this.pad.poll();
    if (this.pad.active) this.stir();
    if (this.pad.active && this.view.device !== 'gamepad') this.set({ device: 'gamepad' });
    this.gestures.update(dt);
    this.moveCurtain(dt);
    this.steer(dt);
    this.runClock(dt);
    this.scene.drowned = this.view.mode !== 'title' && this.view.rooms > 0;
    this.scene.showing = this.view.mode === 'title';
    this.scene.update(dt);

    const { mode } = this.view;
    if (mode !== 'build') this.scene.nearRim(null);
    else {
      this.aim(dt);
      if (this.teachable && !this.blackout?.then && this.coach.update(dt)) this.store.keepLessons(this.coach.known);
    }
    if (mode !== 'title' && this.view.settings.wishes && this.scene.settled) this.tellStory(dt);
    this.point(dt);
    if (mode === 'walk') this.stroll.update(dt);
    this.announce(dt);
    if (this.scene.full !== this.outgrown) {
      this.outgrown = this.scene.full;
      if (this.outgrown) this.emit({ type: 'notice', text: 'Your graphics chip cannot hold a bigger city' });
    }

    this.saveIn -= dt;
    if (this.saveIn <= 0) this.autosave();

    const walking = mode === 'walk';
    this.set({
      prompt: walking ? (this.stroll.offer?.text ?? null) : null,
      speech: walking ? this.stroll.speech : null,
      stick: this.pointer.stick,
      hint: mode === 'build' ? this.describeHint() : null,
      nameplate: this.readName(),
      probe: mode === 'build' ? this.readProbe() : null,
      lesson: mode === 'build' && this.teachable && !this.focus.admiring ? this.coach.current : null,
    });
    this.statsIn -= dt;
    if (this.statsIn <= 0) {
      this.statsIn = 0.5;
      this.set({ stats: { ...this.scene.stats } });
    }
  }

  private moveCurtain(dt: number): void {
    const b = this.blackout;
    if (!b) return;
    b.t += dt;
    if (b.then) {
      this.scene.fade = Math.min(1, b.t / 0.32);
      if (b.t < 0.36) return;
      const { then } = b;
      b.then = null;
      b.t = 0;
      then();
      return;
    }
    if (!this.scene.settled || b.frames++ < SETTLE) b.t = 0;
    this.scene.fade = Math.max(0, 1 - b.t / 0.7);
    if (b.t >= 0.7) this.blackout = null;
  }

  private runClock(dt: number): void {
    if (this.evening?.strikes(dt)) this.strike();
    const passed = this.evening?.advance(dt);
    if (passed) this.moveClock((this.view.hour + passed) % 24);
    if (!this.view.clockRuns || this.view.mode === 'title') return;
    const hours = dt * HOURS_PER_SECOND;
    this.moveClock((this.view.hour + hours) % 24);
    const next = this.drift.advance(hours, this.view.weather);
    if (next) this.changeWeather(next);
  }

  private moveClock(hour: number): void {
    this.scene.setHour(hour);
    this.set({ hour, hourName: hourName(hour) });
  }

  private changeWeather(weather: WeatherId): void {
    this.scene.setWeather(weather);
    this.set({ weather });
  }

  // ---------------------------------------------------------------- input

  private pointerMode(): PointerMode {
    const { mode } = this.view;
    return mode === 'build' ? 'build' : mode === 'title' ? 'none' : mode;
  }

  private gestureSink(): ConstructorParameters<typeof Gestures>[0] {
    const { orbit } = this.scene;
    const at = (x: number, y: number) => {
      this.cursor = { x, y };
      return this.aimAt(x, y);
    };
    return {
      hover: (x, y) => (this.cursor = { x, y }),
      press: (x, y) => this.press(at(x, y)),
      drag: (x, y) => (this.cursor = { x, y }),
      release: () => this.letGo(),
      cancel: () => this.retrace(() => this.builder.cancel()),
      secondary: (x, y) => {
        if (this.builder.remove(at(x, y))) this.felt('remove');
      },
      sample: (x, y) => {
        const room = this.builder.sample(at(x, y));
        if (!room) return;
        this.set({ style: roomStyle(room), hue: roomHue(room) });
        this.scene.sound.cue('select');
      },
      orbit: (dx, dy) => {
        orbit.rotate(dx, this.view.settings.invertY ? -dy : dy);
        this.framed = false;
        this.learned('look');
      },
      pan: (dx, dy) => {
        orbit.pan(dx, dy);
        this.framed = false;
      },
      zoom: (amount, x, y) => this.zoomAt(amount, x, y),
      settle: () => orbit.release(),
    };
  }

  /** Along what one sees at a point of the window, as far as the last pictures tell. */
  private rayAt(x: number, y: number): Ray {
    const ray = this.scene.ray((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2);
    const { seen } = this.scene;
    if (!seen) return ray;
    const [dx, dy, dz] = [seen.x - ray.ox, seen.y - ray.oy, seen.z - ray.oz];
    const t = dx * ray.dx + dy * ray.dy + dz * ray.dz;
    return Math.hypot(dx - ray.dx * t, dy - ray.dy * t, dz - ray.dz * t) < ASTRAY * t ? { ...ray, seen: t } : ray;
  }

  /** Where the pointer means to build. The first room is hard to miss. */
  private aimAt(x: number, y: number): Ray {
    const first = WAYS.includes(this.view.lesson) ? null : this.invitation();
    if (first) {
      const { centers } = this.town.grid;
      const [cx, cz] = [centers[first.cell * 2]!, centers[first.cell * 2 + 1]!];
      const p = this.scene.project(cx, first.level ? levelTop(0) + 1.4 : 0.5, cz);
      if (p && Math.hypot(((p.x + 1) / 2) * this.canvas.clientWidth - x, ((1 - p.y) / 2) * this.canvas.clientHeight - y) < MAGNET) return { ox: cx, oy: 200, oz: cz, dx: 0, dy: -1, dz: 0 };
    }
    return this.rayAt(x, y);
  }

  private press(ray: Ray): void {
    this.prime();
    this.paved = false;
    const no = this.builder.press(ray);
    if (!no) {
      this.felt(this.view.tool === 'erase' ? 'remove' : 'add');
      const weather = this.view.tool === 'build' ? this.evening?.stroke() : null;
      if (weather) this.changeWeather(weather);
      return;
    }
    this.misses.push(this.miss(no, ray));
    if (this.misses.length > MISSES) this.misses.shift();
    if (no === 'none') return;
    this.scene.denyGhost();
    this.scene.sound.cue('deny');
    this.pad.rumble(0.1, 0.3, 90);
    this.emit({ type: 'notice', text: REFUSALS[no] });
  }

  /** The last clicks that built nothing. */
  private readonly misses: string[] = [];

  private miss(why: Refusal, { ox, oy, oz, dx, dy, dz, seen }: Ray): string {
    const { cursor, builder, view } = this;
    const at = (...n: number[]): string => n.map((v) => +v.toFixed(3)).join(' ');
    const { hit, touched } = builder;
    const met = hit ? `cell ${hit.cell} level ${hit.level} face ${hit.face}` : 'no cell';
    return `${view.tool} ${why}: ${met}${touched ? ` at ${at(touched.x, touched.y, touched.z)}` : ''}, eye ${at(ox, oy, oz)} towards ${at(dx, dy, dz)}, seen ${seen?.toFixed(1) ?? 'nothing'}, pointer ${cursor ? at(cursor.x, cursor.y) : 'none'}, ${view.rooms} rooms${this.scene.travelling ? ', travelling' : ''}`;
  }

  /** Where the last stroke ended, until the camera has come up for the next one. */
  private site: Point | null = null;

  private letGo(): void {
    this.site = this.builder.release() ?? this.site;
    if (this.paved && !this.learned('street')) this.learned('alley');
    this.paved = false;
  }

  private prime(): void {
    this.builder.tool = this.view.tool;
    this.builder.room = packRoom(this.view.style, this.view.hue);
  }

  /** The house nearest to the middle of the picture strikes its signs, and its neighbours with it. */
  private strike(): void {
    const { centers, cellCount } = this.town.grid;
    let [best, least] = [-1, 0.7];
    for (let c = 0; c < cellCount; c++) {
      const p = this.town.top(c) > 0 ? this.scene.project(centers[c * 2]!, levelTop(1), centers[c * 2 + 1]!) : null;
      if (p && Math.hypot(p.x, p.y) < least) [best, least] = [c, Math.hypot(p.x, p.y)];
    }
    if (best >= 0) this.scene.strike(best);
  }

  /** What an edit does to the hands and the camera. */
  private felt(kind: 'add' | 'remove'): void {
    this.scene.nudge(kind === 'add' ? 0.35 : -0.2);
    if (this.view.device === 'gamepad') this.pad.rumble(kind === 'add' ? 0.25 : 0.12, 0.35, kind === 'add' ? 60 : 40);
    if (this.view.device === 'touch') navigator.vibrate?.(kind === 'add' ? 9 : 5);
  }

  private zoomAt(amount: number, x: number, y: number): void {
    const r = this.rayAt(x, y);
    const hit = pick(this.town, r.ox, r.oy, r.oz, r.dx, r.dy, r.dz);
    const t = r.dy < -0.02 ? -r.oy / r.dy : 0;
    const sea = { x: r.ox + r.dx * t, y: 0, z: r.oz + r.dz * t };
    this.scene.orbit.zoom(amount, hit ?? (t > 0 && Math.hypot(sea.x, sea.z) < WORLD_RADIUS ? sea : undefined));
    this.framed = false;
  }

  private wheel(amount: number, x: number, y: number, shift: boolean): void {
    const { mode, photo, hue } = this.view;
    this.turning = true;
    if (mode === 'photo') {
      this.turned += amount;
      if (Math.abs(this.turned) < 0.12) return;
      const at = LENSES.findIndex((l) => l >= photo.lens) + Math.sign(this.turned);
      this.turned = 0;
      if (LENSES[at]) this.setPhoto({ lens: LENSES[at] });
    }
    else if (mode === 'build') {
      if (!shift) this.zoomAt(amount, x, y);
      else if (Math.abs(amount) > 0.02) this.setHue((hue + (amount < 0 ? 1 : HUE_COUNT - 1)) % HUE_COUNT);
    }
  }

  /** Wheel travel towards the next lens in the bag. */
  private turned = 0;

  private look(dx: number, dy: number): void {
    const y = this.view.settings.invertY ? -dy : dy;
    if (this.view.mode === 'walk') this.scene.walk.look(dx, y);
    else this.scene.free.look(-dx, -y);
  }

  private tap(x: number, y: number, touch: boolean): void {
    if (this.view.mode === 'photo') {
      const r = this.rayAt(x, y);
      const hit = pick(this.town, r.ox, r.oy, r.oz, r.dx, r.dy, r.dz);
      if (hit) this.setPhoto({ focus: Math.hypot(hit.x - r.ox, hit.y - r.oy, hit.z - r.oz) });
      return;
    }
    if (this.stroll.offer) this.act();
    else if (touch) this.jumpFor = 0.18;
  }

  /** Seconds a tapped jump is still held. */
  private jumpFor = 0;

  private stir(): void {
    this.still = 0;
    this.scene.orbit.stir();
  }

  private keyPressed(code: string): void {
    if (this.view.mode === 'walk' && code === 'KeyE') this.act();
    if (this.view.device === 'gamepad') this.set({ device: 'mouse' });
  }

  private steer(dt: number): void {
    const { keys, pad, scene } = this;
    const { mode } = this.view;
    const right = keys.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + pad.lx;
    const forward = keys.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) - pad.ly;
    const shift = keys.has('ShiftLeft', 'ShiftRight');
    const invert = this.view.settings.invertY ? -1 : 1;
    const steered = !!(right || forward || keys.has('KeyQ', 'KeyE') || pad.rx || pad.ry || pad.lt || pad.rt);
    this.turning ||= steered;
    if (mode === 'build') {
      if (steered) this.framed = false;
      scene.orbit.drive(right, forward, keys.axis(['KeyE'], ['KeyQ']), dt);
      if (pad.rx || pad.ry) scene.orbit.rotate(pad.rx * 420 * dt, -pad.ry * 300 * dt * -invert);
      if (pad.lt || pad.rt) scene.orbit.zoom((pad.rt - pad.lt) * 1.5 * dt);
      this.padBuild();
    } else if (mode === 'walk') {
      const stick = stickAxes(this.pointer.stick);
      this.jumpFor -= dt;
      Object.assign(scene.walkInput, {
        strafe: Math.max(-1, Math.min(1, right + stick.x)),
        forward: Math.max(-1, Math.min(1, forward + stick.y)),
        run: shift || pad.lt > 0.4 || pad.down('ls') || Math.hypot(stick.x, stick.y) > 0.97,
        jump: keys.has('Space') || (pad.down('a') && !this.view.prompt) || this.jumpFor > 0,
      });
      if (pad.rx || pad.ry) scene.walk.look(pad.rx * 1250 * dt, pad.ry * 900 * dt * invert);
      if (pad.pressed('x') || (pad.pressed('a') && this.view.prompt)) this.act();
      if (pad.pressed('b') || pad.pressed('start')) this.build();
    } else if (mode === 'photo') {
      const up = keys.axis(['KeyQ', 'KeyF'], ['KeyE', 'KeyR', 'Space']) + pad.rt - pad.lt;
      Object.assign(scene.freeInput, { right, forward, up, fast: shift || pad.down('ls') });
      if (pad.rx || pad.ry) scene.free.look(pad.rx * 700 * dt, pad.ry * 600 * dt * invert);
      if (pad.pressed('a')) void this.takePhoto();
      if (pad.pressed('b')) this.build();
    }
    if (mode === 'title' && (pad.pressed('a') || pad.pressed('start'))) this.begin();
  }

  /** A reticle in the middle of the screen builds. */
  private padBuild(): void {
    const { pad } = this;
    if (this.view.device !== 'gamepad') return;
    this.cursor = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 };
    if (pad.pressed('a')) this.press(this.rayAt(this.cursor.x, this.cursor.y));
    if (pad.released('a')) this.letGo();
    if (pad.pressed('x') && this.builder.remove(this.rayAt(this.cursor.x, this.cursor.y))) this.felt('remove');
    if (pad.pressed('b')) this.undo();
    if (pad.pressed('y')) this.setTool(TOOLS[(TOOLS.indexOf(this.view.tool) + 1) % TOOLS.length]!);
    if (pad.pressed('rb')) this.setStyle(((this.view.style + 1) % STYLE_COUNT) as StyleId);
    if (pad.pressed('lb')) this.setStyle(((this.view.style + STYLE_COUNT - 1) % STYLE_COUNT) as StyleId);
    if (pad.pressed('right')) this.setHue((this.view.hue + 1) % HUE_COUNT);
    if (pad.pressed('left')) this.setHue((this.view.hue + HUE_COUNT - 1) % HUE_COUNT);
    if (pad.pressed('up')) this.setLens([...FIELD_KINDS, null][(this.view.lens ? FIELD_KINDS.indexOf(this.view.lens) + 1 : 0) % (FIELD_KINDS.length + 1)]!);
    if (pad.pressed('down')) this.redo();
    if (pad.pressed('start')) this.visit();
  }

  // ---------------------------------------------------------------- building

  /** Follow the pointer once per frame: extend a stroke, move the ghost, look for formations. */
  private aim(dt: number): void {
    const { cursor, builder, scene, focus } = this;
    const steering = this.gestures.steering;
    focus.update(dt, cursor, this.turning);
    this.turning = false;
    if (!cursor || steering || scene.travelling || this.blackout?.then) {
      this.pointer.cursor(steering ? 'grabbing' : 'crosshair');
      this.target = 'none';
      this.foresee(dt, null);
      scene.setGhost(cursor || steering || this.blackout?.then || focus.admiring ? null : this.invitation());
      return;
    }
    this.recompose(dt);
    this.prime();
    const ray = this.aimAt(cursor.x, cursor.y);
    if (focus.rest < FRESH || ray.seen === undefined) scene.look(cursor.x / this.canvas.clientWidth, cursor.y / this.canvas.clientHeight);
    if (builder.stroking && focus.moving) {
      const before = this.town.roomCount();
      builder.drag(ray);
      if (this.town.roomCount() !== before) this.felt(this.view.tool === 'erase' ? 'remove' : 'add');
    }
    this.target = builder.aim(ray);
    const t = this.target;
    scene.nearRim(this.view.tool === 'build' && !this.view.uiHidden ? builder.touched : null);
    this.pointer.cursor(t === 'rim' || t === 'limit' ? 'not-allowed' : 'crosshair');
    const seeking = focus.seeking && !this.view.uiHidden;
    if (typeof t === 'string' || !seeking) {
      const call = seeking || focus.admiring ? null : this.invitation();
      scene.setGhost(call ?? (typeof t === 'string' || focus.admiring || this.view.uiHidden ? null : { ...t, color: roomSwatch(builder.room).neon, faint: true }));
      this.foresee(dt, null);
      return;
    }
    scene.setGhost({ ...t, color: roomSwatch(builder.room).neon });
    this.foresee(dt, builder.stroking || t.mode === 'paint' ? null : { cell: t.cell, level: t.level, to: t.mode === 'add' ? builder.room : 0 });
  }

  /** The camera moves by itself only while the pointer rests, so that nobody has to aim at a moving town. */
  private recompose(dt: number): void {
    const { rest } = this.focus;
    const { orbit } = this.scene;
    if (this.builder.stroking) return;
    if (rest >= PAUSE && rest - dt < PAUSE) {
      if (this.framed) this.keepFramed();
      else if (this.site) orbit.rise(this.site);
      this.site = null;
    }
    if (rest >= GAZE && rest - dt < GAZE) orbit.sink();
    if (this.still >= STILL && this.still - dt < STILL && this.framed && !this.course?.length && !orbit.flying && !this.view.settings.reducedMotion) this.lookPast();
  }

  /** Until the player takes the camera, it steps back as the first town grows. */
  private keepFramed(): void {
    const { orbit } = this.scene;
    const { x, y, z, distance, pitch } = framing(this.town, this.aspect, orbit.yaw, (this.view.lesson === 'street' && this.course) || []);
    const aside = Math.hypot(x - orbit.target.x, z - orbit.target.z);
    if (distance < orbit.distance * 1.03 && aside < orbit.distance * 0.06) return;
    orbit.flyTo(x, y, z, Math.max(distance, orbit.distance), orbit.yaw, pitch);
  }

  /** It turns a little where a house hides the street. */
  private lookPast(): void {
    const { orbit } = this.scene;
    const yaw = heading(this.town, orbit.yaw, HOME_YAW);
    if (yaw === orbit.yaw) return;
    const { x, y, z, distance, pitch } = framing(this.town, this.aspect, yaw);
    orbit.glide(x, y, z, Math.max(distance, orbit.distance), yaw, pitch, GLIDE);
  }

  /** Place of a platform on the screen, from -1 to 1 each way; null where a boat lies and beyond what a step back would show. */
  private sight(cell: number): { x: number; y: number } | null {
    const { centers } = this.town.grid;
    const [x, z] = [centers[cell * 2]!, centers[cell * 2 + 1]!];
    const p = this.scene.life.berthed(x, z) ? null : this.scene.project(x, levelTop(0), z);
    // By the second street the town fills the picture as it is.
    const [wide, low] = this.view.lesson === 'alley' ? [0.85, -0.6] : [1.4, -0.95];
    return p && Math.abs(p.x) < wide && p.y > low && p.y < 0.95 ? p : null;
  }

  /** The sea asks for a platform, the platform for a house, and once the house stands streets run out over the sea. */
  private invitation(): GhostState | null {
    const { town, builder } = this;
    const { lesson } = this.view;
    if (this.view.uiHidden) return null;
    if (this.wanted) return { cell: this.wanted.cell, level: this.wanted.level, mode: 'add', color: this.wanted.color, calling: true };
    const way = WAYS.includes(lesson);
    if (way && !this.course) {
      this.course = lane(town, STREET, (cell) => this.sight(cell));
      if (this.framed && lesson === 'street') this.keepFramed();
    }
    if (!this.scene.orbit.flying) this.lane = this.course;
    const next = way ? this.lane?.[Math.floor(this.coach.shown / STRIDE) % (STREET + 2)] : undefined;
    const at =
      lesson === 'platform' && !town.roomCount() ? { cell: town.grid.cellAt(0, 0), level: 0 } : lesson === 'room' && town.top(builder.plot) === 0 ? { cell: builder.plot, level: 1 } : next !== undefined ? { cell: next, level: 0 } : null;
    return at && { ...at, mode: 'add', color: roomSwatch(packRoom(this.view.style, this.view.hue)).neon, calling: true };
  }

  /** On an empty sea only the first platform can be taught. */
  private get teachable(): boolean {
    return this.view.rooms > 0 || !this.coach.known.includes('platform');
  }

  /** A city that stands already teaches nobody its first two clicks. */
  private skipLessons(): void {
    if (this.town.roomCount()) this.coach.did('platform');
    if (this.town.rooms.some((r, i) => r && i % LEVELS)) this.coach.did('room');
  }

  /** True when that was news. */
  private learned(lesson: Lesson): boolean {
    const news = this.coach.did(lesson);
    if (news && !this.demo) this.store.keepLessons(this.coach.known);
    return news;
  }

  private foresee(dt: number, at: Trial | null): void {
    const news = this.foresight.update(dt, at, this.scene.formations);
    if (news === undefined) return;
    this.people = [];
    if (news?.fields && this.view.settings.wishes)
      this.people = this.book.foresee(news.town, news.formations, news.fields).map(({ id, happy }) => {
        const { name, color } = this.book.character(id)!;
        return { name, color, happy };
      });
    const fresh = news?.fresh ?? null;
    if (fresh === this.hinted) return;
    this.hinted = fresh;
    this.scene.suggest(fresh);
  }

  private describeHint(): GameView['hint'] {
    const { hinted: f, target: t, people, cursor } = this;
    const old = this.view.hint;
    if (!this.focus.seeking) return this.wanted && this.describeWanted(this.wanted, old);
    if ((t === 'rim' || t === 'limit') && cursor) return old?.refused && old.x === cursor.x && old.y === cursor.y ? old : { ...cursor, kind: null, text: REFUSALS[t], refused: true, people: [] };
    if ((!f && !people.length) || typeof t === 'string') return null;
    const { centers } = this.town.grid;
    const p = this.scene.project(centers[t.cell * 2]!, levelTop(t.level) + 1, centers[t.cell * 2 + 1]!);
    if (!p) return null;
    const { x, y } = this.pixel(p);
    const kind = f?.kind ?? null;
    const text = !kind ? '' : this.found.has(kind) ? CODEX[kind].name : '?';
    return old && old.x === x && old.y === y && old.kind === kind && old.text === text && old.people === people ? old : { x, y, kind, text, refused: false, people };
  }

  /** The room the pointer rests on; at once while a lens is up. */
  private readProbe(): Probe | null {
    const { cursor, focus } = this;
    if (!cursor || this.gestures.steering || this.builder.stroking || this.scene.travelling || (this.view.device !== 'mouse' && !this.view.lens)) return null;
    if (!this.view.lens) {
      if (focus.rest < REST || focus.admiring) return null;
      if (this.view.probe) return this.view.probe;
    }
    const hit = touch(this.town, this.rayAt(cursor.x, cursor.y));
    if (!hit || hit.level < (this.view.lens ? 0 : 1)) return null;
    const part = hit.cell * LEVELS + hit.level;
    const fields = Object.fromEntries(FIELD_KINDS.map((k) => [k, this.scene.fields[k][part]!])) as Record<FieldKind, number>;
    const f = this.scene.formations.find((f) => f.cells.includes(hit.cell));
    const formation = f ? (this.found.has(f.kind) ? CODEX[f.kind].name : '?') : null;
    const old = this.view.probe;
    const lives = this.book.settled().find((s) => s.home === part);
    if (old && old.x === cursor.x && old.y === cursor.y && old.formation === formation && old.who?.name === lives?.who.name && FIELD_KINDS.every((k) => old.fields[k] === fields[k])) return old;
    const room = `${STYLES[roomStyle(this.town.rooms[part]!)]!.name}, ${floorName(hit.level)}`;
    return { x: cursor.x, y: cursor.y, fields, formation, room, who: lives ? { name: lives.who.name, color: lives.who.color, happy: lives.happy } : null };
  }

  private townChanged(edits: readonly Edit[]): void {
    const { formations } = this.scene;
    this.foresight.reset();
    this.people = [];
    this.focus.built();
    this.course = this.lane = null;
    if (edits.some((e) => e.cell === this.wanted?.cell)) this.wanted = null;
    this.book.observe(formations, () => this.scene.fields, edits);
    if (!this.quiet) {
      if (!this.retracing) {
        for (const e of edits) {
          if (!e.to) this.learned('remove');
          else if (e.level) this.learned(e.level > 1 ? 'higher' : 'room');
        }
        if (edits.some((e) => e.to && !e.level) && !this.learned('platform') && this.builder.laid >= PACES) this.paved = true;
      }
      this.scene.orbit.drift = 0;
    }
    if (!this.quiet)
      for (const f of formations)
        if (!this.known.has(f.id) && !this.found.has(f.kind)) {
          this.found.add(f.kind);
          this.discoveries.push(f.kind);
        }
    this.known = new Set(formations.map((f) => f.id));
    if (!this.quiet) this.changed(true);
    this.set({ canUndo: this.town.canUndo, canRedo: this.town.canRedo, rooms: this.town.roomCount(), codex: this.writeCodex(formations) });
  }

  // ---------------------------------------------------------------- people and discoveries

  /** Entries keep their identity while nothing about them changes. */
  private writeCodex(formations: readonly Formation[]): readonly CodexEntry[] {
    const old = this.view?.codex as readonly CodexEntry[] | undefined;
    let same = !!old;
    const next = FORMATION_KINDS.map((kind, i) => {
      const count = formations.reduce((n, f) => n + Number(f.kind === kind), 0);
      const found = this.found.has(kind);
      if (old && old[i]!.count === count && old[i]!.found === found) return old[i]!;
      same = false;
      return { kind, ...CODEX[kind], found, count };
    });
    return same ? old! : next;
  }

  /** Discoveries are celebrated one at a time. */
  private announce(dt: number): void {
    this.discoverIn -= dt;
    if (this.discoverIn > 0 || !this.discoveries.length) return;
    const kind = this.discoveries.shift()!;
    this.discoverIn = 1.6;
    if (!this.demo) this.store.keepFound(this.found);
    const { scene } = this;
    const f = scene.formations.find((f) => f.kind === kind);
    if (f && !this.view.uiHidden) scene.trace(f);
    scene.hitStop(0.16);
    scene.shake(0.45);
    scene.sound.cue('discover');
    this.pad.rumble(0.5, 0.8, 260);
    this.emit({ type: 'discover', entry: this.view.codex.find((e) => e.kind === kind)! });
  }

  private tellStory(dt: number): void {
    const { book, scene } = this;
    const events = book.update(dt, scene.pressing ? 0 : undefined);
    for (const e of events) {
      if (e.type === 'tier') {
        this.adoptTier();
        scene.sound.cue('tier');
        scene.shake(0.3);
        this.pad.rumble(0.7, 0.7, 420);
        this.emit(e);
        continue;
      }
      const resident = book.residents.find((r) => r.id === e.id)!;
      const at = book.spot(e.id);
      if (e.type === 'moveIn') {
        this.arriving.add(e.id);
        scene.sound.cue('moveIn');
        if (at && !this.view.uiHidden) scene.ping(at.cell, at.level, resident.color);
        this.emit({ type: 'moveIn', resident });
      } else if (e.type === 'restless') {
        scene.sound.cue('restless');
        if (at && !this.view.uiHidden) scene.ping(at.cell, at.level, resident.color);
        this.emit({ type: 'restless', resident });
      } else this.emit({ type: 'notice', text: `${resident.name} is content again` });
    }
    if (events.length) {
      this.placeActors();
      this.changed(false);
    }
    this.set({ residents: book.residents, wishes: book.wishes, tier: book.tier });
  }

  /** Why nobody could live in a room. Of a town that is only tried out one does not know how its rooms look. */
  private unfit(town: Town, cell: number, level: number): string | null {
    if (!habitable(town, cell, level)) return 'a machine, nobody can live in it';
    if ([0, 1, 2, 3].every((k) => town.has(town.neighbor(cell, k), level))) return 'walled in on all sides';
    const home = town === this.town ? this.scene.home(cell, level) : null;
    return home && !home.windows.length && !home.door ? 'no window and no door' : null;
  }

  /** Mark the place somebody would like, and hang up the names of those who have come home. */
  private point(dt: number): void {
    const { wanted, named, arriving, scene } = this;
    if (wanted) {
      const { cell, level, color, left } = wanted;
      wanted.left -= dt;
      if (Math.floor(left / MARK) !== Math.floor(wanted.left / MARK) && !this.view.uiHidden) scene.ping(cell, level, color);
      if (wanted.left <= 0 || this.view.mode !== 'build') this.wanted = null;
    }
    if (named && (named.left -= dt) <= 0) this.named = null;
    if (!arriving.size) return;
    for (const { id } of scene.life.atHome) if (arriving.delete(id)) this.name(id);
  }

  /** Hang up a name by a window of somebody's home: a given one, or one on the side of the camera. */
  private name(id: string, window?: { x: number; y: number; z: number }): void {
    const at = this.book.spot(id);
    const home = at && this.scene.home(at.cell, at.level);
    if (!home) return;
    const { yaw } = this.scene.orbit;
    const by = window ?? home.windows.toSorted((a, b) => (b.dx - a.dx) * Math.sin(yaw) + (b.dz - a.dz) * Math.cos(yaw))[0] ?? home.door;
    if (by) this.named = { id, x: by.x, y: by.y, z: by.z, left: NAMED };
  }

  private readName(): Nameplate | null {
    const { named } = this;
    const old = this.view.nameplate;
    const p = named && this.scene.project(named.x, named.y, named.z);
    const at = named && this.book.spot(named.id);
    if (!p || !at || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
    const { name, color } = this.book.character(named.id)!;
    const { x, y } = this.pixel(p);
    return old?.name === name && old.x === x && old.y === y ? old : { x, y, name, floor: floorName(at.level), color };
  }

  private pixel(p: { x: number; y: number }): { x: number; y: number } {
    return { x: Math.round(((p.x + 1) / 2) * this.canvas.clientWidth), y: Math.round(((1 - p.y) / 2) * this.canvas.clientHeight) };
  }

  private describeWanted({ cell, level, text }: NonNullable<Game['wanted']>, old: GameView['hint']): GameView['hint'] {
    const { centers } = this.town.grid;
    const p = this.scene.project(centers[cell * 2]!, levelTop(level) + 1, centers[cell * 2 + 1]!);
    if (!p || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
    const { x, y } = this.pixel(p);
    return old?.x === x && old.y === y && old.text === text ? old : { x, y, kind: null, text, refused: false, people: [] };
  }

  private placeActors(): void {
    const settled = this.book.settled();
    this.town.homes = new Set(settled.map((s) => s.home));
    this.scene.life.setActors(
      settled.map(({ who, home, happy }) => ({ id: who.id, name: who.name, color: who.color, body: who.body, happy, cell: Math.floor(home / LEVELS), level: home % LEVELS })),
    );
  }

  // ---------------------------------------------------------------- GameApi

  subscribe(fn: (v: GameView) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
  onEvent(fn: (e: GameEvent) => void): () => void {
    this.events.add(fn);
    return () => this.events.delete(fn);
  }

  /** Publishes a new view only when something in it differs. */
  private set(patch: Partial<GameView>): void {
    const keys = Object.keys(patch) as (keyof GameView)[];
    if (keys.every((k) => Object.is(this.view[k], patch[k]))) return;
    this.view = { ...this.view, ...patch };
    for (const fn of this.subs) fn(this.view);
  }

  private emit(e: GameEvent): void {
    for (const fn of this.events) fn(e);
  }

  setTool(tool: Tool): void {
    this.set({ tool });
  }
  setStyle(style: StyleId): void {
    this.set({ style });
  }
  setHue(hue: number): void {
    this.set({ hue });
  }
  undo(): void {
    this.step(this.town.undoSize, () => this.town.undo());
  }
  redo(): void {
    this.step(this.town.redoSize, () => this.town.redo());
  }
  private step(rooms: number, take: () => void): void {
    if (this.builder.stroking) return;
    if (!rooms) this.scene.sound.cue('deny');
    else if (rooms <= MANY) this.retrace(take);
    else this.curtain(() => this.wholesale(take));
  }
  private retrace(change: () => void): void {
    this.retracing = true;
    change();
    this.retracing = false;
  }
  /** One undo step, like any other edit. */
  clearCity(): void {
    this.overwrite(new Uint8Array(this.town.rooms.length));
  }

  private overwrite(rooms: Uint8Array, then = () => {}): void {
    this.curtain(() => {
      this.wholesale(() => this.town.apply(Array.from(rooms, (to, i) => ({ cell: Math.floor(i / LEVELS), level: i % LEVELS, to }))));
      then();
    });
  }

  /** Change most of the city in the dark. */
  private wholesale(change: () => void): void {
    this.quiet = this.scene.flourish = true;
    change();
    this.quiet = this.scene.flourish = false;
    this.changed(true);
    this.skipLessons();
  }

  setHour(hour: number): void {
    this.evening = null;
    this.moveClock(((hour % 24) + 24) % 24);
  }
  setClockRuns(clockRuns: boolean): void {
    this.evening = null;
    this.set({ clockRuns });
  }
  setWeather(weather: WeatherId): void {
    this.evening = null;
    this.drift.hold();
    this.changeWeather(weather);
  }
  setLens(lens: FieldKind | null): void {
    this.scene.setLens(lens);
    this.set({ lens });
  }

  visit(): void {
    if (this.view.mode === 'walk') return;
    const { scene } = this;
    const { x, z } = scene.orbit.target;
    const spot = vantage(this.town, scene.formations, x, z, scene.stalls());
    if (!spot) {
      scene.sound.cue('deny');
      this.emit({ type: 'notice', text: 'Raise a platform to stand on first' });
      return;
    }
    this.leaveMode();
    const { yaw, pitch, distance } = scene.orbit;
    this.resume = { yaw, pitch, distance };
    scene.walk.place(spot.x, spot.y, spot.z, spot.yaw);
    scene.go('walk', TRAVEL);
    if (this.view.mode !== 'title' && this.view.device === 'mouse') this.pointer.lock();
    scene.sound.cue('open');
    this.set({ mode: 'walk' });
  }

  build(): void {
    const { mode } = this.view;
    if (mode === 'build' || mode === 'title') return;
    this.leaveMode();
    const { orbit, walk } = this.scene;
    if (mode === 'walk') {
      const { x, y, z } = walk.position;
      orbit.target.set(x, y + 3, z);
      const { pitch, distance } = this.resume ?? { pitch: 0.5, distance: 70 };
      Object.assign(orbit, { yaw: walk.yaw, pitch: Math.max(0.35, pitch), distance: Math.min(110, Math.max(45, distance)) });
      orbit.snap();
    }
    this.scene.go('orbit', TRAVEL);
    this.scene.sound.cue('close');
    this.set({ mode: 'build' });
  }

  photoMode(): void {
    if (this.view.mode === 'photo' || this.view.mode === 'title') return;
    this.leaveMode();
    this.setLens(null);
    this.scene.go('free');
    const { focus, fov } = this.scene.free;
    this.scene.sound.cue('open');
    this.set({ mode: 'photo' });
    const lens = LENSES.reduce((a, b) => (Math.abs(angle(b) - fov) < Math.abs(angle(a) - fov) ? b : a));
    this.setPhoto({ focus, lens, roll: 0 });
  }

  /** Let go of everything the old mode was holding. */
  private leaveMode(): void {
    this.pointer.unlock();
    this.pointer.reset();
    this.gestures.reset();
    this.pointer.cursor('default');
    this.keys.clear();
    this.builder.release();
    this.stroll.leave();
    this.scene.setGhost(null);
    this.scene.suggest(null);
    this.hinted = null;
    this.scene.setPhotoLens(null);
    Object.assign(this.scene.walkInput, { forward: 0, strafe: 0, run: false, jump: false });
  }

  setPhoto(p: Partial<PhotoState>): void {
    const photo = { ...this.view.photo, ...p };
    this.set({ photo });
    if (this.view.mode === 'photo') this.frame();
  }

  /** The window has a new shape. */
  resized(): void {
    if (this.view.mode === 'photo') this.frame();
  }

  /** Put the lens on. Behind black bars it covers what they leave open, not the whole window. */
  private frame(): void {
    const { photo } = this.view;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const open = photo.scope ? Math.min(h, w / SCOPE) : h;
    const fov = (Math.atan((Math.tan((angle(photo.lens) * Math.PI) / 360) * h) / open) * 360) / Math.PI;
    this.scene.setPhotoLens({ ...photo, fov });
  }

  async takePhoto(): Promise<void> {
    this.scene.sound.cue('shutter');
    this.pad.rumble(0, 0.6, 50);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const { lens, scope } = this.view.photo;
    const width = Math.round(Math.min(w * 4, Math.max(w, 3840)));
    const blob = await this.scene.capture(width, Math.round(width / (scope ? SCOPE : w / h)), angle(lens));
    if (this.view.mode !== 'photo') return;
    if (!blob) {
      this.emit({ type: 'notice', text: 'The camera jammed. Try again' });
      return;
    }
    const time = `${String(Math.floor(this.view.hour)).padStart(2, '0')}${String(Math.floor((this.view.hour % 1) * 60)).padStart(2, '0')}`;
    this.emit({ type: 'photo', url: URL.createObjectURL(blob), name: `neon-shoal-${time}-${Date.now().toString(36)}.png` });
  }

  showTown(): void {
    const { orbit } = this.scene;
    const { x, y, z, distance, pitch } = framing(this.town, this.aspect, orbit.yaw);
    orbit.flyTo(x, y, z, distance, orbit.yaw, pitch, 0);
  }

  showResident(id: string): void {
    const { book } = this;
    const who = book.character(id);
    const lives = book.settled().some((s) => s.who.id === id);
    const site = lives ? null : this.siteFor(id);
    const at = site ?? book.spot(id);
    if (!at || !who) {
      this.scene.sound.cue('deny');
      return;
    }
    this.showRoom(at.cell, at.level, who.color, undefined, lives ? id : undefined);
    this.wanted = site && { ...site, color: who.color, left: MARKED };
  }

  /** Where one more room would suit somebody, or at least come closest. Null when a room that stands does. */
  private siteFor(id: string): { cell: number; level: number; text: string } | null {
    const { book, town, scene } = this;
    const { style, hue } = this.view;
    const sites = book.sites(id);
    const [first] = sites;
    if (!first || book.residents.find((r) => r.id === id)!.conditions.every((c) => c.met)) return null;
    const as = !first.styles.length || first.styles.includes(style) ? style : first.styles[0]!;
    const trial = new Town(town.grid);
    const good = sites.find(({ cell, level }) => {
      const { formations } = foresee(town, trial, { cell, level, to: packRoom(as, hue) }, scene.formations);
      return book.foresee(trial, formations, computeFields(trial, formations)).some((r) => r.id === id && r.happy);
    });
    const name = book.character(id)!.name.split(' ')[0];
    const { cell, level, short } = good ?? first;
    const room = as === style ? 'A room' : `A room in the ${STYLES[as]!.name} style`;
    return { cell, level, text: good ? `${room} here suits ${name}` : short ? `${name}: here, and ${short} more on top` : `The best place for ${name} so far` };
  }

  skipWish(id: string): void {
    this.book.skip(id);
    this.set({ wishes: this.book.wishes, residents: this.book.residents });
  }

  weigh(id: string | null, condition = 0): void {
    const survey = id === null ? null : this.book.survey(id, condition);
    this.scene.weigh(survey && survey.best >= 0 ? survey.values : null);
  }

  /** Repeated calls visit one after the other. */
  showFormation(kind: FormationKind): void {
    const all = this.scene.formations.filter((f) => f.kind === kind);
    if (!all.length) return;
    const n = this.shown.get(kind) ?? 0;
    this.shown.set(kind, n + 1);
    const f = all[n % all.length]!;
    this.showRoom(f.cells[0]!, f.level, 0xffd890, f);
  }

  /** `id`: who lives there, to be shown at their window. */
  private showRoom(cell: number, level: number, color: number, f?: Formation, id?: string): void {
    if (this.view.mode !== 'build') this.build();
    this.framed = false;
    const { grid } = this.town;
    const { orbit } = this.scene;
    const front = id === undefined ? null : facing(this.town, cell, this.scene.home(cell, level)?.windows ?? [], ACROSS);
    if (id !== undefined) this.name(id, front?.window);
    if (front) {
      const { window, yaw, pitch } = front;
      orbit.flyTo(window.x, Math.max(2, window.y), window.z, ACROSS, yaw, pitch, 0);
      this.scene.ping(cell, level, color);
      return;
    }
    // Most of a crown stands above its roof.
    const y = Math.max(2, levelTop(level) + (f?.kind === 'crown' ? 8 : -1.5));
    const distance = Math.max(30, Math.min(64, (f?.radius ?? 6) * 3.4 + y * 0.4));
    const far = glimpse(this.town, cell, level, orbit.yaw, distance * 2);
    // A home deep between others is seen from its lane rather than from the sky.
    const near = f || far.pitch <= LEVEL_ENOUGH ? null : glimpse(this.town, cell, level, orbit.yaw, LANE);
    const close = !!near?.clear && near.pitch <= LEVEL_ENOUGH;
    const { yaw, pitch } = close ? near : far;
    orbit.flyTo(f?.x ?? grid.centers[cell * 2]!, y, f?.z ?? grid.centers[cell * 2 + 1]!, close ? LANE : distance, yaw, pitch, close ? 0 : 1);
    this.scene.ping(cell, level, color);
  }

  setSettings(s: Partial<Settings>): void {
    const settings = { ...this.view.settings, ...s };
    this.set({ settings });
    this.applySettings(settings);
    if (!this.demo) this.store.keepSettings(settings);
  }

  private applySettings(s: Settings): void {
    const { scene } = this;
    scene.setVolumes(s);
    scene.shakeScale = s.shake;
    scene.stillCamera = s.reducedMotion;
    scene.walk.sensitivity = 2 ** ((s.sensitivity - 0.5) * 3);
    if (!this.demo) scene.setQuality(s.quality);
    if (!s.wishes) this.set({ wishes: [] });
  }

  async credits(): Promise<CreditChapter[]> {
    return (await this.scene.licenceTexts()).flatMap(readCredits);
  }

  exportCode(): string {
    return encodeTown(this.town.rooms);
  }

  report(): string {
    const { view, canvas, misses } = this;
    const { target, yaw, pitch, distance } = this.scene.orbit;
    const sight = [target.x, target.y, target.z, yaw, pitch, distance].map((v) => v.toFixed(2)).join(' ');
    return [this.exportCode(), `${view.rooms} rooms, ${view.hour.toFixed(2)} h, ${view.weather}, ${view.settings.quality}, ${canvas.clientWidth} x ${canvas.clientHeight}`, `camera ${sight}`, `clicks that built nothing: ${misses.length || 'none'}`, ...misses].join('\n');
  }

  /** The previous city is one undo away, and in a slot. */
  importCode(code: string): boolean {
    const rooms = decodeTown(code, this.town.grid.cellCount);
    if (!rooms) return false;
    if (!this.demo && this.view.mode !== 'title') this.putAside(this.snapshot());
    this.overwrite(rooms, () => {
      if (this.view.mode === 'title') return;
      if (this.view.mode !== 'build') this.build();
      this.showTown();
    });
    return true;
  }

  async save(name: string): Promise<void> {
    const city = this.snapshot();
    const rooms = this.town.roomCount();
    const thumb = await this.scene.capture(384, 240).then(toDataUrl, () => null);
    const ok = this.store.keep(name.trim() || this.store.unique(`City of ${rooms} room${rooms === 1 ? '' : 's'}`), rooms, thumb, city);
    this.set({ saves: this.store.slots() });
    this.emit({ type: 'notice', text: ok ? 'City saved' : NO_ROOM });
  }

  load(id: string): void {
    const city = this.store.city(id);
    if (!city) {
      this.scene.sound.cue('deny');
      this.emit({ type: 'notice', text: 'That save is damaged and cannot be opened' });
      return;
    }
    this.curtain(() => {
      const old = this.demo || this.view.mode === 'title' ? this.store.autosave() : this.snapshot();
      if (old && !this.putAside(old)) {
        this.emit({ type: 'notice', text: `${NO_ROOM}, so the old city stays` });
        return;
      }
      this.demo = false;
      if (this.view.mode !== 'build') {
        this.leaveMode();
        this.scene.go('orbit');
        this.set({ mode: 'build' });
      }
      this.restore(city);
      this.changed(true);
    });
  }

  deleteSave(id: string): void {
    this.store.forget(id);
    this.set({ saves: this.store.slots() });
  }

  private snapshot(): CitySave {
    const { hour, weather, style, hue } = this.view;
    return citySave({ code: this.exportCode(), hour, weather, style, hue, people: this.book.save() });
  }

  /** Something is worth an autosave. What happens before a curtain falls on a city that goes away is not. */
  private changed(edited: boolean): void {
    if (this.demo || this.view.mode === 'title' || this.blackout?.then) return;
    this.unsaved = true;
    this.edited ||= edited;
    this.saveIn = Math.min(this.saveIn, AUTOSAVE_AFTER);
  }

  /** Hour, weather and people have moved on without an edit. */
  private leaving(): void {
    if (this.view.rooms) this.changed(false);
    this.autosave();
  }

  /** Another tab's newer city is only replaced after an edit in this one, and goes into a slot then. */
  private autosave(): void {
    this.saveIn = Infinity;
    if (!this.unsaved) return;
    const { rival } = this.store;
    if (rival !== undefined && !this.edited) return;
    const kept = (!rival || this.putAside(rival, true)) && this.store.keepAutosave(this.snapshot());
    if (kept) {
      this.unsaved = this.edited = false;
      this.set({ canContinue: true });
    } else if (!this.full) this.emit({ type: 'notice', text: `${NO_ROOM}. Copy the city’s code from the menu to keep it` });
    this.full = !kept;
  }

  /** False when a city that is about to be replaced found no slot. */
  private putAside(city: CitySave, rival = false): boolean {
    const slot = this.store.putAside(city, rival);
    if (slot && !(rival && this.view.saves.some((s) => s.name === slot))) this.emit({ type: 'notice', text: `${rival ? 'The city of your other tab' : 'Your old city'} is in the menu as “${slot}”` });
    this.set({ saves: this.store.slots() });
    return slot !== null;
  }

  act(): void {
    this.stroll.act();
  }

  toggleUi(): void {
    this.set({ uiHidden: !this.view.uiHidden });
  }

  uiSound(kind: 'hover' | 'select' | 'open' | 'close' | 'deny'): void {
    this.scene.sound.cue(kind);
  }
}

const toDataUrl = (blob: Blob | null): Promise<string | null> =>
  blob
    ? new Promise((done) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result));
        r.onerror = () => done(null);
        r.readAsDataURL(blob);
      })
    : Promise.resolve(null);
