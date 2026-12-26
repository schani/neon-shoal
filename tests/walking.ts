import type { Walkers } from '../src/engine/actors/people/walkers';
import { DECK_Y } from '../src/model';
import type { Pavement } from '../src/scene/life/pavement';
import { prepare, Walkmesh } from '../src/scene/life/walkmesh';
import { G, Sim } from './sim';

await prepare();

/** Seconds between two looks, and metres from the camera within which walkers are judged. */
const LOOK = 0.1;
const NEAR = 40;
const FRAME = 1 / 30;
/** Seconds that the player stands, looks round and walks. */
const [STANDS, TURNS, WALKS] = process.env.SHORT ? [30, 0, 0] : [30, 30, 60];
const STROLL = 1.4;
/** Of the crowd: at a place to stand. */
const STAND = 3;

export interface People {
  crowd: { walkers: Walkers };
  throng: { state: Uint8Array; lead: Int32Array; present(i: number): boolean };
  street: Pavement;
}
export const peopleOf = (sim: Sim): People => (sim.life as unknown as { people: People }).people;

/** What somebody who watches the street would call calm or not. */
export interface Calm {
  walkers: number;
  minutes: number;
  /** Share of the time on their way that they stand. */
  blocked: number;
  /** Per walker in five minutes: reversals of more than 90 degrees within a second. */
  reversals: number;
  /** Per minute: how often they turn the other way. */
  wobbles: number;
  /** Way walked, against the shortest. */
  detour: number;
  /** Share of the way walked inside of things and walls. */
  inside: number;
  /** Per walker in five minutes: seconds in somebody else. */
  overlaps: number;
}

interface Track {
  x: number[];
  z: number[];
  yaw: number[];
  sign: number;
  sharp: number;
}

const wrap = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** The player stands in a street, looks round and walks on, while everybody around is measured. */
export function watch(sim: Sim, [x0, z0, yaw0]: readonly [number, number, number], rain: 0 | 1, during: (seconds: number) => void = () => {}, tracks?: Map<number, number[][]>): Calm {
  G.rain.value = rain;
  G.wet.value = rain;
  const people = peopleOf(sim);
  const { walkers: w } = people.crowd;
  const { throng } = people;
  const mesh = new Walkmesh();
  let street = people.street;
  for (const _ of mesh.lay(street));
  const me = { x: x0, y: DECK_Y, z: z0 };
  let yaw = yaw0;
  const way = stroll(sim, mesh, street, x0, z0);
  let step = 0;
  const { camera } = sim;
  camera.fov = 70;
  camera.updateProjectionMatrix();
  const log = new Map<number, Track>();
  const sum = { seconds: 0, blocked: 0, sharp: 0, wobbles: 0, walked: 0, shortest: 0, inside: 0, metres: 0, overlaps: 0 };
  const who = new Set<number>();
  const total = STANDS + TURNS + WALKS;
  const window = Math.round(10 / LOOK);
  let next = 0;
  for (let t = -4; t < total; t += FRAME) {
    if (t > STANDS && t < STANDS + TURNS) yaw += (Math.PI * 2 * FRAME) / TURNS;
    if (t > STANDS + TURNS && step < way.length) {
      const [dx, dz] = [way[step]! - me.x, way[step + 1]! - me.z];
      const d = Math.hypot(dx, dz);
      if (d < 0.1) step += 2;
      else {
        yaw += wrap(Math.atan2(-dx, -dz) - yaw) * 0.08;
        me.x += (dx / d) * STROLL * FRAME;
        me.z += (dz / d) * STROLL * FRAME;
      }
    }
    camera.position.set(me.x, DECK_Y + 1.7, me.z);
    camera.rotation.set(0, yaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    G.time.value += FRAME;
    sim.life.update(FRAME, me);
    if (t < 0) continue;
    during(t);
    if (people.street !== street) for (const _ of mesh.lay((street = people.street)));
    if ((next -= FRAME) > 0) continue;
    next += LOOK;
    const near: number[] = [];
    for (let i = 0; i < w.high; i++) {
      if (!throng.present(i) || w.seen[i] !== 2 || Math.hypot(w.x[i]! - me.x, w.z[i]! - me.z) > NEAR) {
        log.delete(i);
        continue;
      }
      near.push(i);
      let track = log.get(i);
      const [x, z] = [w.x[i]!, w.z[i]!];
      if (!track || Math.hypot(track.x.at(-1)! - x, track.z.at(-1)! - z) > 1) log.set(i, (track = { x: [], z: [], yaw: [], sign: 0, sharp: -100 }));
      track.x.push(x);
      track.z.push(z);
      track.yaw.push(w.yaw[i]!);
      if (tracks && t < STANDS) (tracks.get(i) ?? tracks.set(i, []).get(i)!).push([t, x, z]);
      const n = track.x.length;
      if (throng.state[i] === STAND) {
        track.x.splice(0, n - 1);
        track.z.splice(0, n - 1);
        track.yaw.splice(0, n - 1);
        track.sharp = -100;
        continue;
      }
      who.add(i);
      sum.seconds += LOOK;
      const back = (k: number, o = 0): [number, number] => [track!.x[n - 1 - o]! - track!.x[n - 1 - o - k]!, track!.z[n - 1 - o]! - track!.z[n - 1 - o - k]!];
      if (n > 3) {
        const [dx, dz] = back(3);
        const v = Math.hypot(dx, dz) / (3 * LOOK);
        if (v < 0.15) sum.blocked += LOOK;
        const l = Math.hypot(...back(1));
        sum.metres += l;
        if (within(street, sim, x, z)) sum.inside += l;
        // The way they go now against that of up to a second ago.
        if (v > 0.3 && n - track.sharp > 10)
          for (let o = 3; o <= 10 && n - 1 - o - 3 >= 0; o++) {
            const [ex, ez] = back(3, o);
            if (Math.hypot(ex, ez) < 0.3 * 3 * LOOK || ex * dx + ez * dz > 0) continue;
            sum.sharp++;
            track.sharp = n;
            break;
          }
        // How fast they turn, over three looks.
        const rate = wrap(track.yaw[n - 1]! - track.yaw[n - 4]!) / (3 * LOOK);
        if (Math.abs(rate) > 0.15) {
          if (track.sign && Math.sign(rate) !== track.sign) sum.wobbles++;
          track.sign = Math.sign(rate);
        }
      }
      if (n % window === 0) {
        const [ax, az] = [track.x[n - window]!, track.z[n - window]!];
        let walked = 0;
        for (let k = n - window + 1; k < n; k++) walked += Math.hypot(track.x[k]! - track.x[k - 1]!, track.z[k]! - track.z[k - 1]!);
        const best = mesh.way(ax, az, x, z);
        let short = 0;
        for (let k = 0, [px, pz] = [ax, az]; best && k < best.length; k += 2) [short, px, pz] = [short + Math.hypot(best[k]! - px, best[k + 1]! - pz), best[k]!, best[k + 1]!];
        if (short > 3) [sum.walked, sum.shortest] = [sum.walked + walked, sum.shortest + short];
      }
    }
    near.forEach((i, a) => {
      for (let b = 0; b < a; b++) {
        const j = near[b]!;
        if (throng.lead[i] === j || throng.lead[j] === i || (throng.lead[i]! >= 0 && throng.lead[i] === throng.lead[j])) continue;
        if (Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!) < 0.4) sum.overlaps += LOOK;
      }
    });
  }
  G.rain.value = G.wet.value = 0;
  return { walkers: who.size, minutes: sum.seconds / 60, blocked: sum.blocked / sum.seconds, reversals: (sum.sharp / sum.seconds) * 300, wobbles: (sum.wobbles / sum.seconds) * 60, detour: sum.walked / sum.shortest, inside: sum.inside / sum.metres, overlaps: (sum.overlaps / sum.seconds) * 300 };
}

/** Whether the middle of somebody is in what stands there, in a wall or over the water. */
function within(street: Pavement, sim: Sim, x: number, z: number): boolean {
  const s = street.at(sim.town, x, z);
  if (s < 0) return true;
  for (const o of street.solids[s]!) if (Math.hypot(o.x - x, o.z - z) < o.r + 0.08) return true;
  for (let e = s * 4; e < s * 4 + 4; e++) if (street.link[e]! < 0 && street.beyond(e, x, z) > (street.keep[e]! < 0.44 ? 0.05 : -0.1)) return true;
  return false;
}

/** A walk of the player's own: along the streets, as far from here as it goes. */
function stroll(sim: Sim, mesh: Walkmesh, street: Pavement, x: number, z: number): number[] {
  let best: number[] = [];
  let most = 0;
  for (let s = 0; s < street.count; s += 3) {
    const [tx, tz] = [(street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2];
    const d = Math.hypot(tx - x, tz - z);
    if (d < most || d > WALKS * STROLL * 0.8) continue;
    const way = mesh.way(x, z, tx, tz);
    if (way) [best, most] = [way, d];
  }
  return best;
}

/** One street in each of the six districts: eye and heading. */
export const DISTRICTS = {
  stacks: [-50.6, -6.7, -2.214], spire: [49, -17, 2.498], foundry: [29, 53, 0.928],
  canopy: [-12.2, 64.6, 5.64], vapor: [-33.4, 6.2, 2.498], yokocho: [7.4, -48.2, -2.214],
} as const satisfies Record<string, readonly [number, number, number]>;
