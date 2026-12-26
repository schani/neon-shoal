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

/** Radians to either side of the way the player looks: the path before them stays open. */
const ASIDE = [0.12, 0.2, 0.28, 0.36, 0.44];
/** Metres between two distances tried. */
const STEP = 0.6;
/** Metres to the walls and to what stands there. */
const ROOM = 0.45;
/** Height of a face. */
export const FACE = 1.58;
/** Lux at which a face is as bright as it need be. */
const ENOUGH = 60;

/** The best place for a small scene between so many metres before a player: near a lamp that lights the side of a face turned half towards them. `gap`: metres between the two; `open`: nobody and nothing there. */
export function place(street: Pavement, town: Town, player: Looker, [near, far]: readonly [number, number], gap: number, lamp: Gaffer, open: (x: number, z: number) => boolean): Mark | null {
  const { dx, dz } = player;
  const middle = (near + far) / 2;
  let best: Mark | null = null;
  let most = 0;
  for (let d = near; d <= far; d += STEP)
    for (const turn of ASIDE)
      for (const side of [-1, 1]) {
        const [sin, cos] = [Math.sin(turn * side), Math.cos(turn)];
        const [ux, uz] = [dx * cos - dz * sin, dz * cos + dx * sin];
        const [x, z] = [player.x + ux * d, player.z + uz * d];
        const cell = street.at(town, x, z);
        if (cell < 0 || !street.free(cell, x, z, ROOM) || !open(x, z)) continue;
        const from = lamp(x, z);
        if (!from) continue;
        const [lx, lz] = [from.x - x, from.z - z];
        const away = Math.hypot(lx, lz) + 1e-3;
        // Towards the player, 1, or from behind, -1.
        const front = -(lx * ux + lz * uz) / away;
        const worth = (Math.min(1, from.lux / ENOUGH) ** 0.5 * (front < -0.2 ? 0.25 : front > 0.93 ? 0.7 : 1)) / (1 + 0.5 * Math.max(0, (from.y - DECK_Y - FACE) / away - 0.8)) - 0.05 * Math.abs(d - middle);
        if (worth <= most) continue;
        // Half towards the player, half towards the lamp; the other on their left, where an umbrella is held.
        const [fx, fz] = [-ux + (lx / away) * 0.7, -uz + (lz / away) * 0.7];
        const yaw = facing(fx, fz);
        const [gx, gz] = [x + Math.cos(yaw) * gap + Math.sin(yaw) * 0.12, z - Math.sin(yaw) * gap + Math.cos(yaw) * 0.12];
        const there = street.at(town, gx, gz);
        if (there < 0 || !street.free(there, gx, gz, ROOM) || !open(gx, gz)) continue;
        [most, best] = [worth, { cell, host: { x, z, yaw }, guest: { x: gx, z: gz, yaw: yaw - 1.15 } }];
      }
  return best;
}
