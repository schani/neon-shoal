import type { Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { input } from './screenPass';
import { linearDepth, V } from './view';
import { abs, exp, float, Fn, instancedArray, int, ivec2, Loop, mix, step, storage, uniform, vec2 } from './tsl';

/** Samples per side of the focus area. */
const SIDE = 14;
/** Half the focus area as a share of the frame. */
const AREA = [0.2, 0.3] as const;
/** Movers, that is people, pull focus this many times harder than walls. */
const PEOPLE = 6;
/** Whoever stands closer than this has walked into the shot. */
const TOO_CLOSE = 1.4;
/** The street is the subject: metres. */
const NEAREST = 1.8;
const FARTHEST = 12;

/** Focus puller: finds the distance of whatever fills the middle of the frame, on the GPU, and eases towards it. */
export class Autofocus {
  /** x: inverse focus distance, y: 1 once started. */
  private readonly state: N = instancedArray(1, 'vec2');
  private readonly dt: N = uniform(1 / 60);
  private readonly snap: N = uniform(1);
  private jumping = true;
  private pull: N;
  /** 1 / focus distance in metres. */
  readonly inverse: N = storage(this.state.value, 'vec2', 1).toReadOnly().element(0).x;

  /** Look through these buffers, at internal resolution. */
  watch(depthMap: Texture, motionMap: Texture): void {
    const depth: N = input(depthMap);
    const motion: N = input(motionMap);
    this.pull = Fn(() => {
      const each = (visit: (inverse: N, weight: N) => void): void => {
        Loop(SIDE * SIDE, ({ i }: N) => {
          const p: N = vec2(float(i.mod(SIDE)), float(i.div(SIDE))).add(0.5).div(SIDE).mul(2).sub(1).toVar();
          const at: N = ivec2(p.mul(vec2(...AREA)).add(0.5).mul(V.size)).toVar();
          const inverse: N = linearDepth(depth.load(at).r).reciprocal().toVar();
          visit(inverse, exp(p.dot(p).mul(-1.6)).mul(motion.load(at).w.mul(PEOPLE - 1).add(1)).mul(step(inverse, 1 / TOO_CLOSE)));
        });
      };
      const sum: N = float(0).toVar();
      const square: N = float(0).toVar();
      const total: N = float(0).toVar();
      each((d, w) => {
        sum.addAssign(d.mul(w));
        square.addAssign(d.mul(d).mul(w));
        total.addAssign(w);
      });
      // Start on the near side, then climb to the nearest cluster.
      const mean: N = sum.div(total.max(1e-3)).toVar();
      const guess: N = mean.add(square.div(total.max(1e-3)).sub(mean.mul(mean)).max(0).sqrt().mul(0.6)).toVar();
      for (let pass = 0; pass < 4; pass++) {
        sum.assign(0);
        total.assign(0);
        each((d, w) => {
          const k: N = w.mul(exp(abs(d.sub(guess)).div(guess.mul(0.22).add(0.004)).pow(2).negate())).toVar();
          sum.addAssign(d.mul(k));
          total.addAssign(k);
        });
        guess.assign(total.greaterThan(1e-3).select(sum.div(total.max(1e-3)), guess));
      }
      const s: N = this.state.element(int(0));
      const k: N = exp(this.dt.mul(-2.5)).oneMinus().max(this.snap).max(s.y.oneMinus());
      s.assign(vec2(mix(s.x, guess.clamp(1 / FARTHEST, 1 / NEAREST), k), 1));
    })()
      .compute(1)
      .setName('Autofocus');
  }

  /** Compute steps of one frame. */
  steps(dt: number): N[] {
    this.dt.value = dt;
    this.snap.value = this.jumping ? 1 : 0;
    this.jumping = false;
    return this.computes();
  }

  /** 1 / focus distance, read back. */
  async measure(renderer: WebGPURenderer): Promise<number> {
    return new Float32Array(await renderer.getArrayBufferAsync(this.state.value))[0]!;
  }

  /** Focus at once on the next frame. */
  jump(): void {
    this.jumping = true;
  }

  computes(): N[] {
    return [this.pull];
  }
}
