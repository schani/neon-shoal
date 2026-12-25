import { Mat, type MeshWriter } from '../../../../engine';

type V3 = readonly [number, number, number];

/** Where a tube is held: the spot on the wall behind it, and the direction away from that wall. */
export interface Perch {
  foot: V3;
  out: V3;
}
export interface Gas {
  color: number;
  glow: number;
  seed: number;
}

/** Radius of the bend where glass turns back into the wall. */
const BEND = 0.035;
/** Between two clips. */
const CLIPS = 0.6;

const off = ({ foot, out }: Perch, k: number): V3 => [foot[0] + out[0] * k, foot[1] + out[1] * k, foot[2] + out[2] * k];
const toward = (a: V3, b: V3): V3 => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l = Math.hypot(...d) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};
const shift = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];

/**
 * One length of bent glass, `stand` away from the wall and held by clips. Both ends turn back into electrodes in the wall.
 * Without gas it is dead.
 */
export function glassTube(w: MeshWriter, perches: readonly Perch[], stand: number, gas: Gas | null, r = 0.013): void {
  const lifted = perches.map((p) => off(p, stand));
  const last = perches.length - 1;
  const b = Math.min(BEND, stand * 0.6);
  const turn = (i: number, next: number): V3[] => {
    const along = toward(lifted[i]!, lifted[next]!);
    return [off(perches[i]!, 0.01), ...[0, 0.79, 1.57].map((t) => shift(off(perches[i]!, stand - b + b * Math.sin(t)), along, b * (1 - Math.cos(t))))];
  };
  w.stream('detail').surface(gas ? Mat.neon : Mat.plastic, gas?.color ?? 0x9a958c, gas ? { glow: gas.glow, seed: gas.seed } : { wear: 0.7 });
  w.tube([...turn(0, 1), ...lifted.slice(1, -1), ...turn(last, last - 1).reverse()], r, 6);
  w.surface(Mat.rubber, 0x1a1a1b, { wear: 0.6 });
  for (const i of [0, last]) w.tube([perches[i]!.foot, off(perches[i]!, Math.max(0.02, (stand - b) * 0.75))], r * 1.9, 6);
  const lengths = lifted.slice(1).map((p, i) => Math.hypot(p[0] - lifted[i]![0], p[1] - lifted[i]![1], p[2] - lifted[i]![2]));
  const long = lengths.reduce((s, l) => s + l, 0);
  const margin = Math.min(0.12, long / 4);
  const clips = Math.ceil((long - 2 * margin) / CLIPS);
  w.surface(Mat.galvanised, 0x8b8a84, { wear: 0.8 });
  for (let i = 0, k = 0, gone = 0; i <= clips; i++) {
    const at = margin + ((long - 2 * margin) * i) / clips;
    while (k < lengths.length - 1 && gone + lengths[k]! < at) gone += lengths[k++]!;
    const t = (at - gone) / lengths[k]!;
    const [p, q] = [perches[k]!, perches[k + 1]!];
    const mix = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
    const here: Perch = { foot: mix(p.foot, q.foot), out: mix(p.out, q.out) };
    const [on, along] = [off(here, stand), toward(lifted[k]!, lifted[k + 1]!)];
    w.tube([here.foot, off(here, stand - r)], 0.006, 4).tube([shift(on, along, -0.007), shift(on, along, 0.007)], r * 1.25, 6);
  }
  if (gas) w.stream('holo').surface(Mat.neon, gas.color, { glow: gas.glow, seed: gas.seed }).halo(lifted, r * 16).stream('detail');
}

/** Cable from one electrode to the next, hanging a little. */
export function jumper(w: MeshWriter, a: V3, b: V3): void {
  const low = 0.05 + 0.1 * Math.abs(b[0] - a[0]);
  w.stream('detail').surface(Mat.rubber, 0x1c1d1e, { wear: 0.5 }).tube([a, [a[0] * 0.8 + b[0] * 0.2, a[1] - low, a[2]], [a[0] * 0.2 + b[0] * 0.8, b[1] - low, b[2]], b], 0.005, 4);
}

/** Box that feeds a run of tubes, its foot at y0 on the wall z = 0, and the cable round to an electrode at `to`, beside it. */
export function transformer(w: MeshWriter, x: number, y0: number, to: V3): void {
  w.stream('detail').surface(Mat.galvanised, 0x9c998f, { wear: 0.9 }).box(x - 0.15, y0, 0, x + 0.15, y0 + 0.24, 0.13, 'k').box(x - 0.17, y0 + 0.24, 0, x + 0.17, y0 + 0.255, 0.145, 'k');
  const from = x + 0.1 * Math.sign(to[0] - x);
  const low = Math.min(y0, to[1]) - 0.08;
  w.surface(Mat.rubber, 0x1c1d1e).tube([[from, y0, 0.06], [from, y0 - 0.04, 0.055], [from * 0.7 + to[0] * 0.3, low, 0.035], [from * 0.15 + to[0] * 0.85, low + 0.01, 0.025], [to[0], low + 0.06, 0.02], to], 0.008, 5);
}
