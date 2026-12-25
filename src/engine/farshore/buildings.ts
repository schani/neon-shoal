import { type Kit, type Paint, type Random, Skin } from './kit';
import { lengthOf } from './names';

export const plain = (tint: number, seed = 0.5): Paint => ({ skin: Skin.plain, tint, seed });
export const lamp = (tint: number, strength = 0.6, beat = 0): Paint => ({ skin: Skin.lamp, tint, seed: strength, beat });
export const RED = lamp(0xff2a14, 0.35, 0.5);
export const SODIUM = 0xffa04c;
export const COLD = 0xdcecff;
export const pick = <T>(rnd: Random, list: readonly T[]): T => list[Math.floor(rnd() * list.length) % list.length]!;
export const span = (rnd: Random, from: number, to: number): number => from + rnd() * (to - from);

const ROOF = [0x5d5c58, 0x6d6a63, 0x4d5150, 0x77726a] as const;
const STEEL = 0x8d8f8c;

export interface Block {
  a: number;
  b: number;
  w: number;
  d: number;
  y: number;
  h: number;
  paint: Paint;
}

/** Stair heads, tanks, chillers and masts: what makes a roof line. */
export function clutter(k: Kit, rnd: Random, { a, b, w, d, y, h }: Block, tint: number): void {
  const top = y + h;
  const n = 1 + Math.floor(rnd() * Math.min(4, (w * d) / 160));
  for (let i = 0; i < n; i++) {
    const [p, q] = [a + (rnd() - 0.5) * (w - 6), b + (rnd() - 0.5) * (d - 5)];
    const kind = rnd();
    if (kind < 0.55) k.box(p, q, span(rnd, 3, 7), span(rnd, 2.6, 5), top, top + span(rnd, 2.2, 5), plain(tint, rnd()));
    else if (kind < 0.8) k.drum(p, q, 1.5, 1.5, top, top + span(rnd, 2, 3.4), plain(0x9a9c98, rnd()), undefined, 8);
    else k.box(p, q, 0.5, 0.5, top, top + span(rnd, 7, 15), plain(STEEL));
  }
}

/** House on a rectangle, with its roof and what stands on it. */
export function house(k: Kit, rnd: Random, o: Block): void {
  const roof = plain(pick(rnd, ROOF), rnd());
  k.box(o.a, o.b, o.w, o.d, o.y, o.y + o.h, o.paint, roof);
  clutter(k, rnd, o, o.paint.skin === Skin.glass ? 0x4a4e52 : o.paint.tint);
}

/** Slab, cross or pair of flats on a podium of shops. */
export function flats(k: Kit, rnd: Random, o: Block): void {
  const { a, b, w, d, y, h, paint } = o;
  const roof = plain(pick(rnd, ROOF), rnd());
  const podium = span(rnd, 6, 11);
  k.box(a, b, w + 5, d + 5, y, y + podium, { skin: Skin.offices, tint: 0x8a867c, seed: rnd() }, roof);
  const foot = y + podium;
  if (rnd() < 0.45 && h > 45) {
    // A cross: wings round a core, so that light and shade fold.
    const [t, u] = [w * 0.36, d * 0.4];
    k.box(a, b, w, t, foot, y + h, paint, roof);
    k.box(a, b, u, d * 1.25, foot, y + h - 3, { ...paint, seed: rnd() }, roof);
    k.box(a, b, t * 0.8, t * 0.8, y + h, y + h + 6, plain(paint.tint), roof);
  } else {
    k.box(a, b, w, d, foot, y + h, paint, roof);
    // Lift towers break the slab.
    const n = w > 34 ? 2 : 1;
    for (let i = 0; i < n; i++) k.box(a + (n === 1 ? 0 : (i - 0.5) * w * 0.55), b, 6, d + 2.4, foot, y + h + 5, plain(paint.tint, rnd()), roof);
  }
  clutter(k, rnd, o, paint.tint);
}

/** Office tower: plain, stepping back, or two slabs of different height, some with a spire. */
export function tower(k: Kit, rnd: Random, o: Block): void {
  const { a, b, w, d, y, h, paint } = o;
  const roof = plain(0x46494b, rnd());
  const podium = span(rnd, 9, 18);
  k.box(a, b, w + 9, d + 9, y, y + podium, { skin: Skin.offices, tint: 0x6f7274, seed: rnd() }, roof);
  const foot = y + podium;
  const top = y + h;
  const kind = rnd();
  if (kind < 0.35) {
    const [m, n] = [foot + (top - foot) * span(rnd, 0.45, 0.62), foot + (top - foot) * span(rnd, 0.76, 0.88)];
    k.box(a, b, w, d, foot, m, paint, roof);
    k.box(a, b, w * 0.8, d * 0.8, m, n, paint, roof);
    k.box(a, b, w * 0.58, d * 0.58, n, top, paint, roof);
  } else if (kind < 0.65) {
    const cut = span(rnd, 0.35, 0.6);
    k.box(a - w * (0.5 - cut / 2), b, w * cut, d, foot, top, paint, roof);
    k.box(a + (w * cut) / 2, b + d * 0.06, w * (1 - cut), d * 0.86, foot, foot + (top - foot) * span(rnd, 0.62, 0.86), { ...paint, seed: rnd() }, roof);
  } else {
    k.box(a, b, w, d, foot, top - 5, paint, roof);
    k.box(a, b, w * 0.88, d * 0.88, top - 5, top, plain(0x3c3f42), roof);
  }
  if (rnd() < 0.4) {
    const mast = span(rnd, 14, 34);
    k.drum(a, b, 1.1, 0.35, top, top + mast, plain(0xb8b9b6), undefined, 6);
    k.lamp(a, b, top + mast + 0.6, 1.2, RED);
  } else k.lamp(a + w * 0.2, b, top + 0.7, 1.1, { ...RED, beat: 0.3 + rnd() * 0.5 });
}

/** Name in lights, facing the bay from `y` up. */
export function sign(k: Kit, a: number, b: number, y: number, high: number, name: number, tint: number): void {
  k.panel(a, b, high * lengthOf(name), y, high, { skin: Skin.sign, tint, beat: name / 16 });
}

/** Lamps on masts every `step` metres. */
export function lamps(k: Kit, a0: number, a1: number, b: number, y: number, step: number, tint: number, high = 8, strength = 0.6): void {
  for (let a = a0 + step / 2; a < a1; a += step) {
    k.box(a, b, 0.4, 0.4, y, y + high, plain(0x5a5c5a));
    k.lamp(a, b - 0.6, y + high + 0.4, 0.9, lamp(tint, strength));
  }
}

/** Floodlight mast of a yard. */
export function mast(k: Kit, a: number, b: number, y: number, high: number): void {
  k.box(a, b, 1, 1, y, y + high, plain(STEEL));
  for (const e of [-1.4, 0, 1.4]) k.lamp(a + e, b, y + high + 0.7, 1.3, lamp(COLD, 1));
}

/** Lattice drawn as four corner posts with braces wide enough to be seen across the bay. */
function braced(k: Kit, p: readonly [number, number, number], q: readonly [number, number, number], size: number, paint: Paint, bays: number): void {
  const at = (t: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  const upright = Math.abs(q[1] - p[1]) > Math.hypot(q[0] - p[0], q[2] - p[2]);
  const s = size / 2;
  const off = ([a, y, b]: [number, number, number], e: number): [number, number, number] => (upright ? [a + e * s, y, b] : [a, y + e * s, b]);
  for (const e of [-1, 1]) k.beam(off(at(0), e), off(at(1), e), 0.7, 0.7, paint);
  for (let i = 0; i < bays; i++) k.beam(off(at(i / bays), i % 2 ? 1 : -1), off(at((i + 1) / bays), i % 2 ? -1 : 1), 0.45, 0.45, paint);
}

/** Ship-to-shore crane on the quay edge at `a`, its boom over the water or folded up. */
export function quayCrane(k: Kit, a: number, b: number, y: number, tint: number, folded: boolean, flood = 0.6): void {
  const paint: Paint = { ...plain(tint, 0.4), flood };
  const [front, back, half] = [b, b + 17, 9];
  const [sill, deck, apex] = [y + 11, y + 34, y + 53];
  for (const s of [-half, half]) {
    for (const e of [front, back]) k.box(a + s, e, 1.5, 1.7, y, deck, paint);
    k.beam([a + s, sill, front], [a + s, sill, back], 1.3, 1.6, paint);
    k.beam([a + s, deck, front], [a + s, deck, back], 1.3, 1.8, paint);
    k.beam([a + s, sill, back], [a + s, deck, front], 0.8, 0.8, paint);
    k.beam([a + s, deck, front], [a + s * 0.35, apex, front + 2], 1, 1, paint);
  }
  for (const e of [front, back]) {
    k.beam([a - half, sill, e], [a + half, sill, e], 1.2, 1.6, paint);
    k.beam([a - half, deck, e], [a + half, deck, e], 1.2, 1.8, paint);
  }
  k.beam([a - 4, apex, front + 2], [a + 4, apex, front + 2], 1.2, 1.2, paint);
  const tip: [number, number, number] = folded ? [a, deck + 44, front - 12] : [a, deck + 1, front - 44];
  k.beam([a, deck + 1, back + 16], [a, deck + 1, front], 2.6, 2.4, paint);
  k.beam([a, deck + 1, front], tip, 2.6, 2.2, paint);
  k.beam([a, apex, front + 2], [a, deck + 2, back + 14], 0.6, 0.6, paint);
  for (const t of [0.5, 0.95]) k.beam([a, apex, front + 2], [a, deck + 2 + (tip[1] - deck - 1) * t, front + (tip[2] - front) * t], 0.5, 0.5, paint);
  k.box(a, back + 7, 8, 11, deck + 2.4, deck + 7.6, { ...plain(0xb9bab4), flood });
  k.box(a + 3, front - (folded ? -3 : 9), 2.6, 3.2, deck - 3.4, deck - 0.4, { skin: Skin.offices, tint: 0xd8d8d0, seed: 0.9, flood });
  for (const s of [-half, half]) k.lamp(a + s, front - 0.8, deck - 1.4, 1, lamp(COLD, 0.8));
  k.lamp(a, front + 2, apex + 1.2, 1.1, RED);
}

/** Tower crane with a luffing or a level jib. */
export function towerCrane(k: Kit, a: number, b: number, y: number, high: number, turn: number, luff: number, tint: number): void {
  const paint = plain(tint);
  braced(k, [a, y, b], [a, y + high, b], 2.6, paint, Math.round(high / 5));
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const reach = high * 0.75 + 14;
  const tip: [number, number, number] = [a + c * reach * Math.cos(luff), y + high + reach * Math.sin(luff), b + s * reach * Math.cos(luff)];
  braced(k, [a, y + high + 1, b], tip, 2, paint, Math.round(reach / 5));
  k.beam([a, y + high + 1, b], [a - c * 14, y + high + 1, b - s * 14], 1.6, 1.4, paint);
  k.box(a - c * 13, b - s * 13, 3.6, 3.6, y + high - 2.5, y + high + 1.5, plain(0x77756e));
  k.beam([a, y + high + 9, b], [a, y + high, b], 1, 1, paint);
  k.beam([a, y + high + 9, b], tip, 0.4, 0.4, paint);
  k.beam([a, y + high + 9, b], [a - c * 13, y + high + 1, b - s * 13], 0.4, 0.4, paint);
  k.lamp(tip[0], tip[2], tip[1] + 1, 1, RED);
}

const BOX_TINT = 0x8a4a3a;

/** Stacks of containers, `n` long and `rows` wide, no two bays equally high. */
export function stacks(k: Kit, rnd: Random, a: number, b: number, n: number, rows: number, y: number, most: number, flood = 0.8): void {
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j += 2) {
      const high = Math.floor(rnd() * (most + 1));
      if (!high) continue;
      k.box(a + (i - (n - 1) / 2) * 12.6, b + (j - rows / 2 + 1) * 2.5, 12.2, 4.9, y, y + high * 2.6, { skin: Skin.boxes, tint: BOX_TINT, seed: rnd(), flood });
    }
}

export type Ship = 'boxes' | 'bulk' | 'tanker' | 'barge' | 'liner';

/** Ship afloat round (a, b), bow towards +a. */
export function ship(k: Kit, rnd: Random, kind: Ship, a: number, b: number, length: number, flood = 0): void {
  const beam = length * (kind === 'barge' ? 0.26 : 0.155);
  const deck = { boxes: 9, bulk: 7.5, tanker: 6, barge: 3, liner: 11 }[kind];
  const side = { boxes: pick(rnd, [0x1d2f45, 0x20382f, 0x5a1f1c]), bulk: pick(rnd, [0x5c2a20, 0x23262a]), tanker: 0x2a2320, barge: 0x3a332c, liner: 0xd9dad6 }[kind];
  k.hull(a, b, length, beam, deck, { ...plain(side, 0.7), flood }, { ...plain(kind === 'tanker' ? 0x6b3b2c : 0x57534b), flood });
  const stern = a - length * 0.38;
  if (kind === 'barge') {
    k.box(stern, b, 8, 9, deck, deck + 7, { skin: Skin.offices, tint: 0x9c988c, seed: 0.9 });
    towerCrane(k, a + length * 0.12, b, deck, 16, rnd() * 6, 0.9, 0xc08a2c);
    return;
  }
  if (kind === 'liner') {
    for (let i = 0; i < 4; i++) k.box(a - length * 0.03 - i * 3, b, length * (0.76 - i * 0.07), beam * (0.92 - i * 0.05), deck + i * 3, deck + (i + 1) * 3, { skin: Skin.flats, tint: 0xbcbab0, seed: 0.97, beat: 1 });
    k.drum(a - length * 0.12, b, 3.2, 2.6, deck + 12, deck + 20, plain(0x8a2a22), undefined, 10);
  } else {
    const bridge = kind === 'boxes' ? 24 : 17;
    k.box(stern, b, 11, beam * 0.86, deck, deck + bridge, { skin: Skin.flats, tint: 0xaeaba0, seed: 0.93, beat: 1, flood });
    k.box(stern + 1, b, 7, beam * 1.06, deck + bridge, deck + bridge + 3, { skin: Skin.offices, tint: 0xa09d93, seed: 0.95 });
    k.drum(stern - 9, b, 2.6, 2.2, deck, deck + bridge + 4, plain(side), undefined, 8);
    if (kind === 'boxes') stacks(k, rnd, a + length * 0.05, b, Math.floor((length * 0.66) / 12.6), Math.floor((beam * 0.94) / 5) * 2, deck, 6, flood);
    if (kind === 'bulk')
      for (let i = 0; i < 5; i++) {
        const p = a - length * 0.24 + i * length * 0.14;
        k.box(p, b, length * 0.1, beam * 0.6, deck, deck + 1.8, { ...plain(0x7a4a36), flood });
        if (i % 2) {
          k.box(p + length * 0.07, b, 1.4, 1.4, deck, deck + 15, plain(0xc9b483));
          k.beam([p + length * 0.07, deck + 13, b], [p + length * 0.07 - 15, deck + 9 + i, b], 0.9, 0.9, plain(0xc9b483));
        }
      }
    if (kind === 'tanker') k.beam([a - length * 0.3, deck + 2.4, b], [a + length * 0.4, deck + 2.4, b], 2.6, 1, plain(0x8a8478));
  }
  const high = deck + (kind === 'liner' ? 26 : 30);
  k.box(stern + 3, b, 0.6, 0.6, deck + 12, high, plain(0xc9c9c2));
  k.lamp(stern + 3, b, high + 0.5, 0.9, lamp(0xfff0d8, 0.8));
  k.box(a + length * 0.44, b, 0.6, 0.6, deck, deck + 12, plain(0xc9c9c2));
  k.lamp(a + length * 0.44, b, deck + 12.5, 0.9, lamp(0xfff0d8, 0.8));
  for (let i = 0; i < 6; i++) k.lamp(a - length * 0.3 + i * length * 0.12, b - beam * 0.42, deck + 4.3, 0.7, lamp(SODIUM, 0.4));
}
