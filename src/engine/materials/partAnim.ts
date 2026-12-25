import { StorageInstancedBufferAttribute } from 'three/webgpu';
import { attribute, exp, float, Fn, If, positionLocal, storage } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';

/** Seconds until a part stands still, and until the last of its lights is on. */
const RISEN = 0.8;
const AWAKE = 1.6;
/** Eagerness of the rise, 1/s. */
const PULL = 9;

/** How a tube comes on: seconds after it is switched, and brightness from then on. */
const FLICKER = [[0, 0.7], [0.05, 0.04], [0.16, 0.9], [0.2, 0.12], [0.36, 0.8], [0.4, 0.5], [0.46, 1]] as const;
const switched = (seed: number): number => 0.5 + seed * 0.6;

/** 0..1: how brightly the lamps of a part burn `age` seconds after it began to rise. */
export const wakeAt = (age: number, seed: number): number => FLICKER.findLast(([t]) => age - switched(seed) >= t)?.[1] ?? 0;
/** Stable 0..1 per part. */
export const partSeed = (part: number): number => (part * 0.6180339887) % 1;

/** New parts of the city, run in the vertex shader: they come up out of what lies below them, and then their lights flicker on. */
export class PartAnim {
  /** Per part: metres it has to rise, height of its foot, unused, time it starts. */
  private readonly data: Float32Array;
  private readonly attr: StorageInstancedBufferAttribute;

  constructor(count: number) {
    this.data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) this.data[i * 4 + 3] = -1e3;
    this.attr = new StorageInstancedBufferAttribute(this.data, 4);
  }

  raise(part: number, foot: number, height: number, delay: number): void {
    this.data.set([height, foot, 0, G.time.value + delay], part * 4);
    this.attr.needsUpdate = true;
  }

  private of(part: N): N {
    return (storage(this.attr, 'vec4') as N).toReadOnly().element(part);
  }

  /** Animated position of a point, by default that of a mesh carrying the `part` attribute. */
  position(part: N = attribute('part', 'uint'), at: N = positionLocal): N {
    return Fn(() => {
      const p: N = this.of(part).toVar();
      const t: N = G.time.sub(p.w).toVar();
      const out: N = at.toVar();
      If(t.lessThan(RISEN), () => {
        const s: N = t.max(0).mul(PULL).toVar();
        const sunk: N = exp(s.negate()).mul(s.add(1)).mul(p.x);
        // What is still below the foot lies flat on it.
        out.y.assign(out.y.sub(sunk).max(out.y.min(p.y)));
      });
      return out;
    })();
  }

  /** Shader: `wakeAt` of a part. */
  wake(part: N, seed: N): N {
    return Fn(() => {
      const t: N = G.time.sub(this.of(part).w).toVar();
      const on: N = float(1).toVar();
      If(t.lessThan(AWAKE), () => {
        const a: N = t.sub(switched(0)).sub(seed.mul(switched(1) - switched(0))).toVar();
        on.assign(0);
        for (const [from, v] of FLICKER) on.assign(a.greaterThanEqual(from).select(float(v), on));
      });
      return on;
    })();
  }
}
