import { Beasts, type ContactShadows, type Engine, Moths, type View } from '../../engine';
import { Cats, CATS_MAX } from './cats';
import { Dog } from './dog';
import { Flocks } from './flocks';
import type { Point } from './motion';
import type { Chart } from './routes';
import type { World } from './world';

/** Cats, the dog, birds and moths. */
export class Animals {
  private readonly beasts: Beasts;
  private readonly moths: Moths;
  private readonly cats: Cats;
  private readonly dog: Dog;
  private readonly flocks: Flocks;
  private readonly scares: Point[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
    chart: Chart,
  ) {
    this.beasts = new Beasts(engine.renderer, engine.scene, engine.gi, engine.fog, CATS_MAX);
    engine.await(this.beasts);
    this.moths = new Moths(engine.scene, engine.gi, engine.fog);
    this.cats = new Cats(this.beasts, world);
    this.dog = new Dog(this.beasts, world);
    this.flocks = new Flocks(engine, world, chart);
  }

  rebuild(tier: number): void {
    this.cats.rebuild(tier);
    this.moths.settle(this.world.lamps);
    for (const e of this.world.touched) this.flocks.startle(e.x, e.y, e.z, 26);
  }

  /** The flyways have been redrawn. */
  replan(tier: number): void {
    this.flocks.replan(tier);
  }

  update(dt: number, player: Point | null, view: View, contact: ContactShadows): void {
    this.cats.update(dt, player);
    this.dog.update(dt, player);
    this.scares.length = 0;
    const dog = this.dog.position();
    if (player) this.scares.push(player);
    if (dog) this.scares.push(dog);
    this.flocks.update(dt, this.scares, view, contact);
    this.beasts.update(this.cats.count, this.dog.out, this.engine.camera, view, contact);
    this.moths.update();
  }
}
