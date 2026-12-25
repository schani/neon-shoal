import { wgsl, wgslFn } from 'three/tsl';
import { Mat } from '../../geometry/meshWriter';
import { windowWgsl } from '../windows/windowWgsl';
import { commonWgsl } from './common';
import { decalWgsl, MARK_ARGS, MARKS } from './decals';
import { leafWgsl } from './leaf';
import { lightsWgsl } from './lights';
import { SCAN_ARGS, SCANS, texturedWgsl } from './textured';

const LEAVES = 'leaves: texture_2d_array<f32>, leavesS: sampler';
const LEAF_MASK = 'leafM: texture_2d_array<f32>';
const ART = 'signs: texture_2d<f32>, signsS: sampler, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler';

/**
 * Flat walls and roof slopes take their uv from the world, so that rooms join without a seam. The axes snap to the face's own
 * horizontal and slope, which also frees them from the noise of screen derivatives.
 */
const anchorWgsl = wgsl(
  /* wgsl */ `
fn anchored(f: Frag) -> Frag {
  var g = f;
  if (f.curved > 0.5 || abs(f.N.y) > 0.97) { return g; }
  let H = normalize(vec3f(f.N.z, 0.0, -f.N.x)); let U = cross(f.N, H); let c = dot(f.T, H); let s = dot(f.T, U);
  if (max(abs(c), abs(s)) < 0.985) { return g; }
  let along = abs(c) > abs(s); g.T = select(U * sign(s), H * sign(c), along); let b = select(H, U, along); g.B = b * select(-1.0, 1.0, dot(f.B, b) >= 0.0);
  g.uv = vec2f(dot(f.P, g.T), dot(f.P, g.B)); g.dx = vec2f(dot(f.px, g.T), dot(f.px, g.B)); g.dy = vec2f(dot(f.py, g.T), dot(f.py, g.B));
  return g;
}`,
  [commonWgsl],
);

/** Packs a surface into four columns: albedo + metal, normal + roughness, glow + occlusion, F0 + softness. */
const evaluate = (name: string, textures: string, body: string) => /* wgsl */ `
fn ${name}(P: vec3f, N: vec3f, V: vec3f, dist: f32, px: vec3f, py: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, tint: vec4f, data: vec4f, part: f32, restless: f32, sky: vec4f, clock: vec2f, open: f32, ${textures}) -> mat4x4f {
  let turnX = dpdx(N); let turnY = dpdy(N); let r1 = cross(py, N); let r2 = cross(N, px); let det = dot(px, r1); let s = select(-1.0, 1.0, det >= 0.0);
  let gu = r1 * dx.x + r2 * dy.x; let gv = r1 * dx.y + r2 * dy.y; let lu = length(gu); let lv = length(gv);
  var f: Frag;
  f.P = P; f.N = N; f.V = V; f.dist = dist; f.px = px; f.py = py; f.uv = uv; f.dx = dx; f.dy = dy;
  if (lu * lv > 1e-12) { f.T = gu / lu * s; f.B = gv / lv * s; f.scale = vec2f(abs(det) / lu, abs(det) / lv); }
  else { // No usable uv: project along the main axis.
    let a = abs(N); f.scale = vec2f(1);
    if (a.y > a.x && a.y > a.z) { f.T = vec3f(1, 0, 0); f.B = vec3f(0, 0, 1); } else if (a.x > a.z) { f.T = vec3f(0, 0, 1); f.B = vec3f(0, 1, 0); } else { f.T = vec3f(1, 0, 0); f.B = vec3f(0, 1, 0); }
    f.uv = vec2f(dot(P, f.T), dot(P, f.B)); f.dx = vec2f(dot(px, f.T), dot(px, f.B)); f.dy = vec2f(dot(py, f.T), dot(py, f.B));
  }
  f.curved = step(2e-3, (length(turnX) + length(turnY)) / max(length(px) + length(py), 1e-6)); f.open = open;
  f.tint = pow(max(tint.rgb, vec3f(0)), vec3f(2.2)); f.glow = tint.a; f.id = i32(round(data.x * 255.0)); f.seed = data.y; f.wear = data.z; f.ao = data.w; f.part = part; f.restless = restless;
  let e = Env(sky.x, sky.y, sky.z, sky.w, clock.x, clock.y);
  var o: Surf;
  ${body}
  return mat4x4f(vec4f(o.albedo, o.metal), vec4f(o.normal, o.rough), vec4f(o.glow, o.ao), vec4f(o.f0, o.soft));
}`;

/** Walls, roofs, clutter, windows and lights. */
export const citySurface = wgslFn(
  evaluate(
    'citySurface',
    `${SCANS}, ${ART}`,
    /* wgsl */ `switch (f.id) {
    case ${Mat.glass}: { o = curtainWall(f, e, rooms, roomsS, panes, panesS); }
    case ${Mat.window}: { o = windowPane(f, e, rooms, roomsS, panes, panesS); }
    case ${Mat.shopWindow}: { o = shopWindow(f, e, rooms, roomsS, panes, panesS); }
    case ${Mat.glassFrosted}: { o = frostedPane(f, e, rooms, roomsS, panes, panesS); }
    case ${Mat.glassBlock}: { o = glassBlock(f, e, rooms, roomsS, panes, panesS); }
    case ${Mat.glasshouse}: { o = glasshouse(f, e, panes, panesS); }
    case ${Mat.sign}: { o = signFace(f, e, signs, signsS); }
    case ${Mat.neon}: { o = neonTube(f, e); }
    case ${Mat.screen}: { o = ledScreen(f, e, signs, signsS); }
    default: { o = textured(anchored(f), e, ${SCAN_ARGS}); }
  }`,
  ),
  [commonWgsl, anchorWgsl, texturedWgsl, lightsWgsl, windowWgsl],
);

/** Leaf cards; anything else on them is an ordinary surface. */
export const foliageSurface = wgslFn(
  evaluate('foliageSurface', `${SCANS}, ${LEAVES}, ${LEAF_MASK}`, `if (f.id == ${Mat.leaf}) { o = leafFace(f, e, leaves, leavesS, leafM); } else { o = textured(anchored(f), e, ${SCAN_ARGS}); }`),
  [commonWgsl, anchorWgsl, texturedWgsl, leafWgsl],
);

/** Marks over other surfaces; the last component is their opacity. */
export const decalSurface = wgslFn(evaluate('decalSurface', MARKS, `o = decalFace(f, e, ${MARK_ARGS});`), [commonWgsl, decalWgsl]);

export const foliageMask = wgslFn(
  /* wgsl */ `
fn foliageMask(uv: vec2f, dx: vec2f, dy: vec2f, data: vec4f, dither: f32, ${LEAVES}) -> bool {
  if (i32(round(data.x * 255.0)) != ${Mat.leaf}) { return true; }
  return leafKeep(uv, dx, dy, data.y, dither, leaves, leavesS);
}`,
  [leafWgsl],
);

/** Light added by a hologram, premultiplied. */
export const holoGlow = wgslFn(
  /* wgsl */ `
fn holoGlow(P: vec3f, N: vec3f, V: vec3f, dist: f32, uv: vec2f, dx: vec2f, dy: vec2f, scale: vec2f, tint: vec4f, data: vec4f, sky: vec4f, time: f32, reflected: vec3f, signs: texture_2d<f32>, signsS: sampler) -> vec3f {
  let id = i32(round(data.x * 255.0)); let seed = data.y; let c = pow(max(tint.rgb, vec3f(0)), vec3f(2.2)); let nv = abs(dot(N, V)); let night = mix(0.5, 1.0, sky.x);
  if (id == ${Mat.glass}) { return reflected * (0.05 + 0.95 * pow(1.0 - nv, 5.0)) + c * (0.05 + tint.a) * (0.6 + 0.4 * (1.0 - nv)); }
  let beat = 1.0 - 0.75 * step(0.965, cH1(floor(time * 9.0) + seed * 71.0)); let far = smoothstep(20.0, 90.0, dist);
  let lines = mix(0.62 + 0.38 * smoothstep(0.25, 0.6, abs(fract(P.y * 14.0 - time * 1.1) - 0.5) * 2.0), 0.85, far); let sweep = 1.0 + 0.9 * smoothstep(0.93, 1.0, fract(P.y * 0.16 - time * 0.22 + seed));
  let k = cGlow(c, (0.12 + tint.a * tint.a * 32.0) * 0.5) * beat * night;
  if (id == ${Mat.sign}) { let s = textureSampleGrad(signs, signsS, uv, dx, dy); return k * lines * sweep * ((s.r + s.g) * 1.3 + s.b * 0.35 + s.a * 0.22); }
  if (id == ${Mat.screen}) {
    let asp = scale.x / max(scale.y, 1e-3); let slot = seed * 9.999; let edge = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x) * asp, min(uv.y, 1.0 - uv.y)));
    return max(programme(i32(slot), (uv * 2.0 - 1.0) * vec2f(asp, 1.0), asp, c / max(max(c.r, c.g), max(c.b, 1e-3)), companion(c, fract(slot)), fract(slot), Env(sky.x, sky.y, sky.z, sky.w, time, 0.0), max(length(dx), length(dy)) * 2.0, signs, signsS), vec3f(0)) * lines * sweep * beat * night * edge * (0.12 + tint.a * tint.a * 32.0) * 0.3;
  }
  return k * lines * sweep * (0.22 + 1.5 * pow(1.0 - nv, 2.5));
}`,
  [commonWgsl, lightsWgsl],
);
