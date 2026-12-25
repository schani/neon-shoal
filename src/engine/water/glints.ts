import { exp, float, Fn, If, mix, smoothstep, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22 } from '../sky/noise';

const F = Fn as N;
/** Radiance of a flash, as a multiple of the light's irradiance: the sun's is far beyond what film holds, the moon's a glimmer. */
const SUN_FLASH = 16;
const MOON_FLASH = 3;
/** The hash comes in steps this wide; its zeros must not flash where no facet would. */
const STEP = 5e-4;
/** The most that `chance` can be for a `mean` and a flash of 1. */
const LIKELY = 22;
/** Light too faint for its flashes to show. */
const DARK = 1e-5;
/** Metres: size of a facet that mirrors the sun. Far away a flash is as wide as a pixel. */
const FACET = 0.03;

/**
 * Sun or moon glitter. The Cox-Munk slope distribution says how many facets send the light our way, and that many flash,
 * each at full strength: a crowd below the sun, a few strays far from it, dark water in between.
 * `lamp`: towards the sun or moon. `moonlit`: 1 for the moon. `slope`: resolved wave slope. `variance`: unresolved slope variance. `pixel`: metres per pixel. `light`: irradiance.
 */
export const glitter: N = F(([xz, view, lamp, moonlit, slope, variance, pixel, light]: N[]) => {
  const half: N = view.add(lamp).normalize().toVar();
  // Slope a facet needs to throw the light at us, relative to the wave it sits on.
  const miss: N = half.xz.negate().div(half.y.max(0.05)).sub(slope).toVar();
  // The breeze always leaves capillary ripples, which carry the path out towards the horizon.
  // Of the moon's path only the core is bright enough to see.
  const spread: N = variance.mul(0.8).add(0.004).mul(moonlit.mul(-0.6).add(1)).toVar();
  const flash: N = mix(float(SUN_FLASH), float(MOON_FLASH), moonlit).toVar();
  const crowd: N = exp(miss.dot(miss).div(spread.mul(-2))).div(spread.mul(Math.PI * 2));
  const fresnel: N = float(1).sub(view.dot(half).clamp(0, 1)).pow(5).mul(0.98).add(0.02);
  const mean: N = crowd.mul(fresnel).div(view.y.max(0.12).mul(4).mul(half.y.max(0.2).pow(4))).toVar();

  const flashes: N = float(0).toVar();
  // Where no cell would flash, and where nobody would see it, there is nothing to look for.
  If(mean.mul(LIKELY).div(flash).greaterThan(STEP).and(light.x.max(light.y).max(light.z).greaterThan(DARK)), () => {
    const grazing: N = view.y.max(0.06).toVar();
    const ahead: N = view.xz.div(view.xz.length().max(1e-4)).toVar();
    const unit: N = pixel.max(FACET).toVar();
    const octave: N = unit.mul(3.2).div(grazing.sqrt()).log2().toVar();
    for (const pick of [0, 1]) {
      const level: N = octave.floor().add(pick);
      const weight: N = pick ? octave.fract() : octave.fract().oneMinus();
      const cell: N = level.exp2().toVar();
      const p: N = xz.div(cell).toVar();
      const id: N = p.floor().toVar();
      const r: N = hash22(id.add(level.mul(37))).toVar();
      // A facet flashes for an instant and is gone; the next one stands elsewhere in the cell.
      const clock: N = G.time.mul(r.x.mul(1.1).add(0.8)).add(r.y.mul(40)).toVar();
      const s: N = hash22(id.add(level.mul(91)).add(clock.floor().mod(61).mul(7))).toVar();
      const off: N = p.fract().sub(s.mul(0.6).add(0.2)).mul(cell).toVar();
      // Undo the foreshortening so the flash is round on screen.
      const across: N = off.x.mul(ahead.y).sub(off.y.mul(ahead.x));
      const along: N = off.dot(ahead).mul(grazing);
      const size: N = s.x.mul(17).fract().pow(3).mul(0.75).add(0.5).mul(unit);
      const disc: N = smoothstep(size.add(pixel.mul(0.4)), size.sub(pixel.mul(0.4)), vec2(across, along).length());
      const beat: N = clock.fract().mul(Math.PI).sin().pow(2);
      // Together the flashes of a cell send as much light as its facets would.
      const chance: N = mean.mul(weight).mul(cell.div(unit).pow(2)).mul(grazing).div(flash.mul(0.5)).min(0.6);
      flashes.addAssign(disc.mul(beat).mul(s.y.add(STEP).lessThan(chance).select(float(1), float(0))));
    }
  });
  return light.mul(flashes.min(1).mul(flash).add(mean.mul(0.05).min(0.05))).min(200);
});
