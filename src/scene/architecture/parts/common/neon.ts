import { BAND_STEPS, Mat, type MeshWriter, NEON_HOOP, NEON_ROD, type NeonName, neonShape, ROD_STEP, STAND } from '../../../../engine';
import { tubeLight } from './lamps';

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

/** Metres of shine around a drawing. */
const SHINE = 0.35;
/** Metres in front of it where its light starts, so that it spreads on the wall. */
const LAMP = 0.45;

const off = ({ foot, out }: Perch, k: number): V3 => [foot[0] + out[0] * k, foot[1] + out[1] * k, foot[2] + out[2] * k];
const toward = (a: V3, b: V3): V3 => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l = Math.hypot(...d) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};
const shift = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];

/** A straight tube as one picture, on a plane through its axis. */
function rod(w: MeshWriter, a: V3, b: V3, out: V3, gas: Gas | null): void {
  const d = toward(a, b);
  const up: V3 = [out[1] * d[2] - out[2] * d[1], out[2] * d[0] - out[0] * d[2], out[0] * d[1] - out[1] * d[0]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const half = long / 2 + SHINE;
  const at = (x: number, y: number): V3 => shift(shift([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], d, x), up, y);
  w.bentGlass(NEON_ROD, Math.min(255, Math.round(long / ROD_STEP)), gas?.color ?? 0xffffff, gas?.glow ?? 0, gas?.seed ?? 0);
  w.quad(at(-half, -SHINE), at(half, -SHINE), at(half, SHINE), at(-half, SHINE), [-half, -SHINE, half, SHINE]).stream('detail');
}

/** A ring of radius r on the wall. */
export function hoop(w: MeshWriter, x: number, y: number, r: number, stand: number, gas: Gas | null): void {
  const half = r + SHINE;
  w.bentGlass(NEON_HOOP, Math.round(r / ROD_STEP), gas?.color ?? 0xffffff, gas?.glow ?? 0, gas?.seed ?? 0).rect(x - half, y - half, x + half, y + half, stand, [-half, -half, half, half]).stream('detail');
}

/** What ails a sign: nothing, a group of its tubes that is dead or stutters, or a worn switch, so that all of it is lit at once. */
export type Ailment = { dead: number } | { faulty: number } | 'stuck' | null;
const ailing = (a: Ailment): number => (a === null ? 0 : a === 'stuck' ? 9 : 'dead' in a ? 1 + a.dead : 5 + a.faulty);

export interface NeonLook {
  seed: number;
  glow?: number;
  ails?: Ailment;
  /** Seen from its other side. */
  mirror?: boolean;
  /** How many of its colours throw light of their own, longest first. */
  lamps?: number;
}
/** A drawing with the middle of its box at x, y, `size` metres to its square, on the wall z = 0. */
export function neonSign(w: MeshWriter, name: NeonName, x: number, y: number, size: number, { seed, glow = 0.62, ails = null, mirror = false, lamps = 3 }: NeonLook): void {
  const { art, box, glows } = neonShape(name);
  const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const [dx, dy] = [((box[2] - box[0]) / 2) * size + SHINE, ((box[3] - box[1]) / 2) * size + SHINE];
  const way = mirror ? -1 : 1;
  w.bentGlass(art, ailing(ails), 0xffffff, glow, seed).rect(x - dx, y - dy, x + dx, y + dy, STAND, [mx - (way * dx) / size, my - dy / size, mx + (way * dx) / size, my + dy / size]).stream('detail');
  const stuck = ails === 'stuck';
  const dead = ails && ails !== 'stuck' && 'dead' in ails ? ails.dead : -1;
  const faulty = ails && ails !== 'stuck' && 'faulty' in ails ? ails.faulty : -1;
  for (const g of glows.filter((o) => o.group !== dead).sort((a, b) => b.long * b.share - a.long * a.share).slice(0, lamps)) {
    const [cx, cy] = [x + way * ((g.box[0] + g.box[2]) / 2 - mx) * size, y + ((g.box[1] + g.box[3]) / 2 - my) * size];
    const [wide, tall] = [(g.box[2] - g.box[0]) * size * 0.4, (g.box[3] - g.box[1]) * size * 0.4];
    const [u, v] = wide > tall ? [wide, 0] : [0, tall];
    const half = Math.max(0.15, u + v);
    tubeLight(w, [cx - (u && half), cy - (v && half), STAND + LAMP], [cx + (u && half), cy + (v && half), STAND + LAMP], g.color ?? 0xffffff, glow, (0.026 * g.long * size * (stuck ? 1 : g.share)) / (2 * half), { mode: g.group === faulty ? 4 : 1 });
  }
}

/** A pattern repeated from x0 to x1 along the wall around height y, `high` metres tall at most. */
export function neonBand(w: MeshWriter, name: NeonName, x0: number, x1: number, y: number, high: number, color: number, seed: number, glow = 0.62): void {
  const { art, box, glows } = neonShape(name);
  const ideal = Math.min(3.4, high / (box[3] - box[1]));
  // Whole squares, so that it goes on along the next wall; as many as it can say.
  const n = Math.min(255 / BAND_STEPS, Math.max(0.5, Math.round((2 * (x1 - x0)) / ideal) / 2));
  const square = (x1 - x0) / n;
  const m = (x0 + x1) / 2;
  const [half, dy] = [(x1 - x0) / 2 + SHINE, ((box[3] - box[1]) / 2) * square + SHINE];
  const my = (box[1] + box[3]) / 2;
  w.bentGlass(art, Math.round(n * BAND_STEPS), color, glow, seed).rect(m - half, y - dy, m + half, y + dy, STAND, [-half / square, my - dy / square, half / square, my + dy / square]).stream('detail');
  const lamp = STAND + LAMP;
  const long = glows.reduce((s, g) => s + g.long * g.share, 0);
  const parts = Math.max(1, Math.round((x1 - x0) / 4));
  for (let i = 0; i < parts; i++) {
    const [a, b] = [x0 + ((x1 - x0) * (i + 0.05)) / parts, x0 + ((x1 - x0) * (i + 0.95)) / parts];
    tubeLight(w, [a, y, lamp], [b, y, lamp], color, glow, 0.026 * long * 0.85, { mode: 1 });
  }
}

/**
 * One length of bent glass, `stand` away from the wall and held by clips. Both ends turn back into electrodes in the wall.
 * Without gas it is dead.
 */
export function glassTube(w: MeshWriter, perches: readonly Perch[], stand: number, gas: Gas | null, r = 0.013): void {
  const lifted = perches.map((p) => off(p, stand));
  if (perches.length === 2) return rod(w, lifted[0]!, lifted[1]!, perches[0]!.out, gas);
  const last = perches.length - 1;
  const b = Math.min(BEND, stand * 0.6);
  const turn = (i: number, next: number): V3[] => {
    const along = toward(lifted[i]!, lifted[next]!);
    return [off(perches[i]!, 0.01), ...[0, 0.79, 1.57].map((t) => shift(off(perches[i]!, stand - b + b * Math.sin(t)), along, b * (1 - Math.cos(t))))];
  };
  w.stream('detail').surface(gas ? Mat.neon : Mat.plastic, gas?.color ?? 0x9a958c, gas ? { glow: gas.glow, seed: gas.seed } : { wear: 0.7 });
  w.tube([...turn(0, 1), ...lifted.slice(1, -1), ...turn(last, last - 1).reverse()], r, 5);
  w.surface(Mat.rubber, 0x1a1a1b, { wear: 0.6 });
  for (const i of [0, last]) w.tube([perches[i]!.foot, off(perches[i]!, Math.max(0.02, (stand - b) * 0.75))], r * 1.9, 5);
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
    w.tube([here.foot, off(here, stand - r)], 0.006, 4).tube([shift(on, along, -0.007), shift(on, along, 0.007)], r * 1.25, 5);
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
