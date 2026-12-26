import type { Vector3 } from 'three/webgpu';
import { DECK_Y, FLOOR_H, type Town } from '../../model';
import type { Pavement } from './pavement';

/** Metres between samples of a line of sight, and per cell of the height map. */
const STEP = 1.5;
/** Frames after which every street has been looked at again, and metres in one frame after which all are at once. */
const ROUND = 8;
const LEAP = 24;

/** Which streets the camera could see past the buildings. Errs on the side of seeing. */
export class Sight {
  /** 1 for every open cell in view, by its number in the pavement. */
  seen = new Uint8Array(0);
  private raw = new Uint8Array(0);
  private readonly half: number;
  private readonly side: number;
  /** Height of the solid block over each square, metres. */
  private readonly tall: Float32Array;
  /** Of the highest. */
  private crest = 0;
  private readonly from = { x: 1e9, y: 0, z: 0 };
  private turn = 0;
  private street: Pavement | null = null;

  constructor(private readonly town: Town) {
    const { verts } = town.grid;
    this.half = Math.ceil(verts.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / STEP) + 2;
    this.side = this.half * 2;
    this.tall = new Float32Array(this.side * this.side);
  }

  /** The streets changed. */
  rebuild(street: Pavement): void {
    this.street = street;
    this.raw = new Uint8Array(street.count);
    this.seen = new Uint8Array(street.count).fill(1);
    this.from.x = 1e9;
  }

  /** The buildings changed. */
  survey(): void {
    const { town, half, side, tall } = this;
    const { quads, verts, cellCount } = town.grid;
    tall.fill(0);
    this.crest = 0;
    for (let c = 0; c < cellCount; c++) {
      if (!town.has(c, 1)) continue;
      let floors = 1;
      while (town.has(c, floors + 1)) floors++;
      const height = DECK_Y + floors * FLOOR_H;
      this.crest = Math.max(this.crest, height);
      const xs = [0, 1, 2, 3].map((k) => verts[quads[c * 4 + k]! * 2]!);
      const zs = [0, 1, 2, 3].map((k) => verts[quads[c * 4 + k]! * 2 + 1]!);
      for (let j = Math.floor(Math.min(...zs) / STEP); j <= Math.max(...zs) / STEP; j++)
        for (let i = Math.floor(Math.min(...xs) / STEP); i <= Math.max(...xs) / STEP; i++) {
          const [x, z] = [(i + 0.5) * STEP, (j + 0.5) * STEP];
          let inside = true;
          // Walls stand back a little, and so does what hides behind them.
          for (let k = 0; k < 4 && inside; k++) {
            const [ax, az, bx, bz] = [xs[k]!, zs[k]!, xs[(k + 1) & 3]!, zs[(k + 1) & 3]!];
            inside = (x - ax) * (bz - az) - (z - az) * (bx - ax) < -0.4 * Math.hypot(bx - ax, bz - az);
          }
          if (inside) tall[(j + half) * side + i + half] = height;
        }
    }
  }

  update(eye: Vector3): void {
    const { street, raw, seen, from } = this;
    if (!street || !street.count) return;
    const cut = Math.hypot(eye.x - from.x, eye.y - from.y, eye.z - from.z) > LEAP;
    Object.assign(from, { x: eye.x, y: eye.y, z: eye.z });
    for (let s = cut ? 0 : this.turn; s < street.count; s += cut ? 1 : ROUND) raw[s] = this.look(street, s) ? 1 : 0;
    this.turn = (this.turn + 1) % ROUND;
    // Neighbours of what is seen may come round the corner before the next look.
    seen.set(raw);
    for (let e = 0; e < street.count * 4; e++) if (street.link[e]! >= 0 && raw[e >> 2]) seen[street.link[e]!] = 1;
  }

  private look(street: Pavement, s: number): boolean {
    for (let k = 0; k < 4; k++) {
      const e = s * 4 + k;
      if (this.clear(street.sx[e]! + street.dx[e]! / 2 - street.nx[e]! * 0.8, street.sz[e]! + street.dz[e]! / 2 - street.nz[e]! * 0.8)) return true;
    }
    return false;
  }

  /** Nothing between the eye and a head at this point, by default of a street. */
  clear(x: number, z: number, y = DECK_Y + 2): boolean {
    const { from, half, side, tall, crest } = this;
    const dx = from.x - x;
    const dy = from.y - y;
    const dz = from.z - z;
    const n = Math.ceil(Math.sqrt(dx * dx + dz * dz) / STEP);
    // Nothing blocks a line that has risen above every roof.
    const end = dy > 0 ? Math.min(n, ((crest - y) / dy) * n) : n;
    for (let i = 1; i < end; i++) {
      const t = i / n;
      const a = Math.floor((x + dx * t) / STEP) + half;
      const b = Math.floor((z + dz * t) / STEP) + half;
      if (a < 0 || b < 0 || a >= side || b >= side) return true;
      if (tall[b * side + a]! > y + dy * t) return false;
    }
    return true;
  }
}
