import { cos, dot, float, If, mix, positionWorld, smoothstep, step, vec2, vec3 } from 'three/tsl';
import type { SurfaceVars } from '../../materials/cityLighting';
import type { N } from '../../nodes';
import { climb, clouds, drops, luma, rand } from './noise';

/** What cloth can be instead of what was photographed: of the colour of its dye, with nothing but the folds of the photograph. A raincoat with one stays on when it is dry. */
export const Finish = { none: 0, patent: 1, waxed: 2, ripstop: 3, reflective: 4, quilted: 5, foil: 6, vinyl: 7 } as const;
/** Bits: implants in the skin, and a shell in its place. */
export const Mark = { templeL: 1, templeR: 2, jaw: 4, neck: 8, eye: 16, shell: 32 } as const;
/** Pieces that take the place of a limb, and those that are lit, by the bits of `Paint.worn`. */
export const LIMBS = ['armL', 'armR', 'legL', 'legR'] as const;
export const LIT = ['visor', 'monocle', 'respirator', 'headset', 'collar', 'band', 'wrist', 'beam', 'lightbar', 'news'] as const;

/** The surface being drawn, and what it is drawn with. */
export interface Skin {
  s: SurfaceVars;
  /** Its normal, albedo, roughness and light of its own, to be changed. */
  n: N;
  albedo: N;
  rough: N;
  glow: N;
  /** Towards the camera. */
  view: N;
  /** Where it is on the body at rest. */
  at: N;
  /** Its chart in metres, and the directions along which that grows. */
  flat: N;
  across: N;
  down: N;
  seed: N;
  /** Pictures everybody shares, by name. */
  shared: (name: 'cloth' | 'folds' | 'pores', q: N) => N;
  /** Colour and power of whatever is lit. */
  accent: N;
}

const flag = (b: N): N => b.select(float(1), float(0));
/** Edges of a strip `half` as wide around 0, as soft as a pixel. */
const strip = (off: N, half: number | N, pixel: N): N => {
  const soft: N = pixel.mul(0.7).add(0.0004);
  const wide: N = float(half);
  return smoothstep(wide.add(soft), wide.sub(soft).max(0), off.abs());
};

/** Cloth of a `Finish`; `wet`: how much rain lies on it. */
export function finished(kind: N, base: N, wet: N, { s, n, albedo, rough, glow, view, at, flat, across, down, seed, shared }: Skin): void {
  const by = (...v: number[]): N => v.slice(0, -1).reduceRight((rest: N, x, i) => kind.equal(i + 1).select(float(x), rest), float(v.at(-1)!));
  const smooth: N = n.toVar();
  const side: N = at.x.abs().toVar();
  const fall: N = float(1.43).sub(at.y).toVar();
  const sleeve: N = side.sub(0.17).greaterThan(fall.mul(0.45)).toVar();
  /** Metres down the sleeve; elsewhere the height. */
  const run: N = sleeve.select(side.sub(0.2).add(fall).mul(0.68).add(at.z.mul(0.2)), at.y).toVar();
  const pixel: N = (flat.dFdx() as N).abs().add((flat.dFdy() as N).abs()).length().toVar();
  const near: N = smoothstep(0.005, 0.0016, pixel).toVar();
  const large: N = shared('cloth', flat.mul(1.7).add(seed.mul(3))).toVar();
  const small: N = shared('cloth', flat.mul(6.1).add(seed.mul(7))).toVar();
  const slope: N = large.xy.mul(2).sub(1).mul(by(0.5, 0.3, 0.3, 0.25, 0.22, 0.7, 0.5)).add(small.xy.mul(2).sub(1).mul(by(0.1, 0.3, 0.12, 0.12, 0.25, 0.8, 0.14))).toVar();

  albedo.assign(base.mul(large.z.mul(0.35).add(0.82)));
  rough.assign(by(0.17, 0.52, 0.5, 0.55, 0.4, 0.24, 0.13));
  s.f0.assign(vec3(by(0.055, 0.035, 0.03, 0.03, 0.035, 0.4, 0.05)));
  s.soft.assign(by(0.05, 0.1, 0.15, 0.2, 0.3, 0, 0.5));

  // Fingers, rain and dust leave it dull in patches.
  If(kind.equal(Finish.patent).or(kind.equal(Finish.vinyl)), () => {
    rough.addAssign(small.z.smoothstep(0.45, 0.9).mul(0.12).add(clouds(flat.mul(23)).mul(0.05)));
  });
  If(kind.equal(Finish.waxed), () => {
    // Wax cracks along creases and is rubbed off where they stand out.
    const crack: N = small.z.smoothstep(0.55, 0.8).mul(large.z.smoothstep(0.35, 0.7));
    albedo.assign(mix(albedo, albedo.mul(1.5).add(0.012), crack.mul(0.75)));
    rough.assign(mix(rough, float(0.68), crack).sub(clouds(flat.mul(9)).mul(0.14)));
  });
  If(kind.equal(Finish.ripstop), () => {
    const grid: N = flat.mul(1 / 0.0055).toVar();
    const line = (q: N): N => smoothstep(0.32, 0.5, q.fract().sub(0.5).abs());
    const lines: N = line(grid.x).max(line(grid.y)).mul(near).toVar();
    albedo.mulAssign(lines.mul(0.35).add(0.92));
    // Seams are sealed with tape.
    const tape: N = sleeve.select(strip(run, 0.012, pixel).max(strip(run.sub(0.27), 0.01, pixel)), strip(side.sub(0.115), 0.011, pixel).max(strip(at.y.sub(1.31), 0.011, pixel)).max(strip(at.y.sub(0.55), 0.009, pixel))).toVar();
    albedo.assign(mix(albedo, albedo.mul(0.45).add(0.01), tape));
    rough.assign(mix(rough.sub(lines.mul(0.06)), float(0.27), tape));
    slope.mulAssign(tape.mul(-0.5).add(1));
  });
  If(kind.equal(Finish.quilted), () => {
    const row: N = run.div(sleeve.select(float(0.058), float(0.068))).toVar();
    const f: N = row.fract().sub(0.5).toVar();
    const seam: N = smoothstep(0.36, 0.5, f.abs()).toVar();
    // Down lies unevenly, and the stitches gather the cloth.
    const swell: N = f.mul(f.abs().mul(2).pow2().mul(1.1).add(0.55)).mul(clouds(vec2(flat.x.mul(14).add(row.floor().mul(7)), 0.5)).mul(0.5).add(0.75));
    n.assign(n.add(climb(run).mul(swell.mul(1.7))).normalize());
    slope.mulAssign(seam.mul(1.8).add(0.7));
    albedo.mulAssign(seam.mul(-0.5).add(1));
    s.ao.mulAssign(seam.mul(-0.45).add(1));
  });
  If(kind.equal(Finish.foil), () => {
    const t: N = n.dot(view).abs().mul(1.1).add(large.z.mul(0.9)).add(small.z.mul(0.25)).add(seed);
    const film: N = cos(vec3(t, t.add(0.33), t.add(0.67)).mul(2 * Math.PI)).mul(0.5).add(0.5);
    s.metal.assign(0.85);
    s.f0.assign(mix(vec3(0.42), film, 0.4).mul(base.mul(1.4).add(0.35)).min(0.85));
    albedo.assign(base.mul(0.25).add(0.02));
  });
  If(kind.equal(Finish.vinyl), () => {
    const graze: N = n.dot(view).abs().clamp().oneMinus().toVar();
    albedo.assign(base.mul(0.3).add(mix(base, vec3(luma(base).max(0.25)), 0.5).mul(graze.pow(2)).mul(0.7)));
  });
  If(kind.equal(Finish.reflective), () => {
    const rows: N = sleeve.select(strip(run.sub(0.4), 0.025, pixel), strip(at.y.sub(1.17), 0.025, pixel).max(strip(at.y.sub(0.62), 0.025, pixel)).max(strip(at.y.sub(0.34), 0.025, pixel)).max(strip(side.sub(0.105), 0.022, pixel).mul(step(1.17, at.y)))).toVar();
    // Prisms in cells send light back to where it came from; grey, with a shimmer.
    const cell: N = flat.mul(1 / 0.004).toVar();
    const prism: N = rand(cell.floor()).mul(0.4).add(0.8).mul(smoothstep(0.5, 0.4, cell.fract().sub(0.5).abs().x.max(cell.fract().sub(0.5).abs().y)).mul(0.3).add(0.7));
    albedo.assign(mix(albedo, vec3(0.5, 0.52, 0.53).mul(mix(float(0.9), prism, near)), rows));
    rough.assign(mix(rough, float(0.36), rows));
    s.f0.assign(mix(s.f0, vec3(0.2), rows));
    slope.mulAssign(rows.mul(-0.6).add(1));
    glow.addAssign(vec3(0.95, 1, 1.05).mul(rows.mul(0.0035)));
  });

  // Rain pearls off all of it.
  const beads: N = drops(flat.mul(95), wet.mul(0.6)).add(drops(flat.mul(260).add(7.7), wet.mul(0.5)).mul(0.6)).toVar();
  n.assign(n.add(across.mul(slope.x.add(beads.x.mul(0.6)))).sub(down.mul(slope.y.sub(beads.y.mul(0.6)))).normalize());
  // Never so crumpled that it faces away.
  n.assign(n.add(smooth.mul(smoothstep(0.15, -0.2, n.dot(smooth)))).normalize());
  rough.assign(mix(rough, rough.min(0.3), wet.mul(0.8)).sub(beads.z.mul(0.1)).max(0.09));
  albedo.mulAssign(mix(float(1), by(1, 0.75, 0.75, 0.75, 0.85, 1, 1), wet));
}

/** Parts of machines: painted `shell`, bare `alloy`, `rubber` and `lens`. `paint`: colour of shells, and how worn they are. */
export function machined({ shell, alloy, rubber, lens }: { shell: N; alloy: N; rubber: N; lens: N }, paint: N, wet: N, { s, n, albedo, rough, view, flat, across, down, seed, shared }: Skin): void {
  const pixel: N = (flat.dFdx() as N).abs().add((flat.dFdy() as N).abs()).length().toVar();
  const near: N = smoothstep(0.004, 0.001, pixel).toVar();
  const large: N = shared('cloth', flat.mul(3.1).add(seed)).toVar();
  const small: N = shared('pores', flat.mul(14).add(seed)).toVar();
  const open: N = s.ao;
  // Paint goes where hands and corners rub, and in long scratches.
  const scratch: N = smoothstep(0.93, 0.99, clouds(vec2(flat.x.mul(900), flat.y.mul(38)).add(large.x.mul(3)))).mul(near);
  const chips: N = smoothstep(0.62, 0.7, clouds(flat.mul(160)).mul(0.35).add(clouds(flat.mul(41)).mul(0.65)).mul(open.mul(0.5).add(0.6)).add(paint.w.mul(0.22).sub(0.06))).max(scratch.mul(0.7)).mul(paint.w.mul(1.5).min(1)).toVar();
  const metal: N = alloy.max(shell.mul(chips)).toVar();
  const grime: N = open.oneMinus().mul(1.1).add(large.z.sub(0.5).mul(0.6)).clamp().mul(paint.w.mul(0.6).add(0.4)).toVar();
  const own: N = luma(paint.rgb).lessThan(1e-4).select(vec3(0.035, 0.037, 0.04), paint.rgb);
  albedo.assign(own.mul(shell).add(vec3(0.02).mul(rubber)).add(vec3(0.006).mul(lens)));
  albedo.assign(mix(albedo, vec3(0.03, 0.026, 0.022), grime.mul(0.7).mul(lens.oneMinus())));
  albedo.assign(mix(albedo, vec3(0.05), metal));
  s.metal.assign(metal.mul(0.9));
  s.f0.assign(mix(vec3(0.045).mul(shell).add(vec3(0.025).mul(rubber)), vec3(0.5, 0.5, 0.51).mul(grime.mul(-0.6).add(1)), metal));
  // Coated against glare: it mirrors in violet and green.
  const film: N = cos(vec3(0, 0.33, 0.67).add(n.dot(view).abs().mul(0.9)).mul(2 * Math.PI)).mul(0.5).add(0.5);
  s.f0.assign(mix(s.f0, film.mul(0.07).add(0.045), lens));
  rough.assign(shell.mul(0.34).add(alloy.mul(0.33)).add(rubber.mul(0.72)).add(lens.mul(0.07)).add(small.z.sub(0.5).mul(0.12).add(grime.mul(0.25)).mul(lens.oneMinus())).add(chips.mul(shell).mul(0.06)));
  s.soft.assign(0);
  const beads: N = drops(flat.mul(130), wet.mul(0.45)).toVar();
  n.assign(n.add(across.mul(small.x.sub(0.5).mul(0.14).add(beads.x.mul(0.5)))).add(down.mul(small.y.sub(0.5).mul(0.14).add(beads.y.mul(0.5)))).normalize());
  rough.assign(mix(rough, rough.min(0.3), wet.mul(0.5)));
}

/** What lit things a person wears throw on them. `bits`: `LIT`; `face`: where this is from between the eyes at rest; `turned`: brings a direction into that frame; `shaft`: from here to the nearest point of a lit umbrella pole. */
export function litBy(bits: N, face: N, turned: (v: N) => N, shaft: () => N, { n, albedo, glow, accent }: Skin): void {
  const has = (name: (typeof LIT)[number]): N => flag(bits.bitAnd(1 << LIT.indexOf(name)).notEqual(0));
  If(bits.notEqual(0), () => {
    const way: N = turned(n).toVar();
    const sum: N = float(0).toVar();
    const from = (to: N, facing: N, wrap: number, least: number): N => {
      const d2: N = dot(to, to).toVar();
      return facing.dot(to.div(d2.sqrt().max(1e-3))).add(wrap).div(1 + wrap).clamp().div(d2.add(least));
    };
    const local = (to: N): N => from(to, way, 0.35, 0.0008);
    sum.addAssign(has('visor').mul(local(vec3(face.x.clamp(-0.055, 0.055), 0.006, 0.034).sub(face))).mul(0.00016));
    sum.addAssign(has('monocle').mul(local(vec3(-0.032, 0, 0.034).sub(face))).mul(0.0001));
    sum.addAssign(has('respirator').mul(local(vec3(0, -0.075, 0.075).sub(face))).mul(0.00012));
    const round: N = face.xz.sub(vec2(0, -0.09)).toVar();
    const ring: N = round.div(round.length().max(0.01)).mul(0.078).add(vec2(0, -0.09)).toVar();
    sum.addAssign(has('collar').mul(from(vec3(ring.x, -0.165, ring.y).sub(face), way, 0.35, 0.0012)).mul(0.0005));
    If(has('beam').greaterThan(0), () => {
      sum.addAssign(from(shaft(), n, 0.3, 0.012).mul(0.012));
    });
    glow.addAssign(albedo.mul(accent.rgb).mul(accent.w).mul(sum).mul(smoothstep(0.9, 0.5, (positionWorld as N).sub(positionWorld).length().add(face.length().mul(0.5)))));
  });
}
