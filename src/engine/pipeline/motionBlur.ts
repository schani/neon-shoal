import type { PerspectiveCamera, RenderTarget, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { noiseAt } from './noise';
import { colorTarget, ScreenPass, tap } from './screenPass';
import { clipToUv, V, worldAt } from './view';
import { float, floor, Fn, If, int, ivec2, Loop, max, min, screenCoordinate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Longest smear as a share of the frame height. */
const LONGEST = 0.045;
const TAPS = 9;

/** Shutter blur along the motion of the camera and of whatever moves by itself. */
export class MotionBlurPass {
  private readonly tiles = colorTarget('Motion tiles', { nearest: true });
  private readonly around = colorTarget('Motion reach', { nearest: true });
  private readonly tile: ScreenPass;
  private readonly dilate: ScreenPass;
  /** Share of the frame interval the shutter stays open. */
  readonly shutter: N = uniform(0);

  constructor(
    private readonly depth: N,
    private readonly motion: N,
  ) {
    this.tile = new ScreenPass('Motion tiles', this.tileNode());
    this.dilate = new ScreenPass('Motion reach', this.dilateNode());
  }

  resize(width: number, height: number): void {
    for (const t of [this.tiles, this.around]) t.setSize(Math.max(2, Math.ceil(width / 16)), Math.max(2, Math.ceil(height / 16)));
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
    if (this.shutter.value <= 0) return;
    this.tile.render(renderer, this.tiles, camera);
    this.dilate.render(renderer, this.around, camera);
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.tile, this.tiles], [this.dilate, this.around]];
  }

  dispose(): void {
    for (const [p, t] of this.passes()) {
      p.dispose();
      t.dispose();
    }
  }

  /** `scene(uv)` smeared along its motion, or `still` where nothing moves. */
  smear(at: N, still: N, scene: (at: N) => N): N {
    return Fn(() => {
      const result: N = still.toVar();
      If(this.shutter.greaterThan(0.01), () => {
        const noise: N = noiseAt(screenCoordinate.xy).toVar();
        const tile: N = at.add(noise.xy.sub(0.5).mul(vec2(1).div(vec2(texture(this.around.texture).size(int(0))))));
        const v: N = tap(texture(this.around.texture), tile).xy.mul(this.shutter).toVar();
        const length: N = v.mul(V.outSize).length().toVar();
        v.mulAssign(min(float(1), V.outSize.y.mul(LONGEST).div(length.max(1e-3))));
        If(length.greaterThan(1), () => {
          const own: N = this.at(at).mul(this.shutter).mul(V.outSize).length().toVar();
          const sum: N = vec4(still, 1).toVar();
          Loop(TAPS, ({ i }: N) => {
            const t: N = float(i).add(noise.z).div(TAPS).sub(0.5).toVar();
            const q: N = at.add(v.mul(t)).clamp(0.0005, 0.9995).toVar();
            const away: N = t.abs().mul(length.min(V.outSize.y.mul(LONGEST))).toVar();
            const theirs: N = this.at(q).mul(this.shutter).mul(V.outSize).length().mul(0.5);
            sum.addAssign(vec4(scene(q), 1).mul(max(smoothstep(away.sub(1), away.add(1), theirs), smoothstep(away.sub(1), away.add(1), own.mul(0.5)))));
          });
          result.assign(sum.rgb.div(sum.a));
        });
      });
      return result;
    })();
  }

  /** Motion in uv per frame at `at`. */
  private at(at: N): N {
    const texel: N = ivec2(floor(at.mul(V.size)).clamp(vec2(0), V.size.sub(1))).toVar();
    const m: N = this.motion.load(texel).toVar();
    const world: N = vec4(worldAt(at, this.depth.load(texel).r), 1).toVar();
    const camera: N = clipToUv(V.cleanViewProj.mul(world)).sub(clipToUv(V.prevViewProj.mul(world)));
    return m.w.greaterThan(0.5).select(m.xy, camera);
  }

  private tileNode(): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(V.size).toVar();
      const best: N = vec3(0).toVar();
      for (let y = -1.5; y <= 1.5; y++) {
        for (let x = -1.5; x <= 1.5; x++) {
          const v: N = this.at(here.add(vec2(x * 4, y * 4).mul(px)).clamp(0, 0.9999)).toVar();
          const size: N = v.mul(V.outSize).length().toVar();
          If(size.greaterThan(best.z), () => {
            best.assign(vec3(v, size));
          });
        }
      }
      return vec4(best, 1);
    })();
  }

  private dilateNode(): N {
    const tiles: N = texture(this.tiles.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(tiles.size(int(0)))).toVar();
      const best: N = vec3(0).toVar();
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          const v: N = tap(tiles, here.add(vec2(x, y).mul(px))).xyz.toVar();
          If(v.z.greaterThan(best.z), () => {
            best.assign(v);
          });
        }
      }
      return vec4(best, 1);
    })();
  }
}
