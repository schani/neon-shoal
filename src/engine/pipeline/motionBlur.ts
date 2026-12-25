import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { noiseAt } from './noise';
import { colorTarget, ScreenPass, tap } from './screenPass';
import { clipToUv, linearDepth, V, worldAt } from './view';
import { float, floor, Fn, If, int, ivec2, Loop, max, min, mix, screenCoordinate, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Longest smear as a share of the frame height. */
const LONGEST = 0.045;
/** Fewest, and most for the longest smears: a lamp must not fall between two of them. */
const TAPS = [9, 22] as const;

/** Uv per frame, together and by the camera alone, and the distance. */
interface Moved {
  all: N;
  camera: N;
  away: N;
}

/** Shutter blur along the motion of the camera and of whatever moves by itself. */
export class MotionBlurPass {
  private readonly tiles = colorTarget('Motion tiles', { nearest: true });
  private readonly around = colorTarget('Motion reach', { nearest: true });
  private readonly tile: ScreenPass;
  private readonly dilate: ScreenPass;
  /** Share of the frame interval the shutter stays open. */
  readonly shutter: N = uniform(0);
  /** The same for what moves by itself, whatever the camera does. */
  readonly movers: N = uniform(0);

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

  /** Fastest motion around each tile: uv per frame, then output pixels. */
  get reach(): Texture {
    return this.around.texture;
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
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
      If(this.shutter.max(this.movers).greaterThan(0.01), () => {
        const noise: N = noiseAt(screenCoordinate.xy).toVar();
        const tile: N = at.add(noise.xy.sub(0.5).mul(vec2(1).div(vec2(texture(this.around.texture).size(int(0))))));
        const fastest: N = tap(texture(this.around.texture), tile).xyz.toVar();
        If(fastest.z.mul(this.shutter.max(this.movers)).greaterThan(1), () => {
          const here = this.at(at);
          const own: N = vec3(this.exposed(here.all, here.camera), here.away).toVar();
          const v: N = this.exposed(fastest.xy, here.camera).toVar();
          const length: N = v.mul(V.outSize).length().toVar();
          v.mulAssign(min(float(1), V.outSize.y.mul(LONGEST).div(length.max(1e-3))));
          const sum: N = vec3(0).toVar();
          const taps: N = length.div(1.6).clamp(...TAPS).floor().toVar();
          Loop({ start: int(0), end: int(taps), type: 'int', condition: '<' }, ({ i }: N) => {
            const t: N = float(i).add(noise.z).div(taps).sub(0.5).toVar();
            const q: N = at.add(v.mul(t)).clamp(0.0005, 0.9995).toVar();
            const away: N = t.abs().mul(length.min(V.outSize.y.mul(LONGEST))).toVar();
            const there = this.at(q);
            const seen: N = vec3(this.exposed(there.all, there.camera), there.away).toVar();
            const passes = (a: N, behind: N): N => smoothstep(away.sub(1), away.add(1), a.xy.mul(V.outSize).length().mul(0.5)).mul(step(a.z, behind.z.mul(1.05)));
            sum.addAssign(mix(still, scene(q), max(passes(seen, own), passes(own, seen))));
          });
          result.assign(sum.div(taps));
        });
      });
      return result;
    })();
  }

  /** Motion while the shutter is open. What the camera follows stays sharp, and so does the city when only the camera moves. */
  private exposed(all: N, camera: N): N {
    const own: N = all.sub(camera);
    return all.mul(this.shutter).add(all.dot(all).lessThan(own.dot(own)).select(all, own).mul(this.movers.sub(this.shutter)));
  }

  /** At `at`. */
  private at(at: N): Moved {
    const texel: N = ivec2(floor(at.mul(V.size)).clamp(vec2(0), V.size.sub(1))).toVar();
    const m: N = this.motion.load(texel).toVar();
    const d: N = this.depth.load(texel).r.toVar();
    const world: N = vec4(worldAt(at, d), 1).toVar();
    const camera: N = clipToUv(V.cleanViewProj.mul(world)).sub(clipToUv(V.prevViewProj.mul(world))).toVar();
    return { all: m.w.greaterThan(0.5).select(m.xy, camera), camera, away: linearDepth(d) };
  }

  private tileNode(): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(V.size).toVar();
      const best: N = vec3(0).toVar();
      for (let y = -1.5; y <= 1.5; y++) {
        for (let x = -1.5; x <= 1.5; x++) {
          const v: N = this.at(here.add(vec2(x * 4, y * 4).mul(px)).clamp(0, 0.9999)).all.toVar();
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
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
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
