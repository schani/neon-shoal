import { Mat } from '../../../engine';
import type { Stage } from '../stage';
import { float } from '../../architecture/parts/common/tackle';
import { bar, type V3 } from './shapes';

/** Bamboo rod propped on a rest, its line running to a float on the water at y = `sea`. */
export function rod(s: Stage, x: number, y: number, z: number, lean: number, sea: number): void {
  const { w } = s;
  const tip: V3 = [x + lean * 1.1, y + 1.75, z + 2.7];
  w.stream('detail').surface(Mat.timber, 0x6b573c, { wear: 0.5 }).tube([[x, y + 0.55, z - 0.35], [x + lean * 0.35, y + 1.1, z + 0.75], [x + lean * 0.75, y + 1.5, z + 1.8], tip], 0.011, 5);
  bar(w, [x + lean * 0.2, y, z + 0.3], [x + lean * 0.2, y + 0.88, z + 0.3], 0.018);
  w.surface(Mat.plastic, 0xc8ccc8).tube([tip, [tip[0] + lean * 0.1, sea, tip[2] + 0.15]], 0.0025, 3);
  float(w, tip[0] + lean * 0.1, sea - 0.02, tip[2] + 0.15, 0.03, 0xb4482c);
}

/** Leaves and closed flowers of a water lily, floating at y. */
export function lilies(s: Stage, x: number, y: number, z: number, seed: number, spread: number): void {
  const { w } = s;
  w.frame(0, 0, 0);
  const n = Math.round(9 + 7 * spread);
  const spots: [number, number, number][] = [];
  for (let i = 0; i < n * 3 && spots.length < n; i++) {
    const q = (k: number): number => (Math.sin(seed * 913 + i * 12.9898 + k * 78.233) * 43758.5453) % 1;
    const a = i * 2.399 + seed * 6.28;
    const d = spread * Math.sqrt((i + 0.3) / (n * 1.6));
    const r = 0.11 + 0.1 * Math.abs(q(1));
    const [px, pz] = [x + Math.cos(a) * d * 1.25, z + Math.sin(a) * d];
    if (spots.some(([ox, oz, or]) => Math.hypot(ox - px, oz - pz) < (or + r) * 0.82)) continue;
    spots.push([px, pz, r]);
    pad(s, px, y + 0.004 * (i % 4), pz, r, a * 1.7 + q(2) * 3, Math.abs(q(3)));
  }
  for (let i = 0; i < (seed > 0.35 ? 2 : 1); i++) {
    const [px, pz, r] = spots[2 + i * 3] ?? [x, z, 0.1];
    flower(s, px + r + 0.05, y, pz + 0.04, 0.075 - 0.02 * i, i ? 0.25 : 0.7);
  }
}

function pad(s: Stage, x: number, y: number, z: number, r: number, turn: number, q: number): void {
  const { w } = s;
  const tone = q > 0.82 ? 0x5e5230 : q > 0.5 ? 0x3d5230 : 0x32482c;
  w.stream('core').surface(Mat.rubber, tone, { wear: 0.1 });
  const seg = 14;
  const notch = 0.16;
  const mid = w.vertex(x, y + 0.004, z, 0, 1, 0, 0, 0);
  const rows = [0.55, 0.93, 1].map((k, j) =>
    Array.from({ length: seg + 1 }, (_, i) => {
      const a = turn + notch + (i / seg) * (Math.PI * 2 - notch * 2);
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const wave = Math.sin(a * 3 + q * 9) * 0.03 * r * k;
      const curl = j === 2 ? 0.02 + 0.05 * Math.max(0, Math.sin(a * 2 + q * 20)) * r * 3 : 0;
      const tilt = j === 2 ? 0.5 : 0.08;
      return w.vertex(x + c * r * k, y + 0.004 + wave + curl * r * 2, z + d * r * k, -c * tilt, 1 - tilt * 0.4, -d * tilt, c * r * k, d * r * k);
    }),
  );
  const [a, b, c] = rows as [number[], number[], number[]];
  for (let i = 0; i < seg; i++) {
    w.tri(mid, a[i + 1]!, a[i]!);
    for (const [p, o] of [[a, b], [b, c]] as const) {
      w.tri(p[i]!, p[i + 1]!, o[i + 1]!);
      w.tri(p[i]!, o[i + 1]!, o[i]!);
    }
  }
}

/** White lily, `open` 0 bud → 1 cup. */
function flower(s: Stage, x: number, y: number, z: number, r: number, open: number): void {
  const { w } = s;
  w.stream('foliage');
  for (let ring = 0; ring < 3; ring++) {
    const n = 8 - ring;
    const flare = open * (1 - ring * 0.28);
    w.surface(Mat.plaster, ring ? 0xe6e2d6 : 0xb9c0a4, { wear: 0 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832 + ring * 0.42;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const p = (t: number): readonly [number, number] => [r * (0.12 + (0.35 + flare * 0.9) * t), r * (1.35 - flare * 0.55) * t ** (1 + flare * 0.4)];
      const wide = r * 0.26;
      const normal = [c * 0.55, 0.75, d * 0.55] as const;
      const row = [0, 0.55, 1].map((t, j) => {
        const [o, h] = p(t);
        const half = [0.45, 1, 0.08][j]! * wide;
        return [-1, 1].map((e) => w.vertex(x + c * o - d * half * e, y + 0.01 + h, z + d * o + c * half * e, ...normal, e * 0.03, t * 0.08));
      });
      for (let j = 0; j < 2; j++) {
        w.tri(row[j]![0]!, row[j + 1]![0]!, row[j + 1]![1]!);
        w.tri(row[j]![0]!, row[j + 1]![1]!, row[j]![1]!);
      }
    }
  }
}
