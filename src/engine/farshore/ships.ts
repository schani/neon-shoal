import { boxes, COLD, lamp, plain as ashore, pick, RED, SODIUM, span, STEEL, towerCrane } from './buildings';
import { type Kit, type Paint, type Random, Skin } from './kit';

export type Ship = 'boxes' | 'bulk' | 'tanker' | 'barge' | 'liner';

/** Metres from deck to deck. */
const TIER = 2.8;
const WHITE = 0x9c9b93;
const BUFF = 0x776b53;
const WARM = 0xfff0d8;
/** No street lamps shine out here. */
const afloat = (paint: Paint): Paint => ({ ...paint, beat: 1 });
const plain = (tint: number, seed?: number): Paint => afloat(ashore(tint, seed));
/** Share of the cabins with a light on. */
const cabin = (awake: number, tint = WHITE): Paint => ({ skin: Skin.cabin, tint, seed: awake });

type Spot = readonly [a: number, y: number, b: number];

/** Top rail of a deck's edge, from corner to corner. */
function rail(k: Kit, ...at: readonly Spot[]): void {
  for (let i = 1; i < at.length; i++) k.beam(at[i - 1]!, at[i]!, 0.16, 0.16, plain(WHITE));
}

/** Decks of cabins with the wheelhouse and its wings on top, funnel behind. Returns the height of the wheelhouse roof. */
function castle(k: Kit, rnd: Random, a: number, b: number, y: number, tiers: number, long: number, beam: number, company: number): number {
  const shade = plain(0x8d8b83);
  for (let i = 0; i < tiers; i++) {
    const w = beam * (i < 2 ? 0.9 : 0.7);
    const l = long - Math.min(i, 3) * 0.7;
    const foot = y + i * TIER;
    k.box(a, b, l, w, foot, foot + TIER - 0.22, cabin(0.24), shade);
    // Each deck juts out over the one below and shades it.
    const [f, e, top] = [a + l / 2 + 0.5, w / 2 + 1, foot + TIER];
    k.box(a, b, l + 1, w + 2, top - 0.22, top, plain(WHITE), shade, true);
    rail(k, [a - l / 2 - 0.4, top + 1, b - e], [f, top + 1, b - e], [f, top + 1, b + e], [a - l / 2 - 0.4, top + 1, b + e]);
    for (const s of [-1, 1]) {
      if (i) k.beam([a - l / 2 + 0.4 + (i % 2) * 3.4, foot, b + s * (w / 2 + 0.6)], [a - l / 2 + 3.8 - (i % 2) * 3.4, top, b + s * (w / 2 + 0.6)], 0.7, 0.2, shade);
      if (i % 2) k.lamp(a + (rnd() - 0.5) * l * 0.7, b + s * (w / 2 + 0.3), top - 0.6, 0.35, lamp(rnd() < 0.6 ? SODIUM : COLD, 0.3), 0);
    }
  }
  const top = y + tiers * TIER;
  const roof = top + 3.1;
  k.box(a + 0.9, b, long * 0.55, beam * 0.6, top, roof, { ...cabin(0.5), beat: 1 }, shade);
  k.box(a + 0.7, b, long * 0.55 + 1.4, beam * 0.6 + 1.2, roof, roof + 0.3, plain(WHITE), shade, true);
  k.box(a + 1.4, b, 3.2, beam + 2.4, top - 0.1, top + 0.25, plain(WHITE), shade, true);
  for (const s of [-1, 1]) {
    const end = b + s * (beam / 2 + 0.9);
    k.box(a + 1.4, end, 3.2, 1.4, top + 0.25, top + 1.5, plain(WHITE));
    k.beam([a + 1.4, top, end], [a + 1.4, top - TIER * 2, b + s * beam * 0.35], 0.35, 0.35, plain(WHITE));
    rail(k, [a + 2.9, top + 1.3, b + s * beam * 0.3], [a + 2.9, top + 1.3, end]);
    k.lamp(a + long / 2 + 0.5, b + s * beam * 0.28, top - 0.8, 0.6, lamp(COLD, 0.9), 20);
    // Floodlights on her sides and over the after deck.
    k.lamp(a + 1, b + s * (beam * 0.45 + 1.6), top - TIER, 0.5, lamp(WARM, 0.7), 9);
    k.lamp(a - long / 2 - 7.8, b + s * beam * 0.14, top - 4, 0.5, lamp(SODIUM, 0.85), 15);
    // Lifeboats hang by the second deck.
    k.beam([a - 2.9, y + TIER * 2.6, b + s * (beam * 0.45 + 1)], [a + 3.1, y + TIER * 2.6, b + s * (beam * 0.45 + 1)], 2, 1, plain(0x7d4a30));
    k.beam([a - 2.3, y + TIER * 2.6 + 0.8, b + s * (beam * 0.45 + 1)], [a + 2.4, y + TIER * 2.6 + 0.8, b + s * (beam * 0.45 + 1)], 1.5, 0.8, plain(0xa8a69c));
    for (const e of [-2.4, 2.6]) k.beam([a + e, y + TIER * 2, b + s * beam * 0.36], [a + e, y + TIER * 3.4, b + s * (beam * 0.45 + 1)], 0.3, 0.3, plain(WHITE));
  }
  // Mast with radar bars and a dome.
  k.box(a, b, 0.7, 0.7, roof, roof + 9, plain(WHITE));
  k.beam([a, roof + 7, b - 3], [a, roof + 7, b + 3], 0.25, 0.25, plain(WHITE));
  k.beam([a + 0.9, roof + 4.6, b - 2.1], [a + 0.5, roof + 4.6, b + 2.1], 0.3, 0.45, plain(0x6b6d6c));
  k.box(a + 0.6, b, 1.6, 1.2, roof + 3.6, roof + 4.2, plain(STEEL));
  k.drum(a - 2, b + beam * 0.17, 1, 0.75, roof + 0.3, roof + 2.4, plain(0xc9c8c0), undefined, 8);
  k.box(a - 1.6, b - beam * 0.2, 0.16, 0.16, roof, roof + 6.5, plain(STEEL));
  k.lamp(a, b, roof + 9.4, 0.6, lamp(WARM, 0.8), 0);
  k.lamp(a, b + 3, roof + 7.3, 0.45, RED);
  const back = a - long / 2 - 4.4;
  k.box(back, b, 6.4, beam * 0.34, y, top - 3.4, cabin(0.03), shade);
  k.box(back, b, 5.4, beam * 0.26, top - 3.4, top + 2, plain(company), plain(0x24262a));
  k.box(back, b, 5.6, beam * 0.27, top + 2, top + 3.4, plain(0x24262a));
  for (const e of [-1.2, 0.6]) k.drum(back + e, b, 0.55, 0.5, top + 3.4, top + 5.2, plain(0x1c1d1f), undefined, 6);
  return roof;
}

/** Bays of containers with dark gaps and lashing bridges between them, no two rows of a bay equally high. */
function bays(k: Kit, rnd: Random, from: number, to: number, b: number, beam: number, y: (a: number) => number, most: number, flood: number): void {
  const PITCH = 13.9;
  const n = Math.floor((to - from) / PITCH);
  for (let i = 0; i < n; i++) {
    const a = from + (i + 0.5) * PITCH;
    const wide = beam * (1 - Math.max(0, (i + 3 - n) / 3) * 0.32);
    const rows = Math.floor(wide / 2.5);
    const deck = y(a) + 1.3;
    k.box(a, b, 12.8, wide * 0.94, deck - 1.4, deck, plain(0x54423a));
    k.box(a + PITCH / 2, b, 0.5, wide * 0.96, deck - 1, deck + 5.6, plain(0x3f4346));
    if (i % 3 === 1) for (const s of [-1, 1]) k.lamp(a + PITCH / 2, b + s * (wide / 2 + 0.6), deck + 5.8, 0.4, lamp(SODIUM, 0.75), 9);
    const high = rnd() < 0.12 ? 1 : Math.round(span(rnd, most * 0.55, most) * (1 - Math.max(0, (i + 2 - n) / 2) * 0.35));
    const tall = Array.from({ length: rows }, () => Math.max(0, high - (rnd() < 0.42 ? 1 : 0) - (rnd() < 0.16 ? 1 + Math.floor(rnd() * 2) : 0)));
    for (let j = 0, m = 1; j < rows; j += m) {
      for (m = 1; j + m < rows && tall[j + m] === tall[j]; ) m++;
      if (tall[j]) k.box(a, b + (j + m / 2 - rows / 2) * 2.5, 12.2, m * 2.5 - 0.06, deck, deck + tall[j]! * 2.6, afloat(boxes(rnd, flood)));
    }
  }
}

/** Launch with a cabin, lights on. */
function tender(k: Kit, a: number, b: number, yaw: number, length: number): void {
  k.within(a, b, yaw, () => {
    k.hull(0, 0, length, length * 0.3, length * 0.11, ashore(0x23303a), plain(0x5d5a52), 0.8);
    const deck = length * 0.11;
    k.box(-length * 0.06, 0, length * 0.36, length * 0.2, deck, deck + 2.2, cabin(0.6));
    k.box(length * 0.02, 0, length * 0.17, length * 0.17, deck + 2.2, deck + 4.4, { ...cabin(0.8), beat: 1 });
    k.box(-length * 0.04, 0, 0.2, 0.2, deck + 4.4, deck + 8, plain(STEEL));
    k.lamp(-length * 0.04, 0, deck + 8.2, 0.4, lamp(WARM, 0.7), 0);
    k.lamp(-length * 0.26, 0, deck + 2.6, 0.4, lamp(SODIUM, 0.6), 7);
  });
}

/** Crane on a ship's deck, its jib laid down. */
function deckCrane(k: Kit, a: number, b: number, y: number, reach: number): void {
  k.drum(a, b, 1.2, 0.9, y, y + 10, plain(BUFF), undefined, 8);
  k.box(a - 0.4, b, 2.6, 2.4, y + 10, y + 13.2, plain(BUFF), plain(0x6d6452));
  for (const e of [-0.9, 0.9]) k.beam([a, y + 11.2, b + e], [a + reach, y + 7.6, b + e * 0.5], 0.4, 0.8, plain(BUFF));
  k.beam([a, y + 14, b], [a + reach * 0.96, y + 8.4, b], 0.14, 0.14, plain(0x2f3133));
  k.lamp(a + Math.sign(reach) * 1.6, b, y + 10.4, 0.45, lamp(SODIUM, 0.8), 11);
}

/** Ship round (a, b), bow towards +a: at anchor with her chain out, or alongside. */
export function ship(k: Kit, rnd: Random, kind: Ship, a: number, b: number, length: number, flood = 0, anchored = false): void {
  const beam = length * (kind === 'barge' ? 0.26 : 0.158);
  const deck = { boxes: 9.5, bulk: 7.5, tanker: 6, barge: 2.6, liner: 7 }[kind];
  const side = { boxes: pick(rnd, [0x1f3044, 0x263a33, 0x4c211d]), bulk: pick(rnd, [0x4a2a22, 0x25282c]), tanker: 0x2a2624, barge: 0x3a352e, liner: 0xc4c3bb }[kind];
  const company = pick(rnd, [0x2c4a63, 0x7a2f24, 0x8a6a2c, 0x3a5648]);
  const name = kind === 'boxes' ? pick(rnd, [3, 6, 8]) / 16 : 0;
  const over: Paint = { ...plain(kind === 'liner' ? 0x7d776a : 0x5a3d33), flood };
  const at = (t: number): number => a + t * length;
  const sheer = k.hull(a, b, length, beam, deck, { ...plain(side, 0.7), flood, beat: name }, over, { boxes: 0.1, bulk: 0.8, tanker: 0.9, barge: 1, liner: 0.2 }[kind]);
  const level = (p: number): number => sheer((p - a) / length);
  if (kind === 'barge') {
    k.box(at(-0.36), b, 7, 6.5, deck, deck + 5.4, cabin(0.3));
    k.box(at(-0.36) + 1, b, 4.4, 4.6, deck + 5.4, deck + 8, { ...cabin(0.6), beat: 1 });
    k.lamp(at(-0.36) + 4, b - 2, deck + 5.8, 0.5, lamp(SODIUM, 0.8), 7);
    towerCrane(k, at(0.12), b, deck, 16, rnd() * 6, 0.9, BUFF);
    return;
  }
  if (kind === 'liner') {
    for (let i = 0; i < 4; i++) {
      const [l, w, y] = [length * (0.74 - i * 0.08), beam * (0.9 - i * 0.06), deck + i * TIER];
      k.box(at(-0.04) - i * 2, b, l, w, y, y + TIER - 0.2, cabin(0.5), plain(0x8d8b83));
      k.box(at(-0.04) - i * 2, b, l + 1.4, w + 1.2, y + TIER - 0.2, y + TIER, plain(WHITE), plain(0x8d8b83), true);
      for (const s of [-1, 1]) for (let j = 0; j < 6; j++) k.lamp(at(-0.04) - i * 2 + (j / 5 - 0.5) * l * 0.9, b + s * (w / 2 + 0.3), y + TIER - 0.6, 0.3, lamp(WARM, 0.25), 0);
    }
    const top = deck + 4 * TIER;
    k.box(at(0.16), b, length * 0.1, beam * 0.62, top, top + 3, { ...cabin(0.6), beat: 1 });
    k.drum(at(-0.14), b, 2.6, 2.1, top, top + 7, plain(company), plain(0x1c1d1f), 10);
    k.box(at(0.1), b, 0.4, 0.4, top, top + 11, plain(WHITE));
    k.lamp(at(0.1), b, top + 11.4, 0.6, lamp(WARM, 0.8), 0);
  } else {
    const aft = kind === 'boxes' && length > 110 ? -0.24 : -0.37;
    const y = level(at(aft));
    castle(k, rnd, at(aft), b, y, { boxes: 7, bulk: 5, tanker: 5 }[kind], 11.5, beam, company);
    if (kind === 'boxes') {
      const load = [b, beam * 0.96, level, length > 110 ? 6 : 4, flood] as const;
      bays(k, rnd, at(aft) + 8, at(0.39), ...load);
      if (aft > -0.3) bays(k, rnd, at(-0.475), at(aft) - 13, ...load);
    }
    if (kind === 'bulk') {
      const [from, step] = [at(aft) + 13, (at(0.36) - at(aft) - 13) / 5];
      for (let i = 0; i < 5; i++) {
        const p = from + (i + 0.5) * step;
        k.box(p, b, step * 0.74, beam * 0.62, level(p), level(p) + 1.5, plain(0x57453b));
        k.box(p, b, step * 0.7, beam * 0.6, level(p) + 1.5, level(p) + 2.3, { ...plain(0x6a4335), flood });
        if (i) deckCrane(k, p - step / 2, b, level(p), step * 0.92);
      }
    }
    if (kind === 'tanker') {
      for (const e of [-1.8, -0.6, 0.6, 1.8]) k.beam([at(aft) + 8, deck + 1.6, b + e], [at(0.36), deck + 2.2, b + e], 0.5, 0.5, plain(0x7c776c));
      k.beam([at(aft) + 7, deck + 3.2, b + 3.4], [at(0.38), deck + 3.6, b + 3.4], 1.2, 0.3, plain(0x8a8478));
      for (let i = 0; i < 4; i++) k.beam([at(0.02) + i * 1.6, deck + 2.4, b - beam * 0.44], [at(0.02) + i * 1.6, deck + 2.4, b + beam * 0.44], 0.6, 0.6, plain(0x7c776c));
      deckCrane(k, at(0.09), b, deck, -13);
      for (let i = 0; i < 7; i++) k.box(at(-0.22 + i * 0.09), b + (i % 2 ? 1 : -1) * beam * 0.3, 1.6, 1.6, deck, deck + 1.8, plain(0x6f5a4c));
    }
  }
  // Rails follow the sheer; bollards, winches and the foremast stand on the forecastle.
  for (const s of [-1, 1]) {
    const edge = [-0.45, -0.2, 0.1, 0.24].map((t): Spot => [at(t), level(at(t)) + 1.1, b + s * beam * 0.485]);
    rail(k, ...edge);
    if (anchored && s < 0) k.beam([at(0.44), level(at(0.44)) * 0.72, b - beam * 0.14], [at(0.5) + 5, -0.5, b - beam * 0.2], 0.3, 0.3, plain(0x2b2926));
  }
  const bow = level(at(0.42));
  k.box(at(0.415), b, 5, beam * 0.3, bow - 0.6, bow + 1.7, plain(0x5b5a54));
  k.box(at(0.44), b, 0.5, 0.5, bow, bow + 10, plain(WHITE));
  k.beam([at(0.44), bow + 7, b - 1.6], [at(0.44), bow + 7, b + 1.6], 0.2, 0.2, plain(WHITE));
  k.lamp(at(0.44), b, bow + 10.4, 0.6, lamp(WARM, 0.8), 0);
  k.lamp(at(0.43), b, bow + 6.4, 0.5, lamp(SODIUM, 0.9), 12);
  k.lamp(at(-0.48), b, level(at(-0.48)) + 5, 0.5, lamp(WARM, 0.8), 10);
  if (!anchored) return;
  // A launch waits by the ladder, another is on its way.
  k.beam([at(-0.1), level(at(-0.1)), b - beam * 0.52], [at(-0.1) + 8, 1.4, b - beam * 0.56], 0.9, 0.35, plain(0xa9a79d));
  k.lamp(at(-0.1), b - beam * 0.53, level(at(-0.1)) + 1.6, 0.5, lamp(SODIUM, 0.7), 7);
  tender(k, at(-0.1) + 13, b - beam * 0.5 - 4.6, 0.08, 14);
  if (length > 100) tender(k, at(span(rnd, 0.15, 0.6)), b - beam - span(rnd, 16, 30), span(rnd, -0.9, 0.9), 17);
}
