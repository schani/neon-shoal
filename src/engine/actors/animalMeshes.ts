import type { BufferGeometry } from 'three/webgpu';
import { BIRD, PAW } from './animalPoses';
import { Kind, type Rig, type Ring, Sculpt } from './sculpt';

/** Palette slots of an animal. */
export const Fur = { base: 0, light: 1, mark: 2, eye: 3, collar: 4, nose: 5 } as const;

const ramp = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const spine = (z: number): Rig => [PAW.hips, PAW.chest, ramp(-0.07, 0.07, z)];

export const CAT_EYE = { y: 0.302 };

export function catGeometry(): BufferGeometry {
  const s = new Sculpt();
  const at = (z: number, y: number, rx: number, ry: number, ao = 1): Ring => ({ at: [0, y, z], r: [rx, ry], rig: spine(z), ao });
  s.use(Fur.base);
  s.loft([at(-0.2, 0.236, 0.018, 0.02, 0.8), at(-0.18, 0.226, 0.047, 0.05), at(-0.13, 0.22, 0.062, 0.066), at(-0.06, 0.216, 0.058, 0.062), at(0.02, 0.216, 0.055, 0.062), at(0.09, 0.224, 0.058, 0.066), at(0.135, 0.243, 0.046, 0.055), at(0.165, 0.268, 0.038, 0.04, 0.7)], 10, { axis: 'z', caps: 'start' });
  // Pale bib and belly, stripes across the back.
  s.use(Fur.light).ball([0, 0.222, 0.135], [0.036, 0.045, 0.03], 7, 5, PAW.chest, 0.9);
  s.weigh = (_x, _y, z) => spine(z);
  s.ball([0, 0.182, -0.01], [0.04, 0.034, 0.12], 7, 5, 0, 0.7);
  s.use(Fur.mark);
  for (const [z, r] of [[-0.14, 0.066], [-0.09, 0.064], [-0.035, 0.0605], [0.02, 0.0595], [0.07, 0.061]] as const) {
    s.loft([{ at: [0, 0.219, z - 0.011], r: [r - 0.003, r - 0.001] }, { at: [0, 0.219, z], r: [r + 0.0015, r + 0.0035] }, { at: [0, 0.219, z + 0.011], r: [r - 0.003, r - 0.001] }], 8, { axis: 'z', arc: [0.08, 0.42] });
  }
  s.weigh = null;

  // Head: broad cheeks, short muzzle, big eyes.
  const h = PAW.head;
  s.use(Fur.base, Kind.cloth, h).ball([0, 0.297, 0.168], [0.057, 0.05, 0.05], 10, 7);
  s.ball([0.026, 0.283, 0.183], [0.031, 0.026, 0.03], 7, 5).ball([-0.026, 0.283, 0.183], [0.031, 0.026, 0.03], 7, 5);
  s.use(Fur.light).ball([0.011, 0.278, 0.212], [0.0155, 0.012, 0.014], 6, 4).ball([-0.011, 0.278, 0.212], [0.0155, 0.012, 0.014], 6, 4);
  s.use(Fur.nose, Kind.gloss).ball([0, 0.2885, 0.2215], [0.0062, 0.0042, 0.005], 5, 3);
  for (const x of [-1, 1]) {
    s.use(Fur.eye, Kind.glow, h).ball([x * 0.0245, CAT_EYE.y, 0.2085], [0.0125, 0.0135, 0.007], 8, 5);
    s.use(Fur.eye, Kind.eye).ball([x * 0.0245, CAT_EYE.y, 0.2145], [0.0042, 0.0118, 0.0035], 6, 4);
    const ear = x > 0 ? PAW.earL : PAW.earR;
    s.use(Fur.mark, Kind.cloth, ear).loft([{ at: [x * 0.034, 0.327, 0.163], r: [0.023, 0.013] }, { at: [x * 0.041, 0.352, 0.16], r: [0.013, 0.007] }, { at: [x * 0.046, 0.379, 0.158], r: [0.002, 0.002] }], 6);
    s.use(Fur.nose, Kind.cloth).sheet([[x * 0.024, 0.333, 0.1765], [x * 0.047, 0.333, 0.1745], [x * 0.045, 0.367, 0.1655]], ear, 0.8);
  }
  s.use(Fur.collar, Kind.glow, PAW.chest).loft([{ at: [0, 0.249, 0.153], r: [0.0435, 0.0455] }, { at: [0, 0.2535, 0.161], r: [0.0435, 0.0445] }], 10, { axis: 'z', caps: 'none' });

  for (const x of [-1, 1]) {
    const [f1, f2] = x > 0 ? [PAW.foreL, PAW.wristL] : [PAW.foreR, PAW.wristR];
    const [b1, b2] = x > 0 ? [PAW.thighL, PAW.hockL] : [PAW.thighR, PAW.hockR];
    const px = x * 0.045;
    s.use(Fur.base).loft(
      [
        { at: [px, 0.028, 0.105], r: [0.0165, 0.017], rig: f2 },
        { at: [px, 0.06, 0.105], r: [0.0155, 0.017], rig: f2 },
        { at: [px, 0.1, 0.105], r: [0.0185, 0.021], rig: [f1, f2, 0.5] },
        { at: [px, 0.15, 0.105], r: [0.022, 0.029], rig: f1 },
        { at: [px * 0.9, 0.205, 0.105], r: [0.021, 0.036], rig: [f1, PAW.chest, 0.4], ao: 0.85 },
        { at: [px * 0.8, 0.235, 0.105], r: [0.01, 0.02], rig: PAW.chest },
      ],
      7,
      { caps: 'end' },
    );
    s.use(Fur.light).ball([px, 0.012, 0.113], [0.0205, 0.0155, 0.026], 7, 4, f2, 0.85);
    s.use(Fur.base).loft(
      [
        { at: [px, 0.028, -0.138], r: [0.015, 0.0155], rig: b2 },
        { at: [px, 0.062, -0.152], r: [0.0145, 0.0165], rig: b2 },
        { at: [px, 0.098, -0.137], r: [0.02, 0.026], rig: [b1, b2, 0.5] },
        { at: [px, 0.145, -0.128], r: [0.026, 0.041], rig: b1 },
        { at: [px * 0.92, 0.2, -0.132], r: [0.027, 0.05], rig: [b1, PAW.hips, 0.35], ao: 0.9 },
        { at: [px * 0.8, 0.243, -0.135], r: [0.012, 0.026], rig: PAW.hips },
      ],
      7,
      { caps: 'end' },
    );
    s.use(Fur.light).ball([px, 0.012, -0.125], [0.0195, 0.015, 0.029], 7, 4, b2, 0.85);
  }
  const tail = (z: number, r: number, rig: Rig): Ring => ({ at: [0, 0.247, z], r: [r, r], rig });
  s.use(Fur.base).loft([tail(-0.42, 0.0145, PAW.tail3), tail(-0.38, 0.0155, [PAW.tail2, PAW.tail3, 0.5]), tail(-0.33, 0.016, PAW.tail2), tail(-0.285, 0.0165, [PAW.tail1, PAW.tail2, 0.5]), tail(-0.235, 0.0175, PAW.tail1), tail(-0.18, 0.02, [PAW.hips, PAW.tail1, 0.5])], 6, { axis: 'z', caps: 'none' });
  s.use(Fur.mark).loft([tail(-0.476, 0.004, PAW.tail3), tail(-0.462, 0.0115, PAW.tail3), tail(-0.42, 0.0148, PAW.tail3)], 6, { axis: 'z', caps: 'start' });
  return s.build();
}

/** Robo-dog: painted shells over dark joints, a visor with two lit eyes, an antenna for a tail. */
export function dogGeometry(): BufferGeometry {
  const s = new Sculpt();
  const { hips, chest, head: h } = PAW;
  s.use(Fur.mark, Kind.metal, chest).rod([0, 0.222, -0.06], [0, 0.222, 0.06], 0.036, 0.036, 8);
  s.use(Fur.base, Kind.gloss, hips);
  s.loft([{ at: [0, 0.232, -0.19], r: [0.036, 0.03], sq: 4 }, { at: [0, 0.23, -0.17], r: [0.053, 0.046], sq: 4 }, { at: [0, 0.226, -0.09], r: [0.058, 0.05], sq: 4 }, { at: [0, 0.226, -0.055], r: [0.05, 0.043], sq: 4 }], 12, { axis: 'z' });
  s.use(Fur.base, Kind.gloss, chest);
  s.loft([{ at: [0, 0.226, -0.03], r: [0.052, 0.045], sq: 4 }, { at: [0, 0.228, 0], r: [0.062, 0.054], sq: 4 }, { at: [0, 0.232, 0.1], r: [0.064, 0.057], sq: 4 }, { at: [0, 0.236, 0.14], r: [0.045, 0.04], sq: 3.5 }], 12, { axis: 'z' });
  s.use(Fur.light, Kind.gloss, chest).box([0, 0.291, 0.045], [0.032, 0.01, 0.045], chest, 1, 0.3);
  s.use(Fur.collar, Kind.glow, chest);
  for (const x of [-1, 1]) s.box([x * 0.0635, 0.236, 0.05], [0.002, 0.005, 0.042], chest).box([x * 0.0585, 0.232, -0.125], [0.002, 0.004, 0.03], hips);
  s.box([0, 0.303, 0.045], [0.02, 0.0025, 0.005], chest);
  s.use(Fur.mark, Kind.metal, chest).rod([0, 0.248, 0.12], [0, 0.285, 0.15], 0.021, 0.019, 8, [chest, h, 0.5]);

  s.use(Fur.base, Kind.gloss, h).loft([{ at: [0, 0.3, 0.115], r: [0.04, 0.034], sq: 4 }, { at: [0, 0.302, 0.135], r: [0.052, 0.046], sq: 4 }, { at: [0, 0.302, 0.19], r: [0.053, 0.046], sq: 4 }, { at: [0, 0.298, 0.212], r: [0.045, 0.038], sq: 4 }], 12, { axis: 'z' });
  s.use(Fur.light, Kind.gloss, h).loft([{ at: [0, 0.283, 0.2], r: [0.034, 0.021], sq: 3.5 }, { at: [0, 0.281, 0.24], r: [0.028, 0.017], sq: 3.5 }, { at: [0, 0.281, 0.25], r: [0.02, 0.012], sq: 3 }], 10, { axis: 'z' });
  s.use(Fur.nose, Kind.gloss, h).box([0, 0.29, 0.25], [0.01, 0.006, 0.005], h, 1, 0.4);
  s.use(Fur.nose, Kind.gloss, h).box([0, 0.314, 0.208], [0.042, 0.0165, 0.009], h, 1, 0.4);
  for (const x of [-1, 1]) {
    s.use(Fur.eye, Kind.glow, h).ball([x * 0.02, 0.314, 0.2175], [0.0085, 0.0105, 0.004], 8, 4);
    const ear = x > 0 ? PAW.earL : PAW.earR;
    s.use(Fur.mark, Kind.metal, ear).rod([x * 0.036, 0.335, 0.158], [x * 0.04, 0.352, 0.155], 0.009, 0.007, 6);
    s.use(Fur.light, Kind.gloss, ear).loft([{ at: [x * 0.04, 0.35, 0.155], r: [0.017, 0.009], sq: 3 }, { at: [x * 0.046, 0.385, 0.146], r: [0.013, 0.006], sq: 3 }, { at: [x * 0.05, 0.404, 0.14], r: [0.005, 0.003] }], 8);
    s.use(Fur.collar, Kind.glow, ear).ball([x * 0.05, 0.407, 0.139], [0.004, 0.004, 0.004], 5, 3);

    const px = x * 0.045;
    const [f1, f2] = x > 0 ? [PAW.foreL, PAW.wristL] : [PAW.foreR, PAW.wristR];
    const [b1, b2] = x > 0 ? [PAW.thighL, PAW.hockL] : [PAW.thighR, PAW.hockR];
    for (const [a, b, z, top, knee, w] of [[f1, f2, 0.105, 0.203, 0.098, 0.85], [b1, b2, -0.135, 0.213, 0.098, 1]] as const) {
      const out = x * 0.024;
      s.use(Fur.mark, Kind.metal, a).rod([px, top, z], [px + out * 1.25, top, z], 0.026 * w, 0.026 * w, 10);
      s.use(Fur.base, Kind.gloss, a).loft([{ at: [px + out * 0.8, knee - 0.004, z], r: [0.012, 0.017], sq: 3 }, { at: [px + out * 0.8, knee + 0.05, z], r: [0.015, 0.026 * w], sq: 3 }, { at: [px + out * 0.8, top + 0.008, z], r: [0.014, 0.03 * w], sq: 3 }], 8);
      s.use(Fur.collar, Kind.glow, a).ball([px + out * 1.36, top, z], [0.003, 0.009, 0.009], 8, 4);
      s.use(Fur.mark, Kind.metal, b).rod([px + out * 0.3, knee, z], [px + out * 1.2, knee, z], 0.0135, 0.0135, 8);
      s.use(Fur.mark, Kind.metal, b).rod([px + out * 0.7, knee, z], [px + out * 0.7, 0.024, z], 0.0095, 0.0085, 6);
      s.use(Fur.light, Kind.gloss, b).loft([{ at: [px + out * 0.7, 0.036, z], r: [0.0125, 0.014], sq: 3 }, { at: [px + out * 0.7, 0.072, z + 0.002], r: [0.0135, 0.016], sq: 3 }], 8);
      s.use(Fur.nose, Kind.cloth, b).ball([px + out * 0.7, 0.012, z + 0.004], [0.019, 0.015, 0.023], 8, 4);
    }
  }
  s.use(Fur.mark, Kind.metal, PAW.tail1).rod([0, 0.247, -0.185], [0, 0.247, -0.285], 0.0085, 0.0065, 6, [PAW.tail1, PAW.tail2, 0]);
  s.use(Fur.mark, Kind.metal).rod([0, 0.247, -0.285], [0, 0.247, -0.38], 0.0062, 0.005, 6, PAW.tail2);
  s.use(Fur.mark, Kind.metal).rod([0, 0.247, -0.38], [0, 0.247, -0.44], 0.005, 0.004, 6, PAW.tail3);
  s.use(Fur.collar, Kind.glow).ball([0, 0.247, -0.45], [0.012, 0.012, 0.014], 8, 5, PAW.tail3);
  return s.build();
}

/** Palette slots of a bird. */
export const Plume = { body: 0, wing: 1, tip: 2, beak: 3, neck: 4 } as const;

export function birdGeometry(gull: boolean): BufferGeometry {
  const s = new Sculpt();
  const plump = gull ? 1 : 1.12;
  s.use(Plume.body, Kind.cloth, BIRD.body).loft(
    [
      { at: [0, 0.01, -0.13], r: [0.02, 0.008] },
      { at: [0, 0.004, -0.08], r: [0.032 * plump, 0.026 * plump] },
      { at: [0, -0.002, -0.02], r: [0.043 * plump, 0.041 * plump] },
      { at: [0, 0.002, 0.04], r: [0.039 * plump, 0.04 * plump] },
      { at: [0, 0.014, 0.085], r: [0.023, 0.025] },
    ],
    7,
    { axis: 'z' },
  );
  s.use(gull ? Plume.body : Plume.tip).sheet([[-0.018, 0.012, -0.11], [0.018, 0.012, -0.11], [0.042, 0.012, -0.205], [-0.042, 0.012, -0.205]], BIRD.body);
  s.use(gull ? Plume.body : Plume.neck, Kind.cloth, BIRD.head).ball([0, 0.034, 0.108], [0.024, 0.025, 0.029], 7, 5);
  s.use(gull ? Plume.body : Plume.neck).loft([{ at: [0, 0.01, 0.07], r: [0.025, 0.028], rig: BIRD.body }, { at: [0, 0.03, 0.1], r: [0.02, 0.022], rig: BIRD.head }], 7, { axis: 'z', caps: 'none' });
  s.use(Plume.beak, Kind.gloss, BIRD.head).loft([{ at: [0, 0.031, 0.13], r: [0.008, 0.007] }, { at: [0, 0.029, gull ? 0.168 : 0.152], r: [0.002, 0.002] }], 5, { axis: 'z', caps: 'end' });
  for (const x of [-1, 1]) {
    s.use(Plume.tip, Kind.eye, BIRD.head).ball([x * 0.0205, 0.04, 0.116], [0.005, 0.0058, 0.0058], 5, 3);
    const [inner, outer] = x > 0 ? [BIRD.innerL, BIRD.outerL] : [BIRD.innerR, BIRD.outerR];
    const y = 0.022;
    const long = gull ? 1 : 0.8;
    const root: Rig = [BIRD.body, inner, 0.3];
    const wrist: Rig = [inner, outer, 0.5];
    const wx = (v: number) => x * (0.03 + v * long);
    // Cambered: leading edge lower than the back.
    s.use(Plume.wing, Kind.cloth).sheet([[wx(-0.01), y, 0.07], [wx(0.15), y, 0.082], [wx(0.15), y - 0.004, -0.02], [wx(-0.01), y - 0.004, -0.045]], [root, wrist, wrist, root]);
    s.sheet([[wx(0.15), y, 0.082], [wx(0.27), y, 0.055], [wx(0.27), y - 0.003, -0.012], [wx(0.15), y - 0.004, -0.02]], outer);
    s.use(Plume.tip).sheet([[wx(0.27), y, 0.055], [wx(0.37), y, 0.005], [wx(0.355), y - 0.002, -0.012], [wx(0.27), y - 0.003, -0.012]], outer);
    s.use(Plume.beak, Kind.gloss, BIRD.legs).rod([x * 0.014, -0.03, -0.01], [x * 0.014, -0.112, -0.006], 0.0035, 0.0028, 4);
    s.sheet([[x * 0.014, -0.113, -0.016], [x * 0.026, -0.113, 0.018], [x * 0.002, -0.113, 0.018]], BIRD.legs);
  }
  return s.build();
}
