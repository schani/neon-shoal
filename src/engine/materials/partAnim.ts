import { StorageInstancedBufferAttribute } from 'three/webgpu';
import { attribute, exp, float, Fn, If, positionLocal, sin, storage } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';

/** Seconds until a part stands still, and until the last of its lights is on. */
const RISEN = 0.8;
const AWAKE = 1.6;
/** Eagerness of the rise, 1/s. */
const PULL = 9;
/** Seconds until a part has sunk away, and the share of them in which it rises a little, so that the eye is on it. */
export const SUNK = 0.55;
const HOP = 0.18;

/** How a tube comes on: seconds after it is switched, and brightness from then on. */
const FLICKER = [[0, 0.7], [0.05, 0.04], [0.16, 0.9], [0.2, 0.12], [0.36, 0.8], [0.4, 0.5], [0.46, 1]] as const;
const switched = (seed: number): number => 0.5 + seed * 0.6;

/** 0..1: how brightly the lamps of a part burn `age` seconds after it began to rise. */
export const wakeAt = (age: number, seed: number): number => FLICKER.findLast(([t]) => age - switched(seed) >= t)?.[1] ?? 0;
/** Stable 0..1 per part. */
export const partSeed = (part: number): number => (part * 0.6180339887) % 1;

/** New parts of the city, run in the vertex shader: they come up out of what lies below them, and then their lights flicker on. Some sink away again. */
export class PartAnim {
  /** Per part: metres it has to rise, height of its foot, whether it sinks, time it starts. */
  private readonly data: Float32Array;
  private readonly attr: StorageInstancedBufferAttribute;
  /** When each part that is on its way arrives. */
  private readonly moving = new Map<number, number>();

  constructor(count: number) {
    this.data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) this.data[i * 4 + 3] = -1e3;
    this.attr = new StorageInstancedBufferAttribute(this.data, 4);
    this.attr.name = 'Part animation';
  }

  /** Every part is where its geometry says. */
  get still(): boolean {
    for (const [part, until] of this.moving) if (until < G.time.value) this.moving.delete(part);
    return !this.moving.size;
  }

  raise(part: number, foot: number, height: number, delay: number): void {
    if (height) this.moving.set(part, G.time.value + delay + RISEN);
    this.write(part, [height, foot, 0, G.time.value + delay]);
  }

  /** Down to the foot, flat, until it is raised again. */
  sink(part: number, foot: number): void {
    this.moving.set(part, G.time.value + SUNK * 2);
    this.write(part, [0, foot, 1, G.time.value]);
  }

  private write(part: number, row: readonly number[]): void {
    this.data.set(row, part * 4);
    this.attr.addUpdateRange(part * 4, 4);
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
      If(p.z.greaterThan(0), () => {
        const s: N = t.div(SUNK).toVar();
        const tall: N = s.sub(HOP).max(0).pow(2).mul(1.5).oneMinus().add(sin(s.div(HOP).min(1).mul(Math.PI)).mul(0.05)).max(0);
        out.y.assign(out.y.sub(p.y).mul(tall).add(p.y));
      }).ElseIf(t.lessThan(RISEN), () => {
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
      const p: N = this.of(part).toVar();
      const t: N = G.time.sub(p.w).toVar();
      const on: N = float(1).toVar();
      If(t.lessThan(AWAKE).and(p.z.equal(0)), () => {
        const a: N = t.sub(switched(0)).sub(seed.mul(switched(1) - switched(0))).toVar();
        on.assign(0);
        for (const [from, v] of FLICKER) on.assign(a.greaterThanEqual(from).select(float(v), on));
      });
      return on;
    })();
  }
}
