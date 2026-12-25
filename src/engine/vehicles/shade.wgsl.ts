import { wgsl, wgslFn } from 'three/tsl';
import { layerOf } from '../materials/library';
import { SURFACE_SETS, type SurfaceSetName } from '../materials/surfaceSets';
import { SCAN_ARGS, SCANS, texturedWgsl } from '../materials/wgsl/textured';
import { Coat, type CoatName } from './coats';

type RGB = readonly [number, number, number];

interface Matter {
  set: SurfaceSetName;
  /** Metres per tile, where it differs from the scan's own. */
  size?: number;
  /** Linear mean colour; the scan supplies the variation. */
  color: RGB;
  /** Scan × scale + bias. */
  rough: readonly [number, number];
  metal?: number;
  /** 0..1, lacquer on top. */
  clear?: number;
  relief?: number;
  /** 0..1, light wrapped around and let through. */
  soft?: number;
  /** 0..1, how much water darkens it. */
  porous?: number;
  /** 0..1, how readily the finish goes to bare metal. */
  chips?: number;
}

const PAINTED: Matter = { set: 'metal', color: [1, 1, 1], rough: [0.8, 0.16], clear: 1, relief: 0.35, chips: 1 };
const LENS: Matter = { set: 'plastic', color: [0.3, 0.3, 0.3], rough: [0.2, 0.05], clear: 1, relief: 0.2 };
const DARK: Matter = { set: 'plastic', color: [0.004, 0.004, 0.004], rough: [0.5, 0.6] };

const MATTER: Record<CoatName, Matter> = {
  paint: PAINTED,
  paint2: { ...PAINTED, clear: 0.7 },
  trim: { set: 'plastic', color: [0.02, 0.02, 0.021], rough: [0.8, 0.14], porous: 0.2 },
  rubber: { set: 'plastic', size: 0.6, color: [0.013, 0.013, 0.013], rough: [0.6, 0.45], relief: 1.5, porous: 0.3 },
  iron: { set: 'darkMetal', color: [0.052, 0.053, 0.055], rough: [0.9, 0.05], metal: 0.8, chips: 0.5 },
  steel: { set: 'galvanised', color: [0.3, 0.31, 0.31], rough: [0.9, 0.04], metal: 1 },
  chrome: { set: 'steel', size: 0.5, color: [0.55, 0.56, 0.58], rough: [0.3, 0.03], metal: 1, relief: 0.4 },
  glass: DARK,
  head: LENS,
  tail: { ...LENS, color: [0.25, 0.006, 0.005] },
  amber: { ...LENS, color: [0.45, 0.12, 0.01] },
  glow: DARK,
  sign: { ...LENS, color: [0.01, 0.01, 0.01], relief: 0 },
  cloth: { set: 'fabric', color: [0.03, 0.028, 0.027], rough: [0.4, 0.5], soft: 0.35, porous: 0.5 },
  dash: { ...DARK, rough: [0.2, 0.1] },
  void: DARK,
  wood: { set: 'wood', size: 1.1, color: [0.1, 0.07, 0.05], rough: [0.8, 0.1], porous: 0.7 },
  canvas: { set: 'tarp', color: [0.13, 0.125, 0.105], rough: [0.8, 0.05], relief: 1.4, soft: 0.3, porous: 0.35 },
  hull: { ...PAINTED, clear: 0.35, chips: 1.25 },
  rust: { set: 'rust', color: [0.075, 0.034, 0.02], rough: [1, 0.05], porous: 0.5 },
  plate: { set: 'diamondPlate', size: 0.6, color: [0.16, 0.16, 0.165], rough: [1, 0.05], metal: 0.9, relief: 1.2 },
  container: { ...PAINTED, clear: 0.1, chips: 0.9 },
  decal: PAINTED,
  skin: { set: 'leather', color: [0.2, 0.125, 0.09], rough: [0.5, 0.25], soft: 0.5, relief: 0.3 },
  beacon: { ...LENS, color: [0.4, 0.1, 0.01] },
  strobe: { ...LENS, color: [0.05, 0.05, 0.08] },
  cabin: { ...LENS, color: [0.6, 0.6, 0.58] },
  envelope: { set: 'tarp', size: 4, color: [0.075, 0.076, 0.08], rough: [0.5, 0.12], relief: 0.8, porous: 0.1 },
  rope: { set: 'fabric', size: 0.12, color: [0.17, 0.14, 0.095], rough: [0.4, 0.5], relief: 2, soft: 0.2, porous: 0.7 },
  spin: { set: 'plastic', color: [0.02, 0.02, 0.02], rough: [0.6, 0.2] },
  cream: { ...PAINTED, color: [0.47, 0.44, 0.37], clear: 0.25 },
  screen: { ...DARK, rough: [0.3, 0.25] },
};

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(v));
const v3 = (a: readonly number[]): string => `vec3f(${a.map(f).join(', ')})`;
const rustLayer = layerOf('rust');

const vehicleWgsl = wgsl(
  /* wgsl */ `
struct Matter { layer: i32, size: vec2f, mean: vec3f, color: vec3f, rough: vec2f, metal: f32, clear: f32, relief: f32, soft: f32, porous: f32, chips: f32 }
fn matterOf(id: u32) -> Matter {
  switch (id) {
    ${(Object.entries(MATTER) as [CoatName, Matter][])
      .map(([name, m]) => {
        const s = SURFACE_SETS[m.set];
        const k = m.size ? m.size / s.size[0] : 1;
        return `case ${Coat[name]}: { return Matter(${layerOf(m.set)}, vec2f(${f(s.size[0] * k)}, ${f(s.size[1] * k)}), ${v3(s.mean)}, ${v3(m.color)}, vec2f(${f(m.rough[0])}, ${f(m.rough[1])}), ${[m.metal ?? 0, m.clear ?? 0, m.relief ?? 1, m.soft ?? 0, m.porous ?? 0, m.chips ?? 0].map(f).join(', ')}); }`;
      })
      .join('\n    ')}
    default: { return Matter(0, vec2f(1), vec3f(0.2), vec3f(0.2), vec2f(1, 0), 0, 0, 1, 0, 0, 0); }
  }
}

/** Rain standing on lacquer and glass, and runs down steep faces. Slope in the plane, cover. q and px in metres. */
fn beads(q: vec2f, px: f32, wet: f32, steep: f32, time: f32) -> vec3f {
  var out = vec3f(0);
  for (var i = 0; i < 2; i++) {
    let s = select(0.0125, 0.0062, i == 1); let near = smoothstep(s * 0.3, s * 0.12, px); if (near <= 0.0) { continue; }
    let g = q / s + f32(i) * 7.3; let c = floor(g); let h = cHash2(c); let r = 0.14 + 0.25 * h.x * h.x + 0.05 * h.y;
    let d = (fract(g) - 0.5 - (h - 0.5) * 0.45) * vec2f(1.0, mix(1.0, 0.8, steep)); let l = length(d) / r;
    let there = step(cHash(c + 31.7), wet * 0.75) * smoothstep(1.0, 0.86, l) * near;
    out = mix(out, vec3f(d / r * 0.95, 1.0), there);
  }
  let lane = q.x / 0.052; let k = floor(lane); let h = cHash2(vec2f(k, 5.1)); let near = smoothstep(0.014, 0.004, px) * steep;
  if (near > 0.0 && h.x < wet * 0.6) {
    let wander = sin(q.y * 23.0 + h.y * 40.0) * 0.12 + sin(q.y * 61.0 + h.x * 70.0) * 0.05; let x = (fract(lane) - 0.5 - (h.y - 0.5) * 0.4 - wander) / 0.09;
    let y = fract(q.y / 1.3 + time * (0.1 + 0.25 * h.y) + h.x * 9.0); let tail = smoothstep(0.55, 0.02, y) * step(0.004, y); let there = smoothstep(1.0, 0.7, abs(x)) * tail * near;
    out = mix(out, vec3f(x * 0.55, 0.0, 1.0), there);
  }
  return out;
}

/** Advertisement on the airship: an iris looking down at the city, cut against slates of colour. p: -aspect..aspect, -1..1. */
fn campaign(p: vec2f, aspect: f32, time: f32, noise: texture_2d<f32>, samp: sampler) -> vec3f {
  let reel = time / 23.0; let scene = i32(floor(reel)) % 3; let at = fract(reel); let cut = smoothstep(0.0, 0.03, at) * smoothstep(1.0, 0.97, at);
  if (scene == 1) {
    // Rain-lit skin of water, very slow.
    let a = textureSampleLevel(noise, samp, p * vec2f(0.11, 0.2) + vec2f(time * 0.004, 0.0), 2.0).r; let b = textureSampleLevel(noise, samp, p.yx * 0.16 + a * 0.35 - time * 0.003, 1.0).r;
    let fold = smoothstep(0.42, 0.62, a * 0.5 + b * 0.5); return mix(vec3f(0.015, 0.03, 0.05), vec3f(0.85, 0.36, 0.12), fold * fold) * cut;
  }
  let gaze = vec2f(sin(time * 0.31) + sin(time * 0.13), sin(time * 0.21) * 0.5) * vec2f(0.16, 0.06); let q = p * 0.82 + vec2f(0.2, 0.0) - gaze; let r = length(q); let an = atan2(q.y, q.x);
  let fibre = textureSampleLevel(noise, samp, vec2f(an * 0.8, r * 0.13), 1.0); let blink = 1.0 - pow(max(0.0, sin(time * 0.43)), 90.0);
  let lid = (1.0 - 0.17 * (p.x + 0.2) * (p.x + 0.2)) * blink; let open_ = smoothstep(0.03, -0.05, abs(p.y - 0.08) - lid);
  let iris = smoothstep(0.86, 0.8, r); let pupil = smoothstep(0.27, 0.3, r + (fibre.b - 0.5) * 0.02); let rim = 1.0 - 0.8 * smoothstep(0.62, 0.86, r);
  let hue = select(vec3f(0.12, 0.42, 0.5), vec3f(0.5, 0.26, 0.08), scene == 2); var c = mix(vec3f(0.42, 0.36, 0.34) * (1.0 - 0.25 * r), hue * (0.35 + 1.3 * fibre.b * fibre.b + 0.5 * smoothstep(0.5, 0.28, r)) * rim * pupil, iris);
  c += vec3f(0.85, 0.95, 1.0) * smoothstep(0.03, 0.0, abs(q.x + 0.3) - 0.07) * smoothstep(0.03, 0.0, abs(q.y - 0.34) - 0.13); c *= 0.45 + 0.55 * smoothstep(1.0, 0.4, p.y);
  let skin = vec3f(0.34, 0.17, 0.11) * (0.35 + 0.5 * textureSampleLevel(noise, samp, p * 0.4, 0.0).a) * smoothstep(1.5, 0.7, abs(p.y));
  return mix(skin, c, open_) * cut;
}

/** Steel boxes come in few colours. */
fn boxColour(t: f32) -> vec3f {
  let k = i32(t * 6.99);
  return select(select(select(select(select(vec3f(0.32, 0.31, 0.29), vec3f(0.2, 0.026, 0.018), k == 1), vec3f(0.02, 0.07, 0.13), k == 2), vec3f(0.26, 0.09, 0.02), k == 3), vec3f(0.03, 0.09, 0.055), k == 4), vec3f(0.07, 0.072, 0.075), k >= 5);
}
`,
  [texturedWgsl],
);

/**
 * One pixel of a vehicle. O, No and their derivatives are in the craft's own frame; r0..r2 turn it into the world.
 * worn: openness, edge, hollow, tone. state: seed, dirt, brake, signal. beat: beacon, strobe left, strobe right, rotor speed.
 * lamps: head and tail, thrust, cabin, afloat. Returns albedo+metal, normal+rough, glow+occlusion, f0+soft.
 */
export const vehicleSurface = wgslFn(
  /* wgsl */ `
fn vehicleSurface(P: vec3f, V: vec3f, dist: f32, O: vec3f, No: vec3f, ox: vec3f, oy: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, coat: u32, worn: vec4f, paint: vec3f, paint2: vec3f, glow: vec3f, state: vec4f, beat: vec4f, lamps: vec4f, r0: vec3f, r1: vec3f, r2: vec3f, sky: vec4f, time: f32, roofless: f32, dither: f32, ${SCANS}, art: texture_2d_array<f32>) -> mat4x4f {
  var m = matterOf(coat); let seed = state.x; let dirt = state.y; let up = dot(r1, No); let afloat = lamps.w;
  // One flat projection per pixel, picked by chance where two compete.
  let w = pow(abs(No), vec3f(7.0)); let pick = dither * (w.x + w.y + w.z); let axis = select(select(2, 1, pick < w.x + w.y), 0, pick < w.x);
  let T = select(vec3f(1, 0, 0), vec3f(0, 0, 1), axis == 0); let B = select(vec3f(0, 1, 0), vec3f(0, 0, 1), axis == 1);
  let q = vec2f(dot(O, T), dot(O, B)); let qx = vec2f(dot(ox, T), dot(ox, B)); let qy = vec2f(dot(oy, T), dot(oy, B)); let px = max(length(qx), length(qy)); let move_ = cHash2(vec2f(seed * 91.0, 3.0)) * 7.0;
  let s = tap(m.layer, q / m.size + move_, qx / m.size * 0.75, qy / m.size * 0.75, ${SCAN_ARGS});
  let big = textureSampleGrad(noise, samp, q / 3.1 + move_, qx / 3.1, qy / 3.1); let mid = textureSampleGrad(noise, samp, q.yx / 0.71 + move_.yx, qx.yx / 0.71, qy.yx / 0.71);
  let runs = textureSampleGrad(noise, samp, q / vec2f(0.9, 3.4) + move_, qx / vec2f(0.9, 3.4), qy / vec2f(0.9, 3.4)).g;
  let open_ = worn.x; let edge = worn.y; let hollow = worn.z; let tone = worn.w; let upright = 1.0 - abs(No.y);

  var tint = m.color; var lit = vec3f(0); let lens = 0.62 + 0.38 * cos(q.x * 520.0) * smoothstep(0.004, 0.0012, px); let ahead = vec3f(r0.z, r1.z, r2.z);
  switch (coat) {
    case ${Coat.paint}u, ${Coat.hull}u: { tint = paint * (0.86 + 0.28 * tone); }
    case ${Coat.paint2}u: { tint = paint2 * (0.86 + 0.28 * tone); }
    case ${Coat.cream}u: { tint *= 0.75 + 0.5 * tone; }
    case ${Coat.container}u: { tint = boxColour(tone); }
    case ${Coat.wood}u: { tint = mix(vec3f(0.035, 0.018, 0.01), select(vec3f(0.19, 0.15, 0.115), vec3f(0.33, 0.22, 0.125), tone > 0.97), smoothstep(0.15, 0.95, tone)); }
    case ${Coat.canvas}u: { tint = mix(tint, paint2, 0.35) * (0.55 + tone); }
    case ${Coat.envelope}u: { tint *= 0.6 + 0.9 * tone; }
    case ${Coat.cloth}u: { tint = mix(vec3f(0.018, 0.019, 0.022), select(vec3f(0.06, 0.035, 0.022), vec3f(0.028, 0.05, 0.055), seed > 0.5), tone); }
    case ${Coat.decal}u: { let a = textureSampleGrad(art, samp, uv, 0, dx, dy); tint = a.rgb; }
    case ${Coat.head}u: { let on = select(step(0.0, O.z), 1.0, afloat > 0.5) * lamps.x; lit = vec3f(1.0, 0.86, 0.66) * on * lens * (9.0 + 240.0 * pow(max(dot(V, ahead), 0.0), 26.0)); }
    case ${Coat.tail}u: { lit = vec3f(1.0, 0.004, 0.003) * lens * (0.55 * lamps.x + 4.0 * state.z); }
    case ${Coat.amber}u: { lit = vec3f(1.0, 0.2, 0.006) * lens * (0.22 * lamps.x + 6.0 * state.w) * step(afloat, 0.5); }
    case ${Coat.glow}u: { lit = glow * lamps.y * (0.55 + 0.9 * mid.r); }
    case ${Coat.sign}u: { let a = textureSampleGrad(art, samp, uv, 0, dx, dy); lit = a.rgb * a.rgb * 9.0 * max(lamps.x, 0.35 * lamps.z); }
    case ${Coat.beacon}u: { lit = vec3f(1.0, 0.42, 0.05) * lens * beat.x * 26.0; }
    case ${Coat.strobe}u: { lit = select(vec3f(0.06, 0.16, 1.0) * beat.y, vec3f(1.0, 0.03, 0.02) * beat.z, O.x > 0.0) * lens * 34.0; }
    case ${Coat.cabin}u: { lit = mix(vec3f(1.0, 0.74, 0.44), vec3f(0.82, 1.0, 0.9), step(0.55, seed)) * lamps.z * 7.0; }
    case ${Coat.dash}u: { let c = floor(q / vec2f(0.013, 0.009)); let row = cHash(vec2f(c.y, seed * 7.0)); let on = step(0.42, cHash(c + floor(time * 0.7) * step(0.93, row))) * step(0.3, row); lit = mix(vec3f(1.0, 0.5, 0.12), vec3f(0.2, 0.9, 0.75), step(0.5, row)) * (on * 1.5 + 0.12) * max(lamps.z, lamps.x * 0.7); }
    case ${Coat.screen}u: {
      let grid = vec2f(300.0, 110.0); let g = uv * grid; let soft_ = clamp(max(length(dx * grid), length(dy * grid)) * 1.5, 0.0, 1.0); let at = mix((floor(g) + 0.5) / grid, uv, soft_);
      let dot_ = mix(smoothstep(0.46, 0.3, length(fract(g) - 0.5)) * 2.1, 1.0, soft_); let module_ = floor(uv * vec2f(20.0, 7.0)); let dead = step(0.012, cHash(module_ + 3.0)) * (0.82 + 0.25 * cHash(module_));
      let joint = smoothstep(0.0, 0.02, min(fract(uv.x * 20.0), fract(uv.y * 7.0)) + 0.012); lit = campaign((at * 2.0 - 1.0) * vec2f(2.7, 1.0), 2.7, time, noise, samp) * dot_ * dead * joint * 5.5 * mix(0.35, 1.0, sky.x);
    }
    default: {}
  }

  var alb = tint * clamp(s.c / m.mean, vec3f(0.0), vec3f(2.6)); var rough = s.m.r * m.rough.x + m.rough.y; var metal = m.metal; var n = s.n * m.relief; var clear = m.clear;
  var ao = open_ * mix(1.0, s.m.g, 0.7);
  let shows = max(max(lit.r, lit.g), lit.b);

  // Sun and salt have been at the paint: chalky on top, blotched.
  if (m.clear > 0.0 && shows == 0.0) {
    let age = dirt * (0.25 + 0.6 * max(up, 0.0) + 0.3 * big.r); alb = faded(alb, age); alb *= 0.9 + 0.2 * big.r; clear *= 1.0 - 0.6 * age;
  }

  // Finish knocked off along edges and in patches, primer first, then steel that rusts and weeps.
  if (m.chips > 0.0) {
    let foot = smoothstep(0.75, 0.15, O.y) * step(afloat, 0.5); let order = mid.b * 0.52 + mid.a * 0.18 + big.b * 0.14 + smoothstep(0.3, 1.0, edge) * 0.5 + foot * 0.1; let limit = 1.17 - 0.33 * dirt * m.chips;
    let primer = smoothstep(limit - 0.075, limit - 0.05, order); let gone = smoothstep(limit, limit + 0.03, order);
    alb = mix(alb, vec3f(0.16, 0.145, 0.13), primer * 0.75 * (1.0 - gone)); clear *= 1.0 - primer;
    if (gone > 0.0) { let r = tap(${rustLayer}, q / 0.9, qx / 0.9, qy / 0.9, ${SCAN_ARGS}); let old = smoothstep(0.35, 0.6, big.r + dirt * 0.3); alb = mix(alb, mix(vec3f(0.2, 0.2, 0.205), r.c, old), gone); rough = mix(rough, mix(0.42, 0.85, old), gone); metal = mix(metal, 1.0 - old, gone); n += r.n * gone * 0.6; }
    let weep = smoothstep(0.62, 0.9, runs) * smoothstep(0.45, 0.8, big.b + edge * 0.2) * upright * dirt * m.chips; alb = mix(alb, alb * vec3f(0.6, 0.36, 0.2) + vec3f(0.012, 0.004, 0.0), weep * 0.65);
  }

  // Exhaust, road and harbour: soot in every recess, film low down, dust on top, runs down the sides.
  let wet = sky.y * smoothstep(-0.55, 0.2, up) * mix(0.25, 1.0, roofless) * smoothstep(0.12, 0.5, open_); let soot = vec3f(0.012, 0.011, 0.01); let dust = vec3f(0.085, 0.076, 0.064);
  if (shows == 0.0) {
    let recess = clamp(hollow * 1.1 + (1.0 - open_) * 0.45 + (0.4 - s.m.a) * 0.25, 0.0, 1.0) * (0.35 + 0.65 * dirt); alb = mix(alb, soot + alb * 0.12, recess * 0.85); rough = mix(rough, 0.8, recess * 0.7); clear *= 1.0 - recess * 0.8; metal *= 1.0 - recess * 0.7;
    let low = smoothstep(1.0, 0.2, O.y + (mid.r - 0.5) * 0.5) * step(afloat, 0.5) * dirt; let film = clamp(low * (0.35 + 0.65 * mid.r) + dirt * 0.3 * smoothstep(0.45, 0.85, big.r), 0.0, 0.8) * (1.0 - 0.35 * wet); alb = mix(alb, dust * 0.55, film * 0.75); clear *= 1.0 - film * 0.8; rough = mix(rough, 0.62, film);
    let settled = smoothstep(0.5, 0.95, up) * dirt * (1.0 - wet) * (0.3 + 0.5 * mid.r); alb = mix(alb, dust, settled); clear *= 1.0 - settled; rough = mix(rough, 0.85, settled); metal *= 1.0 - max(film, settled);
    let streak = smoothstep(0.42, 0.85, runs * 0.8 + (big.g - 0.5) * 0.4 + hollow * 0.2) * upright * dirt; alb = mix(alb, alb * 0.42 + soot * 0.4, streak * 0.6); clear *= 1.0 - streak * 0.35;
    if (coat == ${Coat.envelope}u) { let belly = smoothstep(0.2, -0.8, No.y); alb = mix(alb, alb * vec3f(0.55, 0.5, 0.45), clamp(belly * 0.6 + smoothstep(0.4, 0.8, big.r) * 0.6, 0.0, 0.9)); alb *= 0.75 + 0.5 * smoothstep(0.3, 0.7, runs); }
  }

  // Below the waterline: boot-top, weed and rust-red antifouling.
  var sea = 0.0;
  if (afloat > 0.5 && (coat == ${Coat.hull}u || coat == ${Coat.wood}u || coat == ${Coat.rubber}u || coat == ${Coat.decal}u) && O.y < 0.6) {
    let y = O.y + (mid.r - 0.5) * 0.14 + (runs - 0.5) * 0.1; sea = smoothstep(0.42, 0.06, y);
    if (coat == ${Coat.hull}u) { alb = mix(alb, vec3f(0.075, 0.016, 0.011) * (0.5 + big.r), smoothstep(0.004, -0.004, O.y - 0.16)); }
    let weed = smoothstep(0.24, 0.02, y + (mid.b - 0.5) * 0.24); alb = mix(alb, mix(vec3f(0.014, 0.021, 0.008), vec3f(0.05, 0.045, 0.034), mid.a) * (0.5 + big.a), weed * 0.85); clear *= 1.0 - weed; rough = mix(rough, 0.6, weed); alb *= 1.0 - 0.45 * sea;
    let salt = smoothstep(0.1, 0.0, abs(y - 0.5)) * 0.25 * (1.0 - wet); alb = mix(alb, vec3f(0.3), salt * mid.a);
  }

  // Lacquer: nearly smooth, with orange peel and the slow waves of hand-beaten panels; hairlines where it was wiped.
  if (clear > 0.02) {
    let peel = textureSampleGrad(hiN, samp, q / 0.19, ${layerOf('plaster')}, qx / 0.19, qy / 0.19).xy * 2.0 - 1.0; let wave = textureSampleGrad(noise, samp, q / 5.3 + 0.13, qx / 5.3, qy / 5.3).r - textureSampleGrad(noise, samp, q / 5.3 + vec2f(0.148, 0.121), qx / 5.3, qy / 5.3).r;
    let hair = textureSampleGrad(noise, samp, q / vec2f(0.55, 0.021), qx / vec2f(0.55, 0.021), qy / vec2f(0.55, 0.021)).a; let gloss = 0.075 + 0.09 * mid.r + 0.1 * dirt * smoothstep(0.55, 0.85, hair);
    n = mix(n, s.n * 0.06 + peel * 0.035 * smoothstep(0.02, 0.003, px) + vec2f(wave, -wave) * 0.16, clear); rough = mix(rough, gloss, clear);
  }

  // Rain: darkened pores, a film, beads that stand on lacquer.
  var f0 = mix(vec3f(0.04), alb, metal); let steep = smoothstep(0.75, 0.3, abs(up)); let soak = max(wet, sea) * m.porous; alb *= mix(vec3f(1), pow(clamp(alb, vec3f(0), vec3f(1)), vec3f(0.3)), soak);
  let sheet_ = max(wet * mix(0.55, 0.8, m.porous), sea * 0.85) * (1.0 - m.soft); rough = mix(rough, min(rough, 0.16 + 0.1 * mid.a), sheet_); n *= 1.0 - 0.35 * sheet_;
  if (wet > 0.03 && dist < 26.0 && m.soft < 0.3 && coat != ${Coat.rubber}u) { let b = beads(q, px, wet, steep, time * step(0.01, sky.z)); n = mix(n, b.xy, b.z); rough = mix(rough, 0.05, b.z); f0 = mix(f0, max(f0 * 0.6, vec3f(0.025)), b.z); alb *= 1.0 - 0.12 * b.z; }

  // People and seats under the cabin lamp.
  if (coat == ${Coat.cloth}u || coat == ${Coat.skin}u) { lit += alb * mix(vec3f(1.0, 0.78, 0.55), vec3f(0.82, 1.0, 0.93), step(0.55, seed)) * (0.35 + 0.65 * clamp(up, 0.0, 1.0)) * (lamps.z * 0.6 + lamps.x * 0.03); }

  let o = normalize(No + T * n.x + B * n.y); let N = normalize(vec3f(dot(r0, o), dot(r1, o), dot(r2, o)));
  alb = clamp(alb, vec3f(0.002), vec3f(0.85)); let lost = 0.0009 * clamp(px / 0.004, 0.0, 6.0);
  return mat4x4f(vec4f(alb, metal), vec4f(N, clamp(sqrt(sqrt(pow(rough, 4.0) + lost)), 0.03, 1.0)), vec4f(min(lit, vec3f(160.0)), clamp(ao, 0.0, 1.0)), vec4f(mix(f0, alb, metal), m.soft));
}
`,
  [vehicleWgsl],
);

/** Windows. Returns normal+rough, then tint and dirt. */
export const vehicleGlass = wgslFn(
  /* wgsl */ `
fn vehicleGlass(dist: f32, O: vec3f, No: vec3f, ox: vec3f, oy: vec3f, worn: vec4f, state: vec4f, r0: vec3f, r1: vec3f, r2: vec3f, sky: vec4f, time: f32, noise: texture_2d<f32>, samp: sampler) -> mat4x4f {
  let up = dot(r1, No); let a = abs(No); let side = a.x > max(a.y, a.z); let flat_ = a.y > max(a.x, a.z);
  let T = select(vec3f(1, 0, 0), vec3f(0, 0, 1), side); let B = select(vec3f(0, 1, 0), vec3f(0, 0, 1), flat_); let q = vec2f(dot(O, T), dot(O, B)); let qx = vec2f(dot(ox, T), dot(ox, B)); let qy = vec2f(dot(oy, T), dot(oy, B)); let px = max(length(qx), length(qy));
  let big = textureSampleGrad(noise, samp, q / 1.7 + state.x * 7.0, qx / 1.7, qy / 1.7); let runs = textureSampleGrad(noise, samp, q / vec2f(0.6, 2.6) + state.x * 3.0, qx / vec2f(0.6, 2.6), qy / vec2f(0.6, 2.6)).g;
  let wet = sky.y * smoothstep(-0.5, 0.2, up); let edge = smoothstep(0.75, 0.2, worn.x);
  let dirt = clamp(state.y * (0.05 + 0.2 * smoothstep(0.35, 0.8, big.r) + 0.25 * smoothstep(0.5, 0.9, runs) + 0.35 * edge) * (1.0 - 0.5 * wet), 0.0, 0.6);
  let b = beads(q, px, wet, smoothstep(0.85, 0.4, abs(up)), time * step(0.01, sky.z)); let wave = (big.rb - 0.5) * 0.012;
  let o = normalize(No + T * mix(wave.x, b.x, b.z) + B * mix(wave.y, b.y, b.z)); let N = normalize(vec3f(dot(r0, o), dot(r1, o), dot(r2, o)));
  return mat4x4f(vec4f(N, mix(0.05 + dirt * 0.4, 0.04, b.z)), vec4f(0.38 + 0.1 * state.x, dirt, 0.0, 0.0), vec4f(0), vec4f(0));
}
`,
  [vehicleWgsl],
);

/** What of a triangle is really there: lettering, and the blur of turning blades. */
export const vehicleMask = wgslFn(
  /* wgsl */ `
fn vehicleMask(coat: u32, uv: vec2f, dx: vec2f, dy: vec2f, spin: f32, time: f32, dither: f32, art: texture_2d_array<f32>, samp: sampler) -> bool {
  let a = textureSampleGrad(art, samp, uv, 0, dx, dy).a;
  if (coat == ${Coat.decal}u) { return a > 0.12 + 0.76 * dither; }
  if (coat == ${Coat.spin}u) {
    let p = uv * 2.0 - 1.0; let r = length(p); let turn_ = atan2(p.y, p.x) / 6.2831853 * 3.0; let sharp = abs(fract(turn_ + r * 0.12) - 0.5);
    let blade = smoothstep(0.075 + 0.05 * (1.0 - r), 0.05, sharp); let blur = 0.2 + 0.12 * sin((turn_ * 2.0 + time * 9.0) * 6.2831853) * r; return mix(blade, blur, clamp(spin, 0.0, 1.0)) * step(r, 1.0) > 0.04 + 0.92 * dither;
  }
  return true;
}
`,
);
