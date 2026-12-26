import { askew, type Block, COLD, flats, house, lamp, lamps, loader, mast, pick, plain, quayCrane, RED, sign, SODIUM, span, stacks, tower, towerCrane } from './buildings';
import { Kit, type Paint, type Random, random, Skin } from './kit';
import { type Ship, ship } from './ships';

/** Level of the quays, and how far inland the city goes. */
const QUAY = 3;
const DEEP = 960;

interface Site {
  k: Kit;
  rnd: Random;
  /** Half the length of the quay. */
  half: number;
  /** Whether a block fits between the neighbours, with this much to spare. */
  fits(a: number, b: number, w: number, d: number, spare?: number): boolean;
}
type District = (s: Site) => void;

interface Slot {
  from: number;
  to: number;
  /** Metres from the middle of the bay to the middle of the quay. */
  far: number;
  build: District;
}

const CONCRETE = [0xa7a196, 0x98948b, 0xb8b2a5, 0x8d8a83, 0xa39a8a, 0x7f807d] as const;
const PASTEL = [0xc5b49c, 0xb7a79a, 0xa9b0a4, 0xc0a79a, 0x9fa9ad, 0xcac3b2, 0xb09a86] as const;
const GLASS = [0x4d5a63, 0x3f4a50, 0x59615f, 0x3a4048, 0x66655c] as const;
const SHEDS = [0x6f7d84, 0x8b8a80, 0x7a5644, 0x5f6f66, 0x9a9384, 0x55636e] as const;
const BRICK = [0x7c5341, 0x8f6d55, 0x6d5a4c, 0x9b8a74] as const;

const paint = (skin: Skin, tint: number, rnd: Random, flood = 0): Paint => ({ skin, tint, seed: rnd(), flood });

/** Blocks in rows along the quay from `b0` to `b1` inland. `each` gets the room there is between lanes. */
function rows({ rnd, half, fits }: Site, b0: number, b1: number, size: readonly [number, number], lane: number, each: (a: number, b: number, w: number, d: number, row: number) => void): void {
  let row = 0;
  for (let b = b0; b < b1; row++) {
    const d = size[1] * span(rnd, 0.8, 1.2);
    const wide = half + (b + d) * 0.5 + 60;
    for (let a = -wide + rnd() * size[0]; a < wide; ) {
      const w = size[0] * span(rnd, 0.7, 1.3);
      if (fits(a + w / 2, b + d / 2, w, d)) each(a + w / 2, b + d / 2, w, d, row);
      a += w + lane * (rnd() < 0.16 ? 2.4 : 1);
    }
    b += d + lane * (row % 3 === 2 ? 1.9 : 1);
  }
}

/** The city goes on behind every district: plain masses, denser here and there. */
function behind(s: Site, from: number, low: number, high: number, towers = 0.04): void {
  const { k, rnd } = s;
  const [p, q] = [rnd() * 9, rnd() * 9];
  rows(s, from, DEEP - 380, [30, 24], 15, (a, b, w, d, row) => {
    const swell = 0.5 + 0.5 * Math.sin(a * 0.013 + p) * Math.cos(b * 0.017 + q);
    if (rnd() < 0.1 + swell * 0.1) return;
    const tall = rnd() < towers;
    const h = tall ? span(rnd, high * 1.25, high * 1.9) : low + (high - low) * (swell * 0.65 + rnd() * 0.35) * (0.8 + row * 0.03);
    const skin = pick(rnd, [Skin.flats, Skin.flats, Skin.offices, Skin.piers]);
    const o: Block = { a, b, w: w * 0.86, d: d * 0.86, y: QUAY, h, paint: paint(skin, pick(rnd, skin === Skin.flats ? PASTEL : CONCRETE), rnd) };
    const slab = row < 4 && h > 34 && rnd() < 0.4;
    askew(k, o, (turned) => (slab ? flats : house)(k, rnd, turned));
  });
}

const port: District = (s) => {
  const { k, rnd, half } = s;
  const tints = [0x9c2f24, 0x2c5f86, 0x9c2f24, 0xb9b6ac, 0x2c5f86];
  let a = -half + 34;
  for (let i = 0; a < half - 26; i++) {
    quayCrane(k, a, 6, QUAY, tints[i % 5]!, i === 2 || i === 4);
    a += pick(rnd, [30, 34, 48, 66]);
  }
  ship(k, rnd, 'boxes', -half * 0.3, -21, 178, 0.7);
  ship(k, rnd, 'boxes', half * 0.68, -15, 100, 0.6);
  for (let row = 0; row < 5; row++) for (let i = -2; i <= 2; i++) stacks(k, rnd, i * 62 + (row % 2) * 8, 48 + row * 22, 4, 6, QUAY, 5 - (row % 2));
  for (let i = 0; i < 9; i++) mast(k, -half + 18 + (i * (half * 2 - 30)) / 8, i % 2 ? 36 : 96, QUAY, 33, i % 3 ? SODIUM : COLD);
  // Yard cranes straddle the stacks.
  for (const [p, q] of [[-70, 48], [34, 70], [96, 114]] as const) {
    const tint = plain(0xc08a2c);
    for (const e of [-6, 6]) for (const f of [-10, 10]) k.box(p + e, q + f, 1.2, 1.2, QUAY, QUAY + 21, { ...tint, flood: 0.6 });
    for (const e of [-6, 6]) k.beam([p + e, QUAY + 21, q - 11], [p + e, QUAY + 21, q + 11], 1.5, 1.9, { ...tint, flood: 0.6 });
  }
  rows(s, 160, 235, [70, 30], 16, (p, q, w, d) => k.gable(p, q, w, d, QUAY, QUAY + 11, 3.5, paint(Skin.shed, pick(rnd, SHEDS), rnd, 0.3), plain(pick(rnd, SHEDS))));
  behind(s, 252, 24, 74, 0.05);
};

const centre: District = (s) => {
  const { k, rnd, half } = s;
  // A road on stilts runs along the water.
  viaduct(k, [[-half - 6, 13, 26], [-half * 0.4, 14, 20], [half * 0.3, 14, 24], [half + 8, 12, 34]], 13, 0);
  lamps(k, -half + 4, half - 4, 2.5, QUAY, 23, SODIUM);
  rows(s, 4, 18, [26, 11], 13, (a, b, w, d) => k.box(a, b, w, d, QUAY, QUAY + span(rnd, 4, 8), paint(Skin.offices, pick(rnd, CONCRETE), rnd), plain(0x5b5d5c)));
  let signs = 0;
  rows(s, 46, 330, [32, 30], 20, (a, b, w, d, row) => {
    const middle = Math.exp(-(((a - 24) / 105) ** 2)) * Math.exp(-(((b - 150) / 130) ** 2));
    const h = row === 0 ? span(rnd, 24, 58) : 34 + middle * span(rnd, 48, 132) + rnd() * 30;
    const skin = pick(rnd, [Skin.glass, Skin.glass, Skin.offices, Skin.piers]);
    const o: Block = { a, b, w: w * 0.8, d: d * 0.8, y: QUAY, h, paint: paint(skin, pick(rnd, skin === Skin.glass ? GLASS : CONCRETE), rnd) };
    const build = (t: Block): void => {
      (h > 60 ? tower : house)(k, rnd, t);
      if (row < 3 && signs < 4 && h > 40 && rnd() < 0.4) sign(k, t.a, t.b - t.d / 2 - 0.4, QUAY + h - 11, 6.4, [1, 3, 5, 2][signs]!, [0xff3a5c, 0x37c8ff, 0xffb040, 0xe8f0ff][signs++]!);
    };
    if (row) askew(k, o, build);
    else build(o);
  });
  behind(s, 345, 30, 92, 0.06);
};

const estates: District = (s) => {
  const { k, rnd, half } = s;
  lamps(k, -half + 4, half - 4, 2.5, QUAY, 27, 0xffd6a0);
  rows(s, 8, 40, [24, 13], 9, (a, b, w, d) => house(k, rnd, { a, b, w, d, y: QUAY, h: span(rnd, 7, 19), paint: paint(Skin.flats, pick(rnd, PASTEL), rnd) }));
  // Each estate repeats one block, and no two estates are alike.
  for (const [a0, b0, n, m, w, d, h] of [[-78, 74, 4, 2, 38, 13, 82], [70, 70, 3, 3, 21, 21, 96], [-40, 176, 5, 2, 15, 40, 74], [120, 180, 3, 2, 44, 13, 104]] as const) {
    const look = paint(Skin.flats, pick(rnd, PASTEL), rnd);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const [a, b] = [a0 + (i - (n - 1) / 2) * (w + 13), b0 + j * (d + 26)];
        if (s.fits(a, b, w, d)) flats(k, rnd, { a, b, w, d, y: QUAY, h: h - (j % 2) * 9 + Math.floor(rnd() * 3) * 3, paint: { ...look, seed: rnd() } });
      }
  }
  k.box(-half * 0.55, -14, 9, 30, 1.2, 3, plain(0x77736a));
  k.gable(-half * 0.55, -16, 11, 18, 3, 8, 2, paint(Skin.offices, 0xb9b1a2, rnd), plain(0x4f6a62));
  ship(k, rnd, 'liner', -half * 0.55 + 30, -23, 46);
  behind(s, 262, 26, 88, 0.07);
};

const oldTown: District = (s) => {
  const { k, rnd, half } = s;
  lamps(k, -half + 4, half - 4, 2.2, QUAY, 19, SODIUM, 6, 0.45);
  for (let i = 0; i < 5; i++) {
    const a = -half + 26 + (i * (half * 2 - 52)) / 4 + span(rnd, -9, 9);
    const long = span(rnd, 26, 62);
    k.box(a, -long / 2, 5, long, 1, 2.6, plain(0x6d6455));
    for (let j = 0; j < long / 11; j++) k.hull(a + (j % 2 ? 9 : -9), -6 - j * 10, span(rnd, 11, 18), 4.4, 1.7, plain(pick(rnd, [0x3b2f26, 0x27404a, 0x5a2a20])), plain(0x7a7264));
    k.lamp(a, -long + 1, 6, 0.8, lamp(SODIUM, 0.6));
    k.box(a, -long + 1, 0.4, 0.4, 2.4, 6, plain(0x5a5c5a));
  }
  rows(s, 7, 210, [13, 12], 4.5, (a, b, w, d, row) => {
    const h = 6 + rnd() ** 1.6 * 20 + row * 0.7;
    if (rnd() < 0.05) return;
    if (h < 14 && rnd() < 0.6) k.gable(a, b, w, d, QUAY, QUAY + h, span(rnd, 2, 4), paint(Skin.flats, pick(rnd, BRICK), rnd), plain(pick(rnd, [0x5a4a40, 0x4c4f4c, 0x6e3f30])));
    else house(k, rnd, { a, b, w, d, y: QUAY, h, paint: paint(Skin.flats, pick(rnd, rnd() < 0.4 ? BRICK : PASTEL), rnd) });
  });
  sign(k, -half * 0.3, 5, QUAY + 13, 3.6, 6, 0xff4a30);
  sign(k, half * 0.44, 5, QUAY + 12, 4.4, 1, 0x4cffb0);
  behind(s, 222, 20, 66, 0.05);
};

const yard: District = (s) => {
  const { k, rnd, half } = s;
  // Building hall, and the gantry over the dock.
  k.box(-half * 0.6, 74, 62, 108, QUAY, QUAY + 54, paint(Skin.shed, 0x7d8b92, rnd, 0.35), plain(0x676b6b));
  sign(k, -half * 0.6, 19.4, QUAY + 39, 4.6, 0, 0xdfe8ff);
  for (const e of [-15, 15]) k.box(-half * 0.6 + e, 19.6, 26, 0.8, QUAY, QUAY + 35, plain(e > 0 ? 0x4d5a60 : 0x59666b, 0.2));
  const [l, r, high] = [-half * 0.6 + 52, -half * 0.6 + 158, QUAY + 72];
  const blue: Paint = { ...plain(0x2f5f8c), flood: 0.55 };
  for (const b of [38, 56]) {
    k.beam([l, QUAY, b], [l, high, 47], 3, 3, blue);
    k.beam([r, QUAY, b], [r, high, 47], 2.2, 2.2, blue);
  }
  k.box((l + r) / 2, 47, r - l + 26, 9, high, high + 8, blue, blue, true);
  k.box((l + r) / 2 + 14, 47, 11, 12, high + 8, high + 13, plain(0xc9c6bc));
  for (const a of [l, r]) k.lamp(a, 47, high + 14, 1.2, RED);
  // The hull in it, still bare steel, with staging along its side.
  k.within((l + r) / 2, 40, Math.PI / 2, () => {
    k.hull(12, 0, 112, 26, 21, { ...plain(0x7b4a35, 0.8), flood: 0.7 }, plain(0x5c4a40));
    for (let i = 0; i < 9; i++) for (const e of [-17, 17]) k.box(-34 + i * 10, e, 0.9, 0.9, QUAY, 26, plain(0xa19a86));
    for (const y of [9, 15, 21]) for (const e of [-17, 17]) k.beam([-36, y, e], [50, y, e], 2, 0.5, plain(0x9a927e));
  });
  for (const [a, b, h, turn, luff, tint] of [[half * 0.3, 16, 42, 2.2, 0.85, 0xb7542c], [half * 0.52, 40, 50, 0.7, 0.35, 0xb9a040], [half * 0.86, 18, 36, 3.9, 1.05, 0xb7542c]] as const) towerCrane(k, a, b, QUAY, h, turn, luff, tint);
  k.box(half * 0.62, -24, 88, 30, -1, 2.4, plain(0x33403f));
  for (const e of [-13, 13]) k.box(half * 0.62, -24 + e, 88, 4, 2.4, 14, { ...plain(0x3c4a49), flood: 0.5 });
  ship(k, rnd, 'bulk', half * 0.6, -24, 72, 0.6);
  for (let i = 0; i < 6; i++) mast(k, -half * 0.2 + i * half * 0.22, i % 2 ? 66 : 12, QUAY, 28);
  rows(s, 88, 196, [52, 26], 13, (a, b, w, d) => {
    if (a < r - 40) return;
    // Workshops under saw-tooth roofs.
    const h = span(rnd, 9, 15);
    k.box(a, b, w, d, QUAY, QUAY + h, paint(Skin.shed, pick(rnd, SHEDS), rnd, 0.25), plain(0x5b5e5d));
    for (let i = 0; i < w / 9 - 1; i++) k.gable(a - w / 2 + 5 + i * 9, b, 7.5, d - 1, QUAY + h, QUAY + h + 0.4, 3, plain(0x6d706e), plain(0x7f8482));
  });
  behind(s, 214, 18, 62, 0.04);
};

const godowns: District = (s) => {
  const { k, rnd, half } = s;
  lamps(k, -half + 4, half - 4, 2.4, QUAY, 31, COLD, 9, 0.5);
  // Grain silos with a head house, and the ship they fill.
  const at = -half * 0.52;
  for (let i = 0; i < 9; i++) for (const b of [17, 31]) k.drum(at - 52 + i * 13, b, 6.3, 6.3, QUAY, QUAY + 41, { ...plain(0xb7b1a3, rnd()), flood: 0.3 }, plain(0x8d897e), 12);
  k.box(at, 24, 118, 12, QUAY + 41, QUAY + 48, paint(Skin.shed, 0xa8a294, rnd));
  k.box(at + 66, 24, 17, 22, QUAY, QUAY + 66, paint(Skin.piers, 0xb1ab9d, rnd), plain(0x77736a));
  // A gallery brings the grain from the head house to the loaders.
  const gallery = plain(0x8f8b7f);
  k.box(at + 62, 9.6, 8, 7, QUAY, QUAY + 37, { skin: Skin.shed, tint: 0xa8a294, seed: 0.4 });
  k.beam([at + 59, QUAY + 31, 9], [at - 34, QUAY + 31, 9], 2.8, 2.8, gallery);
  for (let i = 0; i < 5; i++) for (const e of [-1.6, 1.6]) k.beam([at + 48 - i * 20 + e, QUAY, 9], [at + 48 - i * 20 + e * 0.4, QUAY + 29.6, 9], 0.7, 0.7, gallery);
  for (const e of [32, -14]) loader(k, at + e, QUAY, -16, 0xa9812f);
  ship(k, rnd, 'bulk', at + 6, -17, 126, 0.35);
  rows(s, 12, 170, [58, 38], 17, (a, b, w, d, row) => {
    if (b < 60 && a < at + 88) return;
    const h = span(rnd, 20, 42);
    const look = paint(rnd() < 0.6 ? Skin.piers : Skin.offices, pick(rnd, CONCRETE), rnd, 0.12);
    house(k, rnd, { a, b, w, d, y: QUAY, h, paint: look });
    if (row === 0) sign(k, a, b - d / 2 - 0.3, QUAY + h - 8, 5, pick(rnd, [4, 7, 5]), pick(rnd, [0xf6f0e0, 0xff5a3c, 0x58b8ff]));
  });
  behind(s, 188, 26, 80, 0.06);
};

const power: District = (s) => {
  const { k, rnd, half } = s;
  k.box(-half * 0.28, 66, 128, 38, QUAY, QUAY + 31, paint(Skin.shed, 0x9aa09d, rnd, 0.35), plain(0x6f7472));
  for (let i = 0; i < 3; i++) {
    const a = -half * 0.28 - 42 + i * 42;
    k.box(a, 104, 27, 30, QUAY, QUAY + 58 + (i % 2) * 5, paint(Skin.piers, 0x868b89, rnd, 0.3), plain(0x5e6261));
    const foot = QUAY + 128 - i * 9;
    k.drum(a + 5, 146, 6.4, 4.6, QUAY, foot, plain(0xb1ada3, 0.2), undefined, 14);
    for (const [y0, y1, tint] of [[foot, foot + 7, 0x9c3226], [foot + 7, foot + 14, 0xc9c5ba], [foot + 14, foot + 21, 0x9c3226]] as const) k.drum(a + 5, 146, 4.6 - (y0 - foot) * 0.02, 4.4 - (y0 - foot) * 0.02, y0, y1, plain(tint), undefined, 14);
    for (const y of [foot * 0.6, foot + 20]) for (const e of [-1, 1]) k.lamp(a + 5 + e * 5.4, 141, y, 1.1, { ...RED, beat: 0.35 });
  }
  // Oil: tanks in their basins, a rack of pipes, a flare.
  for (let i = 0; i < 9; i++) {
    const [a, b] = [half * 0.42 + (i % 3) * 38 + span(rnd, -3, 3), 30 + Math.floor(i / 3) * 40];
    const r = pick(rnd, [11, 14, 16.5]);
    if (s.fits(a, b, r * 2, r * 2)) k.drum(a, b, r, r, QUAY, QUAY + span(rnd, 11, 17), { ...plain(pick(rnd, [0xc7c3b7, 0xb9b6ab, 0x9da4a2]), rnd()), flood: 0.3 }, plain(0x8f8d85), 20);
  }
  for (const y of [7, 10]) k.beam([-half * 0.7, QUAY + y, 26], [half * 0.86, QUAY + y, 14], 5, 1.4, plain(0x8a8c86));
  for (let i = 0; i < 12; i++) k.box(-half * 0.7 + i * half * 0.142, 26 - i * 1.09, 1, 5, QUAY, QUAY + 10, plain(0x73756f));
  k.drum(half * 0.9, 150, 1.5, 0.9, QUAY, 86, plain(0x7f8280), undefined, 8);
  k.lamp(half * 0.9, 150, 88.5, 3.4, { ...lamp(0xff8a30, 1), beat: 0.05 });
  for (let i = 0; i < 7; i++) mast(k, -half * 0.8 + i * half * 0.27, i % 2 ? 40 : 10, QUAY, 24);
  k.box(half * 0.35, -46, 5, 92, 1.4, 3.6, plain(0x73716a));
  ship(k, rnd, 'tanker', half * 0.35 - 34, -104, 122, 0.25);
  rows(s, 176, 238, [40, 24], 14, (a, b, w, d) => k.box(a, b, w, d, QUAY, QUAY + span(rnd, 9, 18), paint(Skin.shed, pick(rnd, SHEDS), rnd), plain(0x62645f)));
  behind(s, 252, 18, 60, 0.03);
};

const hill: District = (s) => {
  const { k, rnd, half } = s;
  lamps(k, -half + 4, half - 4, 2.4, QUAY, 25, 0xffc78a, 7, 0.5);
  // Streets climb in terraces; the walls that hold them show between the houses.
  const steps = [0, 34, 74, 118, 166, 218];
  steps.forEach((b0, i) => {
    const y = QUAY + i * 7.5;
    if (i) k.box(0, b0 + 150, half * 2.9, 300, y - 8, y, plain(0x7b7466, 0.7), { skin: Skin.ground, tint: 0x57584f });
    rows({ ...s, fits: (a, b, w, d) => Math.abs(a) < half * 1.42 && s.fits(a, b, w, d) }, b0 + 6, (steps[i + 1] ?? 262) - 14, i < 3 ? [17, 13] : [24, 20], 7, (a, b, w, d) => {
      const h = i < 3 ? span(rnd, 8, 24) : span(rnd, 26, 62);
      const o: Block = { a, b, w, d, y, h, paint: paint(Skin.flats, pick(rnd, i % 2 ? PASTEL : CONCRETE), rnd) };
      if (h > 40) flats(k, rnd, o);
      else house(k, rnd, o);
    });
  });
  sign(k, -half * 0.2, 5, QUAY + 17, 4, 2, 0xffd070);
  behind(s, 300, 60, 104, 0.05);
};

const village: District = (s) => {
  const { k, rnd, half } = s;
  lamps(k, -half + 4, half - 4, 2.2, QUAY, 21, 0xffb870, 6, 0.4);
  // Ferry hall with its clock tower.
  k.gable(-half * 0.35, 15, 46, 17, QUAY, QUAY + 9, 5, paint(Skin.piers, 0xb5a386, rnd, 0.3), plain(0x4b6259));
  k.box(-half * 0.35 + 29, 15, 8, 8, QUAY, QUAY + 30, paint(Skin.piers, 0xb5a386, rnd, 0.3), plain(0x4b6259));
  k.drum(-half * 0.35 + 29, 15, 4.4, 0.5, QUAY + 30, QUAY + 37, plain(0x4b6259), undefined, 8);
  for (const e of [-1, 1]) k.box(-half * 0.35 + e * 12, -11, 6, 24, 1.2, 2.8, plain(0x6f685a));
  ship(k, rnd, 'liner', -half * 0.35 - 3, -31, 38);
  rows(s, 30, 190, [18, 15], 7, (a, b, w, d) => house(k, rnd, { a, b, w, d, y: QUAY, h: 8 + rnd() ** 1.5 * 26, paint: paint(pick(rnd, [Skin.flats, Skin.flats, Skin.piers]), pick(rnd, BRICK), rnd) }));
  behind(s, 205, 24, 70, 0.08);
};

/** Clockwise from the south as cameras count: what lies opposite `yaw` is seen from `yaw + π`. Gaps between are water. */
const SLOTS: readonly Slot[] = [
  { from: 3.1, to: 3.78, far: 455, build: port },
  { from: 3.94, to: 4.62, far: 474, build: centre },
  { from: 4.62, to: 5.22, far: 488, build: estates },
  { from: 5.22, to: 5.9, far: 462, build: oldTown },
  { from: 6.07, to: 6.83, far: 452, build: yard },
  { from: 6.83, to: 7.42, far: 478, build: godowns },
  { from: 7.42, to: 8.06, far: 464, build: power },
  { from: 8.24, to: 8.96, far: 456, build: hill },
  { from: 8.96, to: 9.383, far: 492, build: village },
];

/** Moles, with a light at the end: from where, to where. Yaw and metres. */
const MOLES: readonly (readonly [number, number, number, number])[] = [[5.93, 476, 5.82, 366], [8.09, 480, 8.01, 372], [3.07, 484, 3.09, 390]];
/** Ships at anchor, all swung round by the same tide. */
const ANCHORED: readonly { kind: Ship; yaw: number; far: number; length: number }[] = [
  { kind: 'bulk', yaw: 3.58, far: 372, length: 132 },
  { kind: 'tanker', yaw: 4.4, far: 392, length: 148 },
  { kind: 'barge', yaw: 4.08, far: 348, length: 42 },
  { kind: 'boxes', yaw: 5.42, far: 376, length: 156 },
  { kind: 'barge', yaw: 6.2, far: 352, length: 38 },
  { kind: 'bulk', yaw: 7.06, far: 380, length: 118 },
  { kind: 'liner', yaw: 7.42, far: 386, length: 96 },
  { kind: 'barge', yaw: 8.5, far: 344, length: 46 },
  { kind: 'boxes', yaw: 9.05, far: 386, length: 124 },
];
const TIDE = 0.62;

const spot = (yaw: number, far: number): [x: number, z: number] => [Math.sin(yaw) * far, Math.cos(yaw) * far];

/** Road on stilts through these points. `from`: metres of it before the first. */
function viaduct(k: Kit, points: readonly (readonly [number, number, number])[], wide: number, from: number, stilts = true): void {
  let run = from;
  points.slice(1).forEach((q, i) => {
    const p = points[i]!;
    const length = Math.hypot(q[0] - p[0], q[2] - p[2]);
    k.beam(p, q, wide, 1.8, { skin: Skin.road, tint: 0x8b8880 }, run);
    const [sa, sb] = [(q[2] - p[2]) / length, -(q[0] - p[0]) / length];
    for (const e of [-1, 1]) k.beam([p[0] + (sa * e * wide) / 2, p[1] + 1.3, p[2] + (sb * e * wide) / 2], [q[0] + (sa * e * wide) / 2, q[1] + 1.3, q[2] + (sb * e * wide) / 2], 0.5, 1, plain(0x9a968c));
    const n = Math.max(1, Math.round(length / 32));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const [a, y, b] = [0, 1, 2].map((c) => p[c]! + (q[c]! - p[c]!) * t) as [number, number, number];
      if (stilts) k.box(a, b, 2.6, 2.6, 0, y - 0.9, plain(0x8b8880));
      for (const e of j % 2 ? [-1] : [1]) k.lamp(a + (sa * e * wide) / 2, b + (sb * e * wide) / 2, y + 9, 0.8, lamp(SODIUM, 0.7));
    }
    run += length;
  });
}

/** Between two shores, `length` metres apart along a. Masts and cables carry it. */
function bridge(k: Kit, length: number, masts: number, high: number): void {
  const deck = 30;
  const paint = plain(masts > 1 ? 0x7f3b2c : 0xc4c2ba);
  const reach = length / 2 + 74;
  viaduct(k, [[-reach, 9, 40], [-length / 2, deck, 0], [0, deck + 2, 0], [length / 2, deck, 0], [reach, 9, 40]], 15, 0, false);
  const towers = masts > 1 ? [-length * 0.36, length * 0.36] : [-length * 0.12];
  for (const a of towers) {
    for (const e of [-9, 9]) k.box(a, e, 4, 3.4, -2, high, { ...paint, flood: 0.35 });
    for (const y of [deck - 5, deck + 24, high - 5]) k.box(a, 0, 3.4, 16, y, y + 3.6, { ...paint, flood: 0.35 });
    for (const e of [-9, 9]) k.lamp(a, e, high + 1, 1.2, RED);
  }
  for (const e of [-8, 8]) {
    if (masts > 1) {
      const [l, r] = towers as [number, number];
      const STEPS = 22;
      const sag = (t: number): [number, number, number] => [l + (r - l) * t, deck + 5 + (high - deck - 6) * (2 * t - 1) ** 2, e];
      for (let i = 0; i < STEPS; i++) {
        k.beam(sag(i / STEPS), sag((i + 1) / STEPS), 0.8, 0.8, paint);
        const [a, y] = sag((i + 0.5) / STEPS);
        k.beam([a, deck + 1, e], [a, y, e], 0.32, 0.32, paint);
        if (i % 2) k.lamp(a, e, y + 0.8, 0.6, lamp(0xfff0d8, 0.4));
      }
      for (const [t, s] of [[l, -1], [r, 1]] as const) k.beam([t, high, e], [t + s * length * 0.42, deck - 6, e], 0.8, 0.8, paint);
    } else
      for (let i = 1; i < 11; i++)
        for (const s of [-1, 1]) k.beam([towers[0]!, high - i * 3.4, e * 0.4], [towers[0]! + s * i * length * 0.055, deck + 1, e], 0.4, 0.4, paint);
  }
}

/** Ground of a district as far as its neighbours, and the wall to the water. */
function ground(k: Kit, { from, to, far }: Slot): void {
  const paint: Paint = { skin: Skin.ground, tint: 0x4d4e4c };
  const edge = (b: number, side: number): number => Math.tan((side * (to - from)) / 2) * (far + b);
  const bands = [0, 60, 180, 360, DEEP - far];
  bands.slice(1).forEach((b1, i) => {
    const b0 = bands[i]!;
    const [l0, r0, l1, r1] = [edge(b0, -1), edge(b0, 1), edge(b1, -1), edge(b1, 1)];
    k.raise(0, (b0 + b1) / 2, r0 - l0, b1 - b0, QUAY);
    k.quad([[l1, QUAY, b1], [r1, QUAY, b1], [r0, QUAY, b0], [l0, QUAY, b0]], [l1, b1, r1, b1, r0, b0, l0, b0], 4000, 4000, paint);
    for (const [p, q] of [[[l0, b0], [l1, b1]], [[r1, b1], [r0, b0]]] as const) k.quad([[p[0], -2, p[1]], [q[0], -2, q[1]], [q[0], QUAY, q[1]], [p[0], QUAY, p[1]]], [0, 0, b1 - b0, 0, b1 - b0, 5, 0, 5], b1 - b0, 5, plain(0x6d695f, 0.9));
  });
  const [l, r] = [edge(0, -1), edge(0, 1)];
  k.quad([[r, -2, 0], [l, -2, 0], [l, QUAY, 0], [r, QUAY, 0]], [0, 0, r - l, 0, r - l, 5, 0, 5], r - l, 5, plain(0x6d695f, 0.9));
  // Fenders and a kerb.
  for (let a = l + 6; a < r - 4; a += 12) k.box(a, -0.5, 1.4, 1, 0, 2.6, plain(0x2b2a28));
}

/** The whole far side of the bay. Always the same. */
export function farShore(): Kit {
  const k = new Kit();
  SLOTS.forEach((slot, i) => {
    const mid = (slot.from + slot.to) / 2;
    const wedge = (slot.to - slot.from) / 2;
    const fits: Site['fits'] = (a, b, w, d, spare = 4) => {
      const [p, q] = [Math.abs(a) + w / 2 + spare, slot.far + b];
      return Math.atan2(p, q - d / 2) < wedge && Math.hypot(p, q + d / 2) < DEEP;
    };
    k.frame(...spot(mid, slot.far), mid);
    ground(k, slot);
    slot.build({ k, rnd: random(977 + i * 131), half: Math.tan(wedge) * slot.far, fits });
  });
  for (const [y0, r0, y1, r1] of MOLES) {
    const [p, q] = [spot(y0, r0), spot(y1, r1)];
    k.frame(...p, Math.atan2(q[0] - p[0], q[1] - p[1]));
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    k.box(0, long / 2, 9, long, -2, 2.6, plain(0x6a665c, 0.9));
    k.box(2.6, long / 2, 1.6, long, 2.6, 4.2, plain(0x7a766b));
    k.drum(0, long - 5, 2.6, 1.8, 2.6, 15, plain(y0 > 6 ? 0x8f2e24 : 0xc6c3ba), undefined, 10);
    k.lamp(0, long - 5, 16.4, 1.4, { ...lamp(y0 > 6 ? 0xff3020 : 0x40ff90, 0.9), beat: 0.6 });
    for (let b = 24; b < long - 20; b += 34) k.lamp(-3, b, 7, 0.7, lamp(SODIUM, 0.4));
  }
  // The channels, spanned where the shores come close.
  for (const [yaw, far, length, masts, high] of [[3.86, 536, 94, 2, 108], [5.985, 526, 94, 1, 128]] as const) {
    k.frame(...spot(yaw, far), yaw);
    bridge(k, length * 2, masts, high);
  }
  ANCHORED.forEach(({ kind, yaw, far, length }, i) => {
    const rnd = random(5231 + i * 17);
    k.frame(...spot(yaw, far), TIDE + (rnd() - 0.5) * 0.3);
    ship(k, rnd, kind, 0, 0, length, 0, true);
  });
  return k;
}
