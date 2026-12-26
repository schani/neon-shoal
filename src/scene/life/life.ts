import { type Anchor, CAST, ContactShadows, type Emitter, type Engine, type Light, View, WALKERS } from '../../engine';
import type { Formation, Town } from '../../model';
import type { Ground } from '../architecture/streetPlan';
import type { Folk } from '../voices';
import { Airship } from './airship';
import { Airspace } from './airspace';
import { Animals } from './animals';
import { Boats } from './boats';
import { Carts } from './carts';
import { Drones } from './drones';
import { Flybys } from './flybys';
import type { Point } from './motion';
import { Parked } from './parked';
import { lookerOf, People } from './people';
import { Chart } from './routes';
import { Traffic } from './traffic';
import { type Spot, type Surroundings, World } from './world';

/** A named resident who has moved in and can be met on foot. */
export interface Actor {
  id: string;
  name: string;
  cell: number;
  level: number;
  /** Coat colour. */
  color: number;
  /** Name of the avatar that plays them. */
  body: string;
  happy: boolean;
}

/** Seconds in which the light finds somebody else. */
const FADE = 0.5;

/** Everything that moves: crowds, animals, boats, drones, sky traffic. */
export class Life {
  private readonly world: World;
  private readonly contact: ContactShadows;
  private readonly people: People;
  private readonly chart: Chart;
  private readonly traffic: Traffic;
  private readonly parked: Parked;
  private readonly carts: Carts;
  private readonly flybys: Flybys;
  private readonly boats: Boats;
  private readonly drones: Drones;
  private readonly airship: Airship;
  private readonly animals: Animals;
  private readonly view = new View();
  private readonly lights: Emitter[] = [];
  /** Lamps that move and light surfaces directly. */
  private readonly beams: Light[] = [];
  /** Who the picture is about, and how much. */
  private readonly shown = { x: 0, y: 0, z: 0, much: 0 };
  private tier = 0;
  /** Seconds until routes are redrawn; edits come in bursts. */
  private settle = 0;
  private routed = -1;
  /** An edit being taken in, a step per frame. */
  private news: Generator<void> | null = null;

  /** Lights that move, at most this many; the nearest win. */
  static readonly LIGHTS = 56;

  constructor(
    readonly engine: Engine,
    readonly town: Town,
    ground: Ground,
  ) {
    this.world = new World(town, ground);
    this.contact = new ContactShadows(engine.scene, CAST + WALKERS + 512);
    this.people = new People(engine, this.world, (to) => this.boats.bring(this.world.landings, to));
    this.chart = new Chart(town);
    const sky = new Airspace(town, engine.geometry);
    this.traffic = new Traffic(engine, this.chart, sky);
    this.parked = new Parked(engine);
    this.carts = new Carts(engine, town, this.world.ground);
    this.flybys = new Flybys(engine, town, sky);
    this.boats = new Boats(engine, town, this.chart);
    this.drones = new Drones(engine, this.world, sky);
    this.airship = new Airship(engine, this.chart, sky);
    this.animals = new Animals(engine, this.world, this.chart);
  }

  /** Big cities are busy even before their residents have settled; an empty sea is quiet whatever has been achieved. */
  private get bustle(): number {
    const { rooms } = this.world;
    if (rooms < 8) return 0;
    return Math.max(this.tier, rooms > 800 ? 3 : rooms > 250 ? 2 : rooms > 30 ? 1 : 0);
  }

  /** The town changed. Small edits are taken in over the next frames, so that building stays smooth. */
  rebuild(formations: readonly Formation[], around?: Surroundings): void {
    const swapped = Math.abs(this.town.roomCount() - this.world.rooms) > 40;
    this.news = this.settleIn(formations, around, swapped);
    if (!swapped) return;
    for (const _ of this.news);
    this.news = null;
  }

  /** Other places above the streets have been found. */
  overlook(outlooks: readonly Anchor[]): void {
    this.world.outlooks = outlooks;
    this.news = this.after(this.news);
  }

  private *after(news: Generator<void> | null): Generator<void> {
    if (news) yield* news;
    this.animals.settle();
    yield* this.people.climb();
  }

  private *settleIn(formations: readonly Formation[], around: Surroundings | undefined, swapped: boolean): Generator<void> {
    this.world.rebuild(formations, around);
    yield;
    yield* this.people.rebuild(this.bustle, swapped);
    yield;
    this.drones.replan();
    yield;
    this.animals.rebuild(this.bustle);
    this.settle = swapped ? 0 : 0.7;
    this.routed = -1;
  }

  /** City tier 0..4: more traffic, bigger spectacles. */
  setTier(tier: number): void {
    this.tier = Math.max(0, Math.min(4, Math.floor(tier)));
  }

  /** Settlers by boat for an empty sea seen from `yaw`, or nobody. */
  expect(yaw: number | null): void {
    this.boats.expect(yaw);
  }

  /** The settlers' boat lies here. */
  berthed(x: number, z: number): boolean {
    return this.boats.taken(x, z, 3);
  }

  setActors(actors: readonly Actor[]): void {
    this.people.setActors(actors);
  }

  /** Residents who have been home since they moved in. A new list whenever that changes. */
  get atHome(): readonly Actor[] {
    return this.people.atHome;
  }

  /** Resident within reach of a walking player. */
  nearestActor(x: number, y: number, z: number, reach: number): Actor | null {
    return this.people.nearestActor(x, y, z, reach);
  }

  /** Nobody sits here or is on the way to. */
  seatFree(x: number, z: number): boolean {
    return !this.seatAt(x, z)?.taken;
  }

  /** Keep a seat for the player, or hand it back. */
  holdSeat(x: number, z: number, hold: boolean): void {
    const seat = this.seatAt(x, z);
    if (seat) seat.taken = hold;
  }

  private seatAt(x: number, z: number): Spot | undefined {
    return this.world.spots.find((s) => s.kind === 'seat' && Math.hypot(s.x - x, s.z - z) < 0.3);
  }

  /** Everybody on foot. */
  get folk(): Folk {
    return this.people.folk;
  }

  /** Feet on the ground near the camera: x, y, z by turns. */
  get treads(): readonly number[] {
    return this.people.treads.points;
  }

  /** Where food is sold. */
  get stalls(): readonly Spot[] {
    return this.world.stalls;
  }

  /** What flies past and can be heard. */
  flyers(): Traffic['flyers'] {
    return [...this.traffic.flyers, ...this.flybys.flyers];
  }

  /** `player` is the walking player's feet, or null when seen from above. */
  update(dt: number, player: { x: number; y: number; z: number } | null = null): void {
    // Paused: everything stays where it was drawn.
    if (dt < 1e-4) return;
    const { bustle, lights, beams, view, contact, engine } = this;
    engine.spare.run((ms) => {
      const end = performance.now() + ms;
      while (this.news && performance.now() < end) if (this.news.next().done) this.news = null;
    });
    this.settle -= dt;
    if (this.settle <= 0 && this.routed !== bustle) {
      this.routed = bustle;
      this.chart.update();
      this.traffic.replan(bustle, this.world.places);
      this.parked.replan(this.world.places);
      this.boats.replan(bustle, this.world);
      this.animals.replan(bustle);
    }
    lights.length = beams.length = 0;
    view.update(engine.camera);
    contact.begin();
    this.traffic.update(dt, bustle, contact);
    this.parked.update(contact);
    this.boats.update(dt);
    const looker = lookerOf(engine.camera, player);
    this.carts.update(dt, bustle, looker, view, contact, this.people);
    this.flybys.update(dt, bustle, looker, view, this.people);
    this.people.update(dt, player, bustle, view, contact, [...this.boats.crew, ...this.carts.riders], this.animals.discs, this.carts.list);
    this.feature(dt);
    this.drones.update(dt, bustle);
    this.airship.update(dt, bustle);
    this.animals.update(dt, player, view, contact, this.people.about, this.carts.list);
    contact.end();
    this.shine();
  }

  /** The face the picture is about while somebody walks the streets, or null. */
  get scene(): Point | null {
    return this.people.scene;
  }

  /** Tell the engine who that is. One fades out before the next fades in. */
  private feature(dt: number): void {
    const { shown, engine } = this;
    const { scene } = this;
    const same = scene && Math.hypot(scene.x - shown.x, scene.z - shown.z) < 0.5;
    if (scene && (same || !shown.much)) Object.assign(shown, scene);
    shown.much = Math.max(0, Math.min(1, shown.much + (scene && (same || !shown.much) ? dt : -dt) / FADE));
    engine.feature(shown.x, shown.y, shown.z, shown.much);
  }

  /** Hand the engine the moving lights that matter most to the camera. */
  private shine(): void {
    const { lights, beams, engine } = this;
    const eye = engine.camera.position;
    engine.fleet.shine(eye, beams, lights);
    if (lights.length > Life.LIGHTS) {
      const d = (e: Emitter) => ((e.x - eye.x) ** 2 + (e.y - eye.y) ** 2 + (e.z - eye.z) ** 2) / (e.r + e.g + e.b + 0.1);
      lights.sort((a, b) => d(a) - d(b));
      lights.length = Life.LIGHTS;
    }
    engine.gi.setDynamicEmitters(lights);
    const far = (l: Light) => Math.sqrt((l.x - eye.x) ** 2 + (l.y - eye.y) ** 2 + (l.z - eye.z) ** 2) - l.range;
    engine.lights.dynamic = beams.sort((a, b) => far(a) - far(b));
  }
}
