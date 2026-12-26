import { wgsl, wgslFn } from 'three/tsl';
import { DROWNED, DUSK } from '../globals';
import { VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from '../gi/grid';
import type { N } from '../nodes';
import { LIFT } from './light';

/** World-space cells of the light lists. */
export const CELL_VOXELS = 2;
export const CELL = VOXEL * CELL_VOXELS;
export const CELLS_X = VOX_X / CELL_VOXELS;
export const CELLS_Y = VOX_Y / CELL_VOXELS;
export const CELLS_Z = VOX_Z / CELL_VOXELS;
export const CELL_COUNT = CELLS_X * CELLS_Y * CELLS_Z;
/** u16 per cell: how many lights, then their ids. */
export const CELL_SLOTS = 24;

/** Metres around a lamp that count as the room it hangs in: the voxel city knows houses only as solid blocks. */
export const INDOORS = 3;

export const MAX_LIGHTS = 8192;
/** The first ids belong to lights that move. */
export const MAX_MOVING = 64;
/** vec4 per light. */
export const LAMP_STRIDE = 6;
/** Columns of 12 m that hold a bit per moving light. */
export const COLUMNS = 24;
export const COLUMN = (VOX_X * VOXEL) / COLUMNS;
/** Where the columns start in the cell buffer, in u32. */
export const COLUMN_BASE = (CELL_COUNT * CELL_SLOTS) / 2;

export const MAX_SHADOWS = 32;
export const SHADOW_SIZE = 512;
/** Where the shadow cameras start in the lamp buffer: 5 vec4 each. */
export const SHADOW_BASE = MAX_LIGHTS * LAMP_STRIDE;
export const SHADOW_STRIDE = 5;

/** Edge of one light's tile in the veil atlas, and tiles per row. */
export const VEIL = 32;
export const VEIL_ROW = 128;

/** What a surface can be to a lamp; `cloth` is what people wear. */
export const KIND = { wall: 0, cloth: 1, skin: 2, hair: 3 } as const;
/** Roughness of oil on skin, as a share of the skin's. */
export const OIL = '0.65';

const v3 = (v: readonly number[]): string => `vec3f(${v.map((x) => x.toFixed(4)).join(', ')})`;

/**
 * Direct light of lamps. A lamp is six vec4:
 * 0 position, range · 1 radiance or intensity, kind (0 point, 1 spot, 2 rect, 3 tube) · 2 axis, cosine of the cone ·
 * 3 axis along, half width (radius of a point) · 4 half height (core of a spot), mode, seed, shadow slot + fade (-1 none) · 5 origin of the veil, spare.
 */
export const lampsWgsl = wgsl(/* wgsl */ `
const LAMP_PI = 3.14159265;

struct LampSurface { N: vec3f, V: vec3f, T: vec3f, B: vec3f, rough: f32, soft: f32, micro: f32, ltc: vec4f, lobe: vec2f }
/** diffuse, through: irradiance / π, normalised to a lamp of radiance or intensity 1. spec: scale and bias of F0. */
struct LampTerm { diffuse: f32, through: f32, spec: vec2f }

fn lampCell(P: vec3f) -> u32 {
  let c = clamp(vec3i(floor((P - ${v3(VOX_MIN)}) / ${CELL.toFixed(2)})), vec3i(0), vec3i(${CELLS_X - 1}, ${CELLS_Y - 1}, ${CELLS_Z - 1}));
  return u32(c.x + ${CELLS_X} * (c.y + ${CELLS_Y} * c.z)) * ${CELL_SLOTS / 2}u;
}
/** First word of the cell, how many of its lights to use (the strongest come first), and the moving lights of its column as bits. */
fn lampList(cells: ptr<storage, array<u32>, read>, P: vec3f, most: f32) -> vec4u {
  let at = lampCell(P);
  let c = vec2i(floor((P.xz - ${v3(VOX_MIN)}.xz) / ${COLUMN.toFixed(1)}));
  if (any(c < vec2i(0)) || any(c >= vec2i(${COLUMNS})) || P.y > ${(VOX_MIN[1] + VOX_Y * VOXEL).toFixed(1)}) { return vec4u(at, 0u, 0u, 0u); }
  let m = ${COLUMN_BASE}u + u32(c.x + ${COLUMNS} * c.y) * 2u;
  return vec4u(at, min((*cells)[at] & 0xffffu, u32(most)), (*cells)[m], (*cells)[m + 1u]);
}
fn lampTotal(list: vec4u) -> u32 { return list.y + countOneBits(list.z) + countOneBits(list.w); }
fn lampAt(cells: ptr<storage, array<u32>, read>, list: ptr<function, vec4u>, i: u32) -> u32 {
  if (i < (*list).y) { let k = i + 1u; return ((*cells)[(*list).x + k / 2u] >> ((k & 1u) * 16u)) & 0xffffu; }
  if ((*list).z != 0u) { let b = countTrailingZeros((*list).z); (*list).z &= (*list).z - 1u; return b; }
  let b = countTrailingZeros((*list).w); (*list).w &= (*list).w - 1u; return b + 32u;
}

/** Switched by the hour, or faulty. */
fn lampPower(mode: f32, seed: f32, night: f32, time: f32) -> f32 {
  let dusk = smoothstep(${DUSK.map((v) => v.toFixed(2)).join(', ')}, night); let on = mix(${DROWNED}, select(1.0, night, mode > 0.5), dusk);
  if (mode < 1.5 || (mode > 2.5 && mode < 3.5)) { return on; }
  let dip = clamp(sin(time * 1.9 + seed) * sin(time * 3.7 + seed * 1.7) * 2.5 - 0.4, 0.0, 1.0);
  return on * (1.0 - dip * (0.7 + 0.3 * sin(time * 50.0 + seed)));
}
/** The soft box beside a lamp (SOFTBOX) faces the street: what the lamp hangs on gets its own light only. more: strength of both over that. */
fn lampBeside(more: f32, d: f32) -> f32 { return mix(1.0 / more, 1.0, smoothstep(0.4, 3.0, d)); }
/** Web of light that moving water throws from a lamp below it; \`v\` leads back to the lamp. */
fn lampRipple(v: vec3f, time: f32) -> f32 {
  let p = v.xz / (0.3 * length(v) + abs(v.y)) * 6.0; let t = time * 0.9; let q = p + vec2f(sin(p.y * 1.3 + t), sin(p.x * 1.1 - t * 0.8)) * 0.9;
  let a = sin(q.x + 1.2 * sin(q.y * 0.9 - t * 0.7)) + sin(q.y * 1.15 + 1.1 * sin(q.x * 1.05 + t * 0.6));
  let b = sin(q.x * 0.8 - q.y * 0.9 + 1.3 * sin(q.x * 0.6 + t * 0.5)) + sin(q.x * 0.7 + q.y + 1.2 * sin(q.y * 0.8 - t * 0.9));
  let r = vec2f(1.0) - min(abs(vec2f(a, b)) * 0.75, vec2f(1)); return 0.45 + 1.5 * (r.x * r.x * r.x + r.y * r.y * r.y);
}
/** Inverse-square light ends smoothly at the lamp's range. */
fn lampWindow(d2: f32, range: f32) -> f32 { let q = d2 / (range * range); let w = clamp(1.0 - q * q, 0.0, 1.0); return w * w; }
/** Photometric profile of a spot: a soft rim around the shoulders of a street lantern (core 0) or the hot middle of a reflector bulb (1). */
fn lampCone(c: f32, outer: f32, core: f32) -> f32 {
  let k = clamp((c - outer) / max((1.0 - outer) * 0.45, 1e-3), 0.0, 1.0); let x = clamp((1.0 - c) / max(1.0 - outer, 1e-3), 0.0, 1.0);
  return k * k * (3.0 - 2.0 * k) * mix(0.85 + 0.35 * x, 0.06 + 0.94 * exp(-5.0 * x), core);
}

fn lampBasis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn lampFold(p: vec2f) -> vec2f { return (1.0 - abs(p.yx)) * select(vec2f(-1), vec2f(1), p >= vec2f(0)); }
/** Direction in the lamp's frame → 0..1 on its veil; one-sided lamps spend the whole tile on their front. */
fn lampOcta(v: vec3f, front: bool) -> vec2f {
  let z = select(v.z, max(v.z, 0.0), front);
  let p = v.xy / (abs(v.x) + abs(v.y) + abs(z));
  if (front) { return vec2f(p.x + p.y, p.x - p.y) * 0.5 + 0.5; }
  return select(lampFold(p), p, z >= 0.0) * 0.5 + 0.5;
}
fn lampOctaInv(uv: vec2f, front: bool) -> vec3f {
  let e = uv * 2.0 - 1.0;
  if (front) { let p = vec2f(e.x + e.y, e.x - e.y) * 0.5; return normalize(vec3f(p, 1.0 - abs(p.x) - abs(p.y))); }
  let z = 1.0 - abs(e.x) - abs(e.y);
  return normalize(vec3f(select(lampFold(e), e, z >= 0.0), z));
}
/** Buildings between a lamp and a point: distances to the first wall around the lamp, traced through the voxel city. */
fn lampVeil(veil: texture_2d<f32>, id: u32, range: f32, dir: vec3f, front: bool, origin: vec3f, P: vec3f, slack: f32) -> f32 {
  let q = P - origin; let d = length(q);
  let uv = lampOcta((q / max(d, 1e-3)) * lampBasis(dir), front) * ${VEIL}.0 - 0.5;
  let base = clamp(floor(uv), vec2f(0), vec2f(${VEIL - 2}.0)); let f = clamp(uv - base, vec2f(0), vec2f(1));
  let s = textureLoad(veil, vec2u(id % ${VEIL_ROW}u, id / ${VEIL_ROW}u) * ${VEIL}u + vec2u(base), 0);
  let lit = clamp((s * (range + 2.0) + slack - d) / 0.9, vec4f(0), vec4f(1));
  return mix(mix(lit.x, lit.y, f.x), mix(lit.z, lit.w, f.x), f.y);
}

/** Shadow map of a lamp near the camera: light that arrives, and how far the map can be trusted here. */
fn lampShadow(map: texture_depth_2d_array, mapS: sampler_comparison, lamps: ptr<storage, array<vec4f>, read>, slot: u32, P: vec3f, N: vec3f, nl: f32, size: f32, noise: vec2f, taps: u32) -> vec2f {
  let b = ${SHADOW_BASE}u + slot * ${SHADOW_STRIDE}u; let info = (*lamps)[b + 4u];
  let m = mat4x4f((*lamps)[b], (*lamps)[b + 1u], (*lamps)[b + 2u], (*lamps)[b + 3u]);
  var c = m * vec4f(P, 1.0);
  if (c.w <= info.x) { return vec2f(1, 0); }
  // info: near, far, tangent of the half angle.
  let texel = 2.0 * info.z * c.w / ${SHADOW_SIZE}.0;
  c = m * vec4f(P + N * (0.012 + texel * (1.0 + 2.0 * clamp(1.0 - nl, 0.0, 1.0))), 1.0);
  let q = c.xy / c.w; let edge = max(abs(q.x), abs(q.y));
  let trust = 1.0 - smoothstep(0.88, 0.995, edge); if (trust <= 0.0) { return vec2f(1, 0); }
  let uv = q * vec2f(0.5, -0.5) + 0.5; let z = c.w; let n = info.x; let f = info.y;
  let slant = info.z * info.z * vec2f(dot(N, vec3f(m[0].x, m[1].x, m[2].x)), dot(N, vec3f(m[0].y, m[1].y, m[2].y)));
  // Depth on the map over the plane of the surface, by texture coordinates.
  let k = min(dot(N, vec3f(m[0].w, m[1].w, m[2].w)) + dot(slant, q), -0.12); let tilt = n * f / ((n - f) * z * k) * vec2f(slant.x, -slant.y) * 2.0;
  let reach = clamp(size * 0.6 / (info.z * z), 2.0 / ${SHADOW_SIZE}.0, 0.05);
  let turn = noise.x * 6.2831853; var gap = 0.0; var found = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let r = sqrt((f32(i) + noise.y) / 4.0) * reach; let a = f32(i) * 2.39996323 + turn;
    let o = vec2f(cos(a), sin(a)) * r; let d = textureLoad(map, vec2u(clamp(uv + o, vec2f(0), vec2f(0.9999)) * ${SHADOW_SIZE}.0), slot, 0);
    let near = (f - (d - dot(tilt, o)) * (f - n)) / (n * f);
    if (d < 1.0 && near * (z - 0.04 - texel) > 1.0) { gap += 1.0 / near; found += 1.0; }
  }
  var lit = 1.0;
  if (found > 3.0 && edge < 0.8 && size * (z * found - gap) < gap * reach * info.z * z) { lit = 0.0; }
  else if (found > 0.0) {
    let zb = gap / found; let blur = clamp(size * (z - zb) / max(zb, 0.2) / (2.0 * info.z * z), 0.9 / ${SHADOW_SIZE}.0, 0.06);
    let zr = z - 0.012 - blur * 2.0 * info.z * z * 0.35; let depth = clamp(f * (zr - n) / (zr * (f - n)), 0.0, 1.0);
    var sum = 0.0;
    for (var i = 0u; i < taps; i++) {
      let r = sqrt((f32(i) + noise.y) / f32(taps)) * blur; let a = f32(i) * 2.39996323 + turn;
      let o = vec2f(cos(a), sin(a)) * r; sum += textureSampleCompareLevel(map, mapS, uv + o, slot, clamp(depth + dot(tilt, o), 0.0, 1.0));
    }
    lit = sum / f32(taps);
  }
  return vec2f(lit, trust);
}

/** The same without soft edges, for air and things light passes through. Negative where the map does not reach. */
fn lampSeen(map: texture_depth_2d_array, mapS: sampler_comparison, lamps: ptr<storage, array<vec4f>, read>, slot: u32, P: vec3f) -> f32 {
  let k = ${SHADOW_BASE}u + slot * ${SHADOW_STRIDE}u; let q = mat4x4f((*lamps)[k], (*lamps)[k + 1u], (*lamps)[k + 2u], (*lamps)[k + 3u]) * vec4f(P, 1.0);
  if (q.w <= (*lamps)[k + 4u].x || any(abs(q.xy) >= vec2f(q.w * 0.99))) { return -1.0; }
  return textureSampleCompareLevel(map, mapS, q.xy / q.w * vec2f(0.5, -0.5) + 0.5, slot, q.z / q.w);
}

fn lampEdge(a: vec3f, b: vec3f) -> vec3f {
  let x = dot(a, b); let y = abs(x);
  let v = (0.8543985 + (0.4965155 + 0.0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y);
  return cross(a, b) * select(0.5 * inverseSqrt(max(1.0 - x * x, 1e-7)) - v, v, x > 0.0);
}
/** Share of the cosine lobe covered by a quad, clipped at the horizon (Hill, Heitz: "Real-time area lighting"). */
fn lampQuad(a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> f32 {
  let n0 = normalize(a); let n1 = normalize(b); let n2 = normalize(c); let n3 = normalize(d);
  let f = lampEdge(n0, n1) + lampEdge(n1, n2) + lampEdge(n2, n3) + lampEdge(n3, n0); let l = length(f);
  return max((l * l + f.z) / (l + 1.0), 0.0);
}
/** Cosine lobe integrated along a line, clipped at the horizon (Heitz, Hill: "Linear-light shading with linearly transformed cosines"). */
fn lampLine(p1: vec3f, p2: vec3f) -> f32 {
  if (p1.z <= 0.0 && p2.z <= 0.0) { return 0.0; }
  var a = p1; var b = p2;
  if (a.z < 0.0) { a = (p1 * p2.z - p2 * p1.z) / (p2.z - p1.z); }
  if (b.z < 0.0) { b = (p2 * p1.z - p1 * p2.z) / (p1.z - p2.z); }
  let ab = b - a; let len = length(ab); if (len < 1e-5) { return 0.0; }
  let w = ab / len; let l1 = dot(a, w); let l2 = dot(b, w); let po = a - l1 * w; let d2 = max(dot(po, po), 1e-6); let d = sqrt(d2);
  let g = vec2f(l1, l2); let k = d * (d2 + g * g);
  let p = g / k + atan(g / d) / d2; let q = g * g / k;
  return max(((p.y - p.x) * po.z + (q.y - q.x) * w.z) / LAMP_PI, 0.0);
}

fn lampMicro(s: LampSurface, nl: f32) -> f32 { return clamp(nl + s.micro, 0.0, 1.0); }

/** Highlights on smooth surfaces are pictures of the lamp and show it as bright as it looks. more: strength of its light over that of others. */
fn lampTrue(more: f32, rough: f32) -> f32 { return mix(${(1 / LIFT).toFixed(4)} / more, 1.0, smoothstep(0.25, 0.6, rough)); }

/** GGX times the cosine for light from l: its height, its height in the middle of the highlight, and the Fresnel term. a: roughness squared. */
fn lampGgx(s: LampSurface, l: vec3f, a: f32) -> vec3f {
  let h = normalize(l + s.V); let nh = clamp(dot(s.N, h), 0.0, 1.0); let nv = clamp(dot(s.N, s.V), 1e-3, 1.0); let nl = clamp(dot(s.N, l), 0.0, 1.0);
  let g = nh * nh * (a * a - 1.0) + 1.0; let vis = 0.5 * nl / (LAMP_PI * max(mix(2.0 * nl * nv, nl + nv, a), 1e-3));
  return vec3f(vis * a * a / (g * g), vis / (a * a), pow(1.0 - clamp(dot(s.V, h), 0.0, 1.0), 5.0));
}
/** GGX highlight of a lamp seen as a sphere, times the cosine: scale and bias of F0, for intensity 1 at distance 1. */
fn lampLobe(s: LampSurface, v: vec3f, d: f32, radius: f32) -> vec2f {
  // The point of the sphere closest to the mirror ray stands in for all of it (Karis).
  let r = reflect(-s.V, s.N); let c = r * dot(v, r) - v; let near = normalize(v + c * clamp(radius / max(length(c), 1e-4), 0.0, 1.0));
  let a = max(s.rough * s.rough, 0.002); let g = lampGgx(s, near, a); let wide = a / clamp(a + radius / (2.0 * d), 0.0, 1.0);
  return vec2f(1.0 - g.z, g.z) * (g.x * wide * wide);
}
/** The same for a flat lamp or a tube of radiance 1. Each of its sides counts no further than the highlight is wide. */
fn lampPanel(s: LampSurface, v: vec3f, dir: vec3f, along: vec3f, half: vec2f, tube: bool) -> vec2f {
  let r = reflect(-s.V, s.N); let up = cross(dir, along); var at = vec2f(0);
  if (tube) { let k = dot(r, along); at.x = (dot(r, v) * k - dot(v, along)) / max(1.0 - k * k, 1e-3); }
  else { let q = r * (dot(v, dir) / min(dot(r, dir), -0.02)) - v; at = vec2f(dot(q, along), dot(q, up)); }
  at = clamp(at, -half, half); let near = v + along * at.x + up * at.y; let d2 = dot(near, near); let l = near * inverseSqrt(d2);
  let g = lampGgx(s, l, max(s.rough * s.rough, 0.002)); let k = dot(l, along); let side = sqrt(max(1.0 - k * k, 0.0025));
  let size = 2.0 * half * vec2f(side, select(max(-dot(l, dir), 0.0) / side, 1.0, tube)); let fill = size / sqrt(d2 + 1.4 * g.y * size * size);
  return vec2f(1.0 - g.z, g.z) * (g.x * fill.x * fill.y);
}
/** Skin shines twice: a broad sheen and a tight one from oil or rain. */
fn lampSheen(s: LampSurface, v: vec3f, d: f32, size: f32) -> vec2f {
  var broad = s; broad.rough = min(s.rough * 1.3, 1.0); var oil = s; oil.rough = s.rough * ${OIL};
  return lampLobe(broad, v, d, size) * 0.65 + lampLobe(oil, v, d, size) * 0.35;
}
/** Tangents of a surface that both sides of the picture agree on: level, and down the slope. */
fn lampFrame(n: vec3f) -> mat3x3f { let t = normalize(vec3f(n.z, 0, -n.x) + vec3f(1e-4, 0, 0)); return mat3x3f(t, cross(t, n), n); }
/** What a surface is, and how much of it; see \`defer\`. */
struct LampKind { x: u32, y: f32 }
fn lampKind(code: f32) -> LampKind { let k = min(u32(code * 4.0), 3u); return LampKind(k, clamp((code * 4.0 - f32(k) - 0.05) / 0.91, 0.0, 1.0)); }
/** Light wrapped around and let through. */
fn lampSoft(k: LampKind) -> f32 { return select(select(0.0, 0.35, k.x == ${KIND.hair}u), k.y, k.x < ${KIND.skin}u); }
/** Whether the highlight of a smooth surface can hold a lamp of this radius at all. */
fn lampCatches(s: LampSurface, l: vec3f, spread: f32) -> bool {
  let h = normalize(l + s.V); let c = max(dot(s.N, h), 1e-3); let a = s.rough * s.rough;
  return (1.0 - c * c) / (c * c) < pow(5.0 * a + spread + 0.03, 2.0);
}
/** One lamp out of the gathered picture. On the scale of a face it is a disc: size, and how much of it arrives by distance. */
struct LampPick { v: vec3f, d: f32, color: vec3f, kind: f32, dir: vec3f, size: f32, along: vec3f, fall: f32, half: vec2f, more: f32 }
fn lampPick(lamps: ptr<storage, array<vec4f>, read>, pick: f32, P: vec3f, clock: vec2f) -> LampPick {
  let at = u32(pick) * ${LAMP_STRIDE}u; let a = (*lamps)[at]; let b = (*lamps)[at + 1u]; let c = (*lamps)[at + 2u]; let h = (*lamps)[at + 3u]; let g = (*lamps)[at + 4u];
  let v = a.xyz - P; let d2 = dot(v, v); let d = max(sqrt(d2), 1e-3); let facing = -dot(v, c.xyz) / d; var aim = 1.0; var size = h.w; var fall = 1.0 / max(d2, h.w * h.w + 0.01);
  if (b.w > 0.5 && b.w < 1.5) { aim = lampCone(facing, c.w, g.x); }
  if (b.w > 1.5) { let k = dot(v, h.xyz) / d; let area = 4.0 * h.w * g.x * select(max(facing, 0.0), sqrt(max(1.0 - k * k, 0.0)), b.w > 2.5); fall = area / (d2 + area); size = sqrt(area) * 0.5; }
  return LampPick(v, d, b.rgb * (aim * lampPower(g.y, g.z, clock.x, clock.y) * lampWindow(d2, a.w) * fract(pick)), b.w, c.xyz, size, h.xyz, fall, vec2f(h.w, g.x), (*lamps)[at + 5u].w);
}
fn lampThrough(s: LampSurface, l: vec3f, nl: f32) -> f32 { return clamp(-nl, 0.0, 1.0) * s.soft * (0.5 + 1.5 * pow(clamp(-dot(s.V, l), 0.0, 1.0), 3.0)) / LAMP_PI; }

fn lampPoint(s: LampSurface, v: vec3f, d: f32, radius: f32) -> LampTerm {
  var o: LampTerm; let l = v / d; let nl = dot(s.N, l); let fall = 1.0 / max(d * d, radius * radius + 0.01);
  let wrap = clamp((nl + s.soft * 0.6) / (1.0 + s.soft * 0.6), 0.0, 1.0); let micro = lampMicro(s, nl);
  o.diffuse = fall * wrap * max(micro, s.soft) / LAMP_PI; o.through = fall * lampThrough(s, l, nl);
  if (nl > 0.0) { let k = lampLobe(s, v, d, radius) * fall; o.spec = min(k, vec2f(1.0 / (LAMP_PI * max(radius * radius, 1e-4)))) * micro; }
  return o;
}

/** Flat lamps and tubes from so far, or on so rough a surface, that their shape does not show. \`area\`: as seen from the surface. */
fn lampFar(s: LampSurface, l: vec3f, d: f32, nl: f32, area: f32, micro: f32) -> LampTerm {
  var o: LampTerm; let wrap = clamp((nl + s.soft * 0.6) / (1.0 + s.soft * 0.6), 0.0, 1.0); let fall = area / (d * d + area);
  o.diffuse = fall * wrap * max(micro, s.soft) / LAMP_PI; o.through = fall * lampThrough(s, l, nl);
  if (nl > 0.0) { o.spec = min(lampLobe(s, l * d, d, sqrt(area) * 0.5) * fall, vec2f(1)) * micro; }
  return o;
}

fn lampRect(s: LampSurface, v: vec3f, d: f32, dir: vec3f, along: vec3f, half: vec2f) -> LampTerm {
  let l = v / d; let nl = dot(s.N, l); let size = length(half); let area = 4.0 * half.x * half.y * max(-dot(l, dir), 0.0); let micro = max(lampMicro(s, max(nl, 0.0)), 0.3);
  let near = d < size * 3.0; let glossy = s.rough < 0.5 && lampCatches(s, l, size / d);
  if (!near && !glossy) { return lampFar(s, l, d, nl, area, micro); }
  var o: LampTerm; let ex = along * half.x; let ey = cross(dir, along) * half.y; let to = mat3x3f(s.T, s.B, s.N);
  let a = (v - ex - ey) * to; let b = (v + ex - ey) * to; let c = (v + ex + ey) * to; let e = (v - ex + ey) * to; let up = vec3f(0, 0, s.soft * 0.35 * d);
  o.diffuse = lampQuad(a + up, b + up, c + up, e + up) * max(micro, s.soft); o.through = area / (d * d + area) * lampThrough(s, l, nl);
  let m = mat3x3f(vec3f(s.ltc.x, 0, s.ltc.y), vec3f(0, 1, 0), vec3f(s.ltc.z, 0, s.ltc.w));
  o.spec = s.lobe * lampQuad(m * a, m * b, m * c, m * e) * micro;
  return o;
}

fn lampTube(s: LampSurface, v: vec3f, d: f32, along: vec3f, half: f32, radius: f32) -> LampTerm {
  let l = v / d; let nl = dot(s.N, l); let k = dot(l, along); let area = 4.0 * half * radius * sqrt(max(1.0 - k * k, 0.0)); let micro = max(lampMicro(s, max(nl, 0.0)), 0.3);
  let near = d < half * 3.0; let glossy = s.rough < 0.5 && lampCatches(s, l, half / d);
  if (!near && !glossy) { return lampFar(s, l, d, nl, area, micro); }
  var o: LampTerm; let to = mat3x3f(s.T, s.B, s.N); let a = (v - along * half) * to; let b = (v + along * half) * to; let up = vec3f(0, 0, s.soft * 0.35 * d);
  o.diffuse = min(lampLine(a + up, b + up) * radius, 1.0) * max(micro, s.soft); o.through = area / (d * d + area) * lampThrough(s, l, nl);
  let t = s.ltc; let m = mat3x3f(vec3f(t.x, 0, t.y), vec3f(0, 1, 0), vec3f(t.z, 0, t.w)); let n = normalize(cross(a, b)); let det = t.x * t.w - t.y * t.z;
  let w = 1.0 / max(length(vec3f((t.w * n.x - t.y * n.z) / det, n.y, (t.x * n.z - t.z * n.x) / det)), 1e-4);
  o.spec = s.lobe * min(lampLine(m * a, m * b) * radius * w, 1.0) * micro;
  return o;
}
`);

export const BUFFERS = 'lamps: ptr<storage, array<vec4f>, read>, cells: ptr<storage, array<u32>, read>, veil: texture_2d<f32>';
export const SHADOWS = 'map: texture_depth_2d_array, mapS: sampler_comparison';

/** Reads the head of a lamp and drops it when it cannot reach P. Leaves v, d2, front, a … e, slot, fade and power in scope. */
export const head = (reach: string): string => /* wgsl */ `
    let id = lampAt(cells, &list, i); let at = id * ${LAMP_STRIDE}u;
    let a = (*lamps)[at]; let v = a.xyz - P; let d2 = dot(v, v);
    if (d2 > ${reach}) { continue; }
    let b = (*lamps)[at + 1u]; let c = (*lamps)[at + 2u]; let front = b.w > 0.5 && b.w < 2.5; let d = max(sqrt(d2), 1e-3);
    let g = (*lamps)[at + 4u]; var aim = 1.0; let facing = -dot(v, c.xyz) / d;
    if (b.w > 0.5 && b.w < 1.5) { aim = lampCone(facing, c.w, g.x); } else if (b.w > 1.5 && b.w < 2.5) { aim = step(0.0, facing); }
    if (aim <= 0.0) { continue; }
    var gain = aim * lampPower(g.y, g.z, clock.x, clock.y) * lampWindow(d2, a.w); let h = (*lamps)[at + 3u];
    if (g.y > 2.5 && g.y < 3.5) { gain *= lampRipple(v, clock.y); }
    let slot = i32(floor(g.w)); let fade = fract(g.w) * 1.002;`;

/**
 * Everything lamps do to a surface, in one go: for what is not lit from the gathered picture. Columns: diffuse irradiance / π ·
 * specular radiance · light let through, / π.
 */
export const surfaceLamps = wgslFn(
  /* wgsl */ `
fn surfaceLamps(P: vec3f, N: vec3f, V: vec3f, rough: f32, f0: vec3f, soft: f32, micro: f32, ltc: vec4f, lobe: vec4f, clock: vec3f, ${BUFFERS}, ${SHADOWS}) -> mat3x3f {
  var s: LampSurface; s.N = N; s.V = V; s.rough = rough; s.soft = soft; s.micro = micro; s.ltc = ltc; s.lobe = vec2f(lobe.x - lobe.y, lobe.y);
  let flat = V - N * dot(V, N); let fl = length(flat); s.T = select(lampBasis(N)[0], flat / max(fl, 1e-5), fl > 1e-3); s.B = -cross(N, s.T);
  var diffuse = vec3f(0); var spec = vec3f(0); var through = vec3f(0); var total = 0.0;
  var list = lampList(cells, P, clock.z); let n = lampTotal(list);
  for (var i = 0u; i < n; i++) {
    ${head('a.w * a.w')}
    let nl = dot(N, v) / d; let size = select(h.w, max(h.w, g.x), b.w > 1.5);
    if (nl < -size / d && soft <= 0.0) { continue; }
    var bright = dot(b.rgb, vec3f(0.3, 0.6, 0.1)) * gain / (d2 + size * size); if (b.w > 1.5) { bright *= 4.0 * h.w * g.x; }
    if (bright < 0.03 * total && !lampCatches(s, v / d, size / d)) { continue; }
    let e = (*lamps)[at + 5u];
    var lit = 1.0;
    if (slot >= 0) { lit = lampSeen(map, mapS, lamps, u32(slot), P + N * 0.04); }
    if (slot < 0 || lit < 0.0) { lit = max(lampVeil(veil, id, a.w, c.xyz, front, e.xyz, P + N * 0.9, 1.3), 1.0 - smoothstep(${(INDOORS - 0.6).toFixed(1)}, ${INDOORS.toFixed(1)}, d)); }
    gain *= lit;
    if (gain <= 0.0) { continue; }
    total += bright * lit;
    var t: LampTerm;
    if (b.w > 2.5) { t = lampTube(s, v, d, h.xyz, h.w, g.x); } else if (b.w > 1.5) { t = lampRect(s, v, d, c.xyz, h.xyz, vec2f(h.w, g.x)); } else { t = lampPoint(s, v, d, h.w); }
    let light = b.rgb * (gain * lampBeside(e.w, d));
    diffuse += light * t.diffuse; spec += b.rgb * (gain * lampTrue(e.w, rough)) * (f0 * t.spec.x + t.spec.y); through += light * t.through;
  }
  return mat3x3f(diffuse, spec, through);
}`,
  [lampsWgsl],
);

/** Square cells of the sea that hold the lamps whose streaks cross them: how many there are along a side, and lamps in each. */
export const STREAK_CELLS = 64;
export const STREAK_LAMPS = 7;
/** Low bits of a lamp's entry that hold its id. The rest hold its weight, up to so much. */
export const STREAK_ID = 13;
export const STREAK_WEIGHTS = 7;
/** Metres along a side of the whole and of a cell. */
export const STREAK_SPAN = 288;
export const STREAK_CELL = STREAK_SPAN / STREAK_CELLS;
/** How far a streak runs, as a multiple of the way to the point where a calm sea would mirror the lamp, and at most in metres. */
export const STREAK_REACH = 4;
export const STREAK_LONGEST = 60;

/**
 * Bulbs and spots on moving water, as radiance: each flashes where the flank of a wave stands right, after Cox and Munk, and the flashes line up
 * into a broken streak. slope: of the waves seen; variance: of those too small to see. cells: u16, how many lamps, then their ids and weights.
 * Past its cone a hooded lamp shows a glimmer, an open one most of its bulb.
 */
export const seaStreaks = wgslFn(
  /* wgsl */ `
fn seaStreaks(P: vec3f, V: vec3f, slope: vec2f, variance: f32, clock: vec2f, cells: ptr<storage, array<u32>, read>, lamps: ptr<storage, array<vec4f>, read>, veil: texture_2d<f32>) -> vec3f {
  let c = vec2i(floor((P.xz + ${(STREAK_SPAN / 2).toFixed(1)}) / ${STREAK_CELL.toFixed(2)})); if (any(c < vec2i(0)) || any(c >= vec2i(${STREAK_CELLS}))) { return vec3f(0); }
  let cell = u32(c.x + ${STREAK_CELLS} * c.y) * ${(STREAK_LAMPS + 1) / 2}u; let n = (*cells)[cell] & 0xffffu; if (n == 0u) { return vec3f(0); }
  let flat = max(length(V.xz), 1e-4); let ahead = V.xz / flat; let low = clamp(V.y, 0.25, 1.0); var sum = vec3f(0);
  for (var i = 1u; i <= n; i++) {
    let entry = ((*cells)[cell + i / 2u] >> ((i & 1u) * 16u)) & 0xffffu; let id = entry & ${2 ** STREAK_ID - 1}u; let at = id * ${LAMP_STRIDE}u;
    let a = (*lamps)[at]; let v = a.xyz - P; if (v.y < 0.02) { continue; }
    let d2 = dot(v, v); let d = sqrt(d2); let half = normalize(v / d + V); let miss = -half.xz / half.y - slope;
    let r = (*lamps)[at + 3u].w; let lens = r / (2.0 * d); let spread = 0.35 * variance + vec2f(0.0016, 0.0002) + lens * lens;
    let off = vec2f(dot(miss, ahead), dot(miss, vec2f(ahead.y, -ahead.x)) * low); let far = dot(off, off / spread);
    let end = length(v.xz) * max(V.y / (flat * v.y * ${STREAK_REACH.toFixed(1)}), ${(1 / STREAK_LONGEST).toFixed(5)}); if (far > 20.0 || end >= 1.0) { continue; }
    let b = (*lamps)[at + 1u]; let axis = (*lamps)[at + 2u]; let g = (*lamps)[at + 4u]; let e = (*lamps)[at + 5u]; let spot = b.w > 0.5;
    let aim = select(1.0, max(lampCone(-dot(v, axis.xyz) / d, axis.w, g.x), 0.02 + 0.6 * smoothstep(0.42, 0.32, axis.w)), spot) * lampPower(g.y, g.z, clock.x, clock.y);
    let lit = lampVeil(veil, id, a.w, axis.xyz, spot, e.xyz, P + vec3f(0, 0.9, 0), max(1.3, d - a.w)) * (1.0 - end * end) * f32(entry >> ${STREAK_ID}u) / ${STREAK_WEIGHTS}.0;
    let fresnel = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, half), 0.0, 1.0), 5.0);
    sum += b.rgb * (aim * lit * fresnel * low * exp(-0.5 * far) / (e.w * sqrt(spread.x * spread.y) * pow(half.y, 4.0) * (d2 + r * r)));
  }
  return min(sum / (${(5.5 * LIFT).toFixed(1)} * LAMP_PI * max(V.y, 0.1)), vec3f(40));
}`,
  [lampsWgsl],
);

/** Average intensity towards P for lamps seen from afar or by something without a surface. */
const intensity = /* wgsl */ `
    var power = 1.0;
    if (b.w > 2.5) { let k = dot(v, h.xyz) / d; power = 4.0 * h.w * g.x * sqrt(max(1.0 - k * k, 0.0)); } else if (b.w > 1.5) { power = 4.0 * h.w * g.x * max(facing, 0.0); }`;

/** Diffuse irradiance / π at a wall of the voxel city, for bounced light. */
export const bounceLamps = wgslFn(
  /* wgsl */ `
fn bounceLamps(P: vec3f, N: vec3f, clock: vec3f, ${BUFFERS}) -> vec3f {
  var sum = vec3f(0); var list = lampList(cells, P, clock.z); let n = lampTotal(list);
  for (var i = 0u; i < n; i++) {
    ${head('a.w * a.w')}
    let nl = dot(N, v) / d; if (nl <= 0.0) { continue; }
    let e = (*lamps)[at + 5u];
    gain *= lampVeil(veil, id, a.w, c.xyz, front, e.xyz, P + N * 0.6, 1.5);
    ${intensity}
    sum += b.rgb * (gain * power * nl / (d2 + 0.5));
  }
  return sum / LAMP_PI;
}`,
  [lampsWgsl],
);

/** Lamps that light the air around P. `ray`: from the eye. `size`: metres the result is averaged over. `add` puts `light` into `sum`. */
const inAir = (name: string, type: string, add: string): N =>
  wgslFn(
    /* wgsl */ `
fn ${name}(P: vec3f, ray: vec3f, size: f32, clock: vec3f, ${BUFFERS}, ${SHADOWS}) -> ${type} {
  var sum = ${type}(); var list = lampList(cells, P, clock.z); let n = lampTotal(list);
  for (var i = 0u; i < n; i++) {
    ${head('a.w * a.w')}
    let e = (*lamps)[at + 5u]; var lit = -1.0;
    if (slot >= 0) { lit = lampSeen(map, mapS, lamps, u32(slot), P); }
    let far = lampVeil(veil, id, a.w, c.xyz, front, e.xyz, P, 0.6);
    gain *= select(far, mix(far, lit, fade), lit >= 0.0);
    ${intensity}
    // Forward scattering: a lamp behind the air it lights glows more than one beside it.
    let cosine = dot(ray, v) / d; let lobe = 0.62 * (1.0 - 0.3364) / pow(1.3364 - 1.16 * cosine, 1.5) + 0.38;
    // Close to a panel the light stops growing.
    let panel = select(0.0, 1.27 * h.w * g.x, b.w > 1.5 && b.w < 2.5);
    let light = b.rgb * (gain * power * lobe / (d2 + size * size + panel) / e.w);
    ${add}
  }
  return sum * (1.0 / (4.0 * LAMP_PI));
}`,
    [lampsWgsl],
  );

/** Light that a grain of air scatters towards the eye. */
export const airLamps = inAir('airLamps', 'vec3f', 'sum += light;');
/** The same by where it comes from: columns 0 to 2 hold it times x, y and z of the way to the lamp, column 3 all of it. */
export const cloudLamps = inAir('cloudLamps', 'mat4x4f', 'let l = v / d; sum += mat4x4f(vec4f(light * l.x, 0), vec4f(light * l.y, 0), vec4f(light * l.z, 0), vec4f(light, 0));');

/** The veil's direction for a texel, in the lamp's frame turned into the world. */
export const veilRay = wgslFn('fn veilRay(uv: vec2f, dir: vec3f, front: bool) -> vec3f { return lampBasis(dir) * lampOctaInv(uv, front); }', [lampsWgsl]);
