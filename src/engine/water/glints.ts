import { exp, float, Fn, mix, smoothstep, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22 } from '../sky/noise';

const F = Fn as N;

/**
 * Sun or moon on moving water. A soft lobe from waves too small to see, plus single bright sparks:
 * each spark lives in a cell a few pixels wide, so its size on screen stays put at any distance and it blooms into bokeh.
 * `slope`: resolved wave slope. `variance`: unresolved slope variance. `pixel`: metres per pixel across the view.
 */
export const glints: N = F(([xz, view, slope, variance, pixel, light]: N[]) => {
  const l: N = G.sunDir;
  const half: N = view.add(l).normalize().toVar();
  // Slope a facet needs to throw the light at us, relative to the wave it sits on.
  const need: N = half.xz.negate().div(half.y.max(0.05)).toVar();
  const miss: N = need.sub(slope).toVar();
  const v2: N = variance.mul(0.7).add(0.00022).toVar();
  const lobe: N = exp(miss.dot(miss).div(v2.mul(-2))).div(v2.mul(130)).min(18);
  const fresnel: N = float(1).sub(view.dot(half).clamp(0, 1)).pow(5).mul(0.98).add(0.02);

  const grazing: N = view.y.max(0.06);
  const ahead: N = view.xz.div(view.xz.length().max(1e-4)).toVar();
  const sparks: N = float(0).toVar();
  const octave: N = pixel.mul(9).log2().toVar();
  for (const pick of [0, 1]) {
    const level: N = octave.floor().add(pick);
    const weight: N = pick ? octave.fract() : octave.fract().oneMinus();
    const cell: N = level.exp2().toVar();
    const p: N = xz.div(cell).toVar();
    const id: N = p.floor().toVar();
    const r: N = hash22(id.add(level.mul(37))).toVar();
    const s: N = hash22(id.add(level.mul(91)).add(500)).toVar();
    const off: N = p.fract().sub(r.mul(0.5).add(0.25)).mul(cell).toVar();
    // Undo the foreshortening so the spark is round on screen.
    const across: N = off.x.mul(ahead.y).sub(off.y.mul(ahead.x));
    const along: N = off.dot(ahead).mul(grazing);
    const dist: N = vec2(across, along).length().div(pixel);
    const dot: N = smoothstep(mix(float(1), float(1.9), s.x), 0.35, dist);
    const wide: N = variance.add(0.0075).toVar();
    const chance: N = exp(miss.dot(miss).div(wide.mul(-2)));
    const beat: N = G.time.mul(s.y.mul(2.4).add(0.9)).add(s.x.mul(40)).sin().mul(0.5).add(0.5);
    sparks.addAssign(dot.mul(smoothstep(0, 0.12, chance.mul(1.05).sub(s.x.mul(1.03).add(0.02)))).mul(beat.pow(6)).mul(weight));
  }
  return light.mul(lobe.mul(fresnel).mul(G.night.mul(-2.5).add(6)).add(sparks.mul(26)));
});
