import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { letterEdges, letterFace, letterRim, lineWidth, mixColor, setLine, tubeLight } from '../common';

const AIR = 0.08;
/** Width of a word whose letters are `height` tall. */
export const wordWidth = (word: string, height: number): number => lineWidth(word, height, 'deco', AIR);

export interface LetterLook {
  paint: number;
  lamp: number;
  seed: number;
  /** Share of letters whose tube still burns. */
  alive?: number;
}

/** Open letters of sheet steel, a glass tube bent along the inside of each, centred on x with their feet at y. */
export function steelLetters(w: MeshWriter, word: string, x: number, y: number, z: number, height: number, { paint, lamp, seed, alive = 0.85 }: LetterLook): void {
  const deep = Math.max(0.05, height * 0.13);
  const bore = Math.max(0.006, height * 0.014);
  let burning = 0;
  w.stream('detail');
  setLine(word, x, height, 'deco', AIR, (ch, left, i) => {
    const on = hash(Math.round(seed * 4096), i, 77) < alive;
    if (on) burning++;
    w.surface(Mat.chippedPaint, paint, { wear: 0.85 });
    letterRim(w, 'deco', ch, left, y, height, z, z + deep, true);
    w.surface(Mat.chippedPaint, mixColor(paint, 0xd8d2c4, 0.5), { wear: 0.8 });
    letterFace(w, 'deco', ch, left, y, height, z + 0.008);
    if (on) w.surface(Mat.neon, lamp, { glow: 0.6 });
    else w.surface(Mat.plastic, 0x8d8a84, { wear: 0.6 });
    for (const line of letterEdges('deco', ch, left, y, height, height * 0.06)) {
      const front = z + deep * 0.72;
      const glass = line.map(([px, py]) => [px, py, front] as const);
      // From one electrode round to the other, beside it.
      const [a, b] = [line[0]!, line[1]!];
      const gap = Math.min(0.4, (0.02 * height) / Math.hypot(b[0] - a[0], b[1] - a[1]));
      const start = [a[0] + (b[0] - a[0]) * gap, a[1] + (b[1] - a[1]) * gap] as const;
      w.tube([[...start, z], [...start, front], ...glass.slice(1), glass[0]!, [a[0], a[1], z]], bore, 5);
    }
  });
  if (!burning) return;
  const half = wordWidth(word, height) / 2;
  const share = burning / word.length;
  // It lights the letters' own insides, and the wall.
  tubeLight(w, [x - half, y + height / 2, z + deep + 0.1], [x + half, y + height / 2, z + deep + 0.1], lamp, 0.5, 0.12 * height * share);
  if (half > height * 0.5) w.stream('holo').surface(Mat.neon, lamp, { glow: 0.3 * Math.sqrt(share) }).halo([[x - half + height * 0.4, y + height / 2, z + deep], [x + half - height * 0.4, y + height / 2, z + deep]], height * 1.3).stream('detail');
}
