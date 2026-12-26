import { cos, dot, float, If, mix, smoothstep, step, uint, vec2, vec3 } from 'three/tsl';
import type { SurfaceVars } from '../../materials/cityLighting';
import type { N } from '../../nodes';
import { climb, clouds, drops, luma, rand } from './noise';

/** What cloth can be instead of what was photographed: of the colour of its dye, with nothing but the folds of the photograph. A raincoat with one stays on when it is dry. */
export const Finish = { none: 0, patent: 1, waxed: 2, ripstop: 3, reflective: 4, quilted: 5, foil: 6, vinyl: 7 } as const;
/** Bits: implants in the skin, a shell in its place, and seams of cloth that are lit. */
export const Mark = { templeL: 1, templeR: 2, jaw: 4, neck: 8, eye: 16, shell: 32, piping: 64 } as const;
/** How many prints there are for backs, in planes of two by two; tools/assets/people/prints.mjs draws them. */
export const PRINTS = 12;
/** Pieces that take the place of a limb, and those that are lit, by the bits of `Paint.worn`. */
export const LIMBS = ['armL', 'armR', 'legL', 'legR'] as const;
/** Forearms and calves in the order of `LIMBS`: what is left of a limb hangs from these. */
export const LIMB_BONES = [8, 12, 15, 19] as const;
/** How far below elbow and knee it ends, and how thick it is there; tools/assets/people/chrome.mjs builds on it. */
export const STUMP = { arm: [0.062, 0.043], leg: [0.1, 0.057] } as const;
export const LIT = ['visor', 'monocle', 'nightvision', 'respirator', 'headset', 'collar', 'band', 'wrist', 'beam', 'lightbar', 'news', 'slits'] as const;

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
  shared: (name: 'cloth' | 'folds' | 'pores' | 'prints', q: N) => N;
}

/** What lit things give off, by the accent of who wears them. */
export const shine = (accent: N): N => accent.rgb.mul(accent.w.max(0.25).mul(0.5));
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
  const slope: N = large.xy.mul(2).sub(1).mul(by(0.2, 0.3, 0.3, 0.25, 0.22, 0.2, 0.3)).add(small.xy.mul(2).sub(1).mul(by(0.05, 0.3, 0.12, 0.12, 0.25, 0.15, 0.08))).toVar();

  albedo.assign(base.mul(large.z.mul(0.35).add(0.82)));
  rough.assign(by(0.14, 0.52, 0.5, 0.55, 0.4, 0.24, 0.13));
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
    // Crumpled into flat bits.
    const p: N = flat.mul(38).add(large.xy.mul(2)).toVar();
    const bit: N = p.floor().add(p.fract().x.greaterThan(p.fract().y).select(float(0.37), float(0))).toVar();
    slope.addAssign(vec2(rand(bit), rand(bit.add(5.3))).sub(0.5).mul(near.mul(0.3).add(0.15)));
    const t: N = n.dot(view).abs().mul(1.1).add(large.z.mul(0.9)).add(small.z.mul(0.25)).add(seed);
    const film: N = cos(vec3(t, t.add(0.33), t.add(0.67)).mul(2 * Math.PI)).mul(0.5).add(0.5);
    s.metal.assign(0.7);
    s.f0.assign(mix(vec3(0.5), film, 0.35).mul(base.mul(1.4).add(0.35)).min(0.85));
    albedo.assign(base.mul(0.5).add(0.03));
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

/** Shoulder, elbow and wrist, then armpit, hip, knee and ankle: seams follow them. Of men and of women. */
const SEAMS = [
  [[0.21, 1.428, -0.025], [0.416, 1.23, -0.019], [0.588, 1.046, 0.081], [1.36, -0.03], [0.93, -0.004], [0.497, 0.012], [0.1, -0.015]],
  [[0.172, 1.38, -0.061], [0.359, 1.21, -0.063], [0.524, 1.063, 0.031], [1.31, -0.065], [0.95, -0.02], [0.499, -0.034], [0.1, -0.063]],
] as const;
/** A print across the back, `which` from 1 to `PRINTS`, lit if half more; and light along the seams of sleeves and legs. */
export function trimmed(which: N, piped: N, female: N, accent: N, { albedo, rough, glow, at, flat, seed, shared }: Skin): void {
  const by = (pick: (m: (typeof SEAMS)[number]) => number): N => female.select(float(pick(SEAMS[1])), float(pick(SEAMS[0])));
  const lit: N = shine(accent).toVar();
  const spot: N = vec2(float(0.5).sub(at.x.div(0.35)), by((m) => m[3][0]).add(0.07).sub(at.y).div(0.35)).toVar();
  If(which.greaterThan(0.5).and(at.z.lessThan(by((m) => m[3][1]).sub(0.03))).and(spot.sub(0.5).abs().x.max(spot.sub(0.5).abs().y).lessThan(0.49)), () => {
    const nth: N = uint(which).sub(1).toVar();
    const plate: N = shared('prints', spot.add(vec2(nth.bitAnd(1), nth.shiftRight(1).bitAnd(1))).mul(0.5)).toVar();
    const plane: N = nth.shiftRight(2);
    const ink: N = plane.equal(0).select(plate.x, plane.equal(1).select(plate.y, plate.z)).toVar();
    const tint: N = seed.fract().greaterThan(0.5).select(vec3(0.6, 0.59, 0.56), accent.rgb.mul(0.55).add(0.04));
    // It has cracked where the cloth folds.
    const wear: N = clouds(flat.mul(210)).mul(0.5).add(clouds(flat.mul(31)).mul(0.5)).smoothstep(0.25, 0.42);
    const on: N = ink.smoothstep(0.3, 0.6).mul(wear.mul(0.85).add(0.15)).toVar();
    const powered: N = which.fract().greaterThan(0.25);
    albedo.assign(mix(albedo, powered.select(accent.rgb.mul(0.3).add(0.05), tint), on));
    rough.assign(mix(rough, float(0.45), on));
    glow.addAssign(lit.mul(on.mul(powered.select(float(0.3), float(0)))));
  });
  If(piped, () => {
    const point: N = vec3(at.x.abs(), at.yz).toVar();
    const joint = (k: 0 | 1 | 2): N => vec3(...([0, 1, 2].map((a) => by((m) => m[k][a]!)) as [N, N, N]));
    const [shoulder, elbow, wrist] = [joint(0).toVar(), joint(1).toVar(), joint(2).toVar()];
    const lower: N = point.sub(elbow).dot(wrist.sub(shoulder)).greaterThan(0).toVar();
    const way: N = lower.select(wrist.sub(elbow), elbow.sub(shoulder)).normalize().toVar();
    const from: N = point.sub(elbow).toVar();
    const top: N = vec3(way.y.negate(), way.x, 0).normalize().toVar();
    const arm: N = point.x.sub(0.17).greaterThan(float(1.43).sub(point.y).mul(0.45)).toVar();
    const seam = ([y0, z0]: N[], [y1, z1]: N[]): N => mix(z1!, z0!, point.y.sub(y1!).div(y0!.sub(y1!)).clamp());
    const [pit, hip, knee, ankle] = ([3, 4, 5, 6] as const).map((k) => [by((m) => m[k][0]), by((m) => m[k][1])]) as [N[], N[], N[], N[]];
    const back: N = point.y.greaterThan(hip[0]!).select(seam(pit, hip), point.y.greaterThan(knee[0]!).select(seam(hip, knee), seam(knee, ankle)));
    const off: N = arm.select(from.dot(top.cross(way)), point.z.sub(back)).toVar();
    const outer: N = arm.select(from.dot(top).greaterThan(0), point.x.greaterThan(0.09).and(point.y.lessThan(pit[0]!)));
    const pixel: N = off.fwidth().toVar();
    // As wide as a pixel at least, and as much weaker for it.
    const line: N = strip(off, 0.0022, pixel).mul(float(0.0022).div(pixel.mul(0.7).add(0.0022))).mul(flag(outer)).toVar();
    albedo.assign(mix(albedo, accent.rgb.mul(0.4).add(0.04), line));
    rough.assign(mix(rough, float(0.3), line));
    // It lights the cloth beside it.
    glow.addAssign(lit.mul(line.mul(1.3)).add(lit.mul(albedo).mul(smoothstep(0.03, 0, off.abs()).pow(2).mul(flag(outer)).mul(0.35))));
  });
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
  const chips: N = smoothstep(0.7, 0.75, clouds(flat.mul(310)).mul(0.35).add(clouds(flat.mul(73)).mul(0.65)).mul(open.mul(0.5).add(0.6)).add(paint.w.mul(0.1).sub(0.06))).max(scratch.mul(0.7)).mul(paint.w.mul(1.5).min(1)).toVar();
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

/** How far it is to the edge of a box with round corners, below 0 inside. */
const box = (off: N, half: N, corner: number): N => {
  const past: N = off.abs().sub(half).add(corner);
  return past.max(0).length().add(past.x.max(past.y).min(0)).sub(corner);
};
/**
 * What is set into the skin, painted on it, or there instead of it: `bits` of `Mark`; `paint`: 1 a line of light under the eyes, 2 a band across nose and cheeks, 3 lips and lids.
 * `face`: where this is from between the eyes at rest. `accent`: colour and power of what is lit. `bare`: where no hair grows.
 */
export function implanted(bits: N, paint: N, face: N, bare: N, accent: N, chrome: N, { s, n, albedo, rough, glow }: Skin): void {
  const has = (mark: number): N => flag(bits.bitAnd(mark).notEqual(0));
  const pixel: N = face.fwidth().length().max(1e-5).toVar();
  const within = (d: N): N => smoothstep(pixel.mul(0.6), pixel.mul(-0.6), d);
  const side: N = face.zy.toVar();
  const lit: N = shine(accent).toVar();
  If(bits.bitAnd(~Mark.eye & 63).notEqual(0), () => {
    const skull: N = smoothstep(0.05, 0.056, face.x.abs());
    const temple: N = skull.mul(face.x.greaterThan(0).select(has(Mark.templeL), has(Mark.templeR)));
    // Slants from the brow down to the ear.
    const at: N = side.sub(vec2(-0.044, 0.006)).toVar();
    const plate: N = box(vec2(at.x.add(at.y.mul(0.35)), at.y.sub(at.x.mul(0.35))), vec2(0.0165, 0.0085), 0.004).toVar();
    // Along the lower jaw, in links.
    const way: N = vec2(-0.075, 0.052).normalize();
    const chin: N = side.sub(vec2(-0.004, -0.108)).toVar();
    const along: N = chin.dot(way).toVar();
    const link: N = along.div(0.0155).fract().sub(0.5).mul(0.0155);
    const jaw: N = box(vec2(link, chin.dot(vec2(way.y.negate(), way.x))), vec2(0.0069, 0.0062), 0.0022).max(along.sub(0.0775)).max(along.negate()).toVar();
    // Sockets up the nape.
    const port: N = side.sub(vec2(-0.105, -0.128)).toVar();
    const nth: N = port.y.div(0.019).floor().clamp(-1, 1).add(0.5).mul(0.019);
    const socket: N = vec2(port.x, port.y.sub(nth)).length().toVar();
    const lateral: N = smoothstep(0.02, 0.024, face.x.abs());
    const d: N = plate.add(temple.oneMinus()).min(jaw.add(lateral.mul(has(Mark.jaw)).oneMinus())).min(socket.sub(0.0062).add(lateral.mul(has(Mark.neck)).oneMinus())).toVar();
    const metal: N = within(d).mul(bare).toVar();
    const dark: N = within(d.abs().sub(0.00055)).max(within(socket.sub(0.0034)).mul(lateral).mul(has(Mark.neck))).toVar();
    // Skin has grown up to the edge, a little sore.
    const sore: N = smoothstep(0.005, 0, d).mul(metal.oneMinus()).mul(bare);
    albedo.mulAssign(mix(vec3(1), vec3(0.86, 0.6, 0.56), sore.mul(0.8)));
    const shade: N = clouds(side.mul(900)).mul(0.25).add(clouds(side.mul(vec2(160, 2400))).mul(0.3)).toVar();
    const coat: N = luma(chrome.rgb).lessThan(1e-4).select(vec3(0.5, 0.5, 0.52), chrome.rgb.mul(0.8).add(0.12));
    albedo.assign(mix(albedo, vec3(0.03), metal));
    s.metal.assign(mix(s.metal, float(0.9), metal));
    s.f0.assign(mix(s.f0, coat.mul(dark.mul(-0.92).add(1)), metal));
    rough.assign(mix(rough, shade.mul(0.3).add(0.24), metal));
    n.assign(n.sub(climb(d).mul(smoothstep(-0.0016, 0, d).mul(metal).mul(0.7))).normalize());
    // A light on the temple, and one in each socket.
    const lamp: N = within(vec2(at.x.sub(0.009), at.y.add(0.003)).length().sub(0.0013)).mul(temple).max(within(socket.sub(0.0021)).mul(lateral).mul(has(Mark.neck)).mul(0.35)).mul(bare);
    glow.addAssign(lit.mul(lamp).mul(1.6));
  });
  If(paint.greaterThan(0).and(face.z.greaterThan(-0.06)), () => {
    const cheek: N = vec2(face.x.abs().sub(0.036), face.y.add(0.0265).sub(face.x.abs().sub(0.036).abs().pow(1.5).mul(1.4))).toVar();
    const line: N = within(box(cheek, vec2(0.0215, 0.0011), 0.001)).mul(flag(paint.equal(1)));
    const band: N = within(box(vec2(face.x, face.y.add(0.024)), vec2(0.09, 0.0085), 0.001).add(clouds(vec2(face.x.mul(700), face.y.mul(90))).sub(0.5).mul(0.0032))).mul(flag(paint.equal(2)));
    const lids: N = smoothstep(0.0105, 0.006, vec2(face.x.abs().sub(0.032).mul(0.55), face.y.sub(0.0065)).length()).max(within(box(vec2(face.x, face.y.add(0.0675)), vec2(0.021, 0.0082), 0.008))).mul(flag(paint.equal(3)));
    const some: N = line.max(band.mul(0.85)).max(lids.mul(0.75)).mul(bare).toVar();
    albedo.assign(mix(albedo, accent.rgb.mul(0.42).add(0.015), some));
    rough.assign(mix(rough, float(0.38), some.mul(0.8)));
    glow.addAssign(lit.mul(line.mul(0.9).add(band.mul(0.045))).mul(bare));
  });
}

/**
 * What lit things a person wears throw on them. `bits`: `LIT`; `face`: where this is from between the eyes at rest; `turned`: brings a direction into that frame;
 * `shaft`: from here to the nearest point of a lit umbrella pole.
 */
export function litBy(bits: N, face: N, turned: (v: N) => N, shaft: () => N, n: N, albedo: N, glow: N, accent: N): void {
  const has = (name: (typeof LIT)[number]): N => flag(bits.bitAnd(1 << LIT.indexOf(name)).notEqual(0));
  If(bits.notEqual(0), () => {
    const way: N = turned(n).toVar();
    const from = (to: N, facing: N, least: number): N => {
      const d2: N = dot(to, to).toVar();
      return facing.dot(to.div(d2.sqrt().max(1e-3))).add(0.35).div(1.35).clamp().div(d2.add(least));
    };
    const sum: N = has('visor').max(has('slits')).mul(from(vec3(face.x.clamp(-0.055, 0.055), 0.006, 0.034).sub(face), way, 0.0008)).mul(0.0004).toVar();
    sum.addAssign(has('monocle').mul(from(vec3(-0.032, 0, 0.034).sub(face), way, 0.0008)).mul(0.00025));
    sum.addAssign(has('nightvision').mul(from(vec3(face.x.clamp(-0.03, 0.03), 0.002, 0.034).sub(face), way, 0.0008)).mul(0.0007));
    sum.addAssign(has('respirator').mul(from(vec3(0, -0.075, 0.075).sub(face), way, 0.0008)).mul(0.0003));
    const round: N = face.xz.sub(vec2(0, -0.09)).toVar();
    const ring: N = round.div(round.length().max(0.01)).mul(0.078).add(vec2(0, -0.09)).toVar();
    sum.addAssign(has('collar').mul(from(vec3(ring.x, -0.165, ring.y).sub(face), way, 0.0012)).mul(0.0015));
    // Not on what is far from the head.
    sum.mulAssign(smoothstep(0.6, 0.3, face.length()));
    If(has('beam').greaterThan(0), () => {
      sum.addAssign(from(shaft(), n, 0.012).mul(0.05));
    });
    glow.addAssign(albedo.mul(shine(accent)).mul(sum));
    glow.addAssign(albedo.mul(vec3(0.62, 0.85, 1)).mul(has('news').mul(from(vec3(face.x.clamp(-0.12, 0.12), -0.3, 0.32).sub(face), way, 0.03)).mul(0.005)));
  });
}
