import { Mat, type MeshWriter } from '../../../../engine';
import { letterFace, letterRim, lineWidth, setLine } from '../common/letters';
import type { Building } from '../common/variety';
import type { Front } from './shaft';

const HEADS = ['VAL', 'ORI', 'TEN', 'NOR', 'CEL', 'HAD', 'ARC', 'MER', 'SOL', 'LUM', 'DYN', 'OCT', 'CYR', 'HEL', 'NAC', 'TOR', 'SYN', 'ALT', 'ERE', 'DEL', 'UNI', 'STR'];
const TAILS = ['ON', 'IA', 'EX', 'ENT', 'IS', 'UM', 'ACE', 'OR', 'ADA', 'ICOR', 'YS', 'ANT', 'ARIS', 'OX', 'IDE', 'EON'];

/** What the owner of a building trades as. */
export const nameOf = (b: Building): string => HEADS[Math.floor(b.rnd(155) * HEADS.length)]! + TAILS[Math.floor(b.rnd(156) * TAILS.length)]!;

/** The owner's name, see `letters`. */
export const word = (w: MeshWriter, f: Front, x: number, y: number, tall: number, most: number, z: number, thick?: number): void => letters(w, f, nameOf(f.d.b), x, y, tall, most, z, thick);

/** Steel letters `tall` metres high, centred on x with their feet at y and at most `most` wide, their faces at depth z. Far from the eye they need no thickness, and no curves. */
export function letters(w: MeshWriter, { d: { b } }: Front, text: string, x: number, y: number, tall: number, most: number, z: number, thick = 0.035): void {
  const face = !thick ? 'poster' : b.rnd(158) < 0.6 ? 'plain' : tall < 0.7 ? 'poster' : 'deco';
  const air = 0.06 + 0.4 * b.rnd(157) ** 2;
  const size = Math.min(tall, (tall * most) / lineWidth(text, tall, face, air));
  w.surface(Mat.steel, 0xb4b8ba, { wear: 0.3 });
  setLine(text, x, size, face, air, (ch, left) => {
    letterFace(w, face, ch, left, y, size, z);
    if (thick) letterRim(w, face, ch, left, y, size, z - thick, z);
  });
}
