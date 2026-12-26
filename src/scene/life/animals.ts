import { type Beast, Beasts, type ContactShadows, type Engine, Moths, type View } from '../../engine';
import type { Cart } from './carts';
import { Dog } from './dog';
import { Flocks } from './flocks';
import { type Body, Footing } from './footing';
import type { Point } from './motion';
import type { Chart } from './routes';
import { Strays } from './strays';
import type { World } from './world';

/** Cats and dogs in the streets at most, besides the player's. */
const STRAYS = 44;
/** Metres around the camera within which they mind who comes. */
const MINDFUL = 70;

/** Cats, dogs, birds and moths. */
export class Animals {
  private readonly beasts: Beasts;
  private readonly moths: Moths;
  private readonly footing: Footing;
  private readonly strays: Strays;
  private readonly dog: Dog;
  private readonly flocks: Flocks;
  private readonly scares: Point[] = [];
  private readonly shown: (Beast | null)[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
    chart: Chart,
  ) {
    this.beasts = new Beasts(engine.renderer, engine.scene, engine.gi, engine.fog, STRAYS + 1);
    engine.await(this.beasts);
    this.moths = new Moths(engine.scene, engine.gi, engine.fog);
    this.footing = new Footing(world);
    this.strays = new Strays(this.beasts, world, this.footing, STRAYS);
    this.dog = new Dog(this.beasts, this.footing, STRAYS);
    this.flocks = new Flocks(engine, world, chart);
  }

  /** Cats and dogs in the streets, for others to go round. */
  get discs(): Body[] {
    return [...this.strays.all.flatMap((s) => (s ? [s.roam] : [])), ...(this.dog.out ? [this.dog.roam] : [])];
  }

  rebuild(tier: number): void {
    this.footing.rebuild();
    this.strays.rebuild(tier);
    this.dog.settle();
    this.moths.settle(this.world.lamps);
    this.flocks.rebuild();
  }

  /** The ground has been looked at anew. */
  settle(): void {
    this.strays.settle();
    this.dog.settle();
  }

  /** The flyways have been redrawn. */
  replan(tier: number): void {
    this.flocks.replan(tier);
  }

  /** `people` calls for everybody in the streets about a place, with half their width. */
  update(dt: number, player: Point | null, view: View, contact: ContactShadows, people: (x: number, z: number, r: number, each: (x: number, z: number, r: number) => void) => void, carts: readonly Cart[]): void {
    const { dog, strays, footing: { bodies }, shown } = this;
    const eye = this.engine.camera.position;
    bodies.length = 0;
    const add = (x: number, z: number, r: number): void => void bodies.push({ x, z, r });
    people(eye.x, eye.z, MINDFUL, add);
    for (const { x, z, dx, dz, half } of carts) for (const o of [-0.6, 0.2, 1]) add(x + dx * o, z + dz * o, half + 0.1);
    if (player) add(player.x, player.z, 0.28);
    bodies.push(...this.discs);
    strays.update(dt, player, eye);
    dog.update(dt, player, view);
    this.scares.length = 0;
    const at = dog.position();
    if (player) this.scares.push(player);
    if (at) this.scares.push(at);
    this.flocks.update(dt, this.scares, view, contact);
    shown.length = 0;
    shown.push(...strays.all, dog.out ? dog : null);
    this.beasts.update(shown, this.engine.camera, view, contact);
    this.moths.update();
  }
}
