import type { Texture } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { Computed } from './computed';
import { type Exposure, OVERHEAD } from './exposure';
import { GREY } from './film';
import { tap } from './screenPass';
import { exp2, float, int, log2, luminance, mix, smoothstep, sqrt, texture, vec2, vec4 } from './tsl';

/** Contrast between large areas above and below the comfortable range; detail inside them is untouched. */
const HIGHLIGHTS = 0.62;
/** At night from above streets are small and would be white. */
const STREET_HIGHLIGHTS = 0.36;
/** By day sun and shade stay apart. */
const DAY_HIGHLIGHTS = 0.88;
const SHADOWS = 0.82;
/** On foot and at night, eyes rest in the dark for longer. */
const NIGHT_SHADOWS = 0.5;
/** That range, in stops around middle grey. */
const FLOOR = -3.6;
/** The same by day, in the street and from above. */
const DAY_FLOOR = [-3.2, -2.6] as const;
const CEILING = 0.6;
/** Where the shade gets back what the sun held down, in stops around middle grey: not at all, and fully. */
const SHADE = [0.8, -2] as const;
/** Lamps, neon and glints shine through: stops above middle grey, and above what is around, where burning gives way and where hardly any is left. */
const SHINING = [1.5, 3.5] as const;
const APART = [1, 2.5] as const;
/** Share of the burning they escape, and at night from above. */
const SPARED = [0.85, 0.5] as const;
/** Variations smaller than about this many stops count as detail. */
const DETAIL = 1.1;

const logLight = (c: N): N => log2(luminance(c).max(1e-6));

/**
 * Dodging and burning. A guided filter splits the image into large areas and detail without halos; the areas are then
 * brought closer together, so a shop interior and the street beside it both hold.
 */
export class LocalExposure {
  private readonly moments: Computed;
  private readonly guide: Computed;

  /** `source` is a small copy of the frame. */
  constructor(source: Texture) {
    this.moments = new Computed('Local exposure moments', this.blur(texture(source), (c) => {
      const l: N = logLight(c.rgb).toVar();
      return vec4(l, l.mul(l), 0, 0);
    }));
    this.guide = new Computed('Local exposure', this.blur(texture(this.moments.texture), (m) => {
      const spread: N = m.y.sub(m.x.mul(m.x)).max(0).toVar();
      const a: N = spread.div(spread.add(DETAIL * DETAIL)).toVar();
      return vec4(a, m.x.mul(a.oneMinus()), m.x, 0);
    }));
  }

  get steps(): Computed[] {
    return [this.moments, this.guide];
  }

  resize(width: number, height: number): void {
    for (const s of this.steps) s.resize(Math.max(2, width >> 4), Math.max(2, height >> 4));
  }

  /** Multiplier for unexposed scene colour `c` at `at`. */
  factor(c: N, at: N, exposure: Exposure): N {
    const line: N = tap(texture(this.guide.texture), at).xyz.toVar();
    const own: N = logLight(c).toVar();
    const gain: N = log2(exposure.value.div(GREY)).toVar();
    const area: N = line.x.mul(own).add(line.y).add(gain).toVar();
    const lift: N = exposure.held.mul(smoothstep(...SHADE, area)).toVar();
    area.addAssign(lift);
    const soft = (x: N): N => x.add(sqrt(x.mul(x).add(0.6))).mul(0.5);
    const burn: N = soft(area.sub(CEILING)).mul(mix(mix(float(DAY_HIGHLIGHTS - 1), float(HIGHLIGHTS - 1), G.night), float(STREET_HIGHLIGHTS - 1), OVERHEAD)).mul(smoothstep(...SHINING, own.add(gain)).mul(smoothstep(...APART, own.sub(line.z))).mul(mix(float(SPARED[0]), float(SPARED[1]), OVERHEAD)).oneMinus());
    const dodge: N = soft(mix(mix(float(DAY_FLOOR[0]), float(DAY_FLOOR[1]), G.aloft), float(FLOOR), G.night).sub(area)).min(3).mul(mix(float(1 - SHADOWS), float(1 - NIGHT_SHADOWS), G.street.max(G.night)));
    return exp2(burn.add(dodge).add(lift));
  }

  /** Gaussian over 25 taps of `of(texel)`, two texels apart. */
  private blur(source: N, of: (c: N) => N): (here: N) => N {
    return (here) => {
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
    };
  }
}
