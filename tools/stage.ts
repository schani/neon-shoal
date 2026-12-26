import { Mesh } from 'three/webgpu';
import { type Engine, type Light, Mat, mergeChunks, MeshWriter, type Model, type Vehicle } from '../src/engine';
import { attitude } from '../src/scene/life/motion';

interface Cast {
  model: Model;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pitch?: number;
  roll?: number;
  look?: Partial<Omit<Vehicle, 'model' | 'matrix'>>;
}

const lamp = (x: number, y: number, z: number, rgb: readonly [number, number, number], candela: number, aim: readonly [number, number, number] = [0, -1, 0]): Light => {
  const l = Math.hypot(...aim);
  return { kind: 'spot', x, y, z, dir: [aim[0] / l, aim[1] / l, aim[2] / l], along: [1, 0, 0], r: rgb[0] * candela, g: rgb[1] * candela, b: rgb[2] * candela, range: 26, angle: 1.25, w: 0.3, h: 0.3, mode: 0, shadow: 1, part: 0 };
};

/**
 * Dev-only: vehicles standing on wet asphalt before a wall, at night under two street lamps and neon.
 *   node tools/shot.mjs --demo empty --orbit 0.6,0.2,6,0,7,0 --eval "import('/tools/stage.ts').then((s) => s.show(__ns.engine, [{ model: 'sedan' }]))"
 */
export async function show(engine: Engine, cast: readonly Cast[], { floor = true, y = 6 } = {}): Promise<number> {
  const { fleet, scene, lights } = engine;
  if (floor) {
    const w = new MeshWriter();
    w.stream('core').frame(0, y, 0).surface(Mat.asphalt, 0xffffff, { wear: 0.6 }).box(-30, -0.4, -30, 30, 0, 30);
    w.surface(Mat.stainedConcrete, 0xffffff, { wear: 0.7 }).box(-30, 0, -9, 30, 9, -8.5).surface(Mat.shutter, 0x5a6468, { wear: 0.7 }).box(-6, 0, -8.5, -2, 3, -8.4);
    w.stream('detail').surface(Mat.neon, 0xff4a2a, { glow: 0.8 }).box(1, 3.4, -8.4, 6, 3.5, -8.3).surface(Mat.neon, 0x38c8ff, { glow: 0.8 }).box(-8, 4.6, -8.4, -7.9, 7.4, -8.3).surface(Mat.neon, 0xfff0d8, { glow: 0.6 }).box(3, 0.6, -8.45, 6, 2.6, -8.4);
    const { chunks } = w.finish();
    for (const [s, material] of [['core', engine.city.near], ['detail', engine.city.made]] as const) {
      const mesh = new Mesh(mergeChunks([chunks[s]!]), material);
      Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
      scene.add(mesh);
    }
    lights.set('stage', [lamp(-5, y + 7, 4, [1, 0.62, 0.3], 1100), lamp(7, y + 7, -3, [1, 0.72, 0.45], 900), lamp(4.5, y + 1.7, -8.2, [1, 0.9, 0.75], 420, [0, -0.1, 1]), lamp(-7.9, y + 6, -8, [0.2, 0.75, 1], 260, [0.2, -0.4, 1])]);
    engine.invalidateShadows();
  }
  for (const c of cast) {
    const v = fleet.add(c.model, { presence: 1, lamps: 1, thrust: 0.6, cabin: 0.6, ...c.look });
    if (v) attitude(v.matrix, c.x ?? 0, floor ? y + (c.y ?? 0) : (c.y ?? 0), c.z ?? 0, c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  }
  const waiting = () => cast.some((c) => !fleet.has(c.model));
  for (let i = 0; i < 300 && waiting(); i++) await new Promise((r) => setTimeout(r, 100));
  return scene.children.filter((o) => o.name.startsWith('vehicle') && o.visible).length;
}
