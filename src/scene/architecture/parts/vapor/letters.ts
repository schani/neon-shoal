import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { face } from '../common';
import { lit } from './look';

/** Strokes on a grid 4 wide and 6 high. */
const GLYPHS: Record<string, readonly (readonly number[])[]> = {
  A: [[0, 0, 0, 4, 1.2, 6, 2.8, 6, 4, 4, 4, 0], [0, 2.4, 4, 2.4]],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  D: [[0, 0, 0, 6, 2.6, 6, 4, 4.6, 4, 1.4, 2.6, 0, 0, 0]],
  E: [[4, 6, 0, 6, 0, 0, 4, 0], [0, 3, 3, 3]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  I: [[0, 0, 0, 6]],
  L: [[0, 6, 0, 0, 3.6, 0]],
  M: [[0, 0, 0, 6, 2.5, 2.4, 5, 6, 5, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1.2, 0, 0, 1.4, 0, 4.6, 1.2, 6, 2.8, 6, 4, 4.6, 4, 1.4, 2.8, 0, 1.2, 0]],
  P: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 3.6, 3, 2.6, 0, 2.6]],
  R: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.8, 0, 2.8], [2, 2.8, 4, 0]],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3.2, 3, 2.8, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
  T: [[0, 6, 4, 6], [2, 6, 2, 0]],
  U: [[0, 6, 0, 1.2, 1.2, 0, 2.8, 0, 4, 1.2, 4, 6]],
  V: [[0, 6, 2, 0, 4, 6]],
  X: [[0, 0, 4, 6], [0, 6, 4, 0]],
  Y: [[0, 6, 2, 3, 4, 6], [2, 3, 2, 0]],
};
const GAP = 1.7;
const wide = (ch: string): number => Math.max(...GLYPHS[ch]!.flatMap((s) => s.filter((_, i) => i % 2 === 0)));

/** Width of a word whose letters are `height` tall. */
export const wordWidth = (word: string, height: number): number => ([...word].reduce((a, ch) => a + wide(ch) + GAP, -GAP) * height) / 6;

export interface LetterLook {
  paint: number;
  lamp: number;
  seed: number;
  /** Share of letters whose tube still burns. */
  alive?: number;
  /** Read from top to bottom. */
  upright?: boolean;
}

/** Sheet-steel channel letters with a glass tube in each, centred on x with their feet at y. */
export function steelLetters(w: MeshWriter, word: string, x: number, y: number, z: number, height: number, { paint, lamp, seed, alive = 0.85, upright = false }: LetterLook): void {
  const u = height / 6;
  const t = height * 0.085;
  const deep = Math.max(0.05, height * 0.13);
  let cx = x - wordWidth(word, height) / 2;
  let cy = y + (upright ? (word.length - 1) * height * 1.22 : 0);
  let burning = 0;
  w.stream('detail');
  [...word].forEach((ch, i) => {
    if (upright) cx = x - (wide(ch) * u) / 2;
    const on = hash(Math.round(seed * 4096), i, 77) < alive;
    if (on) burning++;
    for (const s of GLYPHS[ch]!) {
      w.surface(Mat.chippedPaint, paint, { wear: 0.85 });
      for (let j = 0; j + 3 < s.length; j += 2) {
        const [ax, ay, bx, by] = [cx + s[j]! * u, cy + s[j + 1]! * u, cx + s[j + 2]! * u, cy + s[j + 3]! * u];
        const l = Math.hypot(bx - ax, by - ay);
        w.push().translate(ax, ay, z).rotate('z', Math.atan2(by - ay, bx - ax)).box(-t, -t, 0, l + t, t, deep, '').pop();
      }
      if (on) lit(w, lamp, 0.5);
      else w.surface(Mat.plastic, 0x8d8a84, { wear: 0.6 });
      const path = [];
      for (let j = 0; j < s.length; j += 2) path.push([cx + s[j]! * u, cy + s[j + 1]! * u, z + deep + 0.02] as const);
      w.tube(path, Math.max(0.011, height * 0.022), 4);
    }
    if (upright) cy -= height * 1.22;
    else cx += (wide(ch) + GAP) * u;
  });
  const [hw, hh] = upright ? [height * 0.35, (word.length * height * 1.22) / 2] : [wordWidth(word, height) / 2, height / 2];
  if (burning) face(w, x - hw, y, x + hw, y + hh * 2, z + deep + 0.06, lamp, 0.5, (0.1 * burning) / word.length);
}
