import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { face, glyphWidth as wide, GLYPHS } from '../common';
import { lit } from './look';

const GAP = 1.7;
/** Width of a word whose letters are `height` tall. */
export const wordWidth = (word: string, height: number): number => ([...word].reduce((a, ch) => a + (ch === ' ' ? 1.6 : wide(ch)) + GAP, -GAP) * height) / 6;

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
