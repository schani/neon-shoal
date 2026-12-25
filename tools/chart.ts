import { BackSide, BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu';
import type { Engine } from '../src/engine';

type Rgb = readonly [number, number, number];

/** Scene-linear light, 1 = 100 nits. */
const glow = (rgb: Rgb, power: number, side = 0) => {
  const m = new MeshBasicNodeMaterial();
  m.color = new Color(rgb[0] * power, rgb[1] * power, rgb[2] * power);
  m.fog = false;
  if (side) m.side = BackSide;
  return m;
};

const HUES: Rgb[] = [[1, 1, 1], [1, 0.03, 0.02], [1, 0.42, 0.06], [1, 0.7, 0.4], [0.1, 1, 0.2], [0.05, 0.8, 0.9], [0.05, 0.12, 1], [1, 0.08, 0.6]];
/** Skin, dark skin, foliage, wet asphalt, concrete: albedo. */
const SUBJECTS: Rgb[] = [[0.42, 0.24, 0.17], [0.15, 0.08, 0.055], [0.07, 0.11, 0.03], [0.02, 0.021, 0.022], [0.25, 0.24, 0.22], [0.18, 0.18, 0.18]];
/** Light on them, as white radiance: a dim street, a lamp overhead, a shopfront. Tungsten to cool. */
const LIGHTS: Rgb[] = [[0.02, 0.021, 0.023], [0.13, 0.09, 0.055], [0.3, 0.31, 0.33]];

/** Dev-only calibration scene around the camera: grey and neon ramps, skin under three lights, a shop window in a dark street, distant lamps. */
export function show(engine: Engine): void {
  const { camera, scene } = engine;
  const g = new Group();
  const add = (mesh: Mesh, x: number, y: number, z: number): Mesh => {
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    g.add(mesh);
    return mesh;
  };
  add(new Mesh(new SphereGeometry(60, 32, 16), glow([0.5, 0.8, 1], 0.004, 1)), 0, 0, 0);

  const patch = new PlaneGeometry(0.115, 0.115);
  HUES.forEach((hue, row) => {
    for (let k = 0; k < 13; k++) add(new Mesh(patch, glow(hue, 0.0075 * 2 ** k)), -2.9 + k * 0.12, 1.6 - row * 0.12, -4);
  });
  LIGHTS.forEach((light, row) => {
    SUBJECTS.forEach((s, i) => add(new Mesh(new SphereGeometry(0.17, 24, 16), glow([s[0] * light[0], s[1] * light[1], s[2] * light[2]], 1)), -2.7 + i * 0.4, 0.2 - row * 0.45, -4));
  });

  add(new Mesh(new BoxGeometry(2.9, 3.2, 0.1), glow([0.9, 1, 1.05], 0.012)), 1.6, 0, -4.4);
  add(new Mesh(new PlaneGeometry(1.5, 1), glow([1, 0.86, 0.66], 3)), 1.2, -0.7, -4.3);
  for (let i = 0; i < 4; i++) add(new Mesh(new PlaneGeometry(0.08, 0.6), glow([0.5, 0.35, 0.2], 0.4 * 2 ** i)), 0.7 + i * 0.3, -0.75, -4.28);
  add(new Mesh(new PlaneGeometry(0.34, 0.8), glow([0.2, 0.2, 0.2], 0.05)), 1.75, -0.8, -3.6);
  const tube = new CylinderGeometry(0.012, 0.012, 1.1, 12);
  HUES.slice(1).forEach((hue, i) => (add(new Mesh(tube, glow(hue, 30)), 0.45 + i * 0.32, 0.75, -4.2).rotation.z = i * 0.12));
  for (let i = 0; i < 60; i++) {
    const hue = HUES[i % HUES.length]!;
    add(new Mesh(new SphereGeometry(0.05, 8, 6), glow(hue, 40)), Math.sin(i * 7.1) * 14, Math.cos(i * 3.7) * 7, -28 - (i % 5) * 3);
  }

  // Drawn for a 48° lens.
  const fit = Math.tan((camera.fov * Math.PI) / 360) / Math.tan(Math.PI / 7.5);
  g.scale.set(fit, fit, 1);
  g.position.copy(camera.position);
  g.quaternion.copy(camera.quaternion);
  scene.add(g);
}
