import type { BufferGeometry } from 'three/webgpu';
import { HUMAN as B } from './poses';
import { Kind, type KindId, type P3, type Ring, Sculpt } from './sculpt';

/** Palette slots of a person. */
export const Wear = { skin: 0, hair: 1, coat: 2, lining: 3, legs: 4, shoes: 5, trim: 6, extra: 7 } as const;

/** Who they are at a glance. One mesh each. */
export const OUTFITS = ['raincoat', 'bomber', 'runner', 'elder', 'kid', 'courier', 'robe'] as const;
export type Outfit = (typeof OUTFITS)[number];

export const EYE_Y = 1.448;
const MOUTH_Y = 1.372;

const ramp = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const onTorso = (_x: number, y: number): readonly [number, number, number] => [B.hips, B.chest, ramp(0.8, 0.98, y)];
/** Coat skirts hang from two hem bones, left and right. */
const onSkirt = (x: number, y: number): readonly [number, number, number] => (y > 0.8 ? onTorso(x, y) : [B.hemL, B.hemR, ramp(0.13, -0.13, x)]);

function head(s: Sculpt, seg = 10): void {
  s.use(Wear.skin, Kind.skin, B.head);
  s.loft(
    [
      { at: [0, 1.24, -0.01], r: [0.06, 0.06], ao: 0.4 },
      { at: [0, 1.312, 0.012], r: [0.062, 0.07], ao: 0.5 },
      { at: [0, 1.345, 0.012], r: [0.108, 0.116], ao: 0.85 },
      { at: [0, 1.4, 0.004], r: [0.142, 0.14] },
      { at: [0, 1.47, 0], r: [0.152, 0.148] },
      { at: [0, 1.54, -0.004], r: [0.146, 0.146] },
      { at: [0, 1.6, -0.008], r: [0.108, 0.112] },
      { at: [0, 1.632, -0.01], r: [0.045, 0.05] },
    ],
    seg,
    { caps: 'end' },
  );
  s.ball([0, 1.418, 0.146], [0.021, 0.019, 0.022], 6, 4);
  for (const x of [-1, 1]) {
    s.use(Wear.skin, Kind.skin).ball([x * 0.15, 1.44, -0.002], [0.018, 0.034, 0.026], 6, 4, B.head, 0.85);
    s.use(Wear.skin, Kind.eye).ball([x * 0.056, EYE_Y, 0.137], [0.0195, 0.029, 0.014], 8, 6);
  }
  // The corners turn up.
  s.use(Wear.skin, Kind.mouth).ball([0, MOUTH_Y - 0.004, 0.136], [0.021, 0.0062, 0.008], 6, 4);
  for (const x of [-1, 1]) s.rod([x * 0.014, MOUTH_Y - 0.004, 0.1405], [x * 0.032, MOUTH_Y + 0.006, 0.133], 0.0052, 0.003, 4);
}

function brows(s: Sculpt, y = 1.502): void {
  s.use(Wear.hair, Kind.cloth, B.head);
  for (const x of [-1, 1]) s.rod([x * 0.034, y + 0.007, 0.146], [x * 0.08, y - 0.001, 0.13], 0.0075, 0.005, 4);
}

/** Skull cap of hair; `back` lengthens it down the neck, `quiff` stands up in front. */
function hair(s: Sculpt, back = 0, quiff = true): void {
  s.use(Wear.hair, Kind.cloth, B.head);
  s.ball([0, 1.515, -0.026], [0.166, 0.146, 0.158], 10, 6);
  if (quiff) s.ball([0.045, 1.588, 0.075], [0.098, 0.044, 0.07], 7, 4);
  if (back) s.loft([{ at: [0, 1.5 - back, -0.075], r: [0.115, 0.07], ao: 0.7 }, { at: [0, 1.44, -0.06], r: [0.158, 0.105] }, { at: [0, 1.53, -0.05], r: [0.16, 0.11] }], 9);
}

interface Limbs {
  sleeve: number;
  cuff?: boolean;
  legs: number;
  /** Boot shaft height. */
  boots: number;
  girth?: number;
  gloves?: boolean;
}

function limbs(s: Sculpt, o: Limbs): void {
  const g = o.girth ?? 1;
  s.use(o.legs, Kind.cloth, B.hips).loft([{ at: [0, 0.655, 0], r: [0.05, 0.06], ao: 0.5 }, { at: [0, 0.71, 0], r: [0.15, 0.1], ao: 0.7 }, { at: [0, 0.82, 0], r: [0.168, 0.125], ao: 0.7 }], 8, { caps: 'start' });
  for (const side of [1, -1]) {
    const L = side > 0;
    const [ua, fa] = L ? [B.armL, B.foreL] : [B.armR, B.foreR];
    const x = side * 0.205;
    const sleeve: Ring[] = [
      { at: [x - side * 0.012, 1.275, 0], r: [0.035, 0.045], rig: [B.chest, ua, 0.6] },
      { at: [x, 1.245, 0], r: [0.068 * g, 0.073 * g], rig: [B.chest, ua, 0.85] },
      { at: [x + side * 0.004, 1.16, 0], r: [0.068 * g, 0.072 * g], rig: ua },
      { at: [x, 1.02, 0], r: [0.057 * g, 0.061 * g], rig: [ua, fa, 0.2] },
      { at: [x, 0.96, 0.002], r: [0.056 * g, 0.06 * g], rig: [ua, fa, 0.7] },
      { at: [x, 0.88, 0.004], r: [0.055 * g, 0.058 * g], rig: fa },
      { at: [x, 0.772, 0.004], r: [0.06 * g, 0.062 * g], rig: fa },
      { at: [x, 0.768, 0.004], r: [0.04, 0.042], rig: fa, ao: 0.4 },
    ];
    s.use(o.sleeve, Kind.cloth).loft(sleeve.toReversed(), 8, { caps: 'none' });
    if (o.cuff) s.use(Wear.trim, Kind.glow).loft([{ at: [x, 0.792, 0.004], r: [0.0635 * g, 0.0655 * g], rig: fa }, { at: [x, 0.808, 0.004], r: [0.0635 * g, 0.0655 * g], rig: fa }], 8, { caps: 'none' });
    s.use(o.gloves ? Wear.shoes : Wear.skin, o.gloves ? Kind.gloss : Kind.skin, fa);
    s.ball([x, 0.715, 0.008], [0.034, 0.058, 0.042], 7, 5).ball([x - side * 0.022, 0.735, 0.04], [0.014, 0.032, 0.016], 5, 3);

    const [th, sh, ft] = L ? [B.thighL, B.shinL, B.footL] : [B.thighR, B.shinR, B.footR];
    const lx = side * 0.088;
    s.use(o.legs, Kind.cloth);
    s.loft(
      [
        { at: [lx, Math.max(0.1, o.boots - 0.06), 0], r: [0.056, 0.06], rig: sh },
        { at: [lx, 0.33, 0], r: [0.062, 0.067], rig: sh },
        { at: [lx, 0.44, 0.004], r: [0.068, 0.073], rig: [th, sh, 0.5] },
        { at: [lx, 0.52, 0.002], r: [0.074, 0.08], rig: th },
        { at: [lx, 0.7, 0], r: [0.086, 0.094], rig: th },
        { at: [lx * 0.95, 0.8, 0], r: [0.086, 0.09], rig: [th, B.hips, 0.6], ao: 0.7 },
      ],
      8,
    );
    s.use(Wear.shoes, Kind.gloss);
    if (o.boots > 0.12)
      s.loft([{ at: [lx, 0.07, -0.004], r: [0.058, 0.062], rig: [sh, ft, 0.7] }, { at: [lx, 0.15, -0.002], r: [0.06, 0.064], rig: sh }, { at: [lx, o.boots, 0], r: [0.071, 0.075], rig: sh }, { at: [lx, o.boots - 0.004, 0], r: [0.055, 0.058], rig: sh, ao: 0.3 }], 8, { caps: 'none' });
    const shoe: Ring[] = [
      { at: [lx, 0.05, -0.082], r: [0.036, 0.036] },
      { at: [lx, 0.055, -0.05], r: [0.055, 0.054] },
      { at: [lx, 0.056, 0.03], r: [0.058, 0.055] },
      { at: [lx, 0.045, 0.1], r: [0.066, 0.045] },
      { at: [lx, 0.034, 0.152], r: [0.05, 0.032] },
    ];
    s.loft(shoe.map((r) => ({ ...r, sq: 2.8, rig: ft })), 8, { axis: 'z' });
    s.use(Wear.lining, Kind.cloth, ft).box([lx, 0.013, 0.034], [0.06, 0.013, 0.114], ft, 0.6);
  }
}

function hood(s: Sculpt, slot: number, ears = false): void {
  s.use(slot, Kind.cloth, B.head);
  s.loft(
    [
      { at: [0, 1.5, -0.245], r: [0.02, 0.02] },
      { at: [0, 1.488, -0.2], r: [0.105, 0.105] },
      { at: [0, 1.474, -0.11], r: [0.178, 0.184] },
      { at: [0, 1.466, 0], r: [0.196, 0.206] },
      { at: [0, 1.462, 0.09], r: [0.186, 0.2] },
      { at: [0, 1.458, 0.128], r: [0.168, 0.184] },
      { at: [0, 1.458, 0.09], r: [0.16, 0.174], ao: 0.35 },
      { at: [0, 1.466, -0.02], r: [0.17, 0.18], ao: 0.2 },
    ],
    12,
    { axis: 'z', caps: 'start' },
  );
  s.use(Wear.trim, Kind.glow).loft([{ at: [0, 1.458, 0.118], r: [0.176, 0.192] }, { at: [0, 1.458, 0.132], r: [0.172, 0.188] }, { at: [0, 1.458, 0.126], r: [0.162, 0.178] }], 12, { axis: 'z', caps: 'none' });
  if (ears)
    for (const x of [-1, 1]) {
      s.use(slot, Kind.cloth).ball([x * 0.115, 1.665, -0.03], [0.058, 0.07, 0.034], 7, 4);
      s.use(Wear.trim, Kind.glow).ball([x * 0.117, 1.665, -0.002], [0.032, 0.042, 0.016], 6, 3);
    }
}

type Body = readonly (readonly [number, number, number, number?])[];

/** Coat body from hem to collar. `rings` are (y, half width, half depth, z). */
function coat(s: Sculpt, slot: number, rings: Body, skirt: boolean, seg = 12): void {
  s.use(slot, Kind.cloth);
  s.weigh = skirt ? onSkirt : onTorso;
  const first = rings[0]!;
  s.loft(
    [
      { at: [0, first[0] + 0.05, first[3] ?? 0], r: [first[1] * 0.9, first[2] * 0.9], ao: 0.15 },
      { at: [0, first[0] + 0.004, first[3] ?? 0], r: [first[1] * 0.95, first[2] * 0.94], ao: 0.3 },
      ...rings.map(([y, rx, rz, z]) => ({ at: [0, y, z ?? 0] as P3, r: [rx, rz] as const, sq: 2.25 })),
    ],
    seg,
    { caps: 'end' },
  );
  s.weigh = null;
}

/** Belt or piping that hugs a coat between two heights. */
function band(s: Sculpt, body: Body, y: number, h = 0.018, slot: number = Wear.trim, kind: KindId = Kind.glow, out = 0.004): void {
  const at = (v: number): Ring => {
    let i = 0;
    while (i < body.length - 2 && body[i + 1]![0] < v) i++;
    const [a, b] = [body[i]!, body[i + 1]!];
    const t = (v - a[0]) / (b[0] - a[0]);
    const mix = (p: number, q: number) => p + (q - p) * t;
    return { at: [0, v, mix(a[3] ?? 0, b[3] ?? 0)], r: [mix(a[1], b[1]) + out, mix(a[2], b[2]) + out], sq: 2.25 };
  };
  s.use(slot, kind);
  s.weigh = onSkirt;
  s.loft([at(y - h / 2), at(y + h / 2)], 12, { caps: 'none' });
  s.weigh = null;
}

function backpack(s: Sculpt, at: P3, half: P3): void {
  s.use(Wear.extra, Kind.cloth, B.chest).box(at, half, B.chest, 1, 0.3);
  s.box([at[0], at[1] - half[1] * 0.35, at[2] - half[2] - 0.022], [half[0] * 0.72, half[1] * 0.42, 0.026], B.chest, 0.9, 0.3);
  s.use(Wear.trim, Kind.glow).box([at[0], at[1] + half[1] * 0.42, at[2] - half[2] - 0.003], [half[0] * 0.7, 0.011, 0.006]);
  s.use(Wear.extra, Kind.cloth);
  for (const x of [-1, 1]) {
    const strap: P3[] = [[x * 0.11, 0.98, 0.174], [x * 0.107, 1.12, 0.166], [x * 0.105, 1.24, 0.128], [x * 0.105, 1.295, 0.01], [x * 0.105, 1.24, -0.13]];
    for (let i = 1; i < strap.length; i++) s.rod(strap[i - 1]!, strap[i]!, 0.014, 0.014, 4);
  }
}

const build: Record<Outfit, (s: Sculpt) => void> = {
  /** Long glossy coat, hood up. */
  raincoat(s) {
    head(s);
    hood(s, Wear.coat);
    const body: Body = [[0.43, 0.268, 0.238], [0.6, 0.232, 0.202], [0.8, 0.196, 0.164], [0.95, 0.188, 0.15], [1.1, 0.2, 0.15], [1.22, 0.196, 0.138], [1.29, 0.12, 0.112], [1.335, 0.115, 0.118]];
    coat(s, Wear.coat, body, true);
    band(s, body, 0.452);
    s.use(Wear.trim, Kind.glow);
    s.weigh = onSkirt;
    s.sheet([[-0.008, 1.24, 0.149], [-0.008, 0.95, 0.158], [0.008, 0.95, 0.158], [0.008, 1.24, 0.149]]).sheet([[-0.008, 0.95, 0.158], [-0.008, 0.6, 0.21], [0.008, 0.6, 0.21], [0.008, 0.95, 0.158]]);
    s.weigh = null;
    limbs(s, { sleeve: Wear.coat, legs: Wear.legs, boots: 0.34, girth: 1.12 });
  },

  /** Bomber jacket with lit seams, cap of hair, backpack. */
  bomber(s) {
    head(s);
    brows(s);
    hair(s);
    s.ball([-0.06, 1.63, 0.03], [0.09, 0.05, 0.1], 7, 4);
    const body: Body = [[0.77, 0.178, 0.15], [0.81, 0.2, 0.17], [0.95, 0.216, 0.182], [1.1, 0.222, 0.176], [1.22, 0.2, 0.146], [1.28, 0.125, 0.115]];
    coat(s, Wear.coat, body, false);
    s.use(Wear.lining, Kind.cloth);
    s.weigh = onTorso;
    s.loft([{ at: [0, 1.255, 0.004], r: [0.115, 0.118] }, { at: [0, 1.3, 0.006], r: [0.128, 0.128] }, { at: [0, 1.325, 0.006], r: [0.108, 0.108], ao: 0.5 }], 10, { caps: 'none' });
    s.weigh = null;
    band(s, body, 1.07, 0.024);
    band(s, body, 0.79, 0.014);
    backpack(s, [0, 1.09, -0.235], [0.13, 0.165, 0.062]);
    limbs(s, { sleeve: Wear.coat, cuff: true, legs: Wear.legs, boots: 0.2, girth: 1.1 });
  },

  /** Slim techwear: half-cape collar, wraparound visor, ponytail. */
  runner(s) {
    head(s);
    hair(s, 0.1);
    s.use(Wear.hair, Kind.cloth);
    s.ball([0, 1.6, -0.17], [0.05, 0.05, 0.05], 7, 4);
    s.weigh = (_x, y) => [B.head, B.chest, ramp(1.45, 1.2, y) * 0.75];
    s.loft([{ at: [0, 1.17, -0.235], r: [0.014, 0.014] }, { at: [0, 1.3, -0.25], r: [0.045, 0.035] }, { at: [0, 1.45, -0.24], r: [0.058, 0.045] }, { at: [0, 1.585, -0.2], r: [0.03, 0.03] }], 7);
    s.weigh = null;
    s.use(Wear.trim, Kind.glow, B.head).loft([{ at: [0, 1.43, 0.006], r: [0.162, 0.156] }, { at: [0, 1.474, 0.006], r: [0.164, 0.158] }], 10, { arc: [0.05, 0.45], twoSided: true });
    s.use(Wear.shoes, Kind.gloss).loft([{ at: [0, 1.474, 0.004], r: [0.166, 0.162] }, { at: [0, 1.492, 0.002], r: [0.163, 0.159] }], 10, { arc: [0, 0.5], twoSided: true });
    const body: Body = [[0.58, 0.214, 0.196, -0.01], [0.7, 0.19, 0.172], [0.84, 0.17, 0.142], [0.96, 0.168, 0.136], [1.1, 0.19, 0.142], [1.22, 0.19, 0.134], [1.29, 0.11, 0.105]];
    coat(s, Wear.coat, body, true);
    s.use(Wear.lining, Kind.cloth);
    s.weigh = onTorso;
    s.loft([{ at: [0, 1.17, 0], r: [0.216, 0.17] }, { at: [0, 1.25, 0], r: [0.188, 0.156] }, { at: [0, 1.32, 0.004], r: [0.138, 0.138] }, { at: [0, 1.37, 0.004], r: [0.15, 0.15] }, { at: [0, 1.355, 0.004], r: [0.13, 0.13], ao: 0.3 }], 11, { caps: 'none' });
    s.weigh = null;
    band(s, body, 0.91, 0.05, Wear.lining, Kind.cloth, 0.008);
    band(s, body, 0.6, 0.014);
    s.use(Wear.extra, Kind.cloth, B.hips).box([-0.19, 0.85, 0.02], [0.036, 0.062, 0.07], B.hips, 1, 0.3);
    limbs(s, { sleeve: Wear.coat, legs: Wear.legs, boots: 0.28, girth: 0.92, gloves: true });
  },

  /** Conical hat, quilted vest, a lit cane. */
  elder(s) {
    head(s);
    brows(s, 1.498);
    s.use(Wear.hair, Kind.cloth, B.head);
    s.ball([0, 1.5, -0.05], [0.158, 0.1, 0.13], 9, 4);
    s.ball([0, 1.325, 0.12], [0.062, 0.062, 0.042], 7, 4);
    s.use(Wear.extra, Kind.cloth);
    s.loft([{ at: [0, 1.545, 0.005], r: [0.15, 0.15], ao: 0.25 }, { at: [0, 1.52, 0.005], r: [0.325, 0.325], ao: 0.5 }, { at: [0, 1.534, 0.005], r: [0.33, 0.33] }, { at: [0, 1.62, 0], r: [0.19, 0.19] }, { at: [0, 1.72, 0], r: [0.02, 0.02] }], 14, { caps: 'end' });
    const body: Body = [[0.56, 0.232, 0.21], [0.7, 0.222, 0.196], [0.86, 0.212, 0.19], [1.02, 0.21, 0.18], [1.18, 0.2, 0.15], [1.27, 0.13, 0.118], [1.3, 0.11, 0.108]];
    coat(s, Wear.coat, body, true);
    for (const y of [0.58, 0.73, 0.88, 1.03]) band(s, body, y, 0.02, Wear.lining, Kind.cloth);
    limbs(s, { sleeve: Wear.lining, legs: Wear.legs, boots: 0.1, girth: 0.98 });
    s.use(Wear.shoes, Kind.gloss, B.prop).rod([0, -0.68, 0.02], [0, 0.03, 0], 0.013, 0.016, 6).rod([0, 0.03, -0.05], [0, 0.035, 0.07], 0.017, 0.019, 6);
    s.use(Wear.trim, Kind.glow).rod([0, -0.1, 0.0035], [0, -0.03, 0.0015], 0.0185, 0.0185, 6);
  },

  /** Poncho with ears. */
  kid(s) {
    head(s);
    hood(s, Wear.coat, true);
    const body: Body = [[0.6, 0.33, 0.29], [0.76, 0.285, 0.245], [0.95, 0.25, 0.205], [1.12, 0.225, 0.172], [1.23, 0.18, 0.138], [1.3, 0.12, 0.118]];
    coat(s, Wear.coat, body, true);
    band(s, body, 0.63, 0.026);
    s.use(Wear.extra, Kind.gloss);
    for (const y of [0.86, 1.0, 1.14]) s.ball([0, y, 0.24 - (y - 0.86) * 0.26], [0.024, 0.024, 0.014], 6, 3, B.chest);
    limbs(s, { sleeve: Wear.lining, legs: Wear.legs, boots: 0.36, girth: 0.92 });
  },

  /** Jumpsuit, cap, and a parcel with a status light. */
  courier(s) {
    head(s);
    brows(s);
    hair(s, 0, false);
    s.use(Wear.trim, Kind.cloth, B.head);
    s.loft([{ at: [0, 1.535, -0.012], r: [0.168, 0.164] }, { at: [0, 1.6, -0.014], r: [0.16, 0.155] }, { at: [0, 1.66, -0.018], r: [0.1, 0.1] }, { at: [0, 1.675, -0.02], r: [0.03, 0.03] }], 11, { caps: 'end' });
    s.loft([{ at: [0, 1.545, 0.1], r: [0.12, 0.014] }, { at: [0, 1.54, 0.2], r: [0.112, 0.013] }, { at: [0, 1.532, 0.255], r: [0.06, 0.011] }], 8, { axis: 'z' });
    const body: Body = [[0.7, 0.15, 0.12], [0.76, 0.178, 0.148], [0.82, 0.182, 0.152], [0.95, 0.186, 0.152], [1.1, 0.2, 0.152], [1.22, 0.192, 0.138], [1.29, 0.115, 0.108], [1.32, 0.11, 0.108]];
    coat(s, Wear.coat, body, false);
    band(s, body, 1.12, 0.03);
    band(s, body, 0.87, 0.045, Wear.lining, Kind.cloth, 0.009);
    limbs(s, { sleeve: Wear.coat, cuff: true, legs: Wear.coat, boots: 0.24, gloves: true });
    s.use(Wear.extra, Kind.cloth, B.prop).box([0, 0, 0.06], [0.23, 0.17, 0.17], B.prop, 1, 0.1);
    s.use(Wear.lining, Kind.gloss).box([0, 0.001, 0.06], [0.034, 0.1735, 0.1735], B.prop, 1, 0.05);
    s.use(Wear.trim, Kind.blink).box([0.15, 0.1, 0.231], [0.035, 0.018, 0.006], B.prop);
  },

  /** Wrapped robe with a wide lit sash, hair up with a pin. */
  robe(s) {
    head(s);
    brows(s);
    hair(s, 0.04);
    s.ball([0, 1.665, -0.09], [0.078, 0.07, 0.074], 8, 5);
    s.use(Wear.trim, Kind.glow, B.head).rod([-0.13, 1.7, -0.1], [0.13, 1.655, -0.08], 0.008, 0.008, 5).ball([0.14, 1.652, -0.08], [0.02, 0.02, 0.02], 6, 4);
    const body: Body = [[0.2, 0.236, 0.25], [0.42, 0.226, 0.226], [0.62, 0.208, 0.192], [0.8, 0.188, 0.162], [0.95, 0.166, 0.134], [1.1, 0.182, 0.138], [1.22, 0.182, 0.13], [1.29, 0.11, 0.106]];
    coat(s, Wear.coat, body, true);
    band(s, body, 0.945, 0.13, Wear.lining, Kind.cloth, 0.012);
    s.use(Wear.lining, Kind.cloth, B.chest).box([0, 0.96, -0.17], [0.085, 0.07, 0.04], B.chest, 1, 0.3);
    band(s, body, 0.945, 0.016, Wear.trim, Kind.glow, 0.017);
    band(s, body, 0.23, 0.016);
    limbs(s, { sleeve: Wear.coat, legs: Wear.legs, boots: 0.1, girth: 1.0 });
    for (const [x, ua, fa] of [[0.205, B.armL, B.foreL], [-0.205, B.armR, B.foreR]] as const)
      s.use(Wear.coat, Kind.cloth).loft([{ at: [x, 0.76, -0.05], r: [0.056, 0.13], rig: fa, ao: 0.6 }, { at: [x, 0.86, -0.03], r: [0.06, 0.1], rig: fa }, { at: [x, 0.98, 0], r: [0.058, 0.064], rig: [ua, fa, 0.6] }], 8);
  },
};

export function outfitGeometry(o: Outfit): BufferGeometry {
  const s = new Sculpt();
  build[o](s);
  return s.build();
}

/** Anyone, from more than a street away. */
export function distantGeometry(): BufferGeometry {
  const s = new Sculpt();
  s.use(Wear.skin, Kind.skin, B.head).ball([0, 1.46, 0.01], [0.15, 0.17, 0.15], 6, 4);
  s.use(Wear.hair, Kind.cloth).ball([0, 1.53, -0.035], [0.175, 0.15, 0.165], 6, 3);
  s.use(Wear.coat, Kind.cloth);
  s.weigh = onSkirt;
  s.loft([{ at: [0, 0.55, 0], r: [0.24, 0.21], ao: 0.6 }, { at: [0, 0.85, 0], r: [0.2, 0.17] }, { at: [0, 1.2, 0], r: [0.21, 0.15] }, { at: [0, 1.32, 0], r: [0.1, 0.1] }], 6);
  s.weigh = null;
  s.use(Wear.trim, Kind.glow);
  s.weigh = onTorso;
  s.loft([{ at: [0, 1.02, 0], r: [0.22, 0.185] }, { at: [0, 1.07, 0], r: [0.22, 0.185] }], 6, { caps: 'none' });
  s.weigh = null;
  for (const side of [1, -1]) {
    const [ua, fa, th, sh, ft] = side > 0 ? [B.armL, B.foreL, B.thighL, B.shinL, B.footL] : [B.armR, B.foreR, B.thighR, B.shinR, B.footR];
    s.use(Wear.coat, Kind.cloth).loft([{ at: [side * 0.205, 0.7, 0], r: [0.05, 0.05], rig: fa }, { at: [side * 0.205, 0.97, 0], r: [0.058, 0.058], rig: [ua, fa, 0.5] }, { at: [side * 0.205, 1.25, 0], r: [0.065, 0.065], rig: ua }], 4);
    s.use(Wear.legs, Kind.cloth).loft([{ at: [side * 0.088, 0.02, 0.02], r: [0.06, 0.1], rig: ft }, { at: [side * 0.088, 0.41, 0], r: [0.065, 0.07], rig: [th, sh, 0.5] }, { at: [side * 0.088, 0.78, 0], r: [0.085, 0.09], rig: th }], 4);
  }
  return s.build();
}

export const UMBRELLA = { height: 0.8, radius: 0.62, ribs: 8 } as const;

/** Shaft, ribs and lit rim. Held at the origin of the prop bone. */
export function umbrellaFrame(): BufferGeometry {
  const { height, radius, ribs } = UMBRELLA;
  const s = new Sculpt();
  s.use(Wear.shoes, Kind.metal, B.prop).rod([0, -0.14, 0], [0, height + 0.05, 0], 0.011, 0.009, 5);
  s.use(Wear.extra, Kind.gloss).rod([0, -0.2, 0], [0, -0.05, 0], 0.02, 0.02, 6);
  s.use(Wear.trim, Kind.glow);
  const rim = (i: number): P3 => [Math.cos((i / ribs) * Math.PI * 2) * radius, height - 0.2, Math.sin((i / ribs) * Math.PI * 2) * radius];
  for (let i = 0; i < ribs; i++) s.rod(rim(i), rim(i + 1), 0.011, 0.011, 4);
  s.use(Wear.shoes, Kind.metal);
  for (let i = 0; i < ribs; i++) s.rod([0, height, 0], rim(i), 0.006, 0.005, 3);
  return s.build();
}

export function umbrellaCanopy(): BufferGeometry {
  const { height, radius, ribs } = UMBRELLA;
  const s = new Sculpt();
  const at = (k: number): Ring => ({ at: [0, height - 0.2 * k ** 1.9, 0], r: [radius * k, radius * k] });
  s.use(Wear.trim, Kind.gloss, B.prop).loft([at(1), at(0.75), at(0.45), at(0.04)], ribs, { caps: 'none' });
  return s.build();
}

export function phoneGeometry(): BufferGeometry {
  const s = new Sculpt();
  s.use(Wear.shoes, Kind.gloss, B.foreL).box([0.195, 0.69, 0.055], [0.04, 0.075, 0.008]);
  s.use(Wear.trim, Kind.glow).box([0.195, 0.69, 0.046], [0.034, 0.066, 0.003]);
  return s.build();
}

export function bowlGeometry(): BufferGeometry {
  const s = new Sculpt();
  s.use(Wear.trim, Kind.gloss, B.foreL).loft([{ at: [0.14, 0.7, 0.05], r: [0.05, 0.035] }, { at: [0.14, 0.7, 0.1], r: [0.09, 0.09] }, { at: [0.14, 0.7, 0.095], r: [0.08, 0.08], ao: 0.3 }], 9, { axis: 'z' });
  s.use(Wear.extra, Kind.cloth, B.foreR).rod([-0.195, 0.72, 0.02], [-0.16, 0.52, 0.06], 0.006, 0.004, 4).rod([-0.215, 0.72, 0.02], [-0.18, 0.52, 0.065], 0.006, 0.004, 4);
  return s.build();
}
