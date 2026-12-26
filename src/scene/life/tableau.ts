import { DECK_Y, type Town } from '../../model';
import type { Pavement } from './pavement';
import type { Looker } from './throng';
import { facing } from './world';

/** The lamp that does most for a face at a place in the street, and the lux it gives. */
export type Gaffer = (x: number, z: number) => { x: number; y: number; z: number; lux: number } | null;

/** A place for two to stand and be looked at: whoever has the light on their face, and whom they are with. */
export interface Mark {
  cell: number;
  host: { x: number; z: number; yaw: number };
  guest: { x: number; z: number; yaw: number };
}

/** Radians to either side of the way the player looks: the path before them stays open. The scene is best at a third of the picture. */
const ASIDE = [0.22, 0.27, 0.17, 0.32, 0.38, 0.44];
const THIRD = 0.24;
/** Metres between two distances tried. */
const STEP = 0.6;
/** Metres to walls and to what stands there: at least, and at most, for nobody chats in the middle of a street. */
const ROOM = 0.3;
const BY = 1.2;
/** Height of a face. */
export const FACE = 1.58;
/** Lux at which a face is as bright as it need be. */
const ENOUGH = 60;
/** What a place without a lamp is worth beside a well lit one. */
const UNLIT = 0.3;
/** Radians by which the line between the two is turned from the picture, and by which each of them turns from the other towards it. */
const SLANTS = [-0.4, 0, 0.4];
const [HOST, GUEST] = [0.55, 0.3];

/** The best place for a small scene between so many metres before a player: beside a wall or a stall, near a lamp. The two face each other, so that one sees them from the side, whoever has the light on their face a little more. `gap`: metres between the two; `open`: nobody and nothing there. */
export function place(street: Pavement, town: Town, player: Looker, [near, far]: readonly [number, number], gap: number, lamp: Gaffer, open: (x: number, z: number) => boolean): Mark | null {
  const { dx, dz } = player;
  let best: Mark | null = null;
  let most = 0;
  const free = (x: number, z: number): number => {
    const cell = street.at(town, x, z);
    return cell < 0 || !street.free(cell, x, z, ROOM) || !open(x, z) ? -1 : cell;
  };
  for (let d = near; d <= far; d += STEP)
    for (const turn of ASIDE)
      for (const side of [-1, 1]) {
        const [sin, cos] = [Math.sin(turn * side), Math.cos(turn)];
        const [ux, uz] = [dx * cos - dz * sin, dz * cos + dx * sin];
        const [x, z] = [player.x + ux * d, player.z + uz * d];
        const cell = free(x, z);
        if (cell < 0) continue;
        const fits = (street.free(cell, x, z, BY) ? 0.5 : 1) * (1 - 2.2 * Math.abs(turn - THIRD)) * (1 - 0.06 * (d - near));
        // Lamps are dear to ask for.
        if (fits * (UNLIT + 1) <= most) continue;
        const from = lamp(x, z);
        const [lx, lz] = from ? [from.x - x, from.z - z] : [0, 0];
        const away = Math.hypot(lx, lz) + 1e-3;
        const lit = from ? Math.min(1, from.lux / ENOUGH) ** 0.5 / (1 + 0.5 * Math.max(0, (from.y - DECK_Y - FACE) / away - 0.8)) : 0;
        const worth = (UNLIT + lit) * fits;
        if (worth <= most) continue;
        for (const slant of SLANTS)
          for (const way of [-1, 1]) {
            // Along the line between the two, from the host to the guest, and towards the player.
            const [c, s] = [Math.cos(slant), Math.sin(slant)];
            const [ax, az] = [(-uz * c - ux * s) * way, (ux * c - uz * s) * way];
            const turned = (sign: number, by: number): number => {
              const [px, pz] = [ax * sign, az * sign];
              const k = -(px * ux + pz * uz);
              const [tx, tz] = [-ux - px * k, -uz - pz * k];
              const l = Math.hypot(tx, tz) + 1e-3;
              return facing(px * Math.cos(by) + (tx / l) * Math.sin(by), pz * Math.cos(by) + (tz / l) * Math.sin(by));
            };
            const yaw = turned(1, HOST);
            const faces = from ? (Math.sin(yaw) * lx + Math.cos(yaw) * lz) / away : 0;
            // Light from ahead or from the side; and they look into the picture rather than out of it.
            const value = worth * (faces > 0.2 ? 1 : faces > -0.2 ? 0.7 : 0.35) * (way * side < 0 ? 1 : 0.85);
            if (value <= most) continue;
            const [host, guest] = [-0.5, 0.5].map((k) => ({ x: x + ax * gap * k, z: z + az * gap * k })) as [{ x: number; z: number }, { x: number; z: number }];
            if (free(host.x, host.z) < 0 || free(guest.x, guest.z) < 0) continue;
            [most, best] = [value, { cell, host: { ...host, yaw }, guest: { ...guest, yaw: turned(-1, GUEST) } }];
          }
      }
  return best;
}

/** A place to stand, with the back to the player. */
export interface Stand {
  cell: number;
  x: number;
  z: number;
  yaw: number;
  /** For somebody with an umbrella. */
  covered: boolean;
}

/** Nobody close by stands in the middle of the picture, this share of a metre to each side for every metre of distance. */
export const MIDDLE = 0.17;
/** Those close by who frame a scene: metres from the player, and metres to the side for each of them, towards the scene and, below 0, away from it; and whether they have an umbrella. The second is cut off by the picture. */
const CLOSE = [
  [2.5, 3.1, -0.6, -0.44, true],
  [2, 2.6, 0.58, 0.74, true],
  [3.5, 4.4, -0.34, -0.24, false],
] as const;
/** Where else, on either side, if there is no room. */
const ELSEWHERE = [2.1, 4.2, 0.25, 0.7] as const;
/** How far, in radians, they turn from the way the player looks towards the scene. */
const TURNED = [0.1, 0.8];
/** Half as wide as somebody, and as the head of whoever is looked at, metres; and how far an umbrella reaches to the side of whoever holds it. */
const [BULK, HEAD] = [0.27, 0.13];
export const SPAN = 0.8;
const DRAWS = 8;
/** Metres that others need to get past them. */
const PASS = 0.8;
/** Metres between two of them. */
const BETWEEN = 0.8;

/** Places close to the player for three people at most, in dry weather two, who are seen from behind, beside the faces of a scene and the middle of the picture and never before them. */
export function closeBy(street: Pavement, town: Town, player: Looker, { host, guest }: Mark, wet: boolean, roll: () => number, open: (x: number, z: number) => boolean): Stand[] {
  const { dx, dz } = player;
  // Metres to the right for every metre ahead.
  const slope = (x: number, z: number): number => ((z - player.z) * dx - (x - player.x) * dz) / ((x - player.x) * dx + (z - player.z) * dz);
  const faces = [host, guest].map(({ x, z }) => [slope(x, z), HEAD / Math.hypot(x - player.x, z - player.z)] as const);
  const side = Math.sign(faces[0]![0] + faces[1]![0]) || 1;
  const out: Stand[] = [];
  for (const place of CLOSE.slice(0, wet ? 3 : 2))
    for (let k = 0; k < 2 * DRAWS; k++) {
      const [near, far, from, to] = k < DRAWS ? place : ELSEWHERE;
      const covered = wet && place[4];
      const d = near + (far - near) * roll();
      const at = (from + (to - from) * roll()) * (k < DRAWS || roll() < 0.5 ? side : -side);
      if (Math.abs(at) < MIDDLE + (covered ? SPAN : BULK) / d || faces.some(([face, half]) => Math.abs(face - at) < BULK / d + half)) continue;
      const [x, z] = [player.x + (dx - dz * at) * d, player.z + (dz + dx * at) * d];
      const cell = street.at(town, x, z);
      // Others get past behind them, where there is room for that.
      const [px, pz] = [x - dz * PASS * Math.sign(at), z + dx * PASS * Math.sign(at)];
      const by = street.at(town, px, pz);
      if (cell < 0 || !street.free(cell, x, z, ROOM) || (k < DRAWS && (by < 0 || !street.free(by, px, pz, ROOM))) || !open(x, z) || out.some((o) => Math.hypot(o.x - x, o.z - z) < BETWEEN)) continue;
      const turn = (TURNED[0]! + (TURNED[1]! - TURNED[0]!) * roll()) * -Math.sign(at);
      out.push({ cell, x, z, yaw: facing(dx - dz * Math.tan(turn), dz + dx * Math.tan(turn)), covered });
      break;
    }
  return out;
}
