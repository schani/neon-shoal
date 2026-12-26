import { wgsl, wgslFn } from 'three/tsl';
import { layerOf } from '../materials/library';
import { SURFACE_SETS, type SurfaceSetName } from '../materials/surfaceSets';
import { SCREEN_PROGRAMMES, type ScreenProgramme } from '../materials/signage/adverts';
import { screenWgsl } from '../materials/signage/screenWgsl';
import { SCAN_ARGS, SCANS, texturedWgsl } from '../materials/wgsl/textured';
import { Coat, type CoatName } from './coats';
import { BLOCK, PAGE } from './grime';

type RGB = readonly [number, number, number];

/** What the airship advertises, in turn. */
const PROGRAMME: readonly ScreenProgramme[] = ['gaze', 'jellyfish', 'profile', 'koi'];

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
  canvas: { set: 'tarp', color: [0.13, 0.125, 0.105], rough: [0.8, 0.05], relief: 1.4, soft: 0.12, porous: 0.35 },
  hull: { ...PAINTED, clear: 0.35, chips: 1.25 },
  rust: { set: 'rust', color: [0.075, 0.034, 0.02], rough: [1, 0.05], porous: 0.5 },
  plate: { set: 'diamondPlate', size: 0.6, color: [0.16, 0.16, 0.165], rough: [1, 0.05], metal: 0.9, relief: 1.2 },
  container: { ...PAINTED, clear: 0.1, chips: 1.5 },
  decal: PAINTED,
  skin: { set: 'leather', color: [0.2, 0.125, 0.09], rough: [0.5, 0.25], soft: 0.2, relief: 0.3 },
  beacon: { ...LENS, color: [0.4, 0.1, 0.01] },
  strobe: { ...LENS, color: [0.05, 0.05, 0.08] },
  cabin: { ...LENS, color: [0.6, 0.6, 0.58] },
  envelope: { set: 'tarp', size: 4, color: [0.075, 0.076, 0.08], rough: [0.5, 0.12], relief: 0.8, porous: 0.1 },
  rope: { set: 'fabric', size: 0.12, color: [0.17, 0.14, 0.095], rough: [0.4, 0.5], relief: 2, soft: 0.2, porous: 0.7 },
  spin: { set: 'plastic', color: [0.02, 0.02, 0.02], rough: [0.6, 0.2] },
  cream: { ...PAINTED, color: [0.47, 0.44, 0.37], clear: 0.25 },
  screen: { ...DARK, rough: [0.3, 0.25] },
};

/** Every scan on a vehicle and the metres it is wide there. */
export const COAT_SCANS: readonly (readonly [set: SurfaceSetName, size: number])[] = [...Object.values(MATTER).map((m) => [m.set, m.size ?? SURFACE_SETS[m.set].size[0]] as const), ['rust', 0.9], ['plaster', 0.19]];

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

const PROGRAMME = array<i32, ${PROGRAMME.length}>(${PROGRAMME.map((p) => SCREEN_PROGRAMMES.indexOf(p)).join(', ')});

/** Streaks blown aft, runs, soot: from the page of dirt, laid out as in grime.ts. body: size, place on the page or -1. */
fn grimeAt(axis: i32, O: vec3f, No: vec3f, ox: vec3f, oy: vec3f, body: vec4f, art: texture_2d_array<f32>, samp: sampler) -> vec3f {
  if (body.w < 0.0 || (axis == 1 && No.y < 0.0) || (axis == 2 && No.z > 0.0)) { return vec3f(0); }
  let b = i32(body.w); let block = vec2f(f32(b % 2) * ${f(BLOCK.width)}, f32(b / 2) * ${f(BLOCK.height)});
  var cell = vec4f(0.0, 0.0, ${f(BLOCK.width)}, ${f(BLOCK.side)}); var p = O.zy / body.zy; var dx = ox.zy / body.zy; var dy = oy.zy / body.zy;
  if (axis == 1) { cell = vec4f(0.0, ${f(BLOCK.side)}, ${f(BLOCK.top)}, ${f(BLOCK.height - BLOCK.side)}); p = O.zx / body.zx + vec2f(0.0, 0.5); dx = ox.zx / body.zx; dy = oy.zx / body.zx; }
  if (axis == 2) { cell = vec4f(${f(BLOCK.top)}, ${f(BLOCK.side)}, ${f(BLOCK.width - BLOCK.top)}, ${f(BLOCK.height - BLOCK.side)}); p = O.xy / body.xy; dx = ox.xy / body.xy; dy = oy.xy / body.xy; }
  let k = vec2f(cell.z, -cell.w) / ${f(PAGE)}; let at = (block + cell.xy + vec2f(0.0, cell.w)) / ${f(PAGE)} + clamp(p + vec2f(0.5, 0.0), vec2f(0.005), vec2f(0.995)) * k;
  return sqrt(textureSampleGrad(art, samp, vec2f(at.x, 1.0 - at.y), 1, dx * k * vec2f(1.0, -1.0), dy * k * vec2f(1.0, -1.0)).rgb);
}

/** Hair 0, seats 0.95, and between them what people wear in the rain. */
fn clothColour(t: f32, seed: f32) -> vec3f {
  let k = i32(t * 7.99);
  return select(select(select(select(select(vec3f(0.012, 0.011, 0.011), vec3f(0.018, 0.022, 0.032), k == 1 || k == 5), vec3f(0.045, 0.038, 0.027), k == 2), vec3f(0.036, 0.012, 0.011), k == 3), vec3f(0.024, 0.03, 0.024), k == 4), select(vec3f(0.055, 0.032, 0.02), vec3f(0.026, 0.046, 0.052), seed > 0.5), k == 7);
}

/** The city's lights as a polished flank shows them: spread out below a flying car, a strip along the horizon for a boat. */
fn cityLights(R: vec3f, afloat: f32, noise: texture_2d<f32>, samp: sampler) -> vec3f {
  let at = vec2f(atan2(R.x, R.z) * 0.15915494, R.y); let a = textureSampleLevel(noise, samp, at * vec2f(9.0, 2.4), 3.5); let b = textureSampleLevel(noise, samp, at * vec2f(2.0, 0.4) + 0.37, 3.0);
  let band = select(smoothstep(0.05, -0.05, R.y) * smoothstep(-1.1, -0.3, R.y), smoothstep(0.26, 0.05, abs(R.y)) * select(0.2, 0.6, R.y > 0.0), afloat > 0.5);
  let hue = select(select(vec3f(1.0, 0.56, 0.26), vec3f(0.85, 0.95, 1.0), b.a > 0.55), select(vec3f(0.1, 0.85, 0.8), vec3f(1.0, 0.12, 0.3), b.a > 0.93), abs(b.a - 0.5) > 0.42);
  return (hue * pow(a.a, 4.0) * 1.6 * smoothstep(0.2, 0.7, b.r) + vec3f(1.0, 0.62, 0.36) * 0.3) * band;
}

/** Head and shoulders of somebody, metres from the middle of the head; h picks hair and hat. Below 0 inside. */
fn sitter(p: vec2f, h: f32) -> f32 {
  let kind = i32(h * 5.99); let k = vec2f(p.x * select(-1.0, 1.0, fract(h * 61.0) > 0.5), p.y);
  var d = length(k * vec2f(1.25, 1.0)) - 0.125;
  if (kind == 1) { d = min(d, length(k - vec2f(0.1, 0.09)) - 0.055); }
  if (kind == 2) { d = min(d, max(abs(k.x + 0.07) - 0.12, abs(k.y - 0.05) - 0.012)); }
  if (kind == 3) { d = min(d, length((k + vec2f(0.0, 0.03)) * vec2f(1.05, 0.85)) - 0.15); }
  if (kind == 4) { d = min(d, max(abs(k.x - 0.02) - 0.095, abs(k.y + 0.11) - 0.13)); }
  if (kind == 5) { d = min(d, length((k - vec2f(0.0, 0.07)) * vec2f(1.1, 1.0)) - 0.115); }
  let body = max(abs(k.x + 0.02) - (0.16 + 0.05 * fract(h * 17.0)) * smoothstep(-0.15, -0.27, k.y) - 0.055, k.y + 0.05);
  return min(d, body);
}

/** A warm saloon behind misted glass: lamps, the windows across, people on the benches. at: which pane, 0..1, and height above the floor in metres. d: into the room, craft's frame. */
fn saloon(O: vec3f, No: vec3f, d: vec3f, at: vec2f, px: f32, seed: f32, noise: texture_2d<f32>, samp: sampler) -> vec3f {
  let T = vec3f(-No.z, 0.0, No.x); let into = max(dot(d, -No), 0.14); let slope = vec2f(dot(d, T), d.y) / into; let s0 = dot(O, T); let ends = abs(No.z) > 0.7;
  let own = cHash2(vec2f(at.x * 64.0, seed * 31.0 + 2.0)); let across = select(6.8, 17.0, ends);
  // Where the view meets the far wall, the ceiling or the floor.
  let rise = select(at.y / max(-slope.y, 0.001), (2.42 - at.y) / max(slope.y, 0.001), slope.y > 0.0); let far = min(rise, across); let p = vec2f(s0, at.y) + slope * far; let soft_ = 0.03 + 0.05 * far + px;
  let pitch = select(1.32, 1.33, ends); let g = abs(fract(p.x / pitch) - 0.5) * pitch; let window_ = smoothstep(0.52 + soft_, 0.52 - soft_, g) * smoothstep(0.95 - soft_, 0.95 + soft_, p.y) * smoothstep(2.15 + soft_, 2.15 - soft_, p.y);
  var c = mix(vec3f(0.42, 0.36, 0.27) * (0.4 + 0.45 * p.y / 2.4), vec3f(0.045, 0.06, 0.08), window_ * 0.9);
  if (rise < across) {
    let row = vec2f(select(abs(abs(far - 3.4) - 1.7), abs(abs(p.x) - 1.7), ends), abs(fract(select(p.x, far, ends) / 2.1) - 0.5) * 2.1);
    let lamp = smoothstep(0.42 + soft_, 0.42 - soft_, row.y) * smoothstep(0.08 + soft_, max(0.08 - soft_, 0.0), row.x);
    c = select(vec3f(0.07, 0.045, 0.03), vec3f(0.36, 0.3, 0.22) + vec3f(1.0, 0.8, 0.5) * 7.0 * lamp, slope.y > 0.0);
  }
  // Three rows of them, the furthest first.
  for (var i = 2; i >= 0; i--) {
    let deep = select(vec3f(0.5, 1.15, 5.2), vec3f(0.7, 1.9, 3.1), ends)[i]; if (deep > far) { continue; }
    let q = vec2f(s0, at.y) + slope * deep; let wide = select(1.22, 0.62, ends); let k = floor(q.x / wide + f32(i) * 0.37); let h = cHash2(vec2f(k * 3.0 + f32(i) * 17.0, floor(O.y / 2.6) * 7.0 + sign(No.x + No.z * 0.5) * 3.0 + seed * 19.0)); let h2 = cHash2(h * 91.0 + 5.0);
    let blur = 0.012 + 0.022 * deep + px; let x = (fract(q.x / wide + f32(i) * 0.37) - 0.5) * wide - (h.x - 0.5) * (wide - 0.5); let back = smoothstep(0.9 + blur, 0.9 - blur, q.y);
    c = mix(c, vec3f(0.085, 0.045, 0.024) * (0.5 + q.y), back * select(1.0, 0.9, i == 0));
    if (h.y > 0.72) { continue; }
    let stands = h2.y > 0.86; let tall = select(1.13, 1.52, stands) + 0.14 * (h2.x - 0.5); let lean = (h2.x - 0.5) * 0.5; let r = vec2f(x - lean * (q.y - tall) * 0.6, q.y - tall);
    let who = fract(h.y * 7.0 + h2.x); let there = smoothstep(blur, -blur, sitter(r, who)); let head = smoothstep(-0.13 - blur, -0.13 + blur, r.y);
    let face = smoothstep(blur * 0.7, -blur * 0.7, length((r - vec2f(select(0.045, -0.045, fract(who * 61.0) > 0.5), -0.035)) * vec2f(1.2, 1.0)) - 0.065);
    let cloth = clothColour(0.13 + h2.x * 0.7, h.x) * (0.6 + 1.1 * smoothstep(-0.42, -0.2, r.y));
    c = mix(c, mix(cloth, mix(vec3f(0.014, 0.011, 0.009), vec3f(0.12, 0.066, 0.042), face), head), there);
  }
  // Breath on the glass: thicker towards the frame, wiped here and there, drops have run through it.
  let u = vec2f(s0, O.y); let cloud = textureSampleLevel(noise, samp, u / 1.9 + own * 5.0, 2.0); let run = textureSampleLevel(noise, samp, u / vec2f(0.8, 3.1) + own * 3.0, 1.0).g;
  let rubbed = smoothstep(0.34, 0.16, length((vec2f(fract(s0 / 1.32) - 0.5, at.y - 1.38) - (own.yx - 0.5) * vec2f(0.5, 0.3)) * vec2f(1.0, 1.3)) + 0.12 * (cloud.b - 0.5)) * step(0.55, own.x);
  let mist = clamp((0.18 + 0.34 * own.y + 0.35 * (cloud.r - 0.5)) * (1.0 - 0.75 * rubbed) * (1.0 - 0.45 * smoothstep(0.76, 0.9, run)), 0.04, 0.8);
  let veil = vec3f(0.62, 0.46, 0.27) * (0.35 + 0.4 * smoothstep(0.8, 2.2, at.y) + 0.35 * cloud.g) * (0.75 + 0.5 * own.x);
  c = mix(c, veil, mist);
  // A blind, let down on some.
  let hem = 1.35 + 0.6 * fract(own.y * 9.0); if (own.x < 0.14 && at.y > hem) { c = vec3f(0.5, 0.33, 0.16) * (0.5 + 0.16 * cloud.a) * (0.8 + 0.2 * smoothstep(0.0, 0.05, at.y - hem)); }
  return c;
}

/** Steel boxes come in few colours. */
fn boxColour(t: f32) -> vec3f {
  let k = i32(t * 6.99);
  return select(select(select(select(select(vec3f(0.32, 0.31, 0.29), vec3f(0.2, 0.026, 0.018), k == 1), vec3f(0.02, 0.07, 0.13), k == 2), vec3f(0.26, 0.09, 0.02), k == 3), vec3f(0.03, 0.09, 0.055), k == 4), vec3f(0.07, 0.072, 0.075), k >= 5);
}
`,
  [texturedWgsl, screenWgsl],
);

/**
 * One pixel of a vehicle. O, No and their derivatives are in the craft's own frame; r0..r2 turn it into the world.
 * worn: openness, edge, hollow, tone. state: seed, dirt, brake, signal. beat: beacon, strobe left, strobe right, rotor speed.
 * lamps: head and tail, thrust, cabin, afloat. low, high: corners of the lit room, if it has one. body: see `grimeAt`.
 * Returns albedo+metal, normal+rough, glow+occlusion, f0+soft, where soft below 0 is how much clear coat lies on top.
 */
export const vehicleSurface = wgslFn(
  /* wgsl */ `
fn vehicleSurface(P: vec3f, V: vec3f, dist: f32, O: vec3f, No: vec3f, ox: vec3f, oy: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, coat: u32, worn: vec4f, paint: vec3f, paint2: vec3f, glow: vec3f, state: vec4f, beat: vec4f, lamps: vec4f, low: vec3f, high: vec3f, body: vec4f, r0: vec3f, r1: vec3f, r2: vec3f, sky: vec4f, time: f32, roofless: f32, dither: f32, ${SCANS}, art: texture_2d_array<f32>, film: texture_2d_array<f32>) -> mat4x4f {
  var m = matterOf(coat); let seed = state.x; let dirt = state.y; let up = dot(r1, No); let afloat = lamps.w;
  // One flat projection per pixel, picked by chance where two compete.
  let w = pow(abs(No), vec3f(7.0)); let pick = dither * (w.x + w.y + w.z); let axis = select(select(2, 1, pick < w.x + w.y), 0, pick < w.x);
  let T = select(vec3f(1, 0, 0), vec3f(0, 0, 1), axis == 0); let B = select(vec3f(0, 1, 0), vec3f(0, 0, 1), axis == 1);
  let q = vec2f(dot(O, T), dot(O, B)); let qx = vec2f(dot(ox, T), dot(ox, B)); let qy = vec2f(dot(oy, T), dot(oy, B)); let px = max(length(qx), length(qy)); let move_ = cHash2(vec2f(seed * 91.0, 3.0)) * 7.0;
  let s = tap(m.layer, q / m.size + move_, qx / m.size * 0.75, qy / m.size * 0.75, 1.0, ${SCAN_ARGS});
  let big = textureSampleGrad(noise, samp, q / 3.1 + move_, qx / 3.1, qy / 3.1); let mid = textureSampleGrad(noise, samp, q.yx / 0.71 + move_.yx, qx.yx / 0.71, qy.yx / 0.71);
  let runs = textureSampleGrad(noise, samp, q / vec2f(0.42, 3.1) + move_, qx / vec2f(0.42, 3.1), qy / vec2f(0.42, 3.1)).g;
  let open_ = worn.x; let edge = worn.y; let hollow = worn.z; let tone = worn.w; let upright = 1.0 - abs(No.y);
  let flies = body.w >= 0.0; let blast = grimeAt(axis, O, No, ox, oy, body, art, samp); let grime = blast * (0.45 + 0.75 * dirt); let bright = 1.0 + 5.0 * (1.0 - sky.x);

  var tint = m.color; var lit = vec3f(0); let lens = 0.62 + 0.38 * cos(q.x * 520.0) * smoothstep(0.004, 0.0012, px); let ahead = vec3f(r0.z, r1.z, r2.z);
  switch (coat) {
    case ${Coat.paint}u, ${Coat.hull}u: { tint = paint * (0.86 + 0.28 * tone); }
    case ${Coat.paint2}u: { tint = paint2 * (0.86 + 0.28 * tone); }
    case ${Coat.cream}u: { tint *= 0.75 + 0.5 * tone; }
    case ${Coat.container}u: { tint = boxColour(tone); }
    case ${Coat.wood}u: { tint = mix(vec3f(0.035, 0.018, 0.01), select(vec3f(0.19, 0.15, 0.115), vec3f(0.33, 0.22, 0.125), tone > 0.97), smoothstep(0.15, 0.95, tone)); }
    case ${Coat.canvas}u: { tint = mix(tint, paint2, 0.35) * (0.55 + tone); }
    case ${Coat.envelope}u: { tint *= 0.6 + 0.9 * tone; }
    case ${Coat.cloth}u: { tint = clothColour(tone, seed); }
    case ${Coat.skin}u: { tint *= 0.45 + 0.8 * tone; }
    case ${Coat.decal}u: { let a = textureSampleGrad(art, samp, uv, 0, dx, dy); tint = a.rgb; }
    case ${Coat.head}u: { let on = select(step(0.0, O.z), 1.0, afloat > 0.5) * lamps.x; lit = vec3f(1.0, 0.86, 0.66) * on * lens * (9.0 * bright + 240.0 * pow(max(dot(V, ahead), 0.0), 26.0)); }
    case ${Coat.tail}u: { lit = vec3f(1.0, 0.004, 0.003) * lens * (1.1 * lamps.x + 4.0 * state.z) * bright; }
    case ${Coat.amber}u: { lit = vec3f(1.0, 0.2, 0.006) * lens * (0.55 * lamps.x + 6.0 * state.w) * step(afloat, 0.5) * bright; }
    case ${Coat.glow}u: { lit = mix(glow, vec3f(1.0, 0.9, 0.8), 0.35) * lamps.y * (8.0 + 34.0 * mid.r * mid.r) * bright; }
    case ${Coat.sign}u: { let a = textureSampleGrad(art, samp, uv, 0, dx, dy); lit = a.rgb * a.rgb * 9.0 * max(lamps.x, 0.35 * lamps.z); }
    case ${Coat.beacon}u: { lit = vec3f(1.0, 0.42, 0.05) * lens * beat.x * 26.0 * bright; }
    case ${Coat.strobe}u: {
      // Toned 1 it is a steady navigation light, red to port and green to starboard.
      if (tone > 0.9) { lit = select(vec3f(0.02, 1.0, 0.3), vec3f(1.0, 0.03, 0.015), O.x > 0.0) * lens * lamps.x * 9.0 * bright; }
      else { lit = select(vec3f(0.06, 0.16, 1.0) * beat.y, vec3f(1.0, 0.03, 0.02) * beat.z, O.x > 0.0) * lens * 34.0 * bright; }
    }
    // Toned 1 it is the misted window of a saloon.
    case ${Coat.void}u: { if (tone > 0.9) { lit = saloon(O, No, -(r0 * V.x + r1 * V.y + r2 * V.z), vec2f(uv.x, uv.y * 2.6), px, seed, noise, samp) * mix(vec3f(1.0, 0.8, 0.54), vec3f(0.78, 1.05, 1.1), step(0.55, seed)) * 0.6 * lamps.z; } }
    case ${Coat.cabin}u: { lit = mix(vec3f(1.0, 0.74, 0.44), vec3f(0.82, 1.0, 0.9), step(0.55, seed)) * lamps.z * 7.0; }
    case ${Coat.dash}u: { let c = floor(q / vec2f(0.013, 0.009)); let row = cHash(vec2f(c.y, seed * 7.0)); let on = step(0.42, cHash(c + floor(time * 0.7) * step(0.93, row))) * step(0.3, row); lit = mix(vec3f(1.0, 0.5, 0.12), vec3f(0.2, 0.9, 0.75), step(0.5, row)) * (on * 1.5 + 0.12) * max(lamps.z, lamps.x * 0.7); }
    case ${Coat.screen}u: {
      let grid = vec2f(300.0, 110.0); let g = uv * grid; let soft_ = clamp(max(length(dx * grid), length(dy * grid)) * 1.5, 0.0, 1.0); let at = mix((floor(g) + 0.5) / grid, uv, soft_);
      let dot_ = mix(smoothstep(0.46, 0.3, length(fract(g) - 0.5)) * 2.1, 1.0, soft_); let module_ = floor(uv * vec2f(20.0, 7.0)); let dead = step(0.012, cHash(module_ + 3.0)) * (0.82 + 0.25 * cHash(module_));
      let joint = smoothstep(0.0, 0.02, min(fract(uv.x * 20.0), fract(uv.y * 7.0)) + 0.012); let turn = i32(floor(time / 43.0)) % ${PROGRAMME.length};
      lit = advert(PROGRAMME[turn], at, 2.7, seed, time, max(length(vec2f(dx.y, dy.y)), 1.0 / grid.y), film, samp) * dot_ * dead * joint * 3.0 * mix(0.5, 1.0, sky.x);
    }
    default: {}
  }

  var alb = tint * clamp(s.c / m.mean, vec3f(0.0), vec3f(2.6)); var rough = s.m.r * m.rough.x + m.rough.y; var metal = m.metal; var n = s.n * m.relief; var clear = m.clear;
  var ao = open_ * mix(1.0, s.m.g, 0.7);
  if (coat == ${Coat.void}u && tone > 0.9) { alb = vec3f(0.03); rough = 0.06; n = vec2f(0.0); }
  let shows = max(max(lit.r, lit.g), lit.b);

  // Sun and salt have been at the paint: chalky on top, blotched.
  if (m.clear > 0.0 && shows == 0.0) {
    let age = dirt * (0.25 + 0.6 * max(up, 0.0) + 0.3 * big.r); alb = faded(alb, age); alb *= 0.9 + 0.2 * big.r; clear *= 1.0 - 0.6 * age;
  }

  // Finish knocked off along edges and in patches, primer first, then steel that rusts and weeps.
  if (m.chips > 0.0) {
    let order = select(mid.b * 0.52 + mid.a * 0.18 + big.b * 0.14 + smoothstep(0.3, 1.0, edge) * 0.6, mid.b * 0.3 + mid.a * 0.18 + smoothstep(0.35, 0.95, edge) * 0.64 + max(No.z, 0.0) * 0.1, flies); let limit = 1.2 - 0.29 * dirt * m.chips;
    let primer = smoothstep(limit - 0.075, limit - 0.05, order); let gone = smoothstep(limit, limit + 0.03, order);
    alb = mix(alb, vec3f(0.16, 0.145, 0.13), primer * 0.75 * (1.0 - gone)); clear *= 1.0 - primer;
    if (gone > 0.0) { let r = tap(${rustLayer}, q / 0.9, qx / 0.9, qy / 0.9, 1.0, ${SCAN_ARGS}); let old = smoothstep(0.35, 0.6, big.r + dirt * 0.3); alb = mix(alb, mix(vec3f(0.2, 0.2, 0.205), r.c, old), gone); rough = mix(rough, mix(0.42, 0.85, old), gone); metal = mix(metal, 1.0 - old, gone); n += r.n * gone * 0.6; }
    let weep = smoothstep(0.62, 0.9, runs) * smoothstep(0.45, 0.8, big.b + edge * 0.2) * upright * dirt * m.chips * select(1.0, 0.0, flies); alb = mix(alb, alb * vec3f(0.6, 0.36, 0.2) + vec3f(0.012, 0.004, 0.0), weep * 0.65);
  }

  // Exhaust, road and harbour: soot in every recess, film low down, dust on top, runs down the sides.
  let wet = sky.y * smoothstep(-0.55, 0.2, up) * mix(0.25, 1.0, roofless) * smoothstep(0.12, 0.5, open_); let soot = vec3f(0.012, 0.011, 0.01); let dust = vec3f(0.085, 0.076, 0.064);
  if (shows == 0.0) {
    let recess = clamp(hollow * 1.1 + (1.0 - open_) * 0.45 + (0.4 - s.m.a) * 0.25, 0.0, 1.0) * (0.35 + 0.65 * dirt); alb = mix(alb, soot + alb * 0.12, recess * 0.85); rough = mix(rough, 0.8, recess * 0.7); clear *= 1.0 - recess * 0.8; metal *= 1.0 - recess * 0.7;
    let film = clamp(dirt * select(select(0.3 * smoothstep(0.45, 0.85, big.r), 1.15 * smoothstep(0.64, 0.16, O.y + (mid.r - 0.5) * 0.3 + (runs - 0.5) * 0.2), body.w < -1.5), 0.22 * smoothstep(1.1, 0.2, O.y), flies), 0.0, 0.8) * (1.0 - 0.35 * wet); alb = mix(alb, dust * 0.55, film * 0.75); clear *= 1.0 - film * 0.8; rough = mix(rough, 0.62, film);
    let settled = smoothstep(0.5, 0.95, up) * dirt * (1.0 - wet) * (0.3 + 0.5 * mid.r) * select(1.0, 0.35, flies); alb = mix(alb, dust, settled); clear *= 1.0 - settled; rough = mix(rough, 0.85, settled); metal *= 1.0 - max(film, settled);
    let streak = smoothstep(0.42, 0.85, runs * 0.8 + (big.g - 0.5) * 0.4 + hollow * 0.2) * upright * dirt * select(1.0, 0.0, flies); alb = mix(alb, alb * 0.5 + soot * 0.4, streak * 0.5); clear *= 1.0 - streak * 0.35;
    if (flies) {
      let blown = grime.r * (0.7 + 0.6 * s.m.a); let bug = step(0.988, cHash(floor(q / 0.012) + floor(seed * 90.0))) * smoothstep(0.3, 0.8, No.z) * smoothstep(0.008, 0.003, px) * dirt;
      alb = mix(alb, alb * vec3f(0.5, 0.46, 0.4) + dust * 0.12, clamp(grime.g * 0.9, 0.0, 1.0)); alb = mix(alb, alb * 0.28 + soot * 0.7, clamp(blown * 0.9 + bug, 0.0, 0.9)); alb = mix(alb, soot, clamp(grime.b * 1.5, 0.0, 0.88));
      let dull = clamp(blown * 0.5 + grime.g * 0.35 + grime.b, 0.0, 1.0); clear *= 1.0 - dull * 0.85; rough = mix(rough, 0.75, dull * 0.8); metal *= 1.0 - dull * 0.8;
    }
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
  if (wet > 0.03 && dist < 26.0 && m.soft < 0.3 && m.porous < 0.3) { let b = beads(q, px, wet, steep, time * step(0.01, sky.z)); n = mix(n, b.xy, b.z); rough = mix(rough, 0.05, b.z); f0 = mix(f0, max(f0 * 0.6, vec3f(0.025)), b.z); alb *= 1.0 - 0.12 * b.z; }

  // People, seats and walls under the cabin lamps, tubes in a bus. Little daylight gets in.
  let crowd = smoothstep(0.6, 1.0, lamps.z) * (1.0 - afloat);
  let reach = O + No * 0.25; let indoors = all(reach > low) && all(reach < high);
  if (indoors) { ao *= select(0.22, 0.5, afloat > 0.5); }
  if (indoors || coat == ${Coat.cloth}u || coat == ${Coat.skin}u) { lit += alb * mix(vec3f(1.0, 0.78 - 0.14 * crowd, 0.55 - 0.2 * crowd), vec3f(0.82, 1.0, 0.93), step(0.55, seed)) * (0.4 + 0.6 * clamp(up, 0.0, 1.0) + 0.25 * clamp(-up, 0.0, 1.0)) * mix(0.5, 1.0, open_) * (lamps.z * select(0.6, 1.35 - smoothstep(0.7, 1.0, abs(O.z * 2.0 - high.z - low.z) / max(high.z - low.z, 0.1)), indoors) * (1.0 + mix(20.0, 3.4, sky.x) * crowd) + lamps.x * 0.03); }

  // High above the roofs the city lights everything from below.
  if (afloat < 0.5) { let under = clamp(0.5 - 0.5 * up, 0.0, 1.0); lit += alb * vec3f(1.0, 0.64, 0.38) * 0.5 * under * sky.x * open_ * smoothstep(12.0, 45.0, P.y); }

  // Where the jets leave soot they also shine.
  lit += (alb + 0.03) * glow * lamps.y * blast.b * (1.0 - 0.7 * max(up, 0.0)) * 1.5;

  let o = normalize(No + T * n.x + B * n.y); let N = normalize(vec3f(dot(r0, o), dot(r1, o), dot(r2, o)));
  let gloss = smoothstep(0.42, 0.12, rough) * open_ * sky.x * max(afloat, smoothstep(6.0, 30.0, P.y));
  if (gloss > 0.01 && !indoors) { lit += cityLights(reflect(-V, N), afloat, noise, samp) * (f0 + (1.0 - f0) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0)) * gloss; }
  alb = clamp(alb, vec3f(0.002), vec3f(0.85)); let lost = 0.0009 * clamp(px / 0.004, 0.0, 6.0);
  return mat4x4f(vec4f(alb, metal), vec4f(N, clamp(sqrt(sqrt(pow(rough, 4.0) + lost)), 0.03, 1.0)), vec4f(min(lit, vec3f(160.0)), clamp(ao, 0.0, 1.0)), vec4f(mix(f0, alb, metal), select(-clear, m.soft, m.soft > 0.0)));
}
`,
  [vehicleWgsl],
);

/** Windows. Returns normal+rough, then tint, dirt, and breath on the inside of crowded cabins, then the city's lights in them. */
export const vehicleGlass = wgslFn(
  /* wgsl */ `
fn vehicleGlass(P: vec3f, V: vec3f, dist: f32, O: vec3f, No: vec3f, ox: vec3f, oy: vec3f, worn: vec4f, state: vec4f, cabin: f32, afloat: f32, r0: vec3f, r1: vec3f, r2: vec3f, sky: vec4f, time: f32, noise: texture_2d<f32>, samp: sampler) -> mat4x4f {
  let up = dot(r1, No); let a = abs(No); let side = a.x > max(a.y, a.z); let flat_ = a.y > max(a.x, a.z);
  let T = select(vec3f(1, 0, 0), vec3f(0, 0, 1), side); let B = select(vec3f(0, 1, 0), vec3f(0, 0, 1), flat_); let q = vec2f(dot(O, T), dot(O, B)); let qx = vec2f(dot(ox, T), dot(ox, B)); let qy = vec2f(dot(oy, T), dot(oy, B)); let px = max(length(qx), length(qy));
  let big = textureSampleGrad(noise, samp, q / 1.7 + state.x * 7.0, qx / 1.7, qy / 1.7); let runs = textureSampleGrad(noise, samp, q / vec2f(0.6, 2.6) + state.x * 3.0, qx / vec2f(0.6, 2.6), qy / vec2f(0.6, 2.6)).g;
  let wet = sky.y * smoothstep(-0.5, 0.2, up); let edge = smoothstep(0.75, 0.2, worn.x);
  let dirt = clamp(state.y * (0.05 + 0.2 * smoothstep(0.35, 0.8, big.r) + 0.25 * smoothstep(0.5, 0.9, runs) + 0.35 * edge) * (1.0 - 0.5 * wet), 0.0, 0.6);
  let b = beads(q, px, wet, smoothstep(0.85, 0.4, abs(up)), time * step(0.01, sky.z)); let wave = (big.rb - 0.5) * 0.012;
  let o = normalize(No + T * mix(wave.x, b.x, b.z) + B * mix(wave.y, b.y, b.z)); let N = normalize(vec3f(dot(r0, o), dot(r1, o), dot(r2, o)));
  // Drops have run through it, and somebody has wiped a patch.
  let trail = 1.0 - 0.8 * smoothstep(0.72, 0.86, textureSampleGrad(noise, samp, q / vec2f(0.6, 1.9) + state.x * 5.0, qx / vec2f(0.6, 1.9), qy / vec2f(0.6, 1.9)).g); let wiped = mix(0.6, 1.0, smoothstep(0.2, 0.6, big.r + 0.3 * edge));
  let breath = smoothstep(0.6, 1.0, cabin) * mix(0.1, 0.28, sky.y) * trail * wiped * (0.7 + 0.5 * edge) * (1.0 - 0.8 * b.z);
  let lights = cityLights(reflect(-V, N), afloat, noise, samp) * sky.x * max(afloat, smoothstep(6.0, 30.0, P.y));
  return mat4x4f(vec4f(N, mix(0.05 + dirt * 0.4, 0.04, b.z)), vec4f(select(mix(0.56, 0.2, smoothstep(0.6, 1.0, cabin)), 0.38, afloat > 0.5) + 0.1 * state.x, dirt, breath, 0.0), vec4f(lights, 0.0), vec4f(0));
}
`,
  [vehicleWgsl],
);

/** What of a triangle is really there: lettering, and the blur of turning blades. */
export const vehicleMask = wgslFn(
  /* wgsl */ `
fn vehicleMask(coat: u32, uv: vec2f, dx: vec2f, dy: vec2f, spin: f32, time: f32, dither: f32, art: texture_2d_array<f32>, samp: sampler) -> bool {
  if (coat == ${Coat.decal}u) { return textureSampleGrad(art, samp, uv, 0, dx, dy).a > 0.12 + 0.76 * dither; }
  if (coat == ${Coat.spin}u) {
    let p = uv * 2.0 - 1.0; let r = length(p); let turn_ = atan2(p.y, p.x) / 6.2831853 * 3.0; let sharp = abs(fract(turn_ + r * 0.12) - 0.5);
    let blade = smoothstep(0.075 + 0.05 * (1.0 - r), 0.05, sharp); let blur = 0.2 + 0.12 * sin((turn_ * 2.0 + time * 9.0) * 6.2831853) * r; return mix(blade, blur, clamp(spin, 0.0, 1.0)) * step(r, 1.0) > 0.04 + 0.92 * dither;
  }
  return true;
}
`,
);
