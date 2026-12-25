import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { colorTarget, input, ScreenPass, tap } from './screenPass';
import { V } from './view';
import { cos, float, floor, Fn, fract, If, int, Loop, max, min, mix, screenCoordinate, sin, smoothstep, sqrt, step, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Large-format sensor, 24 mm tall. The vertical field of view fixes the focal length. */
export const SENSOR_HEIGHT = 0.024;
export const focalLength = (fov: number): number => SENSOR_HEIGHT / 2 / Math.tan((fov * Math.PI) / 360);

/** Highlights open into upright ovals behind an anamorphic lens. Same area as a circle. */
export const OVAL = [0.8, 1.25] as const;
/** How far the barrel cuts into the pupil at the corners of the frame. */
export const CAT_EYE = 0.42;

const GOLDEN = 2.39996323;

/**
 * Depth of field from a thin lens on a large-format sensor. The gather runs at half resolution and keeps what is in front
 * of the focal plane apart from what is behind it; `compose` puts both over the sharp image at full resolution.
 */
export class DepthOfFieldPass {
  /** rgb: blurred image. a: cover of the blurred foreground. */
  readonly target = colorTarget('Depth of field');
  private readonly half = colorTarget('Depth of field half');
  private readonly blurred = colorTarget('Depth of field gather');
  /** Widest foreground blur in each 8 × 8 tile, then around it, so the gather knows how far to look. */
  private readonly tiles = colorTarget('Depth of field tiles', { nearest: true });
  private readonly around = colorTarget('Depth of field reach');
  private readonly source: N;
  private readonly prefilter: ScreenPass;
  private readonly tile: ScreenPass;
  private readonly dilate: ScreenPass;
  private readonly gather: ScreenPass;
  private readonly fill: ScreenPass;
  /** Blur radius in half-resolution pixels per unit of inverse depth. 0 switches the effect off. */
  private readonly gain: N = uniform(0);
  /** 1 / focus distance; below 0 the focus puller decides. */
  private readonly chosen: N = uniform(-1);
  /** Largest blur radius in half-resolution pixels. */
  private readonly limit: N = uniform(16);
  private height = 1;
  readonly taps: N = uniform(36);

  constructor(
    source: Texture,
    private readonly autofocus: N,
  ) {
    this.source = input(source);
    this.prefilter = new ScreenPass('Depth of field prefilter', this.prefilterNode());
    this.tile = new ScreenPass('Depth of field tiles', this.tileNode());
    this.dilate = new ScreenPass('Depth of field reach', this.dilateNode());
    this.gather = new ScreenPass('Depth of field gather', this.gatherNode());
    this.fill = new ScreenPass('Depth of field fill', this.fillNode());
  }

  resize(width: number, height: number): void {
    this.height = height;
    for (const t of [this.target, this.half, this.blurred]) t.setSize(Math.max(2, width >> 1), Math.max(2, height >> 1));
    for (const t of [this.tiles, this.around]) t.setSize(Math.max(2, Math.ceil(width / 16)), Math.max(2, Math.ceil(height / 16)));
  }

  /**
   * `focus` in metres, 0 to follow the subject; `stop` is the T-stop. `share` scales the blur.
   * Returns whether anything can be visibly out of focus.
   */
  setLens(focus: number, stop: number, fov: number, share = 1): boolean {
    const f = focalLength(fov);
    const pupil = stop > 0 ? (f * f) / (stop * SENSOR_HEIGHT) : 0;
    const nearest = focus > 0 ? Math.max(focus, 0.3) : 1.5;
    this.chosen.value = focus > 0 ? 1 / nearest : -1;
    const visible = this.taps.value > 0 && (pupil / (nearest - f)) * this.height > 1;
    this.gain.value = visible ? pupil * share * 0.25 * this.height : 0;
    this.limit.value = this.height * 0.02;
    return visible;
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera, source: Texture): void {
    this.source.value = source;
    for (const [pass, target] of this.passes()) pass.render(renderer, target, camera);
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.prefilter, this.half], [this.tile, this.tiles], [this.dilate, this.around], [this.gather, this.blurred], [this.fill, this.target]];
  }

  dispose(): void {
    for (const [p, t] of this.passes()) {
      p.dispose();
      t.dispose();
    }
  }

  /** The image through the lens: `sharp` is the resolved colour with inverse depth in alpha. */
  compose(sharp: N, at: N): N {
    const soft: N = tap(texture(this.target.texture), at).toVar();
    // Where the foreground spills over, the blurred image already holds both, in their shares.
    const lens: N = max(soft.a.mul(6).min(1), smoothstep(0.3, 0.9, this.radius(sharp.a).abs())).mul(step(1e-6, this.gain));
    return mix(sharp.rgb, soft.rgb, lens);
  }

  /** Signed blur radius in half-resolution pixels from inverse depth; positive behind the focal plane. */
  private radius(inverseDepth: N): N {
    const focus: N = this.chosen.lessThan(0).select(this.autofocus, this.chosen);
    return focus.sub(inverseDepth).mul(this.gain).clamp(this.limit.negate(), this.limit);
  }

  private prefilterNode(): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(this.source.size(int(0)))).mul(0.5).toVar();
      const taps = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, y]): N => tap(this.source, here.add(vec2(x, y).mul(px))).toVar());
      const r: N = this.radius(max(taps[0], taps[1], taps[2], taps[3]).a).toVar();
      const sum: N = vec3(0).toVar();
      const total: N = float(0).toVar();
      for (const t of taps) {
        const w: N = this.radius(t.a).sub(r).abs().add(1).reciprocal().toVar();
        sum.addAssign(t.rgb.mul(w));
        total.addAssign(w);
      }
      return vec4(sum.div(total), r);
    })();
  }

  private tileNode(): N {
    const half: N = texture(this.half.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(half.size(int(0)))).toVar();
      const widest: N = float(0).toVar();
      for (let y = -1.5; y <= 1.5; y++) for (let x = -1.5; x <= 1.5; x++) widest.assign(max(widest, tap(half, here.add(vec2(x * 2, y * 2).mul(px))).a.negate()));
      return vec4(widest, 0, 0, 1);
    })();
  }

  private dilateNode(): N {
    const tiles: N = texture(this.tiles.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(tiles.size(int(0)))).toVar();
      const widest: N = float(0).toVar();
      for (let y = -3; y <= 3; y++) {
        for (let x = -3; x <= 3; x++) {
          const r: N = tap(tiles, here.add(vec2(x, y).mul(px))).r.toVar();
          widest.assign(max(widest, r.mul(step(Math.max(0, Math.hypot(x, y) - 1.5) * 8, r.mul(OVAL[1])))));
        }
      }
      return vec4(widest, 0, 0, 1);
    })();
  }

  private gatherNode(): N {
    const half: N = texture(this.half.texture);
    const around: N = texture(this.around.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(half.size(int(0)))).toVar();
      const centre: N = tap(half, here).toVar();
      const own: N = centre.a.abs().toVar();
      const reach: N = max(own, tap(around, here).r).toVar();
      const result: N = vec4(centre.rgb, 0).toVar();
      If(reach.greaterThan(0.3), () => {
        const cell: N = floor(screenCoordinate.xy).mod(4).toVar();
        const turn: N = fract(cell.x.mul(5).add(cell.y.mul(7)).add(cell.x.mul(cell.y).mul(3)).add(0.5).div(16)).toVar();
        const barrel: N = here.sub(0.5).mul(2 * CAT_EYE).mul(vec2(V.outSize.x.div(V.outSize.y).mul(0.6), 1)).toVar();
        const count: N = float(this.taps).toVar();
        const nearness = (r: N): N => smoothstep(0.3, 1.3, r.negate());
        // Behind a blurred edge the picture is unknown: its surroundings fill in.
        const hidden: N = nearness(centre.a).toVar();
        const behind: N = vec4(centre.rgb, 1).mul(hidden.oneMinus().max(1e-3)).div(own.mul(own).max(0.25)).toVar();
        const front: N = vec4(0).toVar();
        Loop({ start: int(0), end: int(this.taps), type: 'int', condition: '<' }, ({ i }: N) => {
          const share: N = sqrt(float(i).add(turn).div(count)).toVar();
          const a: N = float(i).add(turn).mul(GOLDEN).toVar();
          const o: N = vec2(cos(a), sin(a)).mul(share).toVar();
          const cut: N = o.add(barrel).length().oneMinus().mul(reach).add(0.5).clamp(0, 1).toVar();
          const r: N = share.mul(reach).toVar();
          const s: N = tap(half, here.add(o.mul(vec2(...OVAL)).mul(reach).mul(px))).toVar();
          const spread: N = s.a.abs().max(0.5).toVar();
          const energy: N = spread.mul(spread).reciprocal();
          const size: N = s.a.greaterThan(centre.a).select(min(spread, own.mul(1.5)), spread);
          const near: N = nearness(s.a).toVar();
          behind.addAssign(vec4(s.rgb, 1).mul(max(energy.mul(size.sub(r).add(0.5).clamp(0, 1)), hidden)).mul(cut).mul(near.oneMinus()));
          front.addAssign(vec4(s.rgb, 1).mul(energy).mul(spread.sub(r).add(0.5).clamp(0, 1)).mul(cut).mul(near));
        });
        const cover: N = front.a.mul(reach.mul(reach)).div(count).mul(1.15).clamp(0, 1).toVar();
        result.assign(vec4(mix(behind.rgb.div(behind.a.max(1e-5)), front.rgb.div(front.a.max(1e-5)), cover), cover));
      });
      return result;
    })();
  }

  private fillNode(): N {
    const src: N = texture(this.blurred.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(src.size(int(0)))).toVar();
      // The gather's pattern repeats every 4 × 4 pixels, so this box cancels it.
      const corner = (x: number, y: number): N => tap(src, here.add(vec2(x, y).mul(px)));
      return corner(-0.5, -0.5).add(corner(1.5, -0.5)).add(corner(-0.5, 1.5)).add(corner(1.5, 1.5)).div(4);
    })();
  }
}
