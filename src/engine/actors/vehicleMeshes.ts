import type { BufferGeometry } from 'three/webgpu';
import { Hull } from './fleet';
import { Kind, type P3, type Ring, Sculpt } from './sculpt';

/** Models face +z, metres, origin at the keel or the resting height. */
const make = (fn: (s: Sculpt) => void): BufferGeometry => {
  const s = new Sculpt();
  fn(s);
  return s.build();
};

const hull = (s: Sculpt, rings: readonly (readonly [z: number, y: number, rx: number, ry: number, sq?: number])[], seg = 12): void => {
  s.loft(rings.map(([z, y, rx, ry, sq]): Ring => ({ at: [0, y, z], r: [rx, ry], sq: sq ?? 3.4 })), seg, { axis: 'z' });
};

/** Glowing lift pads under the corners. */
function pads(s: Sculpt, x: number, z: number, y: number, r: number): void {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      s.use(Hull.dark, Kind.metal).loft([{ at: [sx * x, y - 0.1, sz * z], r: [r * 0.9, r * 1.15] }, { at: [sx * x, y + 0.12, sz * z], r: [r, r * 1.3] }, { at: [sx * x, y + 0.2, sz * z], r: [r * 0.7, r] }], 10);
      s.use(Hull.glow, Kind.glow).loft([{ at: [sx * x, y - 0.115, sz * z], r: [r * 0.72, r * 0.95] }, { at: [sx * x, y - 0.11, sz * z], r: [r * 0.72, r * 0.95] }], 10, { caps: 'start' });
    }
}

function lights(s: Sculpt, x: number, front: number, back: number, y: number, w = 0.2): void {
  for (const sx of [-1, 1]) {
    s.use(Hull.pale, Kind.lamp).box([sx * x, y, front], [w, 0.07, 0.05]);
    s.use(Hull.red, Kind.glow).box([sx * x, y + 0.06, back], [w * 1.25, 0.055, 0.04]);
  }
}

export const FLYERS = ['taxi', 'van', 'dart', 'bus'] as const;
export type FlyerModel = (typeof FLYERS)[number];

export const flyerGeometry: Record<FlyerModel, () => BufferGeometry> = {
  taxi: () =>
    make((s) => {
      s.use(Hull.body, Kind.gloss);
      hull(s, [[-2.15, 0.72, 0.5, 0.26], [-2.0, 0.7, 0.84, 0.42], [-1.0, 0.66, 0.98, 0.46], [0.6, 0.64, 0.98, 0.44], [1.6, 0.6, 0.9, 0.36], [2.1, 0.55, 0.66, 0.24]]);
      s.use(Hull.pale, Kind.cabin);
      hull(s, [[-1.45, 0.98, 0.6, 0.18, 2.6], [-0.9, 1.12, 0.74, 0.4, 2.6], [0.1, 1.14, 0.74, 0.42, 2.6], [0.85, 0.95, 0.68, 0.3, 2.6], [1.25, 0.82, 0.5, 0.14, 2.6]], 10);
      s.use(Hull.body, Kind.gloss).box([0, 1.54, -0.35], [0.6, 0.045, 0.62]);
      s.use(Hull.accent, Kind.cloth).box([0, 0.66, -0.2], [0.995, 0.07, 1.1]);
      s.use(Hull.amber, Kind.glow).box([0, 1.7, -0.3], [0.34, 0.11, 0.1]);
      s.use(Hull.dark, Kind.metal).box([0, 0.34, 0], [0.7, 0.08, 1.6]);
      pads(s, 0.98, 1.25, 0.42, 0.3);
      lights(s, 0.55, 2.03, -2.08, 0.66);
      s.use(Hull.glow, Kind.glow).box([0, 0.26, 0], [0.5, 0.02, 1.2]);
    }),
  van: () =>
    make((s) => {
      s.use(Hull.body, Kind.gloss);
      hull(s, [[-2.5, 1.0, 0.9, 0.66, 6], [-2.4, 1.0, 1.0, 0.76, 6], [0.9, 1.0, 1.0, 0.76, 6], [1.5, 0.86, 0.98, 0.6, 5], [2.2, 0.68, 0.9, 0.38, 4.5], [2.36, 0.62, 0.74, 0.24, 4]]);
      s.use(Hull.pale, Kind.cabin).box([0, 1.3, 1.42], [0.86, 0.24, 0.42]).box([0, 1.08, 1.86], [0.78, 0.14, 0.2]);
      for (const x of [-1, 1]) s.use(Hull.glow, Kind.glow).box([x * 1.005, 1.1, -0.8], [0.012, 0.32, 1.15]).use(Hull.dark, Kind.metal).box([x * 1.0, 1.1, -0.8], [0.014, 0.37, 1.22]);
      s.use(Hull.accent, Kind.cloth).box([0, 1.82, -0.8], [0.62, 0.1, 1.1]);
      s.use(Hull.dark, Kind.metal).box([0, 0.2, -0.1], [0.8, 0.1, 1.9]);
      pads(s, 1.05, 1.45, 0.34, 0.34);
      lights(s, 0.6, 2.28, -2.48, 0.64);
    }),
  dart: () =>
    make((s) => {
      s.use(Hull.body, Kind.gloss);
      hull(s, [[-1.9, 0.66, 0.6, 0.2, 3], [-1.7, 0.64, 0.92, 0.3, 3], [-0.6, 0.58, 0.98, 0.32, 3], [0.8, 0.5, 0.8, 0.26, 3], [2.2, 0.4, 0.34, 0.1, 3], [2.4, 0.38, 0.12, 0.05, 3]]);
      s.use(Hull.pale, Kind.cabin);
      hull(s, [[-1.3, 0.8, 0.34, 0.1, 2.3], [-0.6, 0.9, 0.5, 0.28, 2.3], [0.2, 0.86, 0.5, 0.26, 2.3], [1.3, 0.6, 0.26, 0.08, 2.3]], 10);
      for (const x of [-1, 1]) {
        s.use(Hull.accent, Kind.gloss).box([x * 0.92, 0.96, -1.6], [0.05, 0.3, 0.32]);
        s.use(Hull.glow, Kind.glow).rod([x * 0.86, 0.5, 0.7], [x * 0.99, 0.56, -1.4], 0.03, 0.03, 5);
        s.use(Hull.dark, Kind.metal).loft([{ at: [x * 0.45, 0.62, -2.02], r: [0.2, 0.15] }, { at: [x * 0.45, 0.62, -1.7], r: [0.24, 0.19] }], 9, { axis: 'z' });
        s.use(Hull.glow, Kind.glow).loft([{ at: [x * 0.45, 0.62, -2.03], r: [0.14, 0.1] }, { at: [x * 0.45, 0.62, -2.02], r: [0.14, 0.1] }], 9, { axis: 'z', caps: 'start' });
      }
      s.use(Hull.accent, Kind.gloss).box([0, 1.24, -1.72], [0.98, 0.03, 0.2]);
      lights(s, 0.42, 1.95, -1.88, 0.48, 0.16);
      pads(s, 0.72, 0.95, 0.32, 0.2);
    }),
  bus: () =>
    make((s) => {
      s.use(Hull.body, Kind.gloss);
      hull(s, [[-4.4, 1.2, 0.96, 0.9, 5], [-4.25, 1.2, 1.14, 1.05, 5], [3.6, 1.2, 1.14, 1.05, 5], [4.3, 1.1, 1.05, 0.86, 4], [4.6, 1.0, 0.8, 0.6, 4]], 14);
      for (const x of [-1, 1]) {
        for (let i = 0; i < 7; i++) s.use(Hull.amber, Kind.cabin).box([x * 1.13, 1.55, -3.55 + i * 1.1], [0.025, 0.31, 0.45]);
        s.use(Hull.accent, Kind.cloth).box([x * 1.13, 0.9, -0.3], [0.025, 0.13, 3.9]);
        s.use(Hull.glow, Kind.glow).box([x * 1.14, 1.02, -0.3], [0.02, 0.022, 3.9]);
      }
      s.use(Hull.pale, Kind.cabin).box([0, 1.45, 4.42], [0.76, 0.32, 0.2]);
      s.use(Hull.amber, Kind.glow).box([0, 2.02, 4.1], [0.6, 0.11, 0.16]);
      s.use(Hull.pale, Kind.cloth).box([0, 2.28, -2.4], [0.7, 0.12, 0.9]).box([0, 2.28, 1.2], [0.7, 0.12, 0.7]);
      pads(s, 1.15, 3.1, 0.38, 0.42);
      lights(s, 0.7, 4.56, -4.4, 0.7);
    }),
};

export const droneGeometry = (): BufferGeometry =>
  make((s) => {
    s.use(Hull.body, Kind.gloss).ball([0, 0.1, 0], [0.24, 0.12, 0.3], 9, 5);
    s.use(Hull.pale, Kind.lamp).ball([0, 0.06, 0.27], [0.05, 0.04, 0.04], 6, 4);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        s.use(Hull.dark, Kind.metal).rod([x * 0.14, 0.12, z * 0.16], [x * 0.44, 0.17, z * 0.44], 0.028, 0.022, 5);
        s.loft([{ at: [x * 0.44, 0.13, z * 0.44], r: [0.27, 0.27] }, { at: [x * 0.44, 0.19, z * 0.44], r: [0.27, 0.27] }], 12, { caps: 'none', twoSided: true });
        s.use(Hull.pale, Kind.cloth).loft([{ at: [x * 0.44, 0.17, z * 0.44], r: [0.24, 0.24], ao: 0.45 }, { at: [x * 0.44, 0.172, z * 0.44], r: [0.03, 0.03] }], 9, { caps: 'none', twoSided: true });
        s.use(z > 0 ? Hull.glow : Hull.red, Kind.blink).ball([x * 0.6, 0.16, z * 0.6], [0.035, 0.035, 0.035], 5, 3);
      }
  });

/** Parcel slung under a drone. */
export const parcelGeometry = (): BufferGeometry =>
  make((s) => {
    s.use(Hull.body, Kind.cloth).box([0, -0.24, 0], [0.2, 0.15, 0.2]);
    s.use(Hull.accent, Kind.gloss).box([0, -0.24, 0], [0.032, 0.153, 0.203]).box([0, -0.24, 0], [0.203, 0.153, 0.032]);
    s.use(Hull.dark, Kind.metal).rod([-0.12, -0.08, 0], [-0.1, 0.06, 0], 0.01, 0.01, 4).rod([0.12, -0.08, 0], [0.1, 0.06, 0], 0.01, 0.01, 4);
  });

/** A seated boatman under a wide hat. */
function boatman(s: Sculpt, x: number, y: number, z: number): void {
  s.use(Hull.accent, Kind.cloth).loft([{ at: [x, y - 0.02, z], r: [0.25, 0.27], ao: 0.6 }, { at: [x, y + 0.22, z], r: [0.21, 0.2] }, { at: [x, y + 0.52, z + 0.02], r: [0.22, 0.16] }, { at: [x, y + 0.64, z + 0.03], r: [0.1, 0.1] }], 9);
  for (const k of [-1, 1]) s.rod([x + k * 0.21, y + 0.5, z + 0.02], [x + k * 0.24, y + 0.26, z + 0.24], 0.06, 0.05, 6).rod([x + k * 0.1, y + 0.05, z + 0.1], [x + k * 0.13, y + 0.05, z + 0.48], 0.085, 0.07, 6);
  s.use(Hull.wood, Kind.skin).ball([x, y + 0.77, z + 0.05], [0.14, 0.155, 0.14], 9, 6);
  s.use(Hull.amber, Kind.cloth).loft([{ at: [x, y + 0.86, z + 0.05], r: [0.31, 0.31], ao: 0.5 }, { at: [x, y + 0.875, z + 0.05], r: [0.315, 0.315] }, { at: [x, y + 1.04, z + 0.04], r: [0.02, 0.02] }], 11);
}

export const BOATS = ['sampan', 'barge', 'foil', 'skiff', 'lantern'] as const;
export type BoatModel = (typeof BOATS)[number];

/** Open boat: outer skin, rim and floor. */
function openHull(s: Sculpt, slot: number, half: number, beam: number, depth: number, sheer: number): void {
  const ring = (z: number, inner: boolean): Ring => {
    const t = Math.abs(z / half);
    const w = beam * (1 - t ** 3 * 0.82) * (inner ? 0.86 : 1);
    const lift = sheer * t ** 2.4;
    return { at: [0, lift + (inner ? 0.08 : 0), z], r: [w, depth * (1 - t ** 4 * 0.45)], sq: 2.4 };
  };
  const zs = [-1, -0.88, -0.6, -0.25, 0.1, 0.45, 0.75, 0.93, 1].map((t) => t * half);
  s.use(slot, Kind.cloth).loft(zs.map((z) => ring(z, false)), 10, { axis: 'z', arc: [0.5, 1] });
  s.loft(zs.map((z) => ring(z, true)), 10, { axis: 'z', arc: [0.5, 1], twoSided: true });
  for (const x of [-1, 1])
    for (let i = 0; i + 1 < zs.length; i++) {
      const [a, b] = [ring(zs[i]!, false), ring(zs[i + 1]!, false)];
      s.use(Hull.accent, Kind.cloth).rod([x * a.r[0], a.at[1], a.at[2]], [x * b.r[0], b.at[1], b.at[2]], 0.055, 0.055, 5);
    }
  s.use(Hull.wood, Kind.cloth).box([0, -depth * 0.52, 0], [beam * 0.68, 0.03, half * 0.62], 0, 0.6);
}

export const boatGeometry: Record<BoatModel, () => BufferGeometry> = {
  /** Reed-roofed river boat with a lantern at each end. */
  sampan: () =>
    make((s) => {
      openHull(s, Hull.wood, 3.4, 0.85, 0.5, 0.62);
      s.use(Hull.body, Kind.cloth);
      s.loft([-1.2, -0.6, 0, 0.6, 1.2].map((z): Ring => ({ at: [0, 0.05, z], r: [0.82, 1.18 + 0.03 * Math.cos(z * 2)] })), 10, { axis: 'z', arc: [0, 0.5], twoSided: true });
      for (const z of [-1.2, -0.4, 0.4, 1.2]) s.use(Hull.dark, Kind.cloth).loft([{ at: [0, 0.05, z - 0.03], r: [0.85, 1.22] }, { at: [0, 0.05, z + 0.03], r: [0.85, 1.22] }], 10, { axis: 'z', arc: [0, 0.5], twoSided: true });
      for (const z of [-2.7, 2.5]) {
        s.use(Hull.dark, Kind.metal).rod([0, 0.2, z], [0, 1.5, z], 0.025, 0.02, 5);
        s.use(Hull.glow, Kind.glow).loft([{ at: [0, 1.06, z], r: [0.08, 0.08] }, { at: [0, 1.14, z], r: [0.16, 0.16] }, { at: [0, 1.32, z], r: [0.16, 0.16] }, { at: [0, 1.4, z], r: [0.08, 0.08] }], 8);
      }
      s.use(Hull.glow, Kind.glow).box([0, 0.62, 0], [0.09, 0.03, 0.6]);
      s.use(Hull.amber, Kind.cloth).box([-0.3, -0.04, 1.75], [0.22, 0.18, 0.2]).use(Hull.accent, Kind.cloth).box([0.28, -0.08, 1.85], [0.2, 0.15, 0.24]);
      s.use(Hull.wood, Kind.cloth).rod([0.1, 0.35, -2.1], [1.15, -0.45, -4.6], 0.03, 0.05, 5);
      boatman(s, 0, -0.1, -1.9);
    }),

  /** Flat freighter stacked with containers. */
  barge: () =>
    make((s) => {
      s.use(Hull.dark, Kind.cloth);
      hull(s, [[-11, 0.5, 2.6, 0.9, 5], [-10.4, 0.2, 3.1, 1.3, 7], [8.5, 0.2, 3.1, 1.3, 7], [10.4, 0.5, 2.7, 1.05, 5], [11.4, 0.85, 1.9, 0.65, 4]], 12);
      s.use(Hull.red, Kind.cloth).box([0, 0.28, -0.8], [3.13, 0.14, 9.6]);
      s.use(Hull.wood, Kind.cloth).box([0, 1.5, -0.9], [2.8, 0.05, 9.2]);
      const boxes: readonly (readonly [number, number, number, number])[] = [
        [-1.35, 0, 6.2, Hull.body], [1.35, 0, 6.2, Hull.accent], [-1.35, 0, 0, Hull.accent], [1.35, 0, 0, Hull.body], [-1.35, 1, 0, Hull.pale], [1.35, 1, 0, Hull.accent], [-1.35, 1, 6.2, Hull.accent], [0.2, 2, 0.1, Hull.body],
      ];
      for (const [x, row, z, slot] of boxes) {
        const y = 2.85 + row * 2.62;
        s.use(slot, Kind.cloth).box([x, y, z], [1.24, 1.28, 2.95], 0, 1, 0.03);
        for (let i = -3; i <= 3; i++) for (const sx of [-1, 1]) s.box([x + sx * 1.25, y, z + i * 0.78], [0.035, 1.1, 0.13], 0, 0.8);
      }
      s.use(Hull.pale, Kind.cloth).box([0, 3.6, -7.6], [2.1, 2.1, 1.5], 0, 1, 0.05).box([0, 6.3, -7.4], [2.7, 0.62, 1.3], 0, 1, 0.08);
      s.use(Hull.amber, Kind.cabin).box([0, 6.35, -6.07], [2.4, 0.36, 0.03]);
      for (const x of [-1, 1]) for (const y of [2.7, 4.3]) s.box([x * 2.11, y, -7.6], [0.02, 0.3, 0.9]);
      s.use(Hull.dark, Kind.metal).rod([0, 6.9, -7.6], [0, 10.2, -7.6], 0.09, 0.05, 6).rod([-1.1, 9.2, -7.6], [1.1, 9.2, -7.6], 0.045, 0.045, 5).loft([{ at: [1.3, 5.6, -8.7], r: [0.45, 0.45] }, { at: [1.3, 8.1, -8.8], r: [0.4, 0.4] }], 9);
      s.use(Hull.red, Kind.blink).ball([0, 10.3, -7.6], [0.13, 0.13, 0.13], 6, 4);
      s.use(Hull.pale, Kind.lamp).box([0, 7.05, -6.2], [0.5, 0.09, 0.07]).box([0, 1.85, 10.6], [0.3, 0.08, 0.06]);
      s.use(Hull.red, Kind.glow).ball([-2.75, 6.3, -6.8], [0.1, 0.1, 0.1], 6, 4);
      s.use(Hull.glow, Kind.glow).ball([2.75, 6.3, -6.8], [0.1, 0.1, 0.1], 6, 4);
      for (const x of [-1, 1]) for (let i = 0; i < 6; i++) s.use(Hull.dark, Kind.cloth).loft([{ at: [x * 3.18, 0.62, -8 + i * 3], r: [0.42, 0.42], ao: 0.7 }, { at: [x * 3.38, 0.62, -8 + i * 3], r: [0.42, 0.42] }], 9, { axis: 'x' });
      s.use(Hull.pale, Kind.cloth);
      for (const x of [-1, 1]) s.rod([x * 2.5, 2.2, 10.4], [x * 2.95, 2.2, 8.6], 0.035, 0.035, 4).rod([x * 2.95, 1.5, 8.6], [x * 2.95, 2.2, 8.6], 0.035, 0.035, 4);
    }),

  /** Passenger jet-foil; rides high at speed. */
  foil: () =>
    make((s) => {
      s.use(Hull.body, Kind.gloss);
      hull(s, [[-6.2, 1.0, 1.5, 0.7, 4], [-5.8, 0.9, 1.75, 0.95, 4], [1.5, 0.9, 1.75, 0.95, 4], [4.6, 1.1, 1.15, 0.72, 3], [6.6, 1.35, 0.32, 0.28, 2.6]], 14);
      s.use(Hull.accent, Kind.gloss).box([0, 0.72, -1.4], [1.77, 0.11, 4.2]);
      s.use(Hull.amber, Kind.cabin);
      hull(s, [[-4.9, 2.0, 1.2, 0.42, 4], [-4.6, 2.05, 1.4, 0.58, 4], [1.6, 2.05, 1.4, 0.58, 4], [3.3, 1.75, 0.95, 0.28, 3]], 12);
      s.use(Hull.body, Kind.gloss).box([0, 2.68, -1.6], [1.36, 0.06, 2.9]).box([0, 3.0, 0.2], [0.72, 0.28, 0.75]);
      s.use(Hull.pale, Kind.cabin).box([0, 3.02, 0.94], [0.62, 0.17, 0.05]);
      for (let i = 0; i < 6; i++) for (const x of [-1, 1]) s.use(Hull.body, Kind.gloss).box([x * 1.4, 2.05, -4.2 + i * 1.05], [0.03, 0.55, 0.09]);
      s.use(Hull.dark, Kind.metal);
      for (const [z, w] of [[4.2, 1.6], [-4.6, 2.3]] as const) s.box([0, -1.2, z], [w, 0.045, 0.3]).box([-w * 0.7, -0.4, z], [0.06, 0.85, 0.2]).box([w * 0.7, -0.4, z], [0.06, 0.85, 0.2]);
      s.rod([0, 3.2, -0.6], [0, 4.3, -0.9], 0.05, 0.03, 5);
      s.use(Hull.red, Kind.blink).ball([0, 4.35, -0.9], [0.09, 0.09, 0.09], 6, 4);
      s.use(Hull.glow, Kind.glow);
      for (const x of [-1, 1]) s.rod([x * 1.78, 1.12, 1.4], [x * 1.78, 1.12, -5.7], 0.035, 0.035, 5);
      s.use(Hull.pale, Kind.lamp).box([0, 1.5, 6.45], [0.16, 0.08, 0.1]);
      s.use(Hull.red, Kind.glow).box([-1.1, 1.3, -6.2], [0.2, 0.07, 0.04]).box([1.1, 1.3, -6.2], [0.2, 0.07, 0.04]);
    }),

  /** Small motor boat, the kind that comes to look at a new platform. */
  skiff: () =>
    make((s) => {
      openHull(s, Hull.body, 2.2, 0.82, 0.48, 0.3);
      s.use(Hull.wood, Kind.cloth).box([0, 0.02, -0.7], [0.66, 0.035, 0.18]).box([0, 0.02, 0.6], [0.66, 0.035, 0.18]);
      s.use(Hull.dark, Kind.gloss).box([0, 0.32, -2.2], [0.17, 0.26, 0.2]).rod([0, 0.1, -2.25], [0, -0.55, -2.3], 0.05, 0.05, 5);
      s.use(Hull.dark, Kind.metal).rod([0, 0.05, 1.5], [0, 1.25, 1.42], 0.022, 0.018, 5);
      s.use(Hull.glow, Kind.glow).ball([0, 1.3, 1.42], [0.11, 0.13, 0.11], 8, 5);
      s.use(Hull.pale, Kind.lamp).box([0, 0.36, 2.02], [0.13, 0.05, 0.05]);
      s.use(Hull.accent, Kind.cloth).box([0.22, -0.02, -1.25], [0.26, 0.17, 0.2]).ball([-0.3, 0.02, 1.15], [0.2, 0.2, 0.2], 8, 5);
      boatman(s, 0, 0.06, -0.75);
    }),

  /** Folded paper boat with a candle, for the festival. */
  lantern: () =>
    make((s) => {
      s.use(Hull.body, Kind.cloth);
      const p = (x: number, y: number, z: number): P3 => [x, y, z];
      for (const x of [-1, 1]) {
        s.sheet([p(0, -0.05, 0.45), p(0, -0.05, -0.45), p(x * 0.3, 0.2, -0.5), p(x * 0.3, 0.2, 0.5)]);
        s.sheet([p(0, -0.05, 0.45), p(x * 0.3, 0.2, 0.5), p(0, 0.34, 0.85)]).sheet([p(0, -0.05, -0.45), p(x * 0.3, 0.2, -0.5), p(0, 0.34, -0.85)]);
      }
      s.use(Hull.glow, Kind.glow).loft([{ at: [0, 0.05, 0], r: [0.15, 0.15] }, { at: [0, 0.22, 0], r: [0.19, 0.19] }, { at: [0, 0.48, 0], r: [0.17, 0.17] }, { at: [0, 0.56, 0], r: [0.1, 0.1] }], 8);
    }),
};

/** Advertising blimp: hull, gondola, fins and engine pods. The two screens are a separate mesh. */
export const AIRSHIP = { length: 34, radius: 5.4, screen: { z0: -8, z1: 9, y0: -2.1, y1: 3.1 } } as const;
const shipRadius = (t: number): number => AIRSHIP.radius * Math.sqrt(Math.max(0, 1 - t * t)) ** 0.82 * (1 - 0.12 * Math.max(0, -t));
export const airshipGeometry = (): BufferGeometry =>
  make((s) => {
    const half = AIRSHIP.length / 2;
    s.use(Hull.body, Kind.gloss).loft([-0.995, -0.93, -0.8, -0.6, -0.35, -0.05, 0.25, 0.5, 0.72, 0.88, 0.97, 0.998].map((t): Ring => ({ at: [0, 0, t * half], r: [shipRadius(t), shipRadius(t)] })), 24, { axis: 'z' });
    s.use(Hull.glow, Kind.glow);
    for (const t of [-0.62, 0.62]) s.loft([{ at: [0, 0, t * half - 0.07], r: [shipRadius(t) + 0.05, shipRadius(t) + 0.05] }, { at: [0, 0, t * half + 0.07], r: [shipRadius(t) + 0.05, shipRadius(t) + 0.05] }], 24, { axis: 'z', caps: 'none' });
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const tip = (r: number, z: number): P3 => [x * r, y * r, z];
      s.use(Hull.accent, Kind.gloss).sheet([tip(2.2, -9.5), tip(5.9, -13.4), tip(5.9, -16.6), tip(1.2, -15.8)]);
      s.use(Hull.glow, Kind.glow).rod(tip(5.9, -13.4), tip(5.9, -16.6), 0.07, 0.07, 5);
    }
    s.use(Hull.dark, Kind.gloss);
    hull(s, [[-3.6, -5.9, 0.5, 0.4], [-3.2, -6.0, 1.05, 0.85], [3.0, -6.0, 1.05, 0.85], [4.4, -5.8, 0.5, 0.45]], 12);
    s.use(Hull.amber, Kind.cabin).box([0, -5.95, 0], [1.08, 0.32, 2.7]);
    for (const x of [-1, 1]) {
      s.use(Hull.dark, Kind.metal).rod([x * 0.9, -5.7, -1.6], [x * 2.6, -5.2, -1.6], 0.1, 0.08, 5);
      s.use(Hull.accent, Kind.gloss).loft([{ at: [x * 2.8, -5.2, -2.6], r: [0.42, 0.42] }, { at: [x * 2.8, -5.2, -1.4], r: [0.6, 0.6] }, { at: [x * 2.8, -5.2, -0.6], r: [0.5, 0.5] }], 10, { axis: 'z' });
      s.use(Hull.glow, Kind.glow).loft([{ at: [x * 2.8, -5.2, -2.62], r: [0.3, 0.3] }, { at: [x * 2.8, -5.2, -2.6], r: [0.3, 0.3] }], 10, { axis: 'z', caps: 'start' });
    }
    s.use(Hull.pale, Kind.lamp).box([0, -6.3, 4.1], [0.3, 0.12, 0.1]);
    s.use(Hull.red, Kind.blink).ball([0, 0, half + 0.1], [0.2, 0.2, 0.2], 6, 4).ball([0, 5.75, -1], [0.16, 0.16, 0.16], 6, 4).ball([0, -6.95, 0], [0.16, 0.16, 0.16], 6, 4);
  });
