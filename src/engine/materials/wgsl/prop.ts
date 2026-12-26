import { wgsl, wgslFn } from 'three/tsl';
import { DAYTIME } from '../../globals';
import { commonWgsl } from './common';
import { waterWgsl } from './water';

const set = (n: string): string => ['c', 'n', 'm'].map((k) => `${k}${n}: texture_2d_array<f32>`).join(', ');
const read = (n: string): string => `c = textureSampleGrad(c${n}, samp, uv, layer, dx, dy); nm = textureSampleGrad(n${n}, samp, uv, layer, dx, dy).xy; m = textureSampleGrad(m${n}, samp, uv, layer, dx, dy);`;

/**
 * A scanned model: its own pictures, repainted, soiled and wetted like the city around it.
 * a: model | mode << 10 | seed << 14 | wear << 22, tint, layer | large << 8 | kind << 11.
 * b: paint colour as rgb10 of square roots, lamp red and green, lamp blue and glow as halves.
 * b.w: share of daylight 0..255; more on a far tree's card (see propView), whose pictures hold it.
 * Kinds: 0 solid, 1 glass, 2 leaf, 3 bulb, 4 wire, 5 lit picture. Returns the same four columns as the city's surfaces.
 */
const surface = /* wgsl */ `
fn propSurface(P: vec3f, N0: vec3f, V: vec3f, dist: f32, px: vec3f, py: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, nx: vec3f, ny: vec3f, a: vec3u, b: vec4u, restless: f32, sky: vec4f, clock: vec2f, open: f32, samp: sampler, ${set('A')}, ${set('B')}) -> mat4x4f {
  let e = Env(sky.x, sky.y, sky.z, sky.w, clock.x, clock.y);
  // The side that faces the viewer, whichever way the triangle was wound.
  let face = cross(px, py); var N = normalize(N0); if (dot(N, face) * dot(V, face) < 0.0) { N = -N; }
  let kind = (a.z >> 11u) & 7u; let layer = i32(a.z & 255u); let seed = f32((a.x >> 14u) & 255u) / 255.0; let wear = f32(a.x >> 22u) / 255.0; let mode = (a.x >> 10u) & 15u;
  let tint = pow(vec3f(f32((a.y >> 16u) & 255u), f32((a.y >> 8u) & 255u), f32(a.y & 255u)) / 255.0, vec3f(2.2)); let tinted = (a.y & 0xffffffu) != 0xffffffu;
  let last = unpack2x16float(b.z); let glow = last.y; let lamp = vec3f(unpack2x16float(b.y), last.x); let power = max(lamp.r, max(lamp.g, lamp.b));
  var on = glow * select(1.0, cBurn(e.night, ${DAYTIME.face}), mode == 1u || mode == 2u || kind == 3u);
  if (mode == 2u || restless > 0.5) { on *= 1.0 - 0.85 * step(0.55, cH1(floor(e.time * 13.0) + seed * 91.0)) * step(0.45, cH1(floor(e.time * 0.9) + seed * 17.0)); }
  let shine = cGlow(select(lamp, tint, tinted), power * on);
  let nv = max(dot(N, V), 0.0);

  if (kind == 1u) {
    let f = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
    return mat4x4f(vec4f(vec3f(0.02), 0.0), vec4f(N, 0.05), vec4f(shine * 0.06, 1.0), vec4f(vec3f(max(0.04, f * 0.5)), 0.0));
  }
  var c: vec4f; var nm: vec2f; var m: vec4f;
  if ((a.z & 256u) != 0u) { ${read('A')} } else { ${read('B')} }
  let leaf = kind == 2u; var ao = m.r; var rough = m.g; var metal = select(m.b, 0.0, leaf); let soft = select(0.0, m.b, leaf);
  var alb = c.rgb;

  // Tint replaces the paint and keeps its scratches and dirt.
  if (tinted && power * glow == 0.0) {
    let ref_ = vec3f(f32(b.x & 1023u), f32((b.x >> 10u) & 1023u), f32((b.x >> 20u) & 1023u)) / 1023.0; let r2 = max(ref_ * ref_, vec3f(0.004));
    let paint = clamp(m.a / 0.45, 0.0, 1.0) * step(m.a, 0.5); let shade = clamp(alb / r2, vec3f(0.0), vec3f(2.2));
    alb = mix(alb, tint * mix(vec3f(cLum(shade)), shade, 0.35), paint);
  }
  alb *= 0.92 + 0.16 * cH1(seed * 13.7 + 0.3);
  if (leaf) { let h = cHash2(vec2f(seed * 255.0, f32(a.z & 255u))); alb *= mix(vec3f(1), vec3f(1.25, 1.02, 0.6), (h.x - 0.3) * 0.5) * (0.85 + 0.3 * h.y); }
  let day = select(f32(b.w & 255u) / 255.0, 1.0, b.w > 255u); ao *= day; alb *= pow(0.6 + 0.4 * day, 2.2);

  // Dirt: in crevices, in blotches, from the ground up.
  let g = P * 1.7 + seed * 31.0; let blotch = cNoise(g) * 0.6 + cNoise(g * 3.7) * 0.4;
  let grime = clamp((1.0 - ao) * 1.5 + smoothstep(0.35, 0.95, blotch) * 0.75, 0.0, 1.0) * wear * select(0.75, 0.25, leaf);
  alb = mix(alb, mix(vec3f(0.055, 0.045, 0.034), alb * 0.45, 0.45), grime); rough = mix(rough, 0.85, grime * 0.7); metal *= 1.0 - grime * 0.7;
  let dust = smoothstep(0.55, 0.95, N.y) * wear * (0.3 + 0.7 * blotch) * (1.0 - e.wet) * 0.35; alb = mix(alb, vec3f(0.2, 0.18, 0.15), dust); rough = mix(rough, 0.95, dust);
  // Dark and wet up to the last high water, overgrown with weed further down.
  if (P.y < 0.8 && !leaf) {
    let tide = P.y + (blotch - 0.5) * 0.4; let soaked = smoothstep(0.52, 0.36, tide); let weed = smoothstep(0.36, 0.06, tide) * 0.92;
    alb = mix(alb * (1.0 - 0.78 * soaked), vec3f(0.021, 0.026, 0.009) * (0.5 + blotch), weed); rough = mix(mix(rough, 0.6, soaked), 0.95, smoothstep(0.06, -0.02, P.y));
  }

  // Tangent frame from the pixel's own derivatives; v runs down the picture.
  let r1 = cross(py, N); let r2_ = cross(N, px); let s = select(-1.0, 1.0, dot(px, r1) >= 0.0);
  let gu = r1 * dx.x + r2_ * dy.x; let gv = r1 * dx.y + r2_ * dy.y; let k = s * inverseSqrt(max(max(dot(gu, gu), dot(gv, gv)), 1e-20));
  var n = (nm * 2.0 - 1.0) * vec2f(1.0, -1.0);

  // Water: darker pores, a film where rain lands, drops on what faces the sky.
  let porous = (1.0 - metal) * smoothstep(0.3, 0.75, rough) * select(1.0, 0.25, leaf); let up = N.y;
  let wet = e.wet * mix(0.25, 1.0, open) * select(0.45, 1.0, up > 0.7) * smoothstep(-0.5, 0.1, up);
  alb *= mix(vec3f(1), mix(vec3f(0.5), vec3f(1), alb * 0.35), wet * porous); rough = mix(rough, min(rough, mix(0.16, 0.42, porous)), wet * 0.85);
  if (up > 0.85 && !leaf && wet > 0.02 && open > 0.1) {
    let pool = smoothstep(0.45, 0.6, blotch + (e.wet - 0.75) * 0.5 - (1.0 - ao) * 0.2) * smoothstep(0.85, 0.97, up) * smoothstep(0.05, 0.5, wet) * open;
    n *= 1.0 - pool; rough = mix(rough, 0.05, pool); if (pool > 0.0) { n += puddleSlope(P.xz, dist, e.time, e.rain) * pool; }
  }
  let nz = sqrt(max(0.05, 1.0 - dot(n, n))); var normal = normalize((gu * n.x + gv * n.y) * k + N * nz);
  if (leaf) { normal = normalize(normal + vec3f(0.0, 0.35, 0.0)); }
  // Curved faces smaller than a pixel would sparkle.
  rough = sqrt(min(1.0, rough * rough + min(0.25, 0.5 * (dot(nx, nx) + dot(ny, ny)))));

  let lit = clamp((m.a - 0.549) / 0.451, 0.0, 1.0); var light = vec3f(0);
  if (kind == 3u) { light = shine * (0.45 + 0.55 * nv); alb = mix(alb, vec3f(0.6), 0.5); } else if (kind == 5u) { light = cGlow(lamp, power * on) * c.rgb * lit * lit; } else { light = shine * lit * lit; }
  alb = clamp(alb, vec3f(0.0), vec3f(0.9)); rough = clamp(rough, 0.04, 1.0);
  return mat4x4f(vec4f(alb, metal), vec4f(normal, rough), vec4f(light, clamp(ao, 0.0, 1.0)), vec4f(mix(vec3f(0.04), alb, metal), soft));
}`;

const noiseWgsl = wgsl(
  /* wgsl */ `
fn cNoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f); let o = i.xy + i.z * vec2f(37.0, 17.0); let q = o + vec2f(37.0, 17.0);
  let a = mix(mix(cHash(o), cHash(o + vec2f(1, 0)), w.x), mix(cHash(o + vec2f(0, 1)), cHash(o + vec2f(1, 1)), w.x), w.y);
  let b = mix(mix(cHash(q), cHash(q + vec2f(1, 0)), w.x), mix(cHash(q + vec2f(0, 1)), cHash(q + vec2f(1, 1)), w.x), w.y);
  return mix(a, b, w.z);
}`,
  [commonWgsl],
);

const includes = [commonWgsl, waterWgsl, noiseWgsl];

export const propSurface = wgslFn(surface, includes);

/**
 * Picture coordinates of a far tree's turning card, which shows the scan from 12 sides at 5 heights, 8 tiles to a row
 * (tools/assets/props/trees.mjs). \`view\`: 1 << 31 | side | height << 4 | share of the next side << 8 | of the next height << 16.
 */
export const propView = wgslFn(/* wgsl */ `
fn propView(uv: vec2f, view: u32, dither: f32) -> vec2f {
  if (view < 0x80000000u) { return uv; }
  let share = smoothstep(vec2f(0.4), vec2f(0.6), vec2f(f32((view >> 8u) & 255u), f32((view >> 16u) & 255u)) / 255.0);
  let side = ((view & 15u) + select(0u, 1u, fract(dither * 5.3 + 0.17) < share.x)) % 12u; let height = ((view >> 4u) & 7u) + select(0u, 1u, fract(dither * 11.7 + 0.31) < share.y);
  let tile = height * 12u + side; return uv + vec2f(f32(tile % 8u), f32(tile / 8u)) / 8.0;
}`);

/** Whether a pixel of a cut-out belongs to it. \`dither\` is 0..1 noise; the top byte of \`fade\` dissolves one level into the next. */
export const propMask = wgslFn(/* wgsl */ `
fn propMask(uv: vec2f, dx: vec2f, dy: vec2f, a: vec3u, dither: f32, fade: u32, large: texture_2d_array<f32>, samp: sampler, small: texture_2d_array<f32>) -> bool {
  let kind = (a.z >> 11u) & 7u; let f = f32(fade & 127u) / 127.0; let d2 = fract(dither * 7.13 + 0.37);
  if (fade > 127u) { if (d2 < f) { return false; } } else if (fade > 0u && d2 >= f) { return false; }
  if (kind == 1u) { return dither < 0.34; }
  let layer = i32(a.z & 255u); var o: f32; if ((a.z & 256u) != 0u) { o = textureSampleGrad(large, samp, uv, layer, dx, dy).a; } else { o = textureSampleGrad(small, samp, uv, layer, dx, dy).a; } let blur = clamp(max(length(dx), length(dy)) * 1024.0 * 0.25, 0.08, 1.0);
  return clamp((o - 0.5) / blur + 0.5, 0.0, 1.0) > dither * 0.98 + 0.01;
}`);
