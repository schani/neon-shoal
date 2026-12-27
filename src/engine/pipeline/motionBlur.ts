import type { Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { Computed } from './computed';
import type { DepthOfFieldPass } from './depthOfField';
import { noiseAt } from './noise';
import { input, tap } from './screenPass';
import { clipToUv, linearDepth, V, worldAt } from './view';
import { float, floor, If, int, ivec2, Loop, max, min, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from './tsl';

/** Longest smear as a share of the frame height. */
const LONGEST = 0.045;
/** Fewest, and most for the longest smears: a lamp must not fall between two of them. */
const TAPS = [5, 22] as const;
/** Shares of the frame interval below which nothing smears. */
const LEAST = 0.01;
/** Output pixels a smear must be long to begin to show, and to show in full. */
const SHOWS = [1, 3] as const;

/** Uv per frame, together and by the camera alone, and the distance. */
interface Moved {
  all: N;
  camera: N;
  away: N;
}

/** What `at` shows and how that moved since the last frame. */
function moved(depth: N, motion: N, at: N): Moved {
  const texel: N = ivec2(floor(at.mul(V.size)).clamp(vec2(0), V.size.sub(1))).toVar();
  const m: N = motion.load(texel).toVar();
  const d: N = depth.load(texel).r.toVar();
  const world: N = vec4(worldAt(at, d), 1).toVar();
  const camera: N = clipToUv(V.cleanViewProj.mul(world)).sub(clipToUv(V.prevViewProj.mul(world))).toVar();
  return { all: m.w.greaterThan(0.5).select(m.xy, camera), camera, away: linearDepth(d) };
}

/** Fastest motion around each tile of 16 × 16 pixels. */
export class MotionReach {
  private readonly tiles: Computed;
  private readonly around: Computed;

  constructor(
    private readonly depth: N,
    private readonly motion: N,
  ) {
    this.tiles = new Computed('Motion tiles', (here) => this.tile(here), { nearest: true });
    this.around = new Computed('Motion reach', (here) => this.dilate(here), { nearest: true });
  }

  resize(width: number, height: number): void {
    for (const s of this.steps) s.resize(Math.max(2, Math.ceil(width / 16)), Math.max(2, Math.ceil(height / 16)));
  }

  /** Uv per frame and the same in output pixels; and the pixels that the fastest thing moves by itself, whatever the camera does. */
  get texture(): Texture {
    return this.around.texture;
  }

  get steps(): Computed[] {
    return [this.tiles, this.around];
  }

  render(renderer: WebGPURenderer): void {
    renderer.compute(this.steps.map((s) => s.step));
  }

  private tile(here: N): N {
    const px: N = vec2(1).div(V.size).toVar();
    const best: N = vec4(0).toVar();
    for (let y = -1.5; y <= 1.5; y++) {
      for (let x = -1.5; x <= 1.5; x++) {
        const { all, camera } = moved(this.depth, this.motion, here.add(vec2(x * 4, y * 4).mul(px)).clamp(0, 0.9999));
        const size: N = all.mul(V.outSize).length().toVar();
        If(size.greaterThan(best.z), () => {
          best.xyz.assign(vec3(all, size));
        });
        best.w.assign(best.w.max(all.sub(camera).mul(V.outSize).length()));
      }
    }
    return best;
  }

  private dilate(here: N): N {
    const tiles: N = texture(this.tiles.texture);
    const px: N = vec2(1).div(vec2(tiles.size(int(0)))).toVar();
    const best: N = vec4(0).toVar();
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        const v: N = tap(tiles, here.add(vec2(x, y).mul(px))).toVar();
        If(v.z.greaterThan(best.z), () => {
          best.xyz.assign(v.xyz);
        });
        best.w.assign(best.w.max(v.w));
      }
    }
    return best;
  }
}

/**
 * Shutter blur along the motion of the camera and of whatever moves by itself. It gathers at half resolution, and says how much
 * of each pixel is smeared: the rest stays as sharp as it was.
 */
export class MotionBlurPass {
  /** Motion while the shutter is open, and the distance: all that a tap has to know, in one read. */
  private readonly open: Computed;
  /** rgb: smeared light, times a: its share. */
  private readonly smeared: Computed;
  private readonly source: N;
  /** Share of the frame interval the shutter stays open. */
  private readonly shutter: N = uniform(0);
  /** The same for what moves by itself, whatever the camera does. */
  private readonly movers: N = uniform(0);

  constructor(
    source: Texture,
    private readonly depth: N,
    private readonly motion: N,
    private readonly reach: Texture,
    private readonly dof: DepthOfFieldPass,
  ) {
    this.source = input(source);
    this.open = new Computed('Motion open', (here) => this.expose(here), { over: dof.spent[0] });
    this.smeared = new Computed('Motion smear', (here, pixel) => this.gather(here, pixel), { over: dof.spent[1] });
  }

  resize(width: number, height: number): void {
    for (const s of this.steps) s.resize(Math.max(2, width >> 1), Math.max(2, height >> 1));
  }

  /** Smear `image` next. Returns whether the shutter is open long enough. */
  watch(image: Texture, shutter: number, movers: number): boolean {
    this.source.value = image;
    this.shutter.value = shutter;
    this.movers.value = movers;
    return Math.max(shutter, movers) > LEAST;
  }

  get steps(): Computed[] {
    return [this.open, this.smeared];
  }

  /** `still` with what moved smeared over it. */
  over(still: N, at: N): N {
    const s: N = tap(texture(this.smeared.texture), at).mul(step(LEAST, this.longest)).toVar();
    return still.mul(s.a.oneMinus()).add(s.rgb);
  }

  private get longest(): N {
    return this.shutter.max(this.movers);
  }

  private expose(here: N): N {
    const { all, camera, away } = moved(this.depth, this.motion, here);
    return vec4(this.exposed(all, camera), away, 1);
  }

  private gather(at: N, pixel: N): N {
    const sum: N = vec4(0).toVar();
    const noise: N = noiseAt(pixel).toVar();
    const tile: N = at.add(noise.xy.sub(0.5).mul(vec2(1).div(vec2(texture(this.reach).size(int(0))))));
    const fastest: N = tap(texture(this.reach), tile).xyz.toVar();
    If(fastest.z.mul(this.longest).greaterThan(SHOWS[0]), () => {
      const v: N = this.exposed(fastest.xy, moved(this.depth, this.motion, at).camera).toVar();
      const length: N = v.mul(V.outSize).length().toVar();
      If(length.greaterThan(SHOWS[0]), () => {
        const own: N = this.at(at).toVar();
        const reach: N = min(length, V.outSize.y.mul(LONGEST)).toVar();
        v.mulAssign(reach.div(length));
        const taps: N = length.div(1.6).clamp(...TAPS).floor().toVar();
        Loop({ start: int(0), end: int(taps), type: 'int', condition: '<' }, ({ i }: N) => {
          const t: N = float(i).add(noise.z).div(taps).sub(0.5).toVar();
          const q: N = at.add(v.mul(t)).clamp(0.0005, 0.9995).toVar();
          const away: N = t.abs().mul(reach).toVar();
          const seen: N = this.at(q).toVar();
          const passes = (a: N, behind: N): N => smoothstep(away.sub(1), away.add(1), a.xy.mul(V.outSize).length().mul(0.5)).mul(step(a.z, behind.z.mul(1.05)));
          const share: N = max(passes(seen, own), passes(own, seen)).toVar();
          If(share.greaterThan(0), () => {
            sum.addAssign(vec4(this.dof.compose(tap(this.source, q), q), 1).mul(share));
          });
        });
        sum.mulAssign(smoothstep(...SHOWS, length).div(taps));
      });
    });
    return sum;
  }

  /** Motion while the shutter is open. What the camera follows stays sharp, and so does the city when only the camera moves. */
  private exposed(all: N, camera: N): N {
    const own: N = all.sub(camera);
    return all.mul(this.shutter).add(all.dot(all).lessThan(own.dot(own)).select(all, own).mul(this.movers.sub(this.shutter)));
  }

  private at(at: N): N {
    const open: N = texture(this.open.texture);
    return open.load(ivec2(floor(at.mul(vec2(open.size(int(0))))))).xyz;
  }
}
