import { wgsl } from 'three/tsl';
import { DAYTIME } from '../../globals';
import { linear } from '../../geometry/meshWriter';
import { commonWgsl } from '../wgsl/common';
import { LETTER_REACH, LETTER_SIZE, PAGES } from './letters';
import { SIGN_LAYERS } from './signs';
import { INKS } from './typeset';

/** Signs and bare tubes. Emission 1 is a white lit sign face at glow 0.42: 560 nits. */
export const signWgsl = wgsl(
  /* wgsl */ `
/** Steady for most seeds; the top of the range blinks, stutters or dies for a moment. */
fn signBeat(seed: f32, time: f32) -> f32 {
  let h = cH1(seed * 7.3);
  if (seed > 0.95) { return 0.15 + 0.85 * step(0.45, cH1(floor(time * 14.0) + h * 91.0)) * step(0.3, cH1(floor(time * 0.8) + h * 17.0)); }
  if (seed > 0.9) { return 0.12 + 0.88 * smoothstep(0.45, 0.5, abs(fract(time * (0.12 + 0.15 * h) + h) - 0.5) * 2.0); }
  return (0.75 + 0.35 * h) * (1.0 - 0.65 * step(0.985, cH1(floor(time * 11.0) + h * 53.0)) * step(0.85, h));
}

const INKS = array<vec3f, ${INKS.length}>(${INKS.map((c) => `vec3f(${linear(c).map((v) => v.toFixed(4)).join(', ')})`).join(', ')});

/** One piece of a sign set by typeset.ts. The texture holds the distance to the outline of its letter, and everything follows from that: vinyl, raised letters, tubes, paint. */
fn setSign(f: Frag, e: Env, page: i32, at: vec2f, letters: texture_2d_array<f32>, lettersS: sampler) -> Surf {
  let bits = i32(round(f.seed * 255.0)); let kind = (bits >> 4u) & 3; var ink = INKS[bits & 15]; var board = f.tint; if ((bits & 64) != 0) { board = ink; ink = f.tint; }
  let layer = ${SIGN_LAYERS} + page; let scale = max(f.scale, vec2f(1e-4)); let unit = min(scale.x, scale.y) * ${((2 * LETTER_REACH) / LETTER_SIZE).toFixed(6)}; let em = unit * ${(LETTER_SIZE / 8 / 2 / LETTER_REACH).toFixed(3)};
  let fw = vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))) * scale; let px = max(max(fw.x, fw.y), 1e-5);
  let d = (textureSampleGrad(letters, lettersS, at, layer, f.dx, f.dy).x - 0.5) * unit; let cover = clamp(0.5 + d / px, 0.0, 1.0);
  let side = vec2f(f.P.x * f.N.z - f.P.z * f.N.x, f.P.y); let patchy = noiseSlope(side * vec2f(1.9, 1.1) + f.part * 91.0).x; let runs = noiseSlope(vec2f(side.x * 13.0, side.y * 1.3) + f.part * 37.0).x; let grime = f.wear * (0.25 + 0.75 * runs * patchy);
  let own = cH1(f.part * 7.7); let beat = signBeat(select(own * 0.88, 0.91 + 0.09 * own, bits >= 128), e.time); let power = f.glow * f.glow * 32.0 * cBurn(e.night, select(${DAYTIME.face}, ${DAYTIME.neon}, kind == 2)) * beat * step(0.004, f.glow);
  var o: Surf; o.normal = f.N; o.metal = 0.0; o.ao = f.ao; o.f0 = vec3f(0.045); o.soft = 0.0; o.rough = 0.24 + 0.3 * grime;
  // Light on the board round a letter ends before the letter's box does; beyond it the whole board has the same faint wash.
  let cells = select(vec2f(8.0), vec2f(4.0, 16.0), page == ${PAGES.indexOf('print')}); let cell = floor(at * cells); let side_ = (0.5 - abs(at * cells - cell - 0.5)) / cells;
  let reach = clamp(1.0 + d / (0.05 * em), 0.0, 1.0); let halo = reach * reach * smoothstep(0.0, ${(3 / 1024).toFixed(5)}, min(side_.x, side_.y)); let gas = ink / max(max(ink.r, ink.g), max(ink.b, 1e-3)); let wash = gas * gas * 0.008 * (0.5 + patchy);
  if (kind == 0) {
    // Acrylic over fluorescent tubes that have aged each in its way.
    let tubes = (0.55 + 0.6 * patchy) * (1.0 - 0.3 * grime) * mix(1.0, 0.62, cLum(board)); o.glow = mix(board, ink, cover * 0.97) * tubes * power; o.albedo = mix(board, ink, cover) * 0.7 * (1.0 - 0.45 * grime);
  } else if (kind == 1) {
    // Boxes of sheet metal with a lit face, standing off the board and lighting it.
    let deep = min(0.05, em * 0.12); let lean = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(dot(f.V, f.N), 0.3) * deep; let slide = lean * min(1.0, 0.04 * em / max(length(lean), 1e-5)) / scale; let low = (cell + 0.02) / cells; let high = (cell + 0.98) / cells; var wall = 0.0;
    if (px < 0.02) { let behind = (textureSampleLevel(letters, lettersS, clamp(at + slide, low, high), layer, 0.0).x - 0.5) * unit; let half_ = (textureSampleLevel(letters, lettersS, clamp(at + slide * 0.5, low, high), layer, 0.0).x - 0.5) * unit; wall = clamp(0.5 + max(half_, behind) / px, 0.0, 1.0) * (1.0 - cover); }
    let rim = smoothstep(0.0, 0.05 * em, d); o.glow = (ink * (cover * 1.7 * (0.7 + 0.3 * rim) + (1.0 - cover) * (1.0 - wall) * halo * 0.12 + wall * 0.05) + wash) * power;
    o.albedo = mix(mix(board * (1.0 - 0.5 * grime), vec3f(0.09), wall), ink * 0.5 + 0.1, cover); o.rough = mix(0.45, 0.25, cover);
  } else if (kind == 2) {
    // Bent glass round the painted letter.
    let gauge = clamp(em * 0.045, 0.004, 0.013); let line = abs(d - gauge * 0.6); let tube = cBar(line, gauge, px); let core = smoothstep(gauge * 0.55, 0.0, line) * smoothstep(gauge * 1.5, gauge * 0.4, px);
    o.glow = (mix(gas * gas, vec3f(1.0), 0.65 * core) * tube * 7.0 + gas * gas * 0.25 * exp(-line / (0.05 * em + 0.01)) * halo + wash) * power; o.albedo = mix(mix(board * (1.0 - 0.4 * grime), ink * 0.3, cover), vec3f(0.3), tube * step(f.glow, 0.004)); o.rough = mix(0.5, 0.12, tube);
  } else {
    // Enamel that chips from its edges and fades, or dye in cloth.
    let woven = f32(bits >= 128); let chip = (1.0 - woven) * smoothstep(0.62, 0.72, noiseSlope(side * 17.0 + f.part * 53.0).x * 0.55 + patchy * 0.5 * f.wear + 0.1 * exp(-abs(d) / 0.02)); let old = cover * (1.0 - chip * 0.85); let faded = mix(board, vec3f(cLum(board)) * vec3f(1.05, 1.0, 0.9), 0.35 * f.wear);
    o.glow = vec3f(0); o.albedo = mix(faded * (0.85 + 0.3 * patchy), mix(ink, vec3f(cLum(ink)), 0.2 * f.wear), old) * 0.72 * (1.0 - 0.5 * grime); o.rough = mix(0.42 + 0.3 * grime, 0.95, woven);
  }
  o.rough = mix(o.rough, 0.1, e.wet * 0.55); o.albedo *= mix(1.0, 0.75, e.wet * o.rough); return o;
}

fn signFace(f: Frag, e: Env, art: texture_2d_array<f32>, artS: sampler, relief: texture_2d_array<f32>, reliefS: sampler) -> Surf {
  let layer = i32(floor(f.uv.x * 0.5)); let at = vec2f(f.uv.x - f32(layer) * 2.0, f.uv.y); var uv = at;
  if (layer >= ${SIGN_LAYERS}) { return setSign(f, e, layer - ${SIGN_LAYERS}, at, relief, reliefS); }
  let close = smoothstep(18.0, 9.0, f.dist); let nv = max(dot(f.V, f.N), 0.0);
  if (close > 0.0 && nv > 0.02) {
    // Letters and tubes stand off the board: walk along the view ray until it meets one of them.
    let slide = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(nv, 0.28) * 0.045 * close / max(f.scale, vec2f(1e-3));
    let lod = max(log2(max(length(f.dx), length(f.dy)) * 1024.0), 0.0);
    var gap0 = 1.0 - textureSampleLevel(relief, reliefS, at, layer, lod).z;
    for (var i = 1; i <= 12 && gap0 > 0.01; i++) {
      let t = f32(i) / 12.0; let gap = 1.0 - textureSampleLevel(relief, reliefS, at + slide * t, layer, lod).z - t;
      if (gap <= 0.0) { uv = at + slide * (t - (1.0 - gap0 / max(gap0 - gap, 1e-4)) / 12.0); break; }
      gap0 = gap;
    }
  }
  let s = textureSampleGrad(art, artS, uv, layer, f.dx, f.dy); let r = textureSampleGrad(relief, reliefS, uv, layer, f.dx, f.dy);
  let power = f.glow * f.glow * 32.0 * cBurn(e.night, ${DAYTIME.face}) * signBeat(f.seed, e.time) * step(0.004, f.glow);
  let slope = (r.xy * 2.0 - 1.0) * smoothstep(40.0, 12.0, f.dist) * 1.4;
  var o: Surf;
  o.glow = s.rgb * s.a * s.a * 8.0 * power;
  o.albedo = s.rgb * mix(0.85, 0.6, e.wet * r.w) * (1.0 - 0.3 * f.wear * step(f.glow, 0.004));
  o.normal = normalize(f.N + f.T * slope.x + f.B * slope.y);
  o.metal = 0.0; o.rough = mix(max(r.w, 0.07), 0.12, e.wet * 0.55); o.ao = f.ao * mix(0.75, 1.0, r.z); o.f0 = vec3f(0.045); o.soft = 0.0;
  return o;
}

/** Glass tube or LED strip. In a tube the gas burns white, and shows its colour where the glass turns away. */
fn neonTube(f: Frag, e: Env) -> Surf {
  let nv = max(dot(f.N, f.V), 0.0); let power = max(f.glow * f.glow * 32.0, 1.2) * cBurn(e.night, ${DAYTIME.neon}) * signBeat(f.seed, e.time);
  let c = f.tint / max(max(f.tint.r, f.tint.g), max(f.tint.b, 1e-3)); let core = mix(0.45, smoothstep(0.35, 0.8, nv), smoothstep(30.0, 8.0, f.dist));
  var o: Surf;
  o.glow = mix(c * c, mix(c, vec3f(1), mix(0.7, 0.5, f.curved)), core) * power * (0.55 + mix(0.6, 1.7, f.curved) * core);
  o.albedo = f.tint * 0.2 + 0.02; o.metal = 0.0; o.normal = f.N; o.rough = 0.1; o.ao = f.ao; o.f0 = vec3f(0.045); o.soft = 0.0;
  return o;
}
`,
  [commonWgsl],
);
