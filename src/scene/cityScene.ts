import { type EventDispatcher, MathUtils, Vector3 } from 'three/webgpu';
import { type Engine, type EngineStats, G, GRADES, type LensRamp, licenceTexts, type Quality, type Weather } from '../engine';
import {
  computeFields,
  DECK_Y,
  type Edit,
  type FieldKind,
  type Fields,
  findFormations,
  type Formation,
  hamlet,
  homely,
  LEVELS,
  levelBase,
  levelTop,
  type Ray,
  type Town,
} from '../model';
import { Architecture, MANY } from './architecture/architecture';
import { Drafter } from './architecture/drafter';
import { landingStage } from './architecture/parts/common';
import { billing } from './formations/billboard';
import { FormationView } from './formations/formationView';
import { Ghost, type GhostState, Pings } from './ghost';
import { Life } from './life/life';
import { Director } from './rig/director';
import { FreeRig } from './rig/freeRig';
import { OrbitRig } from './rig/orbitRig';
import { approach, clamp01, lerp } from './rig/smooth';
import { type WalkInput, WalkRig } from './rig/walkRig';
import { Rim } from './rim';
import { Site } from './site';
import { Shoreline } from './shoreline';
import { Soundscape } from './soundscape';
import { Voxelizer } from './voxelize';

type CameraMode = 'orbit' | 'walk' | 'free';

/** Seconds from floor to floor when houses strike their lights and from metre to metre, and how far from the first the last one stands. */
const BEAT = 0.16;
const SPREAD = 0.05;
const STRUCK = 11;

/** Lens settings of the photo camera. */
interface LensSettings {
  /** f-number. */
  aperture: number;
  /** Metres. */
  focus: number;
  /** EV. */
  exposure: number;
  /** Vertical degrees. */
  fov: number;
  /** Degrees. */
  roll: number;
  grade: string;
}

/** Low, middle and high value of each field as the lens paints it. */
const RAMPS: Record<FieldKind, LensRamp> = {
  glow: [0x10131f, 0x8a2f7c, 0xffc0f2],
  hush: [0x24100c, 0x3f5f8c, 0xc4ecff],
  green: [0x17120f, 0x2f7c3c, 0xd8ff90],
  signal: [0x101217, 0x2a6c9e, 0xb4f8ff],
  view: [0x130f1c, 0x8c5c2a, 0xffeaa4],
};
/** How well a room meets one condition: dark, warm, pale gold. */
const WEIGHT: LensRamp = [0x12121a, 0x7a4526, 0xffe9b0];

/** Milliseconds per frame for drawing rooms while a whole city is on its way, and for those next to an edit. */
const LOADING = 24;
const PRESSING = 2;
/** Frames after a change until everybody hears of it, and at most while set-pieces are still being drawn. */
const SETTLE = 3;
const PATIENCE = 12;
/** Milliseconds a frame for finding places above the streets. */
const SEARCH = 0.3;

/** Somewhere to sit or a way in. Yaw 0 looks along -z. */
interface Place {
  x: number;
  y: number;
  z: number;
  /** Facing outwards from the bench or door. */
  yaw: number;
  cell: number;
}

/** The town made visible and audible. The game layer talks only to this. */
export class CityScene {
  readonly orbit: OrbitRig;
  readonly walk: WalkRig;
  readonly free = new FreeRig();
  readonly life: Life;
  readonly sound: Soundscape;
  readonly walkInput: WalkInput = { forward: 0, strafe: 0, run: false, jump: false };
  /** Photo camera input, each -1..1. */
  readonly freeInput = { right: 0, up: 0, forward: 0, fast: false };
  readonly grades = GRADES;
  formations: readonly Formation[] = [];
  /** 0..1 multipliers from the player's settings. */
  shakeScale = 0.5;
  /** Let a whole city rise in a wave when it is loaded. */
  flourish = false;
  /** No bobbing, tilting or sweeping camera moves. */
  stillCamera = false;
  /** The town that stood here before can be made out below. */
  drowned = true;
  /** Nobody plays: the picture may take the whole frame. */
  showing = false;
  /** Black screen, 0..1, on top of what the walk camera asks for. */
  fade = 0;
  private cameraMode: CameraMode = 'orbit';
  private cutsSeen = 0;
  private photo: LensSettings | null = null;
  private hour: number;
  private hourShown: number;
  private slow = 0;
  private bare = -1;
  private lensField: FieldKind | null = null;
  private readonly director: Director;
  private readonly architecture: Architecture;
  private readonly formationView: FormationView;
  private readonly voxelizer: Voxelizer;
  private readonly ghost: Ghost;
  private readonly pings: Pings;
  private readonly rim: Rim;
  private readonly site: Site;
  private readonly shoreline: Shoreline;
  private reservedKey = '';
  /** The first picture has been shown. */
  private warm = false;
  /** Edits of a city that is still being drawn. */
  private readonly arriving: Edit[] = [];
  /** Worked out when somebody asks. */
  private known: Fields | null = null;
  /** Cells redrawn since light and sound last heard. */
  private news: Set<number> | null = null;
  /** Frames until life hears of an edit: light and sound one later, life after them, to keep the edit's own frame short. */
  private unsettled = 0;
  /** Whose windows are lit. */
  private lit: Life['atHome'] = [];
  /** The loading screen is up. */
  private closed = true;
  /** Something was built since the last frame. */
  private edited = false;
  private places: Record<'seat' | 'door', Place[]> = { seat: [], door: [] };

  /** Can be called before there is an engine, to gain time. */
  static prepare(): void {
    Drafter.open();
  }

  constructor(
    private readonly engine: Engine,
    readonly town: Town,
  ) {
    this.architecture = new Architecture(engine, town, Drafter.open());
    this.formationView = new FormationView(engine, town, this.architecture.ground);
    this.voxelizer = new Voxelizer(engine, town);
    this.ghost = new Ghost(engine, town);
    this.pings = new Pings(engine, town);
    this.rim = new Rim(engine, town.grid);
    this.site = new Site(engine, town);
    this.shoreline = new Shoreline(engine, town);
    this.orbit = new OrbitRig(town);
    this.walk = new WalkRig(town, this.architecture.ground);
    this.director = new Director(engine.camera);
    this.life = new Life(engine, town, this.architecture.ground);
    this.sound = new Soundscape(engine, town);
    this.hour = this.hourShown = engine.env.hour;
    this.cutsSeen = this.orbit.cuts;
    town.onChange((e) => engine.spare.run(() => this.onEdits(e), Infinity));
    // The renderer holds on to buffers of anything it has drawn until it hears otherwise.
    engine.scene.addEventListener('childremoved', ({ child }) => child.traverse((o) => (o as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' })));
  }

  private onEdits(edits: readonly Edit[]): void {
    this.edited = true;
    this.architecture.invalidate(edits);
    this.formations = findFormations(this.town);
    this.known = null;
    const reserved = this.formationView.reserve(this.formations);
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
    const bills = billing(this.town, this.formations);
    this.architecture.heed([...bills.values()].flat());
    this.engine.env.homely = homely(this.town.roomCount());
    this.engine.env.hamlet = hamlet(this.town.roomCount());
    const later = edits.length <= MANY || this.flourish || !this.warm;
    const changed = this.architecture.flush(later ? PRESSING : undefined);
    this.formationView.rebuild(this.formations, bills);
    if (changed) this.redrawn(changed);
    if (this.lensField) this.setLens(this.lensField);
    this.ghost.refresh();
    if (edits.length > MANY && this.flourish) this.arrive(edits);
    else this.stagger(edits, this.flourish);
    if (edits.length <= MANY) this.sound.onEdits(edits);
  }

  get fields(): Fields {
    return (this.known ??= computeFields(this.town, this.formations));
  }

  private redrawn(changed: ReadonlySet<number>): void {
    this.news ??= new Set();
    for (const c of changed) this.news.add(c);
    this.unsettled ||= this.formationView.drafting ? PATIENCE : SETTLE;
  }

  /** Tell everyone who works from the architecture what has changed. */
  private report(): void {
    const { news } = this;
    if (!news) return;
    this.news = null;
    this.shoreline.update(news);
    const vents = [...this.architecture.anchors('steam', 'mist', 'smoke', 'flame', 'sparks'), ...this.formationView.vents()];
    this.engine.weather.setVents(vents);
    this.voxelizer.update(news, [...this.architecture.emitters(), ...this.formationView.emitters()]);
    this.sound.rebuild(this.formations, vents);
  }

  /** People find their way around the changed streets. */
  private resettle(): void {
    this.findPlaces();
    this.life.rebuild(this.formations, {
      fields: this.fields,
      street: this.architecture.anchors('door', 'lamp', 'seat', 'counter', 'stall', 'queue', 'lean', 'shelter', 'smokers', 'game', 'stop', 'drop', 'guard', 'berth', 'rocks', 'landing'),
      outlooks: this.architecture.outlooks,
      backs: this.architecture.backs,
      places: this.formationView.anchors(),
      solids: [...this.architecture.anchors('block', 'solid').filter((a) => a.y < DECK_Y + 1), ...this.formationView.solids()],
      flat: (cell, level) => this.architecture.flat(cell, level),
    });
  }

  /** A whole city stays below ground until all of it is drawn. */
  private arrive(edits: readonly Edit[]): void {
    this.arriving.push(...edits);
    for (const { cell, level, to } of edits) if (to) this.engine.raise(cell * LEVELS + level, levelBase(level), levelTop(level) - levelBase(level), 1e6);
  }

  /** Rooms placed together rise one after the other, outwards from the first and from the ground up. */
  private stagger(edits: readonly Edit[], whole = false): void {
    if (!edits.length || (edits.length >= 400 && !whole)) return;
    const { centers } = this.town.grid;
    const [x0, z0] = whole ? [0, 0] : [centers[edits[0]!.cell * 2]!, centers[edits[0]!.cell * 2 + 1]!];
    const spread = whole ? 0.014 : 0.009;
    const delay = (e: Edit) => Math.min(1.8, Math.hypot(centers[e.cell * 2]! - x0, centers[e.cell * 2 + 1]! - z0) * spread + (edits.length > 1 ? e.level * 0.035 : 0));
    for (const e of edits) if (e.to) this.engine.raise(e.cell * LEVELS + e.level, levelBase(e.level), levelTop(e.level) - levelBase(e.level), delay(e));
    // No dust is left of what is only rehearsed.
    if (edits.length <= MANY && !this.closed) this.site.work(edits, delay);
  }

  /** The lights of a house and its neighbours go out and strike again, floor by floor and from the middle outwards. */
  strike(cell: number): void {
    const { town } = this;
    const { centers, cellCount } = town.grid;
    for (let c = 0; c < cellCount; c++) {
      const far = Math.hypot(centers[c * 2]! - centers[cell * 2]!, centers[c * 2 + 1]! - centers[cell * 2 + 1]!);
      if (far < STRUCK) for (let level = 1; level <= town.top(c); level++) if (town.has(c, level)) this.engine.raise(c * LEVELS + level, levelBase(level), 0, (level - 1) * BEAT + far * SPREAD);
    }
    this.sound.strike(town.top(cell) + 2, BEAT);
  }

  /** All of the town can be seen, in its own light. What is edited behind the loading screen is taken back again. */
  get settled(): boolean {
    return !this.architecture.behind && !this.arriving.length && (this.closed || !this.unsettled) && this.engine.lights.rush < 1;
  }

  /** Rooms next to an edit are still being drawn. */
  get pressing(): boolean {
    return this.architecture.pressing;
  }

  /** The loading screen opens. */
  open(): void {
    this.closed = false;
    this.engine.open();
  }

  /** Some of the town is not drawn, because the graphics chip cannot hold more. */
  get full(): boolean {
    return this.engine.geometry.full;
  }

  /** Hand the camera to another rig, in one continuous move of `seconds`. */
  go(mode: CameraMode, seconds = 0): void {
    if (mode === 'free' && this.cameraMode !== 'free') this.free.start(this.director.pose);
    this.cameraMode = mode;
    this.cutsSeen = this.rig.cuts;
    if (seconds && !this.stillCamera) this.director.transition(seconds);
    else this.cut();
  }

  /** The next picture has nothing to do with the last. */
  private cut(): void {
    this.director.cut();
    this.engine.cut();
  }

  /** The camera is on its way between two rigs. */
  get travelling(): boolean {
    return this.director.moving;
  }

  private get rig(): OrbitRig | WalkRig | FreeRig {
    return this.cameraMode === 'orbit' ? this.orbit : this.cameraMode === 'walk' ? this.walk : this.free;
  }

  /** Eye ray through a point in normalised device coordinates (-1..1, y up). */
  ray(ndcX: number, ndcY: number): Ray {
    const cam = this.engine.camera;
    const { x, y, z } = cam.position;
    const d = new Vector3(ndcX, ndcY, 0.5).unproject(cam).sub(cam.position).normalize();
    return { ox: x, oy: y, oz: z, dx: d.x, dy: d.y, dz: d.z };
  }

  /** Find out what stands at a point of the picture, shares from its top left. `seen` tells some frames later. */
  look(u: number, v: number): void {
    this.engine.pipeline.sounding.ask(u, v);
  }

  /** What one sees where the last `look` went. Null where that is the sky or on the move. */
  get seen(): { x: number; y: number; z: number } | null {
    return this.engine.pipeline.sounding.last;
  }

  /** World point to normalised device coordinates, or null when behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new Vector3(x, y, z).project(this.engine.camera);
    return v.z > 1 || v.z < 0 ? null : { x: v.x, y: v.y };
  }

  /** Cells of a first platform around this one, open towards the camera. */
  stage(cell: number): number[] {
    return landingStage(this.town, cell, this.engine.camera.position);
  }

  /** Colour every room by a value 0..1, or null to go back to the lens. */
  weigh(values: Float32Array | null): void {
    if (values) this.engine.fieldLens.show(values, WEIGHT);
    else this.setLens(this.lensField);
  }

  setGhost(g: GhostState | null): void {
    this.ghost.set(g);
  }

  /** Outline the cells of a formation the ghost would complete. */
  suggest(f: Formation | null): void {
    this.ghost.suggest(f);
  }

  /** Trace the outline of a formation that has just come into being. */
  trace(f: Formation): void {
    this.ghost.trace(f);
  }

  denyGhost(): void {
    this.ghost.deny();
  }

  /** Closest bench or door within reach of someone standing at (x, y, z). */
  nearest(kind: 'seat' | 'door', x: number, y: number, z: number, reach: number): Place | null {
    let best: Place | null = null;
    let least = reach;
    for (const p of this.places[kind]) {
      const d = Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2);
      if (d < least && Math.abs(p.y - y) < 1.2 && (kind !== 'seat' || this.life.seatFree(p.x, p.z))) [least, best] = [d, p];
    }
    return best;
  }

  /** Whether any building has a visible door; plain walls serve otherwise. */
  get hasDoors(): boolean {
    return this.places.door.length > 0;
  }

  /** Where market traders stand and which way they face. */
  stalls(): { x: number; z: number; yaw: number }[] {
    return this.formationView.anchors().filter((a) => a.kind === 'stall');
  }

  private findPlaces(): void {
    const { grid } = this.town;
    const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);
    this.places = {
      door: this.architecture.anchors('door').map((a) => ({ x: a.x, y: a.y, z: a.z, yaw: facing(a.dx, a.dz), cell: Math.floor(a.part / LEVELS) })),
      seat: [
        ...this.architecture.anchors('seat').map((a) => ({ x: a.x, y: a.y, z: a.z, yaw: facing(a.dx, a.dz), cell: Math.floor(a.part / LEVELS) })),
        ...this.formationView.anchors().flatMap((a) => (a.kind === 'seat' ? [{ x: a.x, y: a.y, z: a.z, yaw: a.yaw, cell: grid.cellAt(a.x, a.z) }] : [])),
      ],
    };
  }

  /** Colour the city by a field, or null for the normal view. */
  setLens(field: FieldKind | null): void {
    this.lensField = field;
    this.engine.fieldLens.show(field && this.fields[field].map((v) => v / 10), field ? RAMPS[field] : undefined);
  }

  /** Windows of a room, the best side first, and its door to the street. Null before it is drawn. */
  home(cell: number, level: number): ReturnType<Architecture['home']> {
    return this.architecture.home(cell, level);
  }

  /** Somebody builds here, or nobody anywhere: near its end the sea shows where that is. */
  nearRim(at: { x: number; z: number } | null): void {
    this.rim.near(at);
  }

  /** Attention ping on a room, e.g. where a wish is almost met. */
  ping(cell: number, level: number, color: number): void {
    if (cell >= 0 && this.cameraMode === 'orbit') this.pings.add(cell, level, color);
  }

  /** Clock time, 0..24. Eases there the short way round, or jumps. */
  setHour(hour: number, jump = false): void {
    this.hour = hour;
    if (!jump) return;
    this.hourShown = this.engine.env.hour = hour;
    this.engine.env.settle();
  }

  setWeather(weather: Weather): void {
    this.engine.env.weather = weather;
  }

  startAudio(): void {
    void this.engine.audio.start();
  }

  setVolumes(v: { master: number; music: number; effects: number; ambience: number }): void {
    this.engine.audio.setVolumes(v);
  }

  get quality(): Quality {
    return this.engine.quality;
  }

  /** Where every picture, model and motion that is not our own comes from. */
  readonly licenceTexts = licenceTexts;

  setQuality(q: Quality): void {
    this.engine.setQuality(q);
  }

  get stats(): EngineStats {
    return this.engine.stats;
  }

  /** Photo camera lens, or null to leave the lens to the rigs. */
  setPhotoLens(lens: LensSettings | null): void {
    this.photo = lens && { ...lens };
    if (!lens) return;
    if (Math.abs(this.free.fov - lens.fov) > 1) this.engine.cut();
    this.free.fov = lens.fov;
    this.free.roll = lens.roll;
    this.free.focus = lens.focus;
  }

  resize(width: number, height: number, dpr: number): void {
    this.engine.resize(width, height, dpr);
    this.orbit.resize(height);
    this.walk.resize(width, height);
  }

  /** Camera rumble, 0..1. */
  shake(amount: number): void {
    if (!this.stillCamera) this.director.shake(amount * this.shakeScale * 1.4);
  }

  /** A soft push from placing something. */
  nudge(amount: number): void {
    if (!this.stillCamera) this.director.nudge(amount * this.shakeScale);
  }

  /** Freeze the world, not the camera, for a beat. */
  hitStop(seconds: number): void {
    this.slow = Math.max(this.slow, seconds);
  }

  /** PNG of the current view without UI, through a lens of `fov` vertical degrees. */
  async capture(width: number, height: number, fov?: number): Promise<Blob | null> {
    const { camera } = this.engine;
    const usual = camera.fov;
    if (fov) camera.fov = fov;
    // The engine works on a copy of the camera made at once.
    const blob = this.engine.capture(width, height).catch(() => null);
    camera.fov = usual;
    return blob;
  }

  /** Get everything the first picture needs. Progress runs 0..1. */
  async warmup(onProgress: (progress: number) => void): Promise<void> {
    this.moveCamera(0);
    await this.engine.warmup(this.build(), onProgress);
    this.warm = true;
  }

  /** Draw the town in slices, so that everything else can load meanwhile. */
  private async build(): Promise<void> {
    const others = () => new Promise((next) => setTimeout(next));
    while (this.architecture.behind) {
      const changed = this.architecture.flush(LOADING);
      if (changed) this.redrawn(changed);
      await others();
    }
    this.engine.look();
    await others();
    this.architecture.search();
    this.report();
    await others();
    this.resettle();
    this.unsettled = 0;
  }

  update(dt: number): void {
    // Everybody holds still for the photograph, but the band plays on.
    if (this.engine.busy) {
      this.engine.audio.update(dt);
      return;
    }
    this.advanceClock(dt);
    this.moveCamera(dt);
    const bare = this.bare < 0 || this.fade === 1 ? Number(this.drowned) : approach(this.bare, Number(this.drowned), dt / 10);
    if (bare !== this.bare) this.engine.water.seabed.bare((this.bare = bare));
    this.slow = Math.max(0, this.slow - dt);
    const world = dt * (this.slow > 0 ? lerp(1, 0.04, clamp01(this.slow * 9)) : 1);
    if (this.formationView.update(world)) {
      this.redrawn(new Set());
      this.unsettled = Math.min(this.unsettled, SETTLE);
    }
    const { spare } = this.engine;
    this.engine.hidden = this.closed || this.fade === 1;
    // The frame that draws a new house has enough to do.
    if (this.edited) this.edited = false;
    else if (this.pressing) this.catchUp(PRESSING);
    else if (this.unsettled && --this.unsettled === 0) {
      spare.run(() => this.resettle(), Infinity);
      if (this.news) this.unsettled = 2;
    } else if (this.unsettled === 1) spare.run(() => this.report(), Infinity);
    else if (this.architecture.behind) this.catchUp(this.arriving.length || this.engine.hidden ? LOADING : 0);
    else if (this.architecture.searching) spare.run((ms) => this.architecture.search(Math.min(ms, SEARCH)) && this.life.overlook(this.architecture.outlooks));
    const { walk } = this;
    const visitor = this.cameraMode === 'walk' ? { x: walk.position.x, y: walk.position.y, z: walk.position.z, yaw: walk.yaw, sitting: walk.sitting } : null;
    const { life } = this;
    life.update(world, visitor);
    if (life.atHome !== this.lit) this.lightHomes(life.atHome);
    this.formationView.tread(life.treads);
    this.ghost.update(dt);
    this.pings.update(dt);
    this.rim.update(dt);
    this.site.update(world);
    this.sound.update(dt, life.flyers(), life.folk, life.stalls);
    this.engine.frame(world);
  }

  /** Draw what still shows how things were before the last edits, for at least `least` milliseconds. */
  private catchUp(least: number): void {
    this.engine.spare.run((ms) => {
      const changed = this.architecture.flush(ms);
      if (!changed) return;
      this.redrawn(changed);
      this.stagger(this.arriving.splice(0), true);
    }, least);
  }

  /** A light stays on where people live. It stutters where they are restless. */
  private lightHomes(homes: Life['atHome']): void {
    this.lit = homes;
    const parts = (happy: boolean) => homes.filter((a) => a.happy === happy).map((a) => a.cell * LEVELS + a.level);
    this.engine.fieldLens.setHomes(parts(true), parts(false));
  }

  private advanceClock(dt: number): void {
    const { env } = this.engine;
    if (Math.abs(env.hour - this.hourShown) > 1e-6) this.hourShown = env.hour;
    const gap = ((this.hour - this.hourShown + 36) % 24) - 12;
    this.hourShown = Math.abs(gap) < 0.002 ? this.hour : (this.hourShown + gap * (1 - Math.exp(-dt * 3.5)) + 24) % 24;
    env.hour = this.hourShown;
  }

  private moveCamera(dt: number): void {
    const { walk, free, freeInput: f, director } = this;
    if (this.cameraMode === 'orbit') this.orbit.update(dt);
    else if (this.cameraMode === 'free') free.update(dt, f.right, f.up, f.forward, f.fast);
    else {
      walk.motion = this.stillCamera ? 0 : 1;
      walk.update(dt, this.walkInput);
      for (const e of walk.events) {
        this.sound.cue(e.type);
        if (e.type === 'splash') this.engine.water.splash(e.x, e.z, 1.4);
      }
    }
    if (this.rig.cuts !== this.cutsSeen) {
      this.cutsSeen = this.rig.cuts;
      this.cut();
    }
    director.update(dt, this.rig.pose);

    const { pose } = director;
    const { lens } = this.engine;
    this.engine.showing = this.showing;
    const black = Math.max(this.fade, this.cameraMode === 'walk' ? walk.fade : 0);
    // On foot the focus puller holds the street.
    lens.focus = this.cameraMode === 'walk' ? 0 : pose.focus;
    lens.aperture = pose.blur > 0.02 ? 5 / pose.blur : 0;
    lens.exposure = 0;
    const onFoot = G.street.value * (this.photo ? 0 : 1);
    lens.motionBlur = this.stillCamera ? 0 : MathUtils.lerp(0.2, 0.4, G.night.value) * onFoot;
    // Seen from outside, what flies and floats blurs as at 24 frames a second and half a turn.
    lens.exposed = this.stillCamera ? 0 : (1 - onFoot) / 48;
    const up = new Vector3(0, 0, -1).applyQuaternion(pose.rotation).y;
    const low = Math.max(onFoot, clamp01(1 - (pose.position.y - 3) / 12));
    lens.droplets = G.rain.value * (this.photo ? 0.3 : low * clamp01(up * 1.6 - 0.5) * 0.7);
    if (this.photo) {
      lens.aperture = this.photo.aperture;
      lens.exposure = this.photo.exposure;
    }
    lens.grade = this.photo?.grade ?? this.grades[0]!;
    lens.exposure -= black * black * 14;
    const street = this.cameraMode === 'walk' ? 1 : 0;
    const ahead = new Vector3(0, 0, -pose.focus).applyQuaternion(pose.rotation).add(pose.position);
    this.engine.aim(ahead, G.street.value + (street - G.street.value) * (1 - Math.exp(-dt * 3)));
  }
}
