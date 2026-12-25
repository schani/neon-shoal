import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { colorTarget, input, ScreenPass, tap } from './screenPass';
import { float, Fn, int, luminance, max, mix, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

const LEVELS = 6;

const texelOf = (t: N): N => vec2(1).div(vec2(t.size(int(0))));

/**
 * Physically plausible glare: the frame is blurred at six scales and mixed back without a threshold.
 * The brightest pixels additionally smear into horizontal anamorphic streaks.
 */
export class BloomPass {
  private readonly down = Array.from({ length: LEVELS }, (_, i) => colorTarget(`Bloom down ${i}`));
  private readonly up = Array.from({ length: LEVELS - 1 }, (_, i) => colorTarget(`Bloom up ${i}`));
  private readonly streaks = [0, 1, 2].map((i) => colorTarget(`Streak ${i}`));
  private readonly downPasses: ScreenPass[];
  private readonly upPasses: ScreenPass[];
  private readonly streakPasses: ScreenPass[];
  private readonly sharp: N;
  private readonly blurred: N;
  readonly streaksOn: N = uniform(1);

  /** `blurred` is the depth-of-field layer at half resolution, premixed by its alpha. */
  constructor(sharp: Texture, blurred: Texture) {
    this.sharp = input(sharp);
    this.blurred = input(blurred);
    this.downPasses = this.down.map((_, i) => new ScreenPass(`Bloom down ${i}`, i ? this.downNode(texture(this.down[i - 1]!.texture)) : this.firstNode()));
    this.upPasses = this.up.map((_, i) => {
      const smaller = i === LEVELS - 2 ? this.down[LEVELS - 1]! : this.up[i + 1]!;
      return new ScreenPass(`Bloom up ${i}`, this.upNode(texture(smaller.texture), texture(this.down[i]!.texture)));
    });
    this.streakPasses = this.streaks.map((_, i) => new ScreenPass(`Streak ${i}`, this.streakNode(texture(i ? this.streaks[i - 1]!.texture : this.down[2]!.texture), i)));
  }

  /** Wide, normalised glare. */
  get texture(): Texture {
    return this.up[0]!.texture;
  }
  get streakTexture(): Texture {
    return this.streaks[2]!.texture;
  }
  /** 1/16 resolution copy for metering. */
  get meter(): Texture {
    return this.down[3]!.texture;
  }
  /** Very soft copy for local exposure. */
  get ambient(): Texture {
    return this.up[3]!.texture;
  }

  resize(width: number, height: number): void {
    const size = (i: number): [number, number] => [Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))];
    this.down.forEach((t, i) => t.setSize(...size(i)));
    this.up.forEach((t, i) => t.setSize(...size(i)));
    for (const t of this.streaks) t.setSize(...size(2));
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera, sharp: Texture, blurred: Texture): void {
    this.sharp.value = sharp;
    this.blurred.value = blurred;
    this.downPasses.forEach((p, i) => p.render(renderer, this.down[i]!, camera));
    for (let i = LEVELS - 2; i >= 0; i--) this.upPasses[i]!.render(renderer, this.up[i]!, camera);
    if (this.streaksOn.value) this.streakPasses.forEach((p, i) => p.render(renderer, this.streaks[i]!, camera));
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [
      ...this.downPasses.map((p, i): [ScreenPass, RenderTarget] => [p, this.down[i]!]),
      ...this.upPasses.map((p, i): [ScreenPass, RenderTarget] => [p, this.up[i]!]),
      ...this.streakPasses.map((p, i): [ScreenPass, RenderTarget] => [p, this.streaks[i]!]),
    ];
  }

  dispose(): void {
    for (const [p, t] of this.passes()) {
      p.dispose();
      t.dispose();
    }
  }

  /** 13-tap downsample of overlapping boxes. `weigh` tames single hot pixels on the first level. */
  private boxes(read: (offset: N) => N, weigh: boolean): N {
    const at = (x: number, y: number): N => read(vec2(x, y)).toVar();
    const c = [at(-2, -2), at(0, -2), at(2, -2), at(-1, -1), at(1, -1), at(-2, 0), at(0, 0), at(2, 0), at(-1, 1), at(1, 1), at(-2, 2), at(0, 2), at(2, 2)] as N[];
    const groups: [number, number[]][] = [[0.5, [3, 4, 8, 9]], [0.125, [0, 1, 5, 6]], [0.125, [1, 2, 6, 7]], [0.125, [5, 6, 10, 11]], [0.125, [6, 7, 11, 12]]];
    const sum: N = vec3(0).toVar();
    const total: N = float(0).toVar();
    for (const [w, ids] of groups) {
      const mean: N = ids.map((i) => c[i]!).reduce((a, b) => a.add(b)).mul(0.25).toVar();
      const k: N = weigh ? float(w).div(luminance(mean).mul(0.25).add(1)) : float(w);
      sum.addAssign(mean.mul(k));
      total.addAssign(k);
    }
    return vec4(sum.div(total), 1);
  }

  private firstNode(): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = texelOf(this.sharp).toVar();
      return this.boxes((o) => {
        const q: N = here.add(o.mul(px)).toVar();
        const soft: N = tap(this.blurred, q).toVar();
        return mix(tap(this.sharp, q).rgb, soft.rgb, soft.a);
      }, true);
    })();
  }

  private downNode(source: N): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = texelOf(source).toVar();
      return this.boxes((o) => tap(source, here.add(o.mul(px))).rgb, false);
    })();
  }

  private upNode(smaller: N, own: N): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = texelOf(smaller).toVar();
      const sum: N = tap(smaller, here).rgb.mul(4).toVar();
      for (const [x, y, w] of [[-1, 0, 2], [1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]] as const) {
        sum.addAssign(tap(smaller, here.add(vec2(x, y).mul(px))).rgb.mul(w));
      }
      return vec4(mix(tap(own, here).rgb, sum.div(16), 0.62), 1);
    })();
  }

  /** Three passes of seven taps, each four times wider, reach a fifth of the frame. */
  private streakNode(source: N, pass: number): N {
    const stride = 4 ** pass;
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = texelOf(source).x.toVar();
      const sum: N = vec3(0).toVar();
      const total: N = float(0).toVar();
      for (let i = -3; i <= 3; i++) {
        const w = 0.955 ** Math.abs(i * stride);
        const c: N = tap(source, here.add(vec2(px.mul(i * stride), 0))).rgb.toVar();
        if (pass === 0) {
          const peak: N = max(c.r, c.g, c.b).toVar();
          c.mulAssign(peak.sub(2.2).max(0).div(peak.max(1e-3)));
        }
        sum.addAssign(c.mul(w));
        total.addAssign(w);
      }
      return vec4(sum.div(total), 1);
    })();
  }
}
