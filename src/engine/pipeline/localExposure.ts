import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Exposure } from './exposure';
import { GREY } from './film';
import { colorTarget, ScreenPass, tap } from './screenPass';
import { exp2, float, Fn, int, log2, luminance, mix, smoothstep, sqrt, texture, uv, vec2, vec4 } from './tsl';

/** Contrast between large areas above and below the comfortable range; detail inside them is untouched. */
const HIGHLIGHTS = 0.62;
/** By day sun and shade stay apart. */
const DAY_HIGHLIGHTS = 0.88;
const SHADOWS = 0.82;
/** On foot and at night, eyes rest in the dark for longer. */
const NIGHT_SHADOWS = 0.5;
/** That range, in stops around middle grey. */
const FLOOR = -3.6;
const DAY_FLOOR = -2.6;
const CEILING = 0.6;
/** Lamps, neon and glints shine through: stops above middle grey, and above what is around, where burning gives way and where hardly any is left. */
const SHINING = [1.5, 3.5] as const;
const APART = [1, 2.5] as const;
/** Variations smaller than about this many stops count as detail. */
const DETAIL = 1.1;

const logLight = (c: N): N => log2(luminance(c).max(1e-6));

/**
 * Dodging and burning. A guided filter splits the image into large areas and detail without halos; the areas are then
 * brought closer together, so a shop interior and the street beside it both hold.
 */
export class LocalExposure {
  private readonly moments = colorTarget('Local exposure moments');
  private readonly guide = colorTarget('Local exposure');
  private readonly measure: ScreenPass;
  private readonly fit: ScreenPass;

  /** `source` is a small copy of the frame. */
  constructor(source: Texture) {
    const moments: N = texture(this.moments.texture);
    this.measure = new ScreenPass('Local exposure moments', this.blur(texture(source), (c) => {
      const l: N = logLight(c.rgb).toVar();
      return vec4(l, l.mul(l), 0, 0);
    }));
    this.fit = new ScreenPass('Local exposure', this.blur(moments, (m) => {
      const spread: N = m.y.sub(m.x.mul(m.x)).max(0).toVar();
      const a: N = spread.div(spread.add(DETAIL * DETAIL)).toVar();
      return vec4(a, m.x.mul(a.oneMinus()), m.x, 0);
    }));
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
    this.measure.render(renderer, this.moments, camera);
    this.fit.render(renderer, this.guide, camera);
  }

  resize(width: number, height: number): void {
    for (const t of [this.moments, this.guide]) t.setSize(Math.max(2, width >> 4), Math.max(2, height >> 4));
  }

  /** Multiplier for unexposed scene colour `c` at `at`. */
  factor(c: N, at: N, exposure: Exposure): N {
    const line: N = tap(texture(this.guide.texture), at).xyz.toVar();
    const own: N = logLight(c).toVar();
    const gain: N = log2(exposure.value.div(GREY)).toVar();
    const area: N = line.x.mul(own).add(line.y).add(gain).toVar();
    const soft = (x: N): N => x.add(sqrt(x.mul(x).add(0.6))).mul(0.5);
    const burn: N = soft(area.sub(CEILING)).mul(mix(float(DAY_HIGHLIGHTS - 1), float(HIGHLIGHTS - 1), G.night)).mul(smoothstep(...SHINING, own.add(gain)).mul(smoothstep(...APART, own.sub(line.z))).mul(0.85).oneMinus());
    const dodge: N = soft(mix(float(DAY_FLOOR), float(FLOOR), G.night).sub(area)).min(3).mul(mix(float(1 - SHADOWS), float(1 - NIGHT_SHADOWS), G.street.max(G.night)));
    return exp2(burn.add(dodge));
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.measure, this.moments], [this.fit, this.guide]];
  }

  dispose(): void {
    for (const [p, t] of this.passes()) {
      p.dispose();
      t.dispose();
    }
  }

  /** Gaussian over 25 taps of `of(texel)`, two texels apart. */
  private blur(source: N, of: (c: N) => N): N {
    return Fn(() => {
      const here: N = uv().toVar();
      const px: N = vec2(1).div(vec2(source.size(int(0)))).toVar();
      const sum: N = vec4(0).toVar();
      let total = 0;
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
          const w = Math.exp(-(x * x + y * y) / 4.5);
          sum.addAssign(of(tap(source, here.add(vec2(x * 2, y * 2).mul(px)))).mul(w));
          total += w;
        }
      }
      return sum.div(total);
    })();
  }
}
