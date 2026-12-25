import { Mat, type MeshWriter } from '../../../../engine';
import type { RoomCtx, WallCtx } from '../../context';
import { balcony, build, cageOver, closed, coolerAt, did, grilleOver, hoodOver, type MassingRule, outline, painted, plan, riser, type Rules, type Skin, window, type WindowLook } from '../../plan';
import { band, doorUnit, FLUORESCENT, mixColor, shade } from '../common';
import type { Piece } from '../common/variety';

type Kind = 'window' | 'wide' | 'pair' | 'bath' | 'balcony' | 'stair' | 'door';

/** Walk-up tenement: rooms wherever they were needed, a window for each, balconies for those who could pay. */
export const TENEMENT: Rules<Kind> = {
  openings: {
    window: { width: [0.85, 1.35], sill: [0.72, 1.12], head: [2.05, 2.5], reveal: [0.14, 0.3] },
    wide: { width: [1.6, 2.5], sill: [0.72, 1], head: [2.1, 2.5], reveal: [0.12, 0.24], least: 1.3, instead: 'window' },
    pair: { width: [0.55, 0.8], count: [2, 2], gap: [0.14, 0.34], sill: [0.8, 1.15], head: [2.1, 2.45], reveal: [0.14, 0.28] },
    bath: { width: [0.38, 0.6], sill: [1.3, 1.6], head: [1.95, 2.3], reveal: [0.1, 0.2], least: 0.35, use: 'bath' },
    balcony: { width: [1.1, 2], sill: [0.02, 0.05], head: [2.1, 2.35], reveal: [0.14, 0.24], reach: [0.75, 1.1], instead: 'window', least: 1 },
    stair: { width: [0.55, 0.95], sill: [0.4, 1.4], head: [2.6, 3], reveal: [0.18, 0.3], use: 'common' },
    door: { width: [0.9, 0.98], sill: [0.02, 0.02], head: [2.05, 2.12], reveal: [0.18, 0.2] },
  },
  door: 'door',
  zones: {
    middle: [
      [{ bay: [1.5, 2.3], uneven: 0.7, pier: [0.25, 1], order: 'columns', odd: 0.16, align: [0.1, 0.9], fill: [['window', 6], ['pair', 1.6], ['bath', 1.4], ['wide', 1.2], [null, 0.7]] }, 4],
      [{ bay: [1.9, 2.9], uneven: 0.6, pier: [0.25, 0.7], order: 'columns', odd: 0.14, align: [0.2, 0.8], fill: [['balcony', 5], ['window', 2.6], ['bath', 0.8], ['pair', 1]] }, 3.4],
      [{ bay: [1.35, 1.8], uneven: 0.25, pier: [0.25, 0.55], order: 'free', align: [0.3, 0.7], fill: [['window', 5], ['bath', 2], [null, 0.9], ['pair', 0.6]] }, 2],
      [{ bay: [2.2, 3.2], uneven: 0.4, pier: [0.3, 0.8], order: 'rows', odd: 0.25, align: [0.1, 0.9], fill: [['wide', 3], ['window', 2], ['pair', 2]] }, 1.6],
    ],
    top: [
      [{ bay: [2.2, 3], uneven: 0.4, pier: [0.2, 0.5], order: 'free', fill: [['wide', 4], ['window', 2], ['balcony', 1.4], [null, 0.6]] }, 2],
      [{ bay: [1.8, 2.8], uneven: 0.8, pier: [0.4, 1.2], order: 'free', align: [0, 1], fill: [['window', 3], ['bath', 1], [null, 1.2], ['pair', 1]] }, 2],
    ],
    side: [[{ bay: [2.2, 3.6], uneven: 0.9, pier: [0.8, 1.8], order: 'columns', odd: 0.2, align: [0, 1], fill: [['bath', 3], ['window', 3], [null, 3]] }, 1], [{ bay: [2, 3], uneven: 0.6, pier: [0.6, 1.4], order: 'free', align: [0, 1], fill: [['window', 2], ['bath', 2], [null, 2.4], ['pair', 0.7]] }, 1]],
    rear: [[{ bay: [1.4, 2.2], uneven: 0.7, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['bath', 4], ['window', 3.4], [null, 1.2], ['pair', 0.8]] }, 1], [{ bay: [1.9, 2.7], uneven: 0.5, pier: [0.3, 0.8], order: 'free', align: [0.2, 0.8], fill: [['window', 3], ['bath', 2], ['balcony', 1.4], [null, 1]] }, 1]],
  },
  corner: [0.05, 0.4],
  features: [
    { what: 'tower', chance: 0.4, on: ['front', 'side'], width: [1.5, 2.3], storeys: [4, 14], from: 'ground', push: [0.35, 0.8], clears: true, opening: 'stair', inset: [0, 0] },
    { what: 'recess', chance: 0.36, on: ['front', 'rear'], bays: [1, 1], storeys: [2, 5], share: 0.4, push: [-0.75, -0.4], inset: [0.02, 0.25] },
    { what: 'oriel', chance: 0.42, on: ['front', 'side'], bays: [1, 2], storeys: [1, 4], share: 0.35, push: [0.35, 0.75], inset: [0.05, 0.4] },
    { what: 'riser', chance: 0.85, width: [0.24, 0.3], storeys: [2, 9], share: 0.7, clears: true },
    { what: 'riser', chance: 0.4, on: ['side', 'rear'], width: [0.24, 0.3], storeys: [3, 14], from: 'roof', clears: true },
  ],
  altered: 0.36,
  events: [
    { what: 'bricked', as: 'alter', weight: 0.8, on: ['window', 'bath', 'pair', 'wide'], by: { gone: 3, living: 0.4 } },
    { what: 'boarded', as: 'alter', weight: 0.8, on: ['window', 'bath', 'wide', 'pair'], by: { gone: 5, family: 0.4 } },
    { what: 'enlarged', as: 'alter', weight: 2, on: ['window', 'bath'], grow: { sides: [0.05, 0.5], sill: [-0.35, 0.05], head: [0, 0.2] } },
    { what: 'reduced', as: 'alter', weight: 1.6, on: ['window', 'wide', 'pair'], grow: { sides: [-0.32, 0.02], sill: [0, 0.5] } },
    { what: 'moved', as: 'alter', weight: 1.6, on: ['window', 'bath'], grow: { sides: [-0.4, 0.4], sill: [-0.2, 0.3], head: [-0.1, 0.25] } },
    { what: 'painted', as: 'alter', weight: 1.8, on: ['window', 'bath', 'wide', 'pair'], by: { gone: 0.2, trade: 2 } },
    { what: 'fan', as: 'alter', weight: 1, on: ['window', 'wide', 'bath'], by: { kitchen: 5, trade: 2, gone: 0 }, leaves: { mark: 'grime', width: [0.5, 1], length: [0.5, 1.4] } },
    { what: 'refitted', as: 'alter', weight: 3, on: ['balcony'], grow: { sides: [-0.35, 0.3], head: [-0.05, 0.25] } },
    { what: 'swapped', as: 'alter', weight: 2, on: ['balcony'], grow: { sides: [-0.45, 0], head: [-0.05, 0.15] } },
    { what: 'enclosed', as: 'alter', weight: 6, on: ['balcony'], reach: 1 },
    { what: 'cage', as: 'add', weight: 3, on: ['window', 'wide', 'pair'], by: { family: 1.6, gone: 0.3 }, reach: 0.6, leaves: { mark: 'rust', width: [0.15, 0.4], length: [0.6, 1.8] } },
    { what: 'grille', as: 'add', weight: 1.7, on: ['window', 'bath', 'pair', 'wide'], by: { old: 2 } },
    { what: 'hood', as: 'add', weight: 2, on: ['window', 'wide', 'bath', 'balcony'], reach: 0.62 },
    { what: 'cooler', as: 'add', weight: 4, on: ['window', 'wide', 'pair'], by: { bed: 1.6, gone: 0, bath: 0.2 }, size: [0.92, 0.82], places: ['below', 'side', 'above'], leaves: { mark: 'leak', width: [0.3, 0.75], length: [1, 5] } },
  ],
};

/** Upper floors built out over the pavement, a storey more behind the parapet. */
export const TENEMENT_MASS: readonly MassingRule[] = [
  { what: 'jetty', chance: 0.45, on: ['front'], by: [0.35, 0.95] },
  { what: 'jetty', chance: 0.25, on: ['side', 'rear'], by: [0.25, 0.6] },
  { what: 'bulge', chance: 0.35, on: ['front', 'rear'], by: [-0.6, 0.5] },
  { what: 'setback', chance: 0.4, by: [-1.2, -0.5] },
];

const DUST = 0x8a867c;
const WALLS = [Mat.stainedConcrete, Mat.peelingPlaster, Mat.paintedBrick, Mat.mosaic, Mat.stucco] as const;
const PATCHES = [Mat.plaster, Mat.peelingPlaster, Mat.whiteTile, Mat.mosaic, Mat.stucco] as const;
const PAINTS = [0x4f6a66, 0x5a4636, 0x3f5f55, 0x6b4234, 0x5d4448, 0x46525e, 0x6a5a34, 0x3c3a38] as const;
/** Colours tenants paint their own piece of the street front. */
const OWN = [0xa9a08c, 0x7f938c, 0x8c7a6b, 0x6e7a80, 0x96897c, 0xa58f6a, 0x7d6a72] as const;
const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;

function wallOf(c: RoomCtx): Skin {
  const b = (salt: number) => c.building.rnd(500 + salt);
  return { mat: pick(WALLS, b(3)), color: shade(mixColor(c.swatch.wall, DUST, 0.36 + 0.24 * b(1)), (b(2) - 0.5) * 0.3), wear: 0.5 + 0.35 * b(4) };
}

export function tenementFlank(w: MeshWriter, c: RoomCtx): void {
  const { mat, color, wear } = wallOf(c);
  w.surface(mat, color, { wear });
}

export const tenementLayout = (c: WallCtx): readonly Piece[] => outline(plan(c, TENEMENT));

export function tenement(w: MeshWriter, c: WallCtx): void {
  const s = plan(c, TENEMENT);
  const b = (salt: number) => c.building.rnd(500 + salt);
  const wall = wallOf(c);
  const base = wall.color;
  const patch: Skin = { mat: pick(PATCHES, b(5)), color: mixColor(shade(base, 0.12), 0x9a958a, 0.5), wear: 0.8 };
  const slab = mixColor(c.swatch.trim, DUST, 0.35 + 0.3 * b(6));
  const paint = pick(PAINTS, b(7));
  const frame = pick([0x7d827f, 0x4a3d31, 0x3f5a4c, 0x99948a, 0x2d2f30], b(8));
  const [sills, hoods, bands] = [b(9) < 0.75, b(10) < 0.45, b(11) < 0.5];
  const look: WindowLook = { frame, sill: sills ? slab : undefined, hood: hoods ? slab : undefined, hoodReach: 0.18 + 0.26 * b(12), rows: b(13) < 0.4 ? 2 : 1 };
  const set = (k: Skin) => w.stream('core').surface(k.mat, k.color, { wear: k.wear });
  const guard = b(14) < 0.45 ? 'solid' : b(14) < 0.7 ? 'bars' : 'low';

  build<Kind>(w, s, {
    skin: (part, f) => void (part === 'slab' ? set({ mat: Mat.stainedConcrete, color: slab, wear: 0.85 }) : set(part === 'push' && f!.r(101) < 0.55 ? patch : wall)),
    fill: {
      window: (o) => home(o),
      wide: (o) => home(o, 2 + Math.round(b(15))),
      pair: (o) => home(o),
      bath: (o) => home(o),
      stair: (o) => {
        window(w, c, o, { frame, mat: Mat.glassFrosted, cols: 1, rows: 3 });
      },
      balcony: (o) => {
        window(w, c, o, { frame, cols: 2, panel: { mat: Mat.paintedWood, color: paint, wear: 0.7 } });
        balcony(w, c, o, { slab, paint, frame, guard, apron: o.r(101) < 0.65 ? wall : patch }, did(o, 'enclosed'));
      },
      door: (o) => doorUnit(w, o, mixColor(paint, 0x6a6a64, 0.3), o.r(102) < 0.5 ? 0xffd2a0 : FLUORESCENT, o.z, o.reveal),
    },
    acts: {
      painted: (a, o) => painted(w, c, o, a, { mat: a.r(100) < 0.7 ? Mat.plaster : patch.mat, color: mixColor(pick(OWN, a.r(101)), base, 0.25), wear: 0.5 + 0.4 * a.r(102) }),
      cage: (a, o) => cageOver(w, c, o, a, paint),
      grille: (a, o) => grilleOver(w, o, a),
      hood: (a, o) => hoodOver(w, o, a, paint),
      cooler: (a, o) => coolerAt(w, o, a),
    },
    features: { riser: (f) => riser(w, c, f, s.openings, pick([0x8d8a80, 0x6b6f6a, 0x7a6a58], b(16))) },
  });
  if (bands && !s.features.some((f) => f.z)) {
    w.stream('core').surface(Mat.stainedConcrete, slab, { wear: 0.85 });
    band(w, c, c.h - 0.13 - 0.1 * b(17), c.h, 0.03 + 0.05 * b(18), 0.012);
  }

  function home(o: Parameters<typeof window>[2], cols = 1): void {
    const h = did(o, 'hood');
    const k = { ...look, cols, hood: h ? undefined : look.hood };
    const brick = did(o, 'bricked');
    const board = did(o, 'boarded');
    if (brick) return closed(w, o, brick.r(100) < 0.5 ? { mat: Mat.brick, color: 0xb9ab9c, wear: 0.7 } : patch);
    if (board) return closed(w, o, { mat: pick([Mat.plywood, Mat.galvanised, Mat.rustCorrugated], board.r(100)), color: 0x9a9486, wear: 0.8 });
    const fan = did(o, 'fan');
    if (fan && o.y1 - o.y0 > 0.95 && o.x1 - o.x0 > 0.6) {
      const y = o.y1 - 0.42 - 0.2 * fan.r(100);
      const z = o.z - o.reveal + 0.07;
      window(w, c, { ...o, y1: y }, { ...k, hood: undefined });
      w.stream('core').surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(o.x0, y, o.x1, o.y1, z);
      w.prop('vent_fan_box', o.x0 + 0.3 + fan.r(101) * Math.max(0, o.x1 - o.x0 - 0.6), (y + o.y1) / 2, z, { seed: fan.r(102), wear: 0.8, scale: 0.9 });
    } else window(w, c, o, k);
  }
}
