import { exp, float, Fn, mix, smoothstep, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22 } from '../sky/noise';

const F = Fn as N;

/**
 * Sun or moon glitter. The Cox-Munk slope distribution says how many facets send the light our way; near the eye they
 * separate into single flashes, which live in cells a few pixels wide so their size on screen holds at any distance.
 * `lamp`: towards the sun or moon. `slope`: resolved wave slope. `variance`: unresolved slope variance. `pixel`: metres per pixel. `light`: irradiance.
 */
export const glitter: N = F(([xz, view, lamp, slope, variance, pixel, light]: N[]) => {
  const half: N = view.add(lamp).normalize().toVar();
  // Slope a facet needs to throw the light at us, relative to the wave it sits on.
  const miss: N = half.xz.negate().div(half.y.max(0.05)).sub(slope).toVar();
  // The breeze always leaves capillary ripples, which carry the path out towards the horizon.
  const axis: N = variance.mul(0.5).add(0.003).toVar();
  const crowd = (s: N): N => exp(miss.dot(miss).div(s.mul(-2))).div(s.mul(Math.PI * 2));
  const fresnel: N = float(1).sub(view.dot(half).clamp(0, 1)).pow(5).mul(0.98).add(0.02);
  const mirror: N = fresnel.div(view.y.max(0.12).mul(4).mul(half.y.max(0.2).pow(4))).toVar();

  const grazing: N = view.y.max(0.06);
  const ahead: N = view.xz.div(view.xz.length().max(1e-4)).toVar();
  const flashes: N = float(0).toVar();
  const octave: N = pixel.mul(7).log2().toVar();
  for (const pick of [0, 1]) {
    const level: N = octave.floor().add(pick);
    const weight: N = pick ? octave.fract() : octave.fract().oneMinus();
    const cell: N = level.exp2().toVar();
    const p: N = xz.div(cell).toVar();
    const id: N = p.floor().toVar();
    const r: N = hash22(id.add(level.mul(37))).toVar();
    // A facet flashes for an instant and is gone; the next one stands elsewhere in the cell.
    const clock: N = G.time.mul(r.x.mul(2.2).add(1.4)).add(r.y.mul(40)).toVar();
    const s: N = hash22(id.add(level.mul(91)).add(clock.floor().mod(61).mul(7))).toVar();
    const off: N = p.fract().sub(s.mul(0.6).add(0.2)).mul(cell).toVar();
    // Undo the foreshortening so the flash is round on screen.
    const across: N = off.x.mul(ahead.y).sub(off.y.mul(ahead.x));
    const along: N = off.dot(ahead).mul(grazing);
    const size: N = s.x.mul(17).fract().pow(5).toVar();
    const dot: N = smoothstep(mix(float(0.8), float(1.7), size), 0.2, vec2(across, along).length().div(pixel));
    const beat: N = clock.fract().mul(Math.PI).sin().pow(5);
    flashes.addAssign(dot.mul(beat).mul(size.mul(5).add(0.25)).mul(s.y.lessThan(0.5).select(float(1), float(0))).mul(weight));
  }
  const wide: N = crowd(axis.add(0.0012)).mul(flashes).mul(5);
  return light.mul(mirror).mul(crowd(axis).mul(0.75).add(wide)).min(60);
});
