import { hash } from '../../../model';
import { NEON_ART, type NeonDrawing } from './neonLines';

/** Drawings in bent glass: figures, names in script, and bands that repeat along a façade. */
export type NeonName = keyof typeof NEON_ART;
const drawing = (n: NeonName): NeonDrawing => NEON_ART[n];
const NAMES = Object.keys(NEON_ART) as NeonName[];
const sorted = (kind: NeonDrawing['kind']): readonly NeonName[] => NAMES.filter((n) => drawing(n).kind === kind);
export const NEON_FIGURES = sorted('figure');
export const NEON_WORDS = sorted('word');
export const NEON_NAMES = sorted('name');
export const NEON_BANDS = sorted('band');

/** Drawings that need no picture: a straight tube, and a ring. Their uv is in metres from the middle. */
export const NEON_ROD = 255;
export const NEON_HOOP = 254;
/** Metres in one step of a rod's length or a ring's radius. */
export const ROD_STEP = 0.02;
/** Steps in a square of a band. */
export const BAND_STEPS = 16;
/** Radius of the glass, and how far it stands from the wall. */
export const GLASS = 0.013;
export const STAND = 0.09;

export interface NeonSheet {
  /** Where a drawing is: its layer and its first channel there, one for each group of tubes. */
  places: readonly { layer: number; first: number }[];
  layers: number;
}
export const NEON_SHEET: NeonSheet = (() => {
  const used: number[] = [];
  const places = NAMES.map((n) => {
    const need = drawing(n).groups.length;
    const fit = used.findIndex((u) => u + need <= 4);
    const layer = fit < 0 ? used.push(0) - 1 : fit;
    const first = used[layer]!;
    used[layer] = first + need;
    return { layer, first };
  });
  return { places, layers: used.length };
})();
export const NEON_DRAWINGS: readonly NeonDrawing[] = NAMES.map(drawing);

/** Straight pieces of a line given as control points, ends as x, y, x, y. */
export function bend(line: readonly number[], per = 7): number[] {
  const n = line.length / 2;
  const at = (i: number, k: number): number => (i < 0 ? 2 * line[k]! - line[2 + k]! : i >= n ? 2 * line[2 * n - 2 + k]! - line[2 * n - 4 + k]! : line[2 * i + k]!);
  const out: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const p = [at(i - 1, 0), at(i - 1, 1), at(i, 0), at(i, 1), at(i + 1, 0), at(i + 1, 1), at(i + 2, 0), at(i + 2, 1)] as const;
    if (p[2] === p[4] && p[3] === p[5]) continue;
    const on = (t: number, k: 0 | 1): number => 0.5 * (2 * p[2 + k]! + (p[4 + k]! - p[k]!) * t + (2 * p[k]! - 5 * p[2 + k]! + 4 * p[4 + k]! - p[6 + k]!) * t * t + (3 * p[2 + k]! - p[k]! - 3 * p[4 + k]! + p[6 + k]!) * t * t * t);
    for (let j = 0; j < per; j++) out.push(on(j / per, 0), on(j / per, 1), on((j + 1) / per, 0), on((j + 1) / per, 1));
  }
  return out;
}

/** What the scene has to know of a drawing, on a square of 1. */
export interface NeonShape {
  art: number;
  box: readonly [x0: number, y0: number, x1: number, y1: number];
  /** Its tubes by colour, none for that of the house: how long they are, the share of time they burn, and the box around them. */
  glows: readonly { group: number; color: number | undefined; long: number; share: number; box: readonly [number, number, number, number] }[];
}
const shapes = new Map<NeonName, NeonShape>();
export function neonShape(name: NeonName): NeonShape {
  const known = shapes.get(name);
  if (known) return known;
  const { box, groups, steps } = drawing(name);
  const shape: NeonShape = {
    art: NAMES.indexOf(name),
    box: box.map((v) => v / 1000) as unknown as NeonShape['box'],
    glows: groups.map((g, group) => {
      const p = g.lines.flatMap((l) => bend(l, 2));
      let long = 0;
      const b: [number, number, number, number] = [1e4, 1e4, -1e4, -1e4];
      for (let i = 0; i < p.length; i += 4) {
        long += Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!);
        for (const k of [0, 2]) (b[0] = Math.min(b[0], p[i + k]!)), (b[1] = Math.min(b[1], p[i + k + 1]!)), (b[2] = Math.max(b[2], p[i + k]!)), (b[3] = Math.max(b[3], p[i + k + 1]!));
      }
      const lit = Array.from({ length: steps }, (_, i) => (g.on >> i) & 1).reduce((s, v) => s + v, 0);
      return { group, color: g.color, long: long / 1000, share: lit / steps, box: b.map((v) => v / 1000) as unknown as NeonShape['box'] };
    }),
  };
  shapes.set(name, shape);
  return shape;
}

const showing: { x: number; z: number; name: NeonName }[] = [];
/** Metres within which a drawing is not repeated, and how far one sign reaches. */
const APART = 100;
const SIGN = 1.2;
/** Signs remembered: more than hang in view of one another. */
const KNOWN = 90;
/** All signs are taken down: another town is built. */
export const forgetNeon = (): void => void showing.splice(0);

/**
 * Drawing for the sign at x, z out of `choice`, best first by `suits`: never one that hangs less than 100 m away. A place keeps its own.
 * Null if all of them do.
 */
export function neonAt(x: number, z: number, choice: readonly NeonName[], suits: (n: NeonName) => number): NeonName | null {
  const away = (s: { x: number; z: number }): number => Math.hypot(s.x - x, s.z - z);
  const known = showing.findIndex((s) => away(s) < SIGN);
  const [here] = known < 0 ? [] : showing.splice(known, 1);
  const free = here && choice.includes(here.name) ? [here.name] : choice.filter((n) => showing.every((s) => s.name !== n || away(s) >= APART));
  if (!free.length) return null;
  const score = (n: NeonName): number => suits(n) + 0.3 * hash(Math.round(x * 2), Math.round(z * 2), NAMES.indexOf(n));
  const name = free.reduce((a, b) => (score(b) > score(a) ? b : a));
  showing.push({ x, z, name });
  if (showing.length > KNOWN) showing.shift();
  return name;
}
