import { type Texture, Vector2, type WebGPURenderer } from 'three/webgpu';
import { type N, u } from '../nodes';
import { input } from './screenPass';
import { float, Fn, instancedArray, int, ivec2, max, vec2, vec4 } from './tsl';
import { linearDepth, V, worldAt } from './view';

/** Looks past whatever is thinner than twice this, such as a wire: share of the picture's height. */
const THIN = 0.004;

/** Tells where in the world lies what one sees at a point of the picture. An answer takes some frames. */
export class Sounding {
  private readonly result: N = instancedArray(1, 'vec4');
  private readonly point = u(new Vector2(0.5, 0.5));
  private step: N;
  private asked = false;
  private waiting = false;
  /** The last answer. Null where there is only the sky, or something on the move. */
  last: { x: number; y: number; z: number } | null = null;

  /** Look through these buffers, at internal resolution. */
  watch(depthMap: Texture, motionMap: Texture): void {
    const depth: N = input(depthMap);
    const motion: N = input(motionMap);
    this.step = Fn(() => {
      const gap: N = V.size.y.mul(THIN);
      const texel = (dx: number, dy: number): N => ivec2(this.point.mul(V.size).add(vec2(dx, dy).mul(gap)).clamp(vec2(0), V.size.sub(1)));
      const middle: N = texel(0, 0).toVar();
      const deepest: N = depth.load(middle).r.toVar();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) deepest.assign(max(deepest, depth.load(texel(dx, dy)).r));
      const still: N = motion.load(middle).w.lessThan(0.5).and(linearDepth(deepest).lessThan(V.far.mul(0.9)));
      this.result.element(int(0)).assign(vec4(worldAt(this.point, deepest), still.select(float(1), float(0))));
    })()
      .compute(1)
      .setName('Sounding');
  }

  /** Ask about a point of the next frame, shares from its top left, unless an answer is under way. */
  ask(x: number, y: number): void {
    if (this.waiting) return;
    this.point.value.set(x, y);
    this.asked = true;
  }

  /** Compute steps of one frame. */
  steps(): N[] {
    return this.asked ? this.computes() : [];
  }

  /** After the frame has been handed to the GPU. */
  collect(renderer: WebGPURenderer): void {
    if (!this.asked) return;
    this.asked = false;
    this.waiting = true;
    renderer
      .getArrayBufferAsync(this.result.value)
      .then((buffer) => {
        const [x, y, z, sure] = new Float32Array(buffer as ArrayBuffer) as unknown as [number, number, number, number];
        this.last = sure ? { x, y, z } : null;
      }, () => {})
      .finally(() => (this.waiting = false));
  }

  computes(): N[] {
    return [this.step];
  }
}
