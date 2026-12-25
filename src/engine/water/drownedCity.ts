import { BoxGeometry, type BufferGeometry, InstancedBufferAttribute, Object3D } from 'three/webgpu';

/** Level of the old streets. */
export const GROUND = -24;
/** Nothing of the old town comes closer to the surface than this. */
const CEILING = -8.5;
/** Distance between parallel streets. */
export const STREET = 38;
/** Direction of the old streets against the world. */
export const AXIS = { c: 0.94, s: 0.3412 } as const;
const REACH = 150;

interface Block {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  tilt: number;
  lean: number;
  /** 0 building, 1 roadway, 2 plain. */
  kind: number;
  seed: readonly [number, number];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Towers with setbacks, roof clutter and a few that fell, between streets on a grid, and an elevated road across them. */
function layout(): Block[] {
  const out: Block[] = [];
  let state = 4711;
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const { c, s } = AXIS;
  const heading = -Math.atan2(s, c);
  const place = (u: number, v: number) => [u * c - v * s, u * s + v * c] as const;
  const quarter = (STREET - 9.5) / 4;

  for (let i = -4; i < 4; i++)
    for (let j = -4; j < 4; j++) {
      // Downtown clusters, and squares left open.
      const rise = 0.5 + 0.5 * Math.sin(i * 1.7 + 0.8) * Math.cos(j * 1.3 - 0.4);
      for (let k = 0; k < 4; k++) {
        const roll = rnd();
        const [w, d] = [quarter * 2 * (0.72 + rnd() * 0.22), quarter * 2 * (0.72 + rnd() * 0.22)];
        const [x, z] = place((i + 0.5) * STREET + (k % 2 ? quarter : -quarter), (j + 0.5) * STREET + (k > 1 ? quarter : -quarter));
        const h = Math.min(CEILING - GROUND - 3, 3.5 + rise * rise * 9 + rnd() ** 2 * 5);
        const seed = [rnd(), rnd()] as const;
        const [fall, turn, drift, extra, mast] = [rnd(), rnd(), rnd(), rnd(), rnd()];
        if (Math.hypot(x, z) > REACH || roll > 0.35 + rise * 0.5) continue;
        const fallen = fall < 0.07 && h > 7;
        const base = { x, y: GROUND - 2, z, w, d, h: h + 2, yaw: heading + (turn - 0.5) * 0.04, tilt: fallen ? 0.9 * (turn - 0.5) : 0, lean: fallen ? 0.75 : 0, kind: 0, seed };
        out.push(base);
        if (fallen) continue;
        const roof = base.y + base.h;
        if (extra < 0.55) {
          const crown = Math.min(CEILING - roof, 1.5 + drift * 5);
          if (crown > 1) out.push({ ...base, y: roof, h: crown, w: w * 0.6, d: d * 0.6 });
          if (mast < 0.4 && crown > 1) out.push({ ...base, y: roof + crown, h: Math.min(2.6, CEILING + 2 - roof - crown), w: 0.22, d: 0.22, kind: 2 });
        } else {
          const [ox, oz] = place((drift - 0.5) * w * 0.4, (mast - 0.5) * d * 0.4);
          out.push({ ...base, x: x + ox, z: z + oz, y: roof, h: 1.3, w: w * 0.28, d: d * 0.34, kind: 2 });
        }
      }
    }

  // Elevated road: one long bend, with a span missing.
  const path = (t: number) => place(t * 142, -STREET * 0.5 + 4 + Math.sin(t * 2.4) * 34);
  const SPANS = 34;
  for (let i = 0; i < SPANS; i++) {
    if (i === 23) continue;
    const [x0, z0] = path((i / SPANS) * 2 - 1);
    const [x1, z1] = path(((i + 1) / SPANS) * 2 - 1);
    const length = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const sag = i === 22 ? 0.32 : 0;
    out.push({ x: (x0 + x1) / 2, y: -15.4 - sag * 4, z: (z0 + z1) / 2, w: 7.6, h: 0.9, d: length + 0.3, yaw, tilt: sag, lean: 0, kind: 1, seed: [i, 0] });
    if (i % 2 === 0) out.push({ x: x0, y: GROUND - 2, z: z0, w: 1.6, h: -13.6 - GROUND, d: 1.6, yaw, tilt: 0, lean: 0, kind: 2, seed: [0.5, 1] });
  }
  return out.map((b) => ({ ...b, h: b.h * smooth(REACH + 20, REACH - 30, Math.hypot(b.x, b.z)) + 0.01 }));
}

/** One unit box, instanced: `size` holds its metres and kind, `seed` two random numbers. */
export function drownedCity(): { geometry: BufferGeometry; matrices: Float32Array; count: number } {
  const blocks = layout();
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const sizes = new Float32Array(blocks.length * 4);
  const seeds = new Float32Array(blocks.length * 2);
  const matrices = new Float32Array(blocks.length * 16);
  const dummy = new Object3D();
  blocks.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.tilt, b.yaw, b.lean, 'YXZ');
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    dummy.matrix.toArray(matrices, i * 16);
    sizes.set([b.w, b.h, b.d, b.kind], i * 4);
    seeds.set(b.seed, i * 2);
  });
  geometry.setAttribute('size', new InstancedBufferAttribute(sizes, 4));
  geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 2));
  return { geometry, matrices, count: blocks.length };
}
