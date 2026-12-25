import { wgsl } from 'three/tsl';
import { DECALS } from '../../geometry/meshWriter';
import { MARK_SETS, MARK_SHEETS } from '../markSets';
import { PRINT_SHEETS } from '../prints';
import { commonWgsl } from './common';
import { waterWgsl } from './water';

const is = (...kinds: (typeof DECALS)[number][]): string => kinds.map((k) => DECALS.indexOf(k)).join(', ');

const SHEETS = DECALS.map((kind, i) => {
  if (kind === 'print') return `case ${i}: { return vec4f(${MARK_SHEETS}.0, ${PRINT_SHEETS}.0, 1.0, 0.0); }`;
  const { first, sheets, side, across } = MARK_SETS[kind === 'crossing' ? 'line' : kind];
  return `case ${i}: { return vec4f(${first}.0, ${sheets}.0, ${side}.0, ${across.toFixed(1)}); }`;
}).join('\n    ');

export const MARKS = 'scans: texture_2d_array<f32>, samp: sampler, marks: texture_2d_array<f32>, noise: texture_2d<f32>';
export const MARK_ARGS = 'samp, marks, noise';

/** Marks laid over a surface. Returns the mark as a surface of its own; softness carries its opacity. */
export const decalWgsl = wgsl(
  /* wgsl */ `
/** First sheet, sheets, variants per side, metres across. */
fn sheetOf(kind: i32) -> vec4f {
  switch (kind) {
    ${SHEETS}
    default: { return vec4f(0.0, 1.0, 1.0, 0.0); }
  }
}
fn decalFace(f: Frag, e: Env, samp: sampler, marks: texture_2d_array<f32>, noise: texture_2d<f32>) -> Surf {
  let sheet = sheetOf(f.id); let pick = cHash2(vec2f(f.seed * 911.7, 3.1)) * vec2f(sheet.y, sheet.z * sheet.z); var layer = i32(sheet.x + floor(pick.x)); let lying = f.N.y > 0.7;
  let size = max(f.scale, vec2f(1e-3)); var q = f.uv; var dx = f.dx; var dy = f.dy; var side = 1.0;
  var o: Surf; o.normal = f.N; o.rough = 0.82; o.f0 = vec3f(0.04); o.ao = 1.0; o.metal = 0.0; o.glow = vec3f(0); var fade = 1.0;
  if (f.id == ${is('print')}) {
    layer = i32(sheet.x + round(f.seed * 255.0));
  } else if (sheet.w > 0.0) {
    // Repeats sideways, at its own scale.
    let k = vec2f(size.x / sheet.w, select(1.0, size.y / sheet.w, f.id == ${is('line')} || f.id == ${is('crossing')})); q = q * k + vec2f(f.seed * 7.3, 0.0); dx *= k; dy *= k;
    let edge = min(f.uv.x, 1.0 - f.uv.x) * size.x;
    if (k.y == 1.0) { fade = smoothstep(0.0, min(0.35, size.x * 0.3), edge); } else { fade = smoothstep(0.0, 0.012, min(edge, min(f.uv.y, 1.0 - f.uv.y) * size.y)); }
  } else {
    if (f.id != ${is('poster')} && f.id != ${is('stickers')} && f.id != ${is('flyers')} && f.id != ${is('tag')} && f.id != ${is('stop')} && fract(pick.x) > 0.5) { q.x = 1.0 - q.x; dx.x = -dx.x; dy.x = -dy.x; side = -1.0; }
    let cell = vec2f(floor(pick.y) % sheet.z, floor(pick.y / sheet.z)); q = (clamp(q, vec2f(0.002), vec2f(0.998)) + cell) / sheet.z; dx /= sheet.z; dy /= sheet.z;
  }
  // Mortar on walls, bitumen on the ground.
  if (f.id == ${is('patch')}) { layer = i32(sheet.x) + select(0, 1, lying); }
  let t = textureSampleGrad(marks, samp, q, layer, dx, dy); var a = t.a; o.albedo = t.rgb * f.tint;
  let w = select(vec2f(dot(f.P, f.T), f.P.y), f.P.xz, lying); let wx = select(vec2f(dot(f.px, f.T), f.px.y), f.px.xz, lying); let wy = select(vec2f(dot(f.py, f.T), f.py.y), f.py.xz, lying);
  let big = textureSampleGrad(noise, samp, w / 4.3, wx / 4.3, wy / 4.3);
  // On a wall moss climbs from below.
  if (f.id == ${is('moss')} && !lying) { a *= smoothstep(0.75, 0.3, f.uv.y + (big.b - 0.5) * 0.8); }
  // Thickness of paper, tar and paint, close up.
  let thick = select(0.0, 1.0, f.id == ${is('poster')} || f.id == ${is('flyers')} || f.id == ${is('stickers')} || f.id == ${is('patch')} || f.id == ${is('crack')} || f.id == ${is('moss')}); var n = vec2f(0);
  if (thick > 0.0 && f.dist < 14.0) {
    let step_ = 1.5 / 1024.0; let h0 = cLum(t.rgb) * 0.5 + t.a; let tx = textureSampleGrad(marks, samp, q + vec2f(step_, 0.0), layer, dx, dy); let ty = textureSampleGrad(marks, samp, q + vec2f(0.0, step_), layer, dx, dy);
    n = -vec2f((cLum(tx.rgb) * 0.5 + tx.a - h0) * side, cLum(ty.rgb) * 0.5 + ty.a - h0) * 1.3 * smoothstep(14.0, 5.0, f.dist);
  }
  switch (f.id) {
    case ${is('crossing')}: { a *= step(0.5, fract(f.uv.x * size.x / 0.9 + 0.25)) * smoothstep(0.0, 0.012, min(f.uv.y, 1.0 - f.uv.y) * size.y); o.rough = 0.6; }
    case ${is('line', 'arrow', 'stop')}: { o.rough = 0.6; }
    case ${is('oil')}: { o.rough = 0.3; o.f0 = mix(vec3f(0.04), oilFilm(big.r + a * 0.5, max(dot(f.N, f.V), 0.0)) * 0.12, e.wet * smoothstep(0.2, 0.6, a) * 0.7); }
    case ${is('poster', 'flyers')}: { o.rough = 0.72; o.albedo *= 1.0 - 0.45 * e.wet * (0.4 + 0.6 * big.g); }
    case ${is('stickers')}: { o.rough = 0.35; }
    case ${is('print')}: { o.rough = 0.6; }
    case ${is('tag')}: { o.rough = 0.45; }
    case ${is('puddle')}: {
      a = smoothstep(0.42, 0.62, a + (e.wet - 0.75) * 0.8) * step(0.02, e.wet); o.albedo = vec3f(0.012); o.rough = 0.03; o.f0 = vec3f(0.022);
      let s = puddleSlope(f.P.xz, f.dist, e.time, e.rain); o.normal = normalize(f.N + vec3f(s.x, 0.0, s.y));
    }
    default: {}
  }
  if (f.id != ${is('puddle')}) { o.normal = normalize(f.N + f.T * n.x + f.B * n.y); let film = select(0.35, 0.95, lying) * (1.0 - exp(-e.wet * 4.0)) * f.open; o.rough = mix(o.rough, 0.24, film); o.albedo *= 1.0 - 0.3 * film; }
  o.soft = clamp(a * fade * f.glow, 0.0, 1.0);
  return o;
}
`,
  [commonWgsl, waterWgsl],
);
