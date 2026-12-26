import { curtainOf, Mat, type MeshWriter, type ScreenProgramme, screenLight, screenSeed, type SetShape, SIGN_SLOTS, signOf, type SignShape, type SignSlot, type SignWish, signSlot, STEPS } from '../../../../engine';
import { TURNS, turnsOf } from '../../../../model';
import type { RoomCtx } from '../../context';
import { bulb, face, nits, tubeLight } from './lamps';
import { cable } from './shapes';
import { leadOf } from './variety';

/** The emission of a sign face follows glow squared; slots are measured at this value. */
const FULL = 0.42;
const lampLit = (slot: SignSlot): boolean => slot.kind === 'painted' || slot.kind === 'banner';

/** Seed that places close to one another get far apart. `slot` counts the signs of one cell. */
export function signSeed({ town: { grid }, cell }: Pick<RoomCtx, 'town' | 'cell'>, slot: number): number {
  const [i, j] = [Math.round(grid.centers[cell * 2]! / 6), Math.round(grid.centers[cell * 2 + 1]! / 6)];
  return (((i * 0.7548776662466927 + j * 0.5698402909980532 + slot * 0.6180339887498949) % 1) + 1) % 1;
}

/** A sign that nobody meets again within 80 m. */
export function newSign({ signs }: MeshWriter, shape: SetShape, wish: SignWish = {}): SignSlot {
  let slot: SignSlot;
  let tries = 0;
  do {
    slot = signOf(shape, signs.next % (TURNS * STEPS), wish);
    signs.next += TURNS;
  } while (signs.names.has(slot.id) && ++tries < STEPS);
  signs.names.add(slot.id);
  return slot;
}

/** Sets the surface for a door curtain that nobody meets again within 80 m, and returns what each of its lengths shows. */
export function curtainPrint(w: MeshWriter, count: number, dye?: number): readonly SignSlot['uv'][] {
  const n = w.signs.next % (TURNS * STEPS);
  w.signs.next += TURNS;
  const drawn = SIGN_SLOTS.noren[n % TURNS];
  if (drawn) {
    w.surface(Mat.sign, 0xffffff, { wear: 0.55 });
    const [u0, v0, u1, v1] = drawn.uv;
    return Array.from({ length: count }, (_, i) => [u0 + ((u1 - u0) * i) / count, v0, u0 + ((u1 - u0) * (i + 1)) / count, v1]);
  }
  const { board, seed, uvs } = curtainOf(n, count, dye);
  w.surface(Mat.sign, board, { seed, wear: 0.55 });
  return uvs;
}

/** A sign of a whole building, the same for every storey and cell that draws a part of it. `roll` 0..1 tells several apart. */
export function buildingSign({ town: { grid }, cell }: Pick<RoomCtx, 'town' | 'cell'>, shape: SetShape, roll: number, wish: SignWish = {}): SignSlot {
  return signOf(shape, turnsOf(grid)[leadOf(grid, cell)]! + TURNS * (2 + Math.floor(roll * (STEPS - 2))), wish);
}

/** Entry `k` in the directory of a building. A name that comes round again, after 16 entries, has another dress. */
export function listedSign({ town: { grid }, cell }: Pick<RoomCtx, 'town' | 'cell'>, shape: SetShape, k: number): SignSlot {
  return signOf(shape, turnsOf(grid)[cell]! + TURNS * (2 + k));
}

type Corner = readonly [x: number, y: number, z: number];
/** What a sign shows. `at` places the face: s to the right and t up, both 0..1. `cut` leaves only this part of it. */
export function signFace(w: MeshWriter, slot: SignSlot, at: (s: number, t: number) => Corner, { glow = FULL, seed = 0.5, wear = 0.4 }: { glow?: number; seed?: number; wear?: number } = {}, cut: SignSlot['uv'] = [0, 0, 1, 1]): void {
  const piece = ([x0, y0, x1, y1]: SignSlot['uv'], [u0, v0, u1, v1]: SignSlot['uv'], turned: boolean) => {
    const [l, b, r, t] = [Math.max(x0, cut[0]), Math.max(y0, cut[1]), Math.min(x1, cut[2]), Math.min(y1, cut[3])];
    if (r <= l || t <= b) return;
    const [sl, sr, sb, st] = [(l - x0) / (x1 - x0), (r - x0) / (x1 - x0), (b - y0) / (y1 - y0), (t - y0) / (y1 - y0)];
    const [u, v] = [(k: number) => u0 + (u1 - u0) * k, (k: number) => v0 + (v1 - v0) * k];
    if (turned) w.quad(at(l, t), at(l, b), at(r, b), at(r, t), [u(1 - st), v(sl), u(1 - sb), v(sr)]);
    else w.quad(at(l, b), at(r, b), at(r, t), at(l, t), [u(sl), v(sb), u(sr), v(st)]);
  };
  if (slot.letters) for (const c of slot.letters) w.surface(Mat.sign, slot.board!, { glow: slot.kind === 'painted' ? 0 : glow, seed: c.seed, wear }), piece(c.at, c.uv, c.turned);
  else w.surface(Mat.sign, 0xffffff, { glow, seed, wear }), piece([0, 0, 1, 1], slot.uv, false);
}

interface SignMount {
  /** Wall plane the sign is fixed to. */
  z?: number;
  seed?: number;
  glow?: number;
  /** Lamps over painted signs. */
  lamps?: boolean;
}

/** Light a sign throws along +z of the frame, from its middle. */
export function signGlow(w: MeshWriter, slot: SignSlot, x: number, y: number, z: number, width: number, height: number, glow = FULL, dir?: readonly [number, number, number]): void {
  const power = slot.nits * (glow / FULL) ** 2;
  if (power < 4) return;
  const area = width * height;
  w.light('rect', x, y, z, { color: slot.color, power, dir, along: dir ? [dir[2], 0, -dir[0]] : undefined, w: width, h: height, range: Math.min(14, 2 + Math.sqrt((power * area) / 1.5)) });
}

/** Swan-neck lamp reaching over a board; y is its fixing, the shade hangs at `out` before the wall. */
export function swanNeck(w: MeshWriter, x: number, y: number, z: number, out = 0.55, color = 0xffc98a): void {
  w.stream('detail').surface(Mat.darkMetal, 0x23272a, { wear: 0.5 });
  w.cylinder(x, y - 0.05, z + 0.02, y + 0.05, 0.05, 0.05, 6, 'none');
  w.tube([[x, y, z], [x, y + 0.16, z + out * 0.3], [x, y + 0.2, z + out * 0.75], [x, y + 0.1, z + out]], 0.013, 5);
  w.cylinder(x, y - 0.02, z + out, y + 0.1, 0.12, 0.035, 9, 'none');
  w.surface(Mat.neon, color, { glow: 0.5 }).cylinder(x, y - 0.02, z + out, y + 0.03, 0.045, 0.03, 6, 'both');
  w.light('spot', x, y - 0.03, z + out, { color, power: 110, dir: [0, -1, -0.55], angle: 1.05, range: 4, shadow: 0.1 });
}

/** The body of a sign for its kind and its face, on the wall plane at z; bottom centre at (x, y). Returns the depth of the face. */
export function signBody(w: MeshWriter, slot: SignSlot, x: number, y: number, width: number, { z = 0, seed = 0.5, glow = FULL, lamps = true }: SignMount = {}): number {
  const h = width / slot.aspect;
  const [x0, x1, y1] = [x - width / 2, x + width / 2, y + h];
  const deep = { lightbox: 0.17, channel: 0.09, neon: 0.07, painted: 0.035, banner: 0.02, matrix: 0.14, paper: 0.02 }[slot.kind];
  const face = z + deep;
  const front = (s: number, t: number): Corner => [x0 + width * s, y + h * t, face];
  w.stream('core');
  if (slot.kind === 'banner') {
    signFace(w, slot, front, { glow, seed });
    w.stream('detail').surface(Mat.fabric, 0xc8c2b2);
    for (const [px, py, s, t] of [[x0, y, -1, -1], [x1, y, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]] as const) w.tube([[px, py, face], [px + s * 0.1, py + t * 0.09, z]], 0.006, 3);
    return face;
  }
  const lip = slot.kind === 'lightbox' ? 0.022 : slot.kind === 'matrix' ? 0.03 : 0.012;
  const [paint, rough] = slot.kind === 'lightbox' ? [seed < 0.5 ? 0xb9b6ac : 0x3a3d40, 0.65] : slot.kind === 'painted' ? [0x5a554c, 0.8] : [0x24272a, 0.5];
  w.surface(Mat.metal, paint, { wear: rough }).box(x0 - lip, y - lip, z, x1 + lip, y1 + lip, face, 'kf');
  // Retaining lip round the face.
  const rim = face + 0.008;
  w.box(x0 - lip, y - lip, face, x1 + lip, y, rim, 'k').box(x0 - lip, y1, face, x1 + lip, y1 + lip, rim, 'k').box(x0 - lip, y, face, x0, y1, rim, 'ktb').box(x1, y, face, x1 + lip, y1, rim, 'ktb');
  signFace(w, slot, front, { glow, seed });
  signGlow(w, slot, x, y + h / 2, face + 0.02, width, h, glow);
  w.stream('detail');
  if (slot.kind === 'neon') {
    // Transformer and its high-tension leads.
    const s = seed < 0.5 ? -1 : 1;
    const tx = x + s * (width / 2 - 0.16);
    w.surface(Mat.galvanised, 0xffffff, { wear: 0.7 }).box(tx - 0.11, y - 0.2, z, tx + 0.11, y - 0.05, z + 0.09, 'k');
    w.surface(Mat.rubber, 0x101112);
    w.tube([[tx - 0.05, y - 0.07, z + 0.05], [tx - 0.09, y - 0.03, z + 0.09], [tx - 0.06, y + 0.02, z + 0.06]], 0.006, 3).tube([[tx + 0.04, y - 0.07, z + 0.05], [tx + 0.07, y - 0.02, z + 0.1], [tx + 0.05, y + 0.02, z + 0.06]], 0.006, 3);
  } else if (slot.kind === 'matrix') {
    w.surface(Mat.darkMetal, 0x16181a).box(x0 - lip, y1 + lip, face, x1 + lip, y1 + lip + 0.012, face + 0.12, '');
  } else if (lampLit(slot) && lamps && width > 0.9 && glow > 0) {
    const n = width > 2 ? 2 : 1;
    for (let i = 0; i < n; i++) swanNeck(w, x + width * ((i + 0.5) / n - 0.5), y1 + 0.12, z, 0.42 + h * 0.2);
  }
  if (slot.kind === 'lightbox' && seed > 0.25) cable(w.surface(Mat.rubber, 0x141516), [x1 - 0.1, y1 + lip, z + 0.05], [x1 + 0.05, y1 + 0.35, z], -0.04, 0.008, 3);
  return face;
}

/** Board on a wall, centred at x, bottom at y; `color` is the light it should throw. Returns its width. */
export function wallSign(w: MeshWriter, shape: SignShape, seed: number, x: number, y: number, height: number, maxWidth: number, color: number, glow = FULL, z = 0.02, wish: SignWish = {}): number {
  const slot = shape === 'wide' || shape === 'tall' || shape === 'icon' ? newSign(w, shape, { color, ...wish }) : signSlot(shape, seed, { color, ...wish });
  const width = Math.min(maxWidth, height * slot.aspect);
  signBody(w, slot, x, y, width, { z, seed, glow });
  return width;
}

/** Double-sided sign standing out from the wall at x, bottom at y, clear of anything closer than z. Returns its reach. */
export function bladeSign(w: MeshWriter, seed: number, x: number, y: number, height: number, maxReach: number, color: number, glow = FULL, z = 0, wish: SignWish = {}): number {
  const slot = newSign(w, 'tall', { color, ...wish });
  const width = Math.min(maxReach - 0.3, height * slot.aspect);
  const h = width / slot.aspect;
  y += (height - h) / 2;
  const z0 = z + 0.28;
  const z1 = z0 + width;
  const t = slot.kind === 'lightbox' ? 0.13 : slot.kind === 'matrix' ? 0.12 : 0.07;
  const rust = 0.4 + 0.5 * ((seed * 7.7) % 1);
  // Square tubes with wall plates, and stays for the tall ones.
  w.stream('core').surface(Mat.metal, 0x4a4d4c, { wear: rust });
  for (const by of [y + h * 0.12, y + h * 0.88]) {
    w.box(x - 0.025, by - 0.025, 0, x + 0.025, by + 0.025, z0, 'kf');
    w.box(x - 0.09, by - 0.09, 0, x + 0.09, by + 0.09, 0.015, 'k');
  }
  const lip = 0.02;
  w.surface(Mat.metal, seed < 0.5 ? 0xa9a79c : 0x2c2f32, { wear: rust });
  w.box(x - t, y - lip, z0 - lip, x + t, y, z1 + lip, '').box(x - t, y + h, z0 - lip, x + t, y + h + lip, z1 + lip, '');
  w.box(x - t, y, z0 - lip, x + t, y + h, z0, 'tb').box(x - t, y, z1, x + t, y + h, z1 + lip, 'tb');
  const s = t - 0.01;
  signFace(w, slot, (a, b) => [x - s, y + h * b, z0 + width * a], { glow, seed });
  signFace(w, slot, (a, b) => [x + s, y + h * b, z1 - width * a], { glow, seed });
  w.stream('detail').surface(Mat.rubber, 0x121314);
  cable(w, [x, y + h * 0.88, 0.02], [x, y + h + lip, z0 + width * 0.3], 0.12, 0.009, 4);
  if (h > 2) {
    w.surface(Mat.galvanised, 0xffffff);
    for (const e of [-0.55, 0.55]) w.tube([[x + e, y + h + 0.5, 0], [x, y + h, z1 - 0.1]], 0.006, 3);
  }
  for (const e of [-1, 1]) signGlow(w, slot, x + e * (t + 0.02), y + h / 2, (z0 + z1) / 2, width, h, glow, [e, 0, 0]);
  return z1;
}

/** Sign standing off a corner of the house and facing where the corner points, so that both sides read it; `turn` is that direction from the wall's normal. */
export function cornerSign(w: MeshWriter, seed: number, x: number, y: number, height: number, turn: number, maxWidth: number, color: number, glow = FULL, wish: SignWish = {}): void {
  const slot = newSign(w, 'tall', { color, ...wish });
  const width = Math.min(maxWidth, height * slot.aspect);
  const h = width / slot.aspect;
  const off = 0.3;
  w.push().translate(x, y + (height - h) / 2, 0).rotate('y', turn);
  w.stream('core').surface(Mat.metal, 0x4a4d4c, { wear: 0.4 + 0.5 * ((seed * 7.7) % 1) });
  for (const t of [0.14, 0.86]) w.box(-0.03, h * t - 0.03, -0.1, 0.03, h * t + 0.03, off, 'kf');
  w.surface(Mat.metal, 0x2c2f32, { wear: 0.6 }).box(-width / 2 - 0.02, -0.02, off - 0.03, width / 2 + 0.02, h + 0.02, off, 'f');
  signBody(w, slot, 0, 0, width, { z: off, seed, glow, lamps: false });
  w.pop();
}

/** Blades one above another on a corner, as dense as in Mong Kok or Kabukicho, from y0 up to y1. */
export function signStack(w: MeshWriter, seed: number, x: number, y0: number, y1: number, maxReach: number, color: number, z = 0): void {
  const rnd = (i: number) => (Math.sin(seed * 917.3 + i * 78.233) * 43758.5453) % 1;
  for (let i = 0, y = y0; y1 - y > 0.8 && i < 24; i++) {
    const r = Math.abs(rnd(i));
    const h = Math.min(y1 - y, 0.9 + Math.abs(rnd(i + 40)) ** 1.6 * 4);
    if (r < 0.3) {
      const slot = newSign(w, 'icon');
      const size = Math.min(h, maxReach - 0.35, 0.9);
      w.push().translate(x, y, 0.28 + size / 2 + z).rotate('y', -Math.PI / 2);
      signBody(w, slot, 0, 0, size, { z: 0, seed: r * 3, lamps: false });
      w.rotate('y', Math.PI);
      signBody(w, slot, 0, 0, size, { z: 0, seed: r * 3, lamps: false });
      w.pop();
      w.stream('detail').surface(Mat.metal, 0x3c3f40, { wear: 0.8 }).box(x - 0.02, y + size * 0.5, 0, x + 0.02, y + size * 0.5 + 0.04, 0.28 + z, 'kf');
      y += size + 0.12;
    } else {
      bladeSign(w, (seed + i * 0.6180339887498949) % 1, x, y, h, maxReach * (0.65 + 0.35 * r), color, FULL, z, { color: undefined });
      y += h + 0.1;
    }
  }
}

/** Everybody in the house in one case standing out at x, a panel to a name; some are vacant. Returns its height. */
export function signCase(w: MeshWriter, seed: number, x: number, y: number, floors: number, reach: number, z = 0, wish: SignWish = {}): number {
  const [z0, z1, t] = [z + 0.2, z + reach, 0.12];
  const each = (z1 - z0) / 4 + 0.02;
  const top = y + floors * each;
  const steel = seed < 0.5 ? 0x9a9a94 : 0x26292c;
  w.stream('core').surface(Mat.metal, steel, { wear: 0.5 }).box(x - t, y - 0.03, z0 - 0.03, x + t, top + 0.03, z1 + 0.03, '');
  for (const by of [y + 0.2, top - 0.2]) w.box(x - 0.03, by - 0.03, 0, x + 0.03, by + 0.03, z0, 'kf');
  let lit = 0;
  let brightest: SignSlot | null = null;
  for (let i = 0; i < floors; i++) {
    const vacant = (seed * 37.7 + i * 0.7548776662466927) % 1 < 0.16;
    const [a, b] = [y + i * each + 0.012, y + (i + 1) * each - 0.012];
    const s = t + 0.006;
    if (vacant) {
      w.surface(Mat.plastic, 0xb8b5aa, { wear: 0.8 });
      w.quad([x - s, a, z0], [x - s, a, z1], [x - s, b, z1], [x - s, b, z0]);
      w.quad([x + s, a, z1], [x + s, a, z0], [x + s, b, z0], [x + s, b, z1]);
      continue;
    }
    const slot = newSign(w, 'wide', { kinds: ['lightbox'], ...wish });
    const high = Math.min(b - a, ((z1 - z0) / slot.aspect) * 1.2);
    const [m, wide, low] = [(z0 + z1) / 2, Math.min(z1 - z0, high * slot.aspect * 1.2) / 2, (a + b - high) / 2];
    signFace(w, slot, (u, v) => [x - s, low + high * v, m + wide * (2 * u - 1)], { seed: (seed + i * 0.37) % 1 });
    signFace(w, slot, (u, v) => [x + s, low + high * v, m - wide * (2 * u - 1)], { seed: (seed + i * 0.37) % 1 });
    lit += slot.nits / floors;
    if (!brightest || slot.nits > brightest.nits) brightest = slot;
  }
  if (brightest) for (const e of [-1, 1]) signGlow(w, { ...brightest, nits: lit }, x + e * (t + 0.03), (y + top) / 2, (z0 + z1) / 2, z1 - z0, top - y, FULL, [e, 0, 0]);
  return top - y;
}

/** Menu or bill in a lit case on the wall, bottom centre at (x, y). */
export function posterCase(w: MeshWriter, seed: number, x: number, y: number, height: number, z = 0, wish: SignWish = {}): void {
  const slot = signSlot('poster', seed, wish);
  signBody(w, slot, x, y, height * slot.aspect, { z, seed, glow: 0.3 });
}

/** Cloth banner looped to a pole and its cross-bar, standing at (x, y, z) and facing local ±z; only its free corner moves. */
export function flagBanner(w: MeshWriter, seed: number, x: number, y: number, z: number, height = 1.8, wish: SignWish = {}): void {
  const slot = SIGN_SLOTS.flag[w.signs.next % TURNS] ?? newSign(w, 'tall', { ...wish, kinds: ['banner'] });
  const width = height * slot.aspect;
  const [x0, y0] = [x + 0.035, y + 0.42 + 0.25 * seed];
  const top = y0 + height;
  w.stream('detail').surface(Mat.plastic, 0xd8d6cc).cylinder(x, y + 0.1, z, top + 0.09, 0.012, 0.01, 6, 'top').tube([[x, top + 0.035, z], [x0 + width + 0.02, top + 0.035, z]], 0.007, 4);
  if (seed < 0.6) w.surface(Mat.concrete, 0x8a8a84, { wear: 0.8 }).cylinder(x, y, z, y + 0.12, 0.17, 0.15, 10, 'top');
  else w.surface(Mat.plastic, seed < 0.8 ? 0x2f5f92 : 0xb9b7ae, { wear: 0.7 }).box(x - 0.2, y, z - 0.15, x + 0.2, y + 0.11, z + 0.15, 'b');
  // Loops down the pole and along the bar.
  w.surface(Mat.fabric, 0xd9d4c6);
  for (let i = 0, by = top - 0.05; i < 5; i++, by -= (height - 0.1) / 4) w.box(x - 0.017, by, z - 0.017, x0 + 0.004, by + 0.025, z + 0.017, '');
  for (const s of [0.1, 0.5, 0.9]) w.box(x0 + width * s - 0.012, top - 0.01, z - 0.01, x0 + width * s + 0.012, top + 0.046, z + 0.01, '');
  const sway = ((seed * 9.1) % 1 < 0.5 ? -1 : 1) * (0.05 + 0.09 * ((seed * 5.3) % 1));
  const out = (s: number, t: number) => sway * s * (1 - t) ** 1.5 + 0.014 * s * Math.sin(seed * 20 + 7 * t + 4 * s);
  const [cols, rows] = [2, 4];
  for (const back of [0, 1])
    for (let i = 0; i < cols * rows; i++) {
      const [u, v] = [(i % cols) / cols, Math.floor(i / cols) / rows];
      signFace(w, slot, (s, t) => [x0 + width * (back ? 1 - s : s), y0 + height * t, z + out(back ? 1 - s : s, t) - back * 0.003], { wear: 0.5 }, [u, v, u + 1 / cols, v + 1 / rows]);
    }
}

/** Flat LED strip on the wall plane. */
export function strip(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, color: number, power = 1.2, glow = 0.45): void {
  w.stream('core').surface(Mat.neon, color, { glow }).rect(x0, y0, x1, y1, z);
  if (power <= 0) return;
  const [m, n] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (x1 - x0 > y1 - y0) tubeLight(w, [x0, n, z + 0.05], [x1, n, z + 0.05], color, glow, y1 - y0);
  else tubeLight(w, [m, y0, z + 0.05], [m, y1, z + 0.05], color, glow, x1 - x0);
}

/** LED wall in its steel frame, back on the plane at z. */
export function screen(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, programme: ScreenProgramme, seed = 0.5, glow = 0.4): void {
  const deep = 0.22;
  const rim = z + deep + 0.012;
  w.stream('core').surface(Mat.darkMetal, 0x121416);
  w.box(x0 - 0.05, y0 - 0.05, z, x1 + 0.05, y0, rim, 'k').box(x0 - 0.05, y1, z, x1 + 0.05, y1 + 0.05, rim, 'k').box(x0 - 0.05, y0, z, x0, y1, rim, 'ktb').box(x1, y0, z, x1 + 0.05, y1, rim, 'ktb');
  w.surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(programme, seed) }).rect(x0, y0, x1, y1, z + deep, [0, 0, 1, 1]);
  w.stream('detail').surface(Mat.darkMetal, 0x1c1f22).box(x0 - 0.05, y1 + 0.05, z, x1 + 0.05, y1 + 0.07, z + deep + 0.16, '');
  face(w, x0, y0, x1, y1, z + deep + 0.02, screenLight(programme, Math.min(x1 - x0, y1 - y0)), glow, 0.25, { shadow: 0.4 });
}

/** Half-widths of a paper lantern against its height. */
const BARREL = [[0, 0.58], [0.08, 0.78], [0.25, 0.95], [0.5, 1], [0.75, 0.95], [0.92, 0.78], [1, 0.58]] as const;

/** Paper lantern hanging from (x, y, z), lettered or plain. */
export function lantern(w: MeshWriter, x: number, y: number, z: number, r: number, h: number, color: number, power = 1.5, glow = 0.36): void {
  const slot = signSlot('lantern', Math.abs(Math.sin((x + z * 3.1) * 12.9)) % 1, { color });
  const y1 = y - 0.12;
  const y0 = y1 - h;
  const seg = 12;
  const [u0, v0, u1, v1] = slot.uv;
  w.stream('core').surface(Mat.sign, 0xffffff, { glow, seed: (Math.abs(x * 0.37 + z * 0.71) % 1) * 0.85 });
  const first = w.count;
  const turn = x * 7 + z * 5;
  for (const [t, k] of BARREL)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2 + turn;
      const lean = (t - 0.5) * 1.3;
      const l = Math.hypot(1, lean);
      w.vertex(x + Math.cos(a) * r * k, y0 + h * t, z - Math.sin(a) * r * k, Math.cos(a) / l, lean / l, -Math.sin(a) / l, u0 + ((u1 - u0) * i) / seg, v0 + (v1 - v0) * t);
    }
  for (let j = 0; j < BARREL.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = first + j * (seg + 1) + i;
      const b = a + seg + 1;
      w.tri(a, a + 1, b + 1);
      w.tri(a, b + 1, b);
    }
  w.stream('detail').surface(Mat.darkMetal, 0x141110);
  w.cylinder(x, y1 - 0.01, z, y1 + 0.035, r * 0.6, r * 0.6, 8, 'both').cylinder(x, y0 - 0.03, z, y0 + 0.01, r * 0.6, r * 0.6, 8, 'both').tube([[x, y1, z], [x, y, z]], 0.006, 3);
  if (power <= 0) return;
  bulb(w, x, y0 + h / 2, z, slot.color, nits(glow) * Math.PI * r * h * 0.6, { w: r * 2, shadow: 0.15 });
}
