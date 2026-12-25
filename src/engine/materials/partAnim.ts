import { StorageInstancedBufferAttribute } from 'three/webgpu';
import { attribute, cos, exp, float, Fn, If, inverseSqrt, mix, positionLocal, smoothstep, storage, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';

const GATHER = 0.07;
const LENGTH = 1.1;

/** Per-room pop-in, run in the vertex shader: a flat, wide gather, a stretch past full height, then a wobble that travels up the walls. */
export class PartAnim {
  private readonly data: Float32Array;
  private readonly attr: StorageInstancedBufferAttribute;

  constructor(count: number) {
    this.data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) this.data[i * 4 + 3] = -1e3;
    this.attr = new StorageInstancedBufferAttribute(this.data, 4);
  }

  /** Start the pop of one part, pivoting at (x, y, z), `delay` seconds from now. */
  pop(part: number, x: number, y: number, z: number, delay = 0): void {
    this.data.set([x, y, z, G.time.value + delay], part * 4);
    this.attr.needsUpdate = true;
  }

  /** Animated position of a point, by default that of a mesh carrying the `part` attribute. */
  position(part: N = attribute('part', 'uint'), at: N = positionLocal): N {
    const buf: N = storage(this.attr, 'vec4').toReadOnly();
    return Fn(() => {
      const p: N = buf.element(part).toVar();
      const age: N = G.time.sub(p.w).toVar();
      const out: N = at.toVar();
      If(age.lessThan(LENGTH + 0.1), () => {
        const v: N = out.sub(p.xyz).toVar();
        const t: N = age.sub(v.y.clamp(0, 4).mul(0.012)).toVar();
        const s: N = t.sub(GATHER);
        const spring: N = float(1).sub(exp(s.mul(-8.5)).mul(cos(s.mul(22))).mul(0.8));
        const settle: N = smoothstep(LENGTH, LENGTH - 0.35, t);
        const sy: N = t.lessThan(0).select(float(0), s.lessThan(0).select(smoothstep(0, GATHER, t).mul(0.18).add(0.02), mix(float(1), spring, settle))).toVar();
        const sxz: N = mix(float(1), inverseSqrt(sy.max(0.1)), 0.55).clamp(0.9, 1.2);
        out.assign(v.mul(vec3(sxz, sy, sxz)).add(p.xyz));
      });
      return out;
    })();
  }
}
