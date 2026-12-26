import type { Rig } from '../../engine';
import { DECK_Y } from '../../model';
import type { Surface } from './stride';
import type { World } from './world';

/** Something that moves about: its middle and how far it reaches. */
export interface Body {
  x: number;
  z: number;
  r: number;
}

/** Steps an animal takes, how high and how low over the deck it goes, and how uneven a place to rest may be. */
const [STEP, TOP, BOTTOM, EVEN] = [0.18, 0.24, -0.14, 0.03];
/** Metres a paw keeps from an edge, and how high one is. */
const [EDGE, SILL] = [0.07, 0.016];
/** Squares of the net a way is looked for in: metres of each, and how many along a side. */
const [GRAIN, SIDE] = [0.2, 112];
/** Squares looked at before it is given up. */
const PATIENCE = 2600;

/** Where the paws of cats and dogs may go: the streets as they are drawn, clear of whatever stands or moves there. */
export class Footing implements Surface {
  /** People, carts and cars near the camera, as of this frame. */
  readonly bodies: Body[] = [];
  /** Cars left standing. */
  private cars: Body[] = [];
  // One search at a time.
  private readonly state = new Uint8Array(SIDE * SIDE);
  private readonly cost = new Float32Array(SIDE * SIDE);
  private readonly from = new Int32Array(SIDE * SIDE);

  constructor(readonly world: World) {}

  rebuild(): void {
    this.cars = this.world.places.filter((a) => a.kind === 'stand').flatMap((a) => [-1.7, 0, 1.7].map((o) => ({ x: a.x + Math.sin(a.yaw) * o, z: a.z + Math.cos(a.yaw) * o, r: 1.25 })));
  }

  height(x: number, y: number, z: number): number {
    return this.world.ground.surface(x, y, z);
  }

  foothold(x: number, z: number): readonly [number, number] | null {
    let [best, least]: [readonly [number, number] | null, number] = [null, Infinity];
    for (const r of [0, 0.06, 0.11, 0.18])
      for (let k = 0; k < (r ? 8 : 1); k++) {
        const at = [x + Math.sin(k * 0.785) * r, z + Math.cos(k * 0.785) * r] as const;
        const [low, high] = this.world.ground.span(...at, EDGE);
        if (high - low < SILL) return at;
        if (high - low < least) [best, least] = [at, high - low];
      }
    return best;
  }

  /** Whether something so wide can walk here, as far as things go that never move. */
  passable(x: number, z: number, r: number): boolean {
    const [low, high] = this.world.ground.span(x, z, r);
    return high - low < STEP && high < TOP && low > BOTTOM && this.cars.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r) && !this.world.shore(x, DECK_Y, z);
  }

  /** How far apart a circle and the nearest body are, but for `self`. */
  gap(x: number, z: number, r: number, self?: Body): number {
    let least = Infinity;
    for (const b of this.bodies) if (b !== self) least = Math.min(least, Math.hypot(b.x - x, b.z - z) - b.r - r);
    return least;
  }

  /** Whether an animal can rest here: even ground from nose to tail and under each paw, and nobody there. */
  fits(rig: Rig, size: number, x: number, z: number, yaw: number, self?: Body): boolean {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const wide = rig.tall[0] * 0.55 * size;
    const [front, back] = [rig.ahead[0] * size + wide * 0.6, rig.ahead[1] * size - wide * 0.35];
    let [low, high] = [Infinity, -Infinity];
    for (let k = 0; k < 4; k++) {
      const o = back + ((front - back) * k) / 3;
      const [px, pz] = [x + s * o, z + c * o];
      const [a, b] = this.world.ground.span(px, pz, wide);
      // Not a number where something stands.
      if (!(b < TOP && a > BOTTOM) || this.gap(px, pz, wide, self) < 0.1) return false;
      [low, high] = [Math.min(low, a), Math.max(high, b)];
    }
    if (high - low > EVEN) return false;
    return this.passable(x, z, wide) && this.clear(x, z);
  }

  /** Nobody of the crowd has their place here. */
  private clear(x: number, z: number): boolean {
    const { world } = this;
    const node = world.nodeAt(x, DECK_Y, z);
    return node >= 0 && (world.spotsAt.get(node) ?? []).every((o) => Math.hypot(o.x - x, o.z - z) > 0.9) && (world.doorsAt.get(node) ?? []).every((o) => Math.hypot(o.x - x, o.z - z) > 1.1);
  }

  /** Whether something so wide gets from here to there in a straight line. */
  straight(ax: number, az: number, bx: number, bz: number, r: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (r * 0.9));
    for (let k = 1; k <= n; k++) if (!this.passable(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r)) return false;
    return true;
  }

  /** The way from here to within `near` of there round everything that stands: its corners as x, z, x, z…; null if there is none that is short. */
  way(ax: number, az: number, bx: number, bz: number, r: number, near = GRAIN): number[] | null {
    const { state, cost, from } = this;
    const span = Math.hypot(bx - ax, bz - az);
    if (span > (SIDE * GRAIN) / 2 - 1) return null;
    if (this.straight(ax, az, bx, bz, r)) return [bx, bz];
    // A net with the start on one of its knots and the middle between the two ends.
    const half = SIDE >> 1;
    const [ox, oz] = [ax - Math.round((ax - bx) / 2 / GRAIN + half) * GRAIN, az - Math.round((az - bz) / 2 / GRAIN + half) * GRAIN];
    const knot = (v: number, o: number): number => Math.round((v - o) / GRAIN);
    const start = knot(az, oz) * SIDE + knot(ax, ox);
    const place = (k: number): [number, number] => [ox + (k % SIDE) * GRAIN, oz + Math.floor(k / SIDE) * GRAIN];
    const left = (k: number): number => {
      const [x, z] = place(k);
      return Math.hypot(bx - x, bz - z);
    };
    state.fill(0);
    cost[start] = 0;
    from[start] = -1;
    // Knots in order of the shortest whole way over them.
    const heap: [number, number][] = [[left(start), start]];
    const push = (item: [number, number]): void => {
      let i = heap.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up]![0] <= heap[i]![0]) break;
        [heap[up], heap[i]] = [heap[i]!, heap[up]!];
        i = up;
      }
    };
    const pop = (): number => {
      const top = heap[0]![1];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let l = i * 2 + 1;
          if (l >= heap.length) break;
          if (l + 1 < heap.length && heap[l + 1]![0] < heap[l]![0]) l++;
          if (heap[i]![0] <= heap[l]![0]) break;
          [heap[l], heap[i]] = [heap[i]!, heap[l]!];
          i = l;
        }
      }
      return top;
    };
    let end = -1;
    for (let n = 0; heap.length && n < PATIENCE; n++) {
      const k = pop();
      if (state[k] === 2) continue;
      state[k] = 2;
      if (left(k) <= Math.max(near, GRAIN * 0.75)) {
        end = k;
        break;
      }
      const [i, j] = [k % SIDE, Math.floor(k / SIDE)];
      for (let d = 0; d < 9; d++) {
        const [u, v] = [(d % 3) - 1, Math.floor(d / 3) - 1];
        if ((!u && !v) || i + u < 0 || j + v < 0 || i + u >= SIDE || j + v >= SIDE) continue;
        const to = k + v * SIDE + u;
        if (state[to]! >= 2) continue;
        if (!state[to]) {
          if (!this.passable(...place(to), r)) {
            state[to] = 3;
            continue;
          }
          state[to] = 1;
          cost[to] = Infinity;
        }
        const c = cost[k]! + (u && v ? 1.4142 : 1) * GRAIN;
        if (c >= cost[to]!) continue;
        cost[to] = c;
        from[to] = k;
        push([c + left(to), to]);
      }
    }
    if (end < 0) return null;
    const knots: [number, number][] = [];
    for (let k = end; k >= 0; k = from[k]!) knots.unshift(place(k));
    // Straight on as far as one can see.
    const out: number[] = [];
    let [x, z] = [ax, az];
    for (let i = 1; i < knots.length; i++) {
      if (i + 1 < knots.length && this.straight(x, z, ...knots[i + 1]!, r)) continue;
      [x, z] = knots[i]!;
      out.push(x, z);
    }
    return out;
  }
}
