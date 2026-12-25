import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { GLYPHS, glyphWidth } from '../common/glyphs';
import type { Building } from '../common/variety';
import { COOL, dark, lit, metal } from './look';
import type { Front } from './shaft';

type P2 = readonly [x: number, y: number];

const COLORS = [COOL, 0xffffff, 0xffd9a0, 0xff5038, 0x8fc4ff, 0xffffff] as const;

/** Piece of a mark: its face, counter-clockwise, and which of its edges have sheet metal behind them. */
interface Plate {
  face: readonly [P2, P2, P2, P2];
  edges: readonly number[];
}

const ALL = [0, 1, 2, 3];
const plate = (...face: Plate['face']): Plate => ({ face, edges: ALL });
const slab = (x0: number, y0: number, x1: number, y1: number, lean = 0): Plate => plate([x0 + y0 * lean, y0], [x1 + y0 * lean, y0], [x1 + y1 * lean, y1], [x0 + y1 * lean, y1]);

/** Part of a ring from angle a over `turn`, both in turns. */
function ring(r0: number, r1: number, a: number, turn: number, x = 0, y = 0): Plate[] {
  const n = Math.max(3, Math.round(turn * 22));
  const at = (i: number, r: number): P2 => [x + Math.cos((a + (turn * i) / n) * Math.PI * 2) * r, y + Math.sin((a + (turn * i) / n) * Math.PI * 2) * r];
  return Array.from({ length: n }, (_, i): Plate => ({ face: [at(i, r0), at(i, r1), at(i + 1, r1), at(i + 1, r0)], edges: r0 ? [1, 3] : [1] }));
}

/** What a company thinks of itself, in a square from −1 to 1. */
function device(r: (salt: number) => number): Plate[] {
  const t = 0.16 + 0.16 * r(1);
  switch (Math.floor(r(0) * 6)) {
    case 0: {
      // An open ring round a core.
      const c = 0.24 + 0.2 * r(2);
      return [...ring(1 - 1.4 * t, 1, r(3), 0.62 + 0.3 * r(4)), ...ring(0, c, 0, 1)];
    }
    case 1: {
      const n = 3 + Math.floor(3 * r(2));
      const lean = 0.35 * (r(3) - 0.5);
      return Array.from({ length: n }, (_, i) => {
        const x = -0.9 + (1.8 * i) / n;
        const high = r(4) < 0.5 ? 0.5 + (1.5 * (i + 1)) / n : 0.8 + 1.2 * r(5 + i);
        return slab(x, -1, x + 1.8 / n - 0.13, -1 + high, lean);
      });
    }
    case 2: {
      const n = 2 + Math.floor(2 * r(2));
      const s = r(3) < 0.5 ? 1 : -1;
      return Array.from({ length: n }, (_, i) => {
        const y = -0.75 + (1.3 * i) / n;
        const [a, b] = [y, y + t * 1.5];
        return s > 0
          ? [plate([-0.95, a], [0, a + 0.5], [0, b + 0.5], [-0.95, b]), plate([0, a + 0.5], [0.95, a], [0.95, b], [0, b + 0.5])]
          : [plate([-0.95, a + 0.5], [0, a], [0, b], [-0.95, b + 0.5]), plate([0, a], [0.95, a + 0.5], [0.95, b + 0.5], [0, b])];
      }).flat();
    }
    case 3: {
      const out: Plate[] = [];
      for (let i = 0; i < 9; i++) {
        const [x, y] = [((i % 3) - 1) * 0.7, (Math.floor(i / 3) - 1) * 0.7];
        if (r(10 + i) < 0.66 || i === 4) out.push(...(r(2) < 0.5 ? ring(0, 0.27, 0, 1, x, y) : [slab(x - 0.27, y - 0.27, x + 0.27, y + 0.27)]));
      }
      return out;
    }
    case 4: {
      // Half a disc over its own reflection.
      const n = 2 + Math.floor(3 * r(2));
      return [...ring(r(3) < 0.5 ? 0 : 0.5, 1, 0, 0.5), ...Array.from({ length: n }, (_, i) => {
        const [y, half] = [-0.16 - (0.8 * i) / n, 0.98 - (0.66 * (i + 1)) / n];
        return slab(-half, y - 0.36 / n - 0.06, half, y);
      })];
    }
    default: {
      // Two angles that hold each other.
      const g = 0.1 + 0.25 * r(2);
      return [slab(-1, -1, -1 + 1.6 * t, 1), slab(-1 + 1.6 * t, -1, g, -1 + 1.6 * t), slab(1 - 1.6 * t, -1, 1, 1), slab(-g, 1 - 1.6 * t, 1 - 1.6 * t, 1)];
    }
  }
}

/** The owner's mark, `size` metres high, on rails before the wall at depth z: lit from inside, or bare steel. */
export function mark(w: MeshWriter, { d: { b }, k }: Front, x: number, y: number, size: number, z: number, on: boolean): void {
  const r = (salt: number) => hash(b.id, salt, 720);
  const s = size / 2;
  const plates = device(r);
  const front = z + 0.22;
  dark(w);
  for (const e of [-0.45, 0.45]) w.box(x - s, y + s + e * s - 0.04, z, x + s, y + s + e * s + 0.04, z + 0.08, 'k');
  if (on) lit(w, COLORS[Math.floor(r(30) * COLORS.length)]!, 0.62);
  else metal(w, k);
  const at = ([u, v]: P2, d: number) => [x + u * s, y + s + v * s, d] as const;
  for (const { face: [a, q, c, e] } of plates) w.quad(at(a, front), at(q, front), at(c, front), at(e, front));
  dark(w);
  for (const { face, edges } of plates)
    for (const i of edges) {
      const [a, q] = [face[i]!, face[(i + 1) % 4]!];
      w.quad(at(a, z + 0.08), at(q, z + 0.08), at(q, front), at(a, front));
    }
}

const HEADS = ['VAL', 'ORI', 'TEN', 'NOR', 'CEL', 'HAD', 'ARC', 'MER', 'SOL', 'LUM', 'DYN', 'OCT', 'CYR', 'HEL', 'NAC', 'TOR', 'SYN', 'ALT', 'ERE', 'DEL', 'UNI', 'STR'];
const TAILS = ['ON', 'IA', 'EX', 'ENT', 'IS', 'UM', 'ACE', 'OR', 'ADA', 'ICOR', 'YS', 'ANT', 'ARIS', 'OX', 'IDE', 'EON'];

/** What the owner of a building trades as, and tenant number i. */
export const nameOf = (b: Building, i = 0): string => HEADS[Math.floor(b.rnd(155 + i * 1000) * HEADS.length)]! + TAILS[Math.floor(b.rnd(156 + i * 1000) * TAILS.length)]!;

/** The owner's name, see `letters`. */
export const word = (w: MeshWriter, f: Front, x: number, y: number, tall: number, most: number, z: number, thick?: number): void => letters(w, f, nameOf(f.d.b), x, y, tall, most, z, thick);

/** Steel letters `tall` metres high, centred on x with their feet at y and at most `most` wide, their faces at depth z. Far from the eye they need no thickness. */
export function letters(w: MeshWriter, { d: { b } }: Front, text: string, x: number, y: number, tall: number, most: number, z: number, thick = 0.035): void {
  const name = [...text];
  const gap = 1.7 + 2.5 * b.rnd(157);
  const length = name.reduce((sum, ch) => sum + glyphWidth(ch) + gap, -gap);
  const u = Math.min(tall / 6, most / length);
  const t = u * (0.36 + 0.3 * b.rnd(158));
  let left = x - (length * u) / 2;
  w.surface(Mat.steel, 0xb4b8ba, { wear: 0.3 });
  for (const ch of name) {
    for (const s of GLYPHS[ch]!)
      for (let i = 0; i + 3 < s.length; i += 2) {
        const [ax, ay, bx, by] = [left + s[i]! * u, y + s[i + 1]! * u, left + s[i + 2]! * u, y + s[i + 3]! * u];
        const l = Math.hypot(bx - ax, by - ay);
        const [dx, dy] = [((bx - ax) / l) * t, ((by - ay) / l) * t];
        const [p, q, r, o] = [[ax - dx + dy, ay - dy - dx], [bx + dx + dy, by + dy - dx], [bx + dx - dy, by + dy + dx], [ax - dx - dy, ay - dy + dx]] as const;
        const back = z - thick;
        w.quad([...p, z], [...q, z], [...r, z], [...o, z]);
        if (thick) w.quad([...p, back], [...q, back], [...q, z], [...p, z]).quad([...r, back], [...o, back], [...o, z], [...r, z]);
      }
    left += (glyphWidth(ch) + gap) * u;
  }
}
