import { type Box3, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, type PerspectiveCamera, RedFormat, type Scene, Vector3 } from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import type { Sky } from '../sky/sky';
import { facadeMaterial } from './facade';
import { POOLS, REACH, TALLEST, TEXELS } from './kit';
import { farShore } from './layout';
import { namesTexture } from './names';

/** Texels a side of the map of distances. */
const SHORES = 256;

/** The city on the other side of the bay, all round: harbour, towers, estates, yards, and ships at anchor in front. */
export class FarShore {
  /** Where it stands, slice by slice, for the sea's mirror. */
  readonly boxes: readonly Box3[];
  private readonly heights: Uint8Array;
  private readonly shores: DataTexture;
  /** xy: from the middle of the bay towards the eye. z: metres to the eye. */
  private readonly away: N = (uniform as N)(new Vector3(0, 1, 0));

  constructor(scene: Scene, sky: Sky, fog: Fog) {
    const kit = farShore();
    this.heights = kit.heights;
    const map = new DataTexture(kit.heights, TEXELS, TEXELS, RedFormat);
    map.name = 'far shore';
    map.magFilter = LinearFilter;
    map.minFilter = LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    const pools = new DataTexture(kit.pools, POOLS, POOLS);
    pools.name = 'far shore lamplight';
    pools.magFilter = pools.minFilter = LinearFilter;
    pools.needsUpdate = true;
    this.shores = new DataTexture(Uint8Array.from(kit.shores(SHORES), (metres) => Math.min(255, metres / 2)), SHORES, SHORES, RedFormat);
    this.shores.name = 'far shore distance';
    this.shores.magFilter = this.shores.minFilter = LinearFilter;
    this.shores.needsUpdate = true;
    const material = facadeMaterial(sky.noise, sky.clouds, fog, map, pools, namesTexture(), this.away);
    this.boxes = kit.geometries().map((g) => {
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const mesh = new Mesh(g, material);
      mesh.name = 'far shore';
      // After the city, which hides most of it.
      mesh.renderOrder = 600;
      mesh.layers.enable(LAYER_REFLECT);
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      return g.boundingBox!;
    });
  }

  /** Shader: metres from a place on the sea to the nearest ship or quay over there. */
  distance(xz: N): N {
    return (texture(this.shores) as N).sample(xz.div(REACH * 2).add(0.5)).level(0).r.mul(510);
  }

  /** Metres above the water that something flying has to clear at (x, z). */
  roofAt(x: number, z: number): number {
    const [i, j] = [x, z].map((v) => Math.floor(((v + REACH) / (REACH * 2)) * TEXELS)) as [number, number];
    return i < 0 || j < 0 || i >= TEXELS || j >= TEXELS ? 0 : (this.heights[j * TEXELS + i]! / 255) * TALLEST;
  }

  update({ position: { x, z } }: PerspectiveCamera): void {
    const far = Math.hypot(x, z) || 1;
    this.away.value.set(x / far, z / far, far);
  }
}
