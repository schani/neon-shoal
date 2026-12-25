import { linear } from '../../geometry/meshWriter';
import { packSigns, SIGN_SIZE } from './pack';
import { SIGN_LIGHT } from './signLight';
import { SIGN_SHAPES, type SignKind, type SignShape, SIGNS, type SignTag } from './signList';

export type { SignKind, SignShape, SignTag } from './signList';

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
      const nits = luminance ? luminance / (0.2126 * r + 0.7152 * g + 0.0722 * b) : 0;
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

/** Deterministic sign for a 0..1 seed. A colour narrows the choice to the closest third; tags and kinds restrict it while any sign has them. */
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
      list = [...list].sort((a, b) => off(a) - off(b)).slice(0, Math.max(6, Math.ceil(list.length / 3)));
    }
    found = list;
    picks.set(key, found);
  }
  return found[Math.floor(seed * found.length) % found.length]!;
};
