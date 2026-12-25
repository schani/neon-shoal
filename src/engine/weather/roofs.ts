import { DataTexture, NearestFilter, RedFormat, UnsignedByteType } from 'three/webgpu';
import { float, texture, uniform, vec2 } from 'three/tsl';
import type { N } from '../nodes';
import { MAP_SPAN, mapUv } from '../water/shore';

/** Highest surface at every point of the map, so rain stops on roofs and leaves arcades dry. */
export class Roofs {
  private map = new DataTexture(new Uint8Array(512 * 512), 512, 512, RedFormat, UnsignedByteType);
  private readonly step: N = (uniform as N)(0);
  private readonly base: N = (uniform as N)(0);

  constructor() {
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
  }

  set(bytes: Uint8Array, size: number, step: number, base: number): void {
    if (size !== this.map.image.width) throw new Error(`roof map must be ${this.map.image.width}²`);
    (this.map.image.data as Uint8Array).set(bytes);
    this.map.needsUpdate = true;
    this.step.value = step * 255;
    this.base.value = base;
  }

  /** Metres above the sea at a world position; 0 on open water. */
  at(xz: N): N {
    const b: N = (texture(this.map, mapUv(xz)) as N).level(0).r;
    return b.greaterThan(0.5 / 255).and(xz.abs().x.max(xz.abs().y).lessThan(MAP_SPAN / 2)).select(b.mul(this.step).add(this.base), float(0));
  }

  /** 1 where rain reaches a surface, 0 under a roof. */
  open(at: N, normal: N): N {
    const ahead: N = at.xz.add(normal.xz.mul(0.45)).toVar();
    const free = (x: number, z: number): N => this.at(ahead.add(vec2(x, z))).lessThan(at.y.add(0.7)).select(float(0.25), float(0));
    return free(0.3, 0.1).add(free(-0.1, 0.3)).add(free(-0.3, -0.1)).add(free(0.1, -0.3));
  }
}
