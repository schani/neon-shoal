import { TURNS } from '../../../model';
import { linear } from '../../geometry/meshWriter';
import { packSigns, SIGN_SIZE } from './pack';
import { SIGN_LIGHT } from './signLight';
import { SIGN_SHAPES, type SignKind, type SignShape, SIGNS, type SignTag } from './signList';
import { curtain, type Letter, type SetShape, typeset } from './typeset';

export type { SignKind, SignShape, SignTag } from './signList';
export { type SetShape, STEPS } from './typeset';

/** One sign in the texture arrays. */
export interface SignSlot {
  id: string;
  kind: SignKind;
  tags: readonly SignTag[];
  /** [u0, v0, u1, v1] with v up; u also carries the layer. */
  uv: readonly [number, number, number, number];
  /** Width / height. */
  aspect: number;
  /** Colour of the light it sheds, sRGB, and the `power` that goes with it in a rect light at glow 0.42; 0 for paint and cloth. */
  color: number;
  nits: number;
  /** A sign set from single letters: these instead of `uv`, on a board of this colour. */
  letters?: readonly Letter[];
  board?: number;
}

const RECTS = packSigns(SIGNS);
export const SIGN_LAYERS = 1 + Math.max(...RECTS.map((r) => r.layer));

const MARGIN = 3;
export const SIGN_SLOTS = Object.fromEntries(
  SIGN_SHAPES.map((shape) => [
    shape,
    SIGNS.flatMap((s, i): SignSlot[] => {
      if (s.shape !== shape) return [];
      const { layer, x, y } = RECTS[i]!;
      const [color, luminance] = SIGN_LIGHT[s.id] ?? [0xffffff, 0];
      const [r, g, b] = linear(color);
      const nits = luminance && luminance / (0.2126 * r + 0.7152 * g + 0.0722 * b);
      const u = (v: number) => layer * 2 + v / SIGN_SIZE;
      const v = (y: number) => 1 - y / SIGN_SIZE;
      return [{ id: s.id, kind: s.kind, tags: s.tags, uv: [u(x + MARGIN), v(y + s.h - MARGIN), u(x + s.w - MARGIN), v(y + MARGIN)], aspect: s.w / s.h, color, nits }];
    }),
  ]),
) as unknown as Record<SignShape, readonly SignSlot[]>;

export interface SignWish {
  /** Preferred colour of the light, sRGB. */
  color?: number;
  tags?: readonly SignTag[];
  kinds?: readonly SignKind[];
}

const chroma = (c: number): [number, number, number] => {
  const rgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const m = Math.max(1, ...rgb);
  return rgb.map((v) => v / m) as [number, number, number];
};
const picks = new Map<string, readonly SignSlot[]>();

/** Deterministic sign for a 0..1 seed. A colour narrows the choice to the closer half; tags and kinds restrict it while any sign has them. */
export const signSlot = (shape: SignShape, seed: number, { color, tags, kinds }: SignWish = {}): SignSlot => {
  const key = `${shape} ${color} ${tags} ${kinds}`;
  let found = picks.get(key);
  if (!found) {
    let list = SIGN_SLOTS[shape];
    for (const fits of [(s: SignSlot) => !kinds || kinds.includes(s.kind), (s: SignSlot) => !tags || s.tags.some((t) => tags.includes(t))]) {
      const some = list.filter(fits);
      if (some.length) list = some;
    }
    if (color !== undefined && list.length > 6) {
      const want = chroma(color);
      const off = (s: SignSlot) => chroma(s.color).reduce((d, v, i) => d + (v - want[i]!) ** 2, 0) + (s.nits ? 0 : 0.4);
      list = [...list].sort((a, b) => off(a) - off(b)).slice(0, Math.max(6, Math.ceil(list.length / 2)));
    }
    found = list;
    picks.set(key, found);
  }
  return found[Math.floor(seed * found.length) % found.length]!;
};

/** Letters lie behind the drawn signs. */
const placed = ([u0, v0, u1, v1]: SignSlot['uv']): SignSlot['uv'] => [u0 + SIGN_LAYERS * 2, v0, u1 + SIGN_LAYERS * 2, v1];
/** Door curtain number `n`, see `curtain`. */
export const curtainOf = (...of: Parameters<typeof curtain>): ReturnType<typeof curtain> => {
  const made = curtain(...of);
  return { ...made, uvs: made.uvs.map(placed) };
};

/** Drawn signs that take part in `signOf`, and at which step: shopfronts at the first, blades and squares at the second. */
const HEROES: Record<SetShape, readonly [step: number, first: number]> = { wide: [0, 0], tall: [1, 0], icon: [1, SIGN_SLOTS.tall.length] };

/**
 * Sign for a place that is number `n` = turn + TURNS × step, see `turnsOf`: no two numbers show the same one, up to TURNS × STEPS.
 * The first two steps hold the drawn signs, each on one turn; everybody else's are set from letters.
 */
export function signOf(shape: SetShape, n: number, wish: SignWish = {}): SignSlot {
  const [step, first] = HEROES[shape];
  const hero = SIGN_SLOTS[shape][n - step * TURNS - first];
  if (hero && (!wish.kinds || wish.kinds.includes(hero.kind)) && (!wish.tags || hero.tags.some((t) => wish.tags!.includes(t)))) return hero;
  const set = typeset(shape, n, wish);
  const letters = set.letters.map((l) => ({ ...l, uv: placed(l.uv) }));
  return { ...set, letters, uv: letters[0]!.uv };
}
