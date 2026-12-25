import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { StyleId, Swatch } from '../../../../model';
import { CORNERS, stack } from './clutter';
import { at } from './frames';

/*
 * Set dressing. Everything stands at (x, y, z) with its back towards -z, so against a wall z = 0 works.
 */

/** Loose stack of boxes, footprint about 1.2 m. */
export function crateStack(w: MeshWriter, x: number, y: number, z: number, rnd: (i: number) => number): void {
  const wood = rnd(0) < 0.4;
  const box = wood ? 'crate_wood' : rnd(0) < 0.7 ? 'styrofoam_box' : 'cardboard_box';
  w.stream('detail');
  stack(w, Array.from({ length: 1 + Math.floor(rnd(1) * 3) }, () => box), x, y, z + 0.32, rnd, 2);
  stack(w, [rnd(6) < 0.5 ? 'crate_plastic_red' : 'crate_plastic_yellow', 'crate_plastic_yellow'], x + 0.68, y, z + 0.34, rnd, 7);
}

/** Slatted bench with a back, 2.2 m. */
export function bench(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').prop('bench_street', x, y, z + 0.33, { scale: 0.9, seed: (x * 0.37) % 1, wear: 0.6 });
  w.anchor('seat', x, y + 0.42, z + 0.38);
}

/** Bar stool, seat at 0.68. */
export function stool(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').prop('stool_bar', x, y, z, { scale: 0.77, tint: color, seed: (x * 0.71 + z) % 1, wear: 0.6 });
}

/** Mooring bollard. */
export function bollard(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').prop('bollard', x, y, z, { seed: (x * 0.31) % 1, tint: 0x6a6d6e, wear: 0.9 });
}

/** Split door curtain with the name of the house. */
export function noren(w: MeshWriter, x0: number, x1: number, y: number, drop: number, z: number, seed: number): void {
  w.stream('detail').surface(Mat.wood, 0x33261d).box(x0 - 0.1, y - 0.03, z - 0.03, x1 + 0.1, y + 0.03, z + 0.03, '');
  const n = Math.max(2, Math.round((x1 - x0) / 0.5));
  const [u0, v0, u1, v1] = signSlot('noren', seed).uv;
  w.surface(Mat.sign, 0xffffff, { seed });
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n + 0.02;
    const b = x0 + ((x1 - x0) * (i + 1)) / n - 0.02;
    const swing = 0.03 + ((seed * 13 + i * 0.41) % 1) * 0.08;
    const [ua, ub] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
    w.quad([a, y - drop, z + swing], [b, y - drop, z + swing], [b, y, z], [a, y, z], [ua, v0, ub, v1]);
    w.quad([b, y - drop, z + swing - 0.004], [a, y - drop, z + swing - 0.004], [a, y, z - 0.004], [b, y, z - 0.004], [ub, v0, ua, v1]);
  }
}

export interface ClutterLook {
  swatch: Swatch;
  rnd: (i: number) => number;
  style?: StyleId;
}

/** Fill free stretches [x0, x1] at the foot of a wall with things people leave there. Nothing reaches further than 1.1 m. */
export function streetClutter(w: MeshWriter, spans: readonly (readonly [number, number])[], { rnd, style = 0 }: ClutterLook, density = 0.7): void {
  const kinds = CORNERS[style].filter((k) => k.deep <= 1.1);
  let i = 0;
  for (const [a, b] of spans) {
    let x = a + 0.1;
    while (x < b - 1.2) {
      const salt = 100 + i++ * 60;
      const kind = kinds[Math.floor(rnd(salt) * kinds.length)];
      if (!kind || rnd(salt + 1) > density || x + kind.wide > b) {
        x += 0.9;
        continue;
      }
      at(w, x, 0, 0, 0, () => kind.draw(w, (k) => rnd(salt + 2 + k)));
      x += kind.wide + 0.5;
    }
  }
}
