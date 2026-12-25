import { type Material, type Matrix4, Mesh, type Scene } from 'three/webgpu';
import { Mat, mergeChunks, MeshWriter } from '../geometry/meshWriter';
import { LAYER_REFLECT } from '../layers';
import { screenSeed } from '../materials/signage/adverts';
import { AIRSHIP } from './vehicleMeshes';

/** The blimp's two curved LED walls. */
export class AdScreen {
  readonly mesh: Mesh;

  /** `core` is the city's material for solid things. */
  constructor(scene: Scene, core: Material) {
    const { screen, radius, length } = AIRSHIP;
    const w = new MeshWriter();
    const nz = 16;
    const ny = 8;
    for (const side of [1, -1]) {
      w.stream('core').surface(Mat.screen, 0xffffff, { glow: 0.4, seed: screenSeed(side > 0 ? 'jellyfish' : 'silk') });
      const base = w.count;
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nz; i++) {
          const z = screen.z0 + ((screen.z1 - screen.z0) * i) / nz;
          const y = screen.y0 + ((screen.y1 - screen.y0) * j) / ny;
          const t = z / (length / 2);
          const r = radius * Math.sqrt(1 - t * t) ** 0.82 * (1 - 0.12 * Math.max(0, -t)) + 0.16;
          const x = Math.sqrt(Math.max(0.1, r * r - y * y));
          w.vertex(side * x, y, z, (side * x) / r, y / r, 0, side > 0 ? 1 - i / nz : i / nz, j / ny);
        }
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nz; i++) {
          const a = base + j * (nz + 1) + i;
          const [b, c, d] = [a + 1, a + nz + 2, a + nz + 1];
          if (side > 0) {
            w.tri(a, c, b);
            w.tri(a, d, c);
          } else {
            w.tri(a, b, c);
            w.tri(a, c, d);
          }
        }
    }
    this.mesh = new Mesh(mergeChunks([w.finish().chunks.core!]), core);
    this.mesh.name = 'airship:screen';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    scene.add(this.mesh);
  }

  place(m: Matrix4, visible: boolean): void {
    this.mesh.visible = visible;
    this.mesh.matrix.copy(m);
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
