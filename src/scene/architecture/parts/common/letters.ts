import type { MeshWriter } from '../../../../engine';
import { type Cut, TYPEFACES } from './typefaces';

/** poster: heavy and narrow, for paint and loose letters. plain: narrow with soft corners, for companies and services. deco: wide and round, for hotels. */
export type Typeface = keyof typeof TYPEFACES;
type P2 = readonly [number, number];

const cutOf = (face: Typeface, ch: string): Cut | undefined => (TYPEFACES[face] as Record<string, Cut>)[ch];
const SPACE = 0.26;

/** Whether there is such a letter. */
export const hasLetter = (ch: string): boolean => cutOf('poster', ch) !== undefined;
/** Width of a line with capitals `tall` metres high; `air` is added between letters, as a share of that. */
export const lineWidth = (text: string, tall: number, face: Typeface, air = 0): number =>
  [...text].reduce((sum, ch) => sum + ((cutOf(face, ch)?.[0] ?? SPACE * 1000) / 1000 + air) * tall, -air * tall);

/** Face of a letter `tall` metres high, its box beginning at x and its foot at y, in the current surface. */
export function letterFace(w: MeshWriter, face: Typeface, ch: string, x: number, y: number, tall: number, z: number): void {
  const cut = cutOf(face, ch);
  if (!cut) return;
  const k = tall / 1000;
  let first = -1;
  for (const line of cut[1])
    for (let i = 0; i < line.length; i += 2) {
      const [px, py] = [line[i]! * k, line[i + 1]! * k];
      const v = w.vertex(x + px, y + py, z, 0, 0, 1, px, py);
      if (first < 0) first = v;
    }
  for (let i = 0; i < cut[2].length; i += 3) w.tri(first + cut[2][i]!, first + cut[2][i + 1]!, first + cut[2][i + 2]!);
}

/** Outlines of a letter, `inset` metres inside its edge: clockwise round it, the other way round its holes. */
export function letterEdges(face: Typeface, ch: string, x: number, y: number, tall: number, inset = 0): P2[][] {
  const k = tall / 1000;
  return (cutOf(face, ch)?.[1] ?? []).map((line) => {
    const n = line.length / 2;
    const at = (i: number): P2 => [x + line[((i + n) % n) * 2]! * k, y + line[((i + n) % n) * 2 + 1]! * k];
    if (!inset) return Array.from({ length: n }, (_, i) => at(i));
    return Array.from({ length: n }, (_, i): P2 => {
      const [a, p, b] = [at(i - 1), at(i), at(i + 1)];
      const [la, lb] = [Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
      const [ax, ay, bx, by] = [(p[1] - a[1]) / la, (a[0] - p[0]) / la, (b[1] - p[1]) / lb, (p[0] - b[0]) / lb];
      const spread = inset / Math.max(0.4, 1 + ax * bx + ay * by);
      return [p[0] + (ax + bx) * spread, p[1] + (ay + by) * spread];
    });
  });
}

/** Rim of a letter from depth z0 out to z1. `inner` shows the inside of an open one too. */
export function letterRim(w: MeshWriter, face: Typeface, ch: string, x: number, y: number, tall: number, z0: number, z1: number, inner = false): void {
  for (const line of letterEdges(face, ch, x, y, tall))
    line.forEach(([ax, ay], i) => {
      const [bx, by] = line[(i + 1) % line.length]!;
      w.quad([ax, ay, z1], [bx, by, z1], [bx, by, z0], [ax, ay, z0]);
      if (inner) w.quad([bx, by, z1], [ax, ay, z1], [ax, ay, z0], [bx, by, z0]);
    });
}

/** Calls `draw` with every letter of a line centred on x, and where its box begins. */
export function setLine(text: string, x: number, tall: number, face: Typeface, air: number, draw: (ch: string, x: number, i: number) => void): void {
  let left = x - lineWidth(text, tall, face, air) / 2;
  [...text].forEach((ch, i) => {
    if (ch !== ' ') draw(ch, left, i);
    left += lineWidth(ch, tall, face) + air * tall;
  });
}

/** A line of flat letters centred on x, in the current surface. */
export function printLine(w: MeshWriter, text: string, x: number, y: number, tall: number, z: number, face: Typeface = 'plain', air = 0): void {
  setLine(text, x, tall, face, air, (ch, at) => letterFace(w, face, ch, at, y, tall, z));
}
