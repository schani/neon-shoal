import { PerspectiveCamera } from 'three/webgpu';
import type { Engine, Anchor } from '../src/engine';
import { type Body, Ride } from '../src/engine/water/seakeeping';
import { spectrum, strongest } from '../src/engine/water/spectrum';
import { createGrid, demoTown, edgeNormal, hash, Town } from '../src/model';
import { type Boat, Boats } from '../src/scene/life/boats';
import { Chart } from '../src/scene/life/routes';
import { Fleet } from './fleet';

export const grid = createGrid();
/** The swell of the open sea. */
const WAVES = strongest(spectrum({ span: 173, turn: 0, longest: 62, shortest: 5.6, spread: 2.6 }, 23757), 48);

/** All that floats at a town, without a picture: nobody ashore, no buildings, but the real sea, as high outside as inside. */
export class Harbour {
  readonly town = new Town(grid);
  readonly boats: Boats;
  private readonly chart = new Chart(this.town);
  private clock = 0;
  /** Told of whatever stirs the water. */
  stirred: (x: number, z: number, dip: number, froth: number) => void = () => {};

  /** `swell`: slope of the waves, RMS. */
  constructor(demo: Parameters<typeof demoTown>[1], tier: number, private readonly swell = 0.018) {
    const camera = new PerspectiveCamera();
    const water = {
      stir: (x: number, z: number, _radius: number, dip: number, froth: number) => this.stirred(x, z, dip, froth), plough: () => {}, board: (body: Body) => new Ride(body, WAVES),
      carry: (ride: Ride, dt: number, x: number, z: number, yaw: number, speed: number) => ride.update(dt, x, z, Math.sin(yaw), Math.cos(yaw), speed, this.clock, this.swell),
    };
    this.boats = new Boats({ fleet: new Fleet(), water, camera } as unknown as Engine, this.town, this.chart);
    this.town.load(demoTown(grid, demo));
    this.chart.update();
    this.boats.replan(tier, { places: [], rocks: [], berths: this.edges(3, 0.1), landings: this.edges(5, 0.12) });
  }

  /** What is afloat. */
  get fleet(): readonly Boat[] {
    return (this.boats as unknown as { boats: Boat[] }).boats;
  }

  /** Places along the quays, a share of all. */
  private edges(seed: number, share: number): Anchor[] {
    const { town } = this;
    const { verts, quads, neighbors, cellCount } = grid;
    const out: Anchor[] = [];
    for (let c = 0; c < cellCount; c++)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n < 0 || town.top(c) !== 0 || town.top(n) >= 0 || hash(c, k, seed) > share) continue;
        const [a, b] = [quads[c * 4 + k]! * 2, quads[c * 4 + ((k + 1) & 3)]! * 2];
        const { x: dx, z: dz } = edgeNormal(grid, c, k);
        out.push({ kind: 'landing', part: 0, x: (verts[a]! + verts[b]!) / 2, y: 0, z: (verts[a + 1]! + verts[b + 1]!) / 2, dx, dz, size: 1, color: 0 });
      }
    return out;
  }

  run(seconds: number, each: (t: number) => void = () => {}, dt = 1 / 30): void {
    for (let t = 0; t < seconds; t += dt) {
      this.clock += dt;
      this.boats.update(dt);
      each(t);
    }
  }
}
