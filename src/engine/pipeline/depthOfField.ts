import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { colorTarget, input, ScreenPass, tap } from './screenPass';
import { cos, float, floor, Fn, fract, If, int, Loop, max, min, mix, screenCoordinate, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

const GOLDEN = 2.39996323;

/**
 * Depth of field from a thin lens. The gather runs at half resolution; bright points open into discs.
 * Output: blurred colour with its blend weight in alpha.
 */
export class DepthOfFieldPass {
  readonly target = colorTarget('Depth of field');
  private readonly half = colorTarget('Depth of field half');
  private readonly blurred = colorTarget('Depth of field gather');
  /** Widest foreground blur around each 8 × 8 tile, so the gather knows how far to look. */
  private readonly tiles = colorTarget('Depth of field tiles');
  private readonly source: N;
  private readonly prefilter: ScreenPass;
  private readonly tile: ScreenPass;
  private readonly gather: ScreenPass;
  private readonly fill: ScreenPass;
  /** Blur diameter at infinity as a fraction of the frame height, already divided by focus distance terms: see `setLens`. */
  private readonly gain: N = uniform(0);
  private readonly invFocus: N = uniform(1);
  /** Share of the focus distance around the focal plane that stays sharp. */
  private readonly band: N = uniform(0);
  /** Largest blur radius in half-resolution pixels. */
  private readonly limit: N = uniform(16);
  private height = 1;
  readonly taps: N = uniform(36);

  constructor(source: Texture) {
    this.source = input(source);
    this.prefilter = new ScreenPass('Depth of field prefilter', this.prefilterNode());
    this.tile = new ScreenPass('Depth of field tiles', this.tileNode());
    this.gather = new ScreenPass('Depth of field gather', this.gatherNode());
    this.fill = new ScreenPass('Depth of field fill', this.fillNode());
  }

  resize(width: number, height: number): void {
    this.height = height;
    for (const t of [this.target, this.half, this.blurred]) t.setSize(Math.max(2, width >> 1), Math.max(2, height >> 1));
    this.tiles.setSize(Math.max(2, width >> 4), Math.max(2, height >> 4));
  }

  /**
   * Thin lens on a 24 mm tall sensor. `miniature` shrinks the world, which is what makes a city look like a model on a table.
   * Returns whether the blur is large enough to be worth rendering.
   */
  setLens(focus: number, aperture: number, fov: number, miniature: number): boolean {
    if (aperture <= 0) return false;
    const focal = 0.012 / Math.tan((fov * Math.PI) / 360);
    const f = Math.max(focus, 0.3);
    const diameter = ((focal * focal) / (aperture * Math.max(f / miniature - focal, 0.05))) / 0.024;
    this.gain.value = diameter * f * 0.25 * this.height;
    this.invFocus.value = 1 / f;
    this.band.value = miniature > 1 ? 0.2 / f : 0;
    this.limit.value = this.height * 0.011;
    return diameter * this.height > 1;
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera, source: Texture): void {
    this.source.value = source;
    this.prefilter.render(renderer, this.half, camera);
    this.tile.render(renderer, this.tiles, camera);
    this.gather.render(renderer, this.blurred, camera);
    this.fill.render(renderer, this.target, camera);
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.prefilter, this.half], [this.tile, this.tiles], [this.gather, this.blurred], [this.fill, this.target]];
  }

  dispose(): void {
    for (const [p, t] of this.passes()) {
      p.dispose();
      t.dispose();
    }
  }

  /** Signed blur radius in half-resolution pixels from inverse depth; positive behind the focal plane. */
  private radius(inverseDepth: N): N {
    const off: N = this.invFocus.sub(inverseDepth);
    return off.sub(off.clamp(this.band.negate(), this.band)).mul(this.gain).clamp(this.limit.negate(), this.limit);
  }

  private prefilterNode(): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(this.source.size(int(0)))).mul(0.5).toVar();
      const taps = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, y]): N => tap(this.source, here.add(vec2(x, y).mul(px))).toVar());
      const nearest: N = max(taps[0], taps[1], taps[2], taps[3]).a.toVar();
      const r: N = this.radius(nearest).toVar();
      const sum: N = vec3(0).toVar();
      const total: N = float(0).toVar();
      for (const t of taps) {
        const w: N = this.radius(t.a).sub(r).abs().add(1).reciprocal().div(max(t.r, t.g, t.b).mul(0.12).add(1)).toVar();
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
      for (let y = -2.5; y <= 2.5; y++) for (let x = -2.5; x <= 2.5; x++) widest.assign(max(widest, tap(half, here.add(vec2(x * 5, y * 5).mul(px))).a.negate()));
      return vec4(widest, 0, 0, 1);
    })();
  }

  private gatherNode(): N {
    const half: N = texture(this.half.texture);
    const tiles: N = texture(this.tiles.texture);
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(half.size(int(0)))).toVar();
      const centre: N = tap(half, here).toVar();
      const own: N = centre.a.abs().toVar();
      const reach: N = max(own, tap(tiles, here).r).toVar();
      const result: N = vec4(centre.rgb, smoothstep(0.35, 1.2, own)).toVar();
      If(reach.greaterThan(0.4), () => {
        const cell: N = floor(screenCoordinate.xy).mod(4).toVar();
        const turn: N = fract(cell.x.mul(5).add(cell.y.mul(7)).add(cell.x.mul(cell.y).mul(3)).add(0.5).div(16)).toVar();
        const spin: N = turn.mul(GOLDEN).toVar();
        const sum: N = centre.rgb.toVar();
        const total: N = float(1).toVar();
        const front: N = vec4(0).toVar();
        const count: N = float(this.taps).toVar();
        Loop({ start: int(0), end: int(this.taps), type: 'int', condition: '<' }, ({ i }: N) => {
          const r: N = sqrt(float(i).add(turn).div(count)).mul(reach).toVar();
          const a: N = float(i).mul(GOLDEN).add(spin).toVar();
          const s: N = tap(half, here.add(vec2(cos(a), sin(a)).mul(r).mul(px))).toVar();
          const spread: N = s.a.abs().max(0.5).toVar();
          const size: N = s.a.greaterThan(centre.a).select(min(spread, own.mul(1.6)), spread);
          sum.addAssign(mix(sum.div(total), s.rgb, smoothstep(r.sub(1), r.add(0.6), size)));
          total.addAssign(1);
          const over: N = smoothstep(0.4, 1.4, s.a.negate()).mul(smoothstep(r.sub(0.5), r.add(0.5), spread)).mul(reach.div(spread).pow(2)).div(count);
          front.addAssign(vec4(s.rgb, 1).mul(over));
        });
        const cover: N = front.a.clamp(0, 1).toVar();
        result.assign(vec4(mix(sum.div(total), front.rgb.div(front.a.max(1e-4)), cover), max(result.a, smoothstep(0, 0.9, cover))));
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
