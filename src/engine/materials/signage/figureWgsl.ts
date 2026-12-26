import { wgsl, wgslFn } from 'three/tsl';
import { DAYTIME } from '../../globals';
import { commonWgsl } from '../wgsl/common';
import { NEON_FALL, NEON_TEXELS } from './figureField';
import { BAND_STEPS, GLASS, NEON_DRAWINGS, NEON_HOOP, NEON_SHEET, ROD_STEP, STAND } from './figures';
import { signWgsl } from './signWgsl';

/** Colour, steps in which it is lit, and whose colour it is: its own, the house's, or one that goes with that. */
const GROUPS = NEON_DRAWINGS.flatMap(({ groups }, i) => {
  const { first } = NEON_SHEET.places[i]!;
  return [0, 1, 2, 3].map((c) => {
    const g = groups[c - first];
    return g ? ((g.on << 24) | ((g.color === undefined ? 1 + (c - first) : 0) << 28) | (g.color ?? 0)) >>> 0 : 0;
  });
});
const LAYERS = NEON_DRAWINGS.map(({ kind, steps }, i) => NEON_SHEET.places[i]!.layer | (steps << 8) | (kind === 'band' ? 1 << 12 : 0));

const partsWgsl = wgsl(
  /* wgsl */ `
const NEON_GROUPS = array<u32, ${GROUPS.length}>(${GROUPS.map((g) => `${g}u`).join(', ')});
const NEON_LAYERS = array<u32, ${LAYERS.length}>(${LAYERS.map((l) => `${l}u`).join(', ')});

fn neonField(uv: vec2f, layer: u32, sheet: texture_2d_array<f32>, sheetS: sampler) -> vec4f { return -${NEON_FALL} * log(max(textureSampleLevel(sheet, sheetS, uv, layer, 0.0), vec4f(0.002))); }
/** From the axis of a straight tube or a ring, across it. */
fn neonBar(p: vec2f, ring: bool, half_: f32) -> vec2f {
  if (ring) { let r = max(length(p), 1e-4); return p * (1.0 - half_ / r); }
  return p - vec2f(clamp(p.x, -half_, half_), 0.0);
}
`,
  [commonWgsl, signWgsl],
);

/** Tubes on a quad `STAND` before their wall: their light, the glass, and the shine on the wall behind; premultiplied. */
export const neonArt = wgslFn(
  /* wgsl */ `
fn neonArt(N: vec3f, V: vec3f, dist: f32, px: vec3f, py: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, tint: vec4f, data: vec4f, sky: vec4f, sun: f32, time: f32, room: vec3f, mirrored: vec3f, sheet: texture_2d_array<f32>, sheetS: sampler) -> vec4f {
  let art = u32(round(data.z * 255.0)); let more = round(data.w * 255.0); let house = pow(max(tint.rgb, vec3f(0)), vec3f(2.2));
  let flat_ = cross(px, py); let k = 1.0 / max(dot(flat_, flat_), 1e-24); let a = cross(py, flat_) * k; let b = cross(flat_, px) * k;
  let U = a * dx.x + b * dy.x; let W = a * dx.y + b * dy.y; let size = 1.0 / max(length(U), 1e-6);
  let v = vec3f(dot(V, U), dot(V, W), 0.0) * size; let vz = max(dot(V, N), 0.03);
  let behind = uv - v.xy * (${STAND} / (vz * size));
  var d: vec4f; var gx: vec4f; var gy: vec4f; var wall: vec4f; var groups = vec4u(0); var step_ = 0u; let own = cH1(data.y * 91.7 + 0.13);
  if (art >= ${NEON_HOOP}u) {
    let g = neonBar(uv, art == ${NEON_HOOP}u, more * ${ROD_STEP / 2} * select(1.0, 2.0, art == ${NEON_HOOP}u)); let w = neonBar(behind, art == ${NEON_HOOP}u, more * ${ROD_STEP / 2} * select(1.0, 2.0, art == ${NEON_HOOP}u));
    d = vec4f(length(g), vec3f(9)); gx = g.xxxx; gy = g.yyyy; wall = vec4f(length(w), vec3f(9)); groups.x = 0x1f000000u;
  } else {
    let info = NEON_LAYERS[art]; let layer = info & 255u; let steps = (info >> 8u) & 15u; let band = (info & 4096u) != 0u;
    let half_ = more / ${2 * BAND_STEPS}.0; let shift = select(vec2f(0), vec2f(half_, 0.0), band);
    let e = 1.0 / ${NEON_TEXELS}.0; let at = uv + shift; let here = neonField(at, layer, sheet, sheetS);
    gx = neonField(at + vec2f(e, 0.0), layer, sheet, sheetS) - here; gy = neonField(at + vec2f(0.0, e), layer, sheet, sheetS) - here;
    d = here; wall = max(neonField(behind + shift, layer, sheet, sheetS), vec4f(select(0.0, abs(behind.x) - half_, band)));
    step_ = u32(floor(time / (0.45 + 0.6 * own) + own * 9.0)) % max(steps, 1u);
    for (var i = 0u; i < 4u; i++) { groups[i] = NEON_GROUPS[art * 4u + i]; }
    if (band) {
      // Beyond its ends there is none; and squares of it fail one by one.
      let over = max(abs(uv.x) - half_, 0.0); d = sqrt(d * d + over * over);
      let square = floor(clamp(uv.x, -half_ + 1e-3, half_ - 1e-3) + half_);
      for (var i = 0u; i < 4u; i++) { if (cH1(square * 3.7 + f32(i) * 11.3 + data.y * 57.0) > 0.88) { groups[i] = groups[i] & 0xf0ffffffu; } }
    }
  }
  d *= size; wall *= size;
  // Closest that the eye's ray gets to the axis of the tube, which runs across the slope of the field.
  let lean = (gx * v.x + gy * v.y) / max(sqrt(gx * gx + gy * gy), vec4f(1e-7)); let near = d * vz / sqrt(vz * vz + lean * lean);
  let pixel = 0.5 * (length(cross(px, V)) + length(cross(py, V))); let r = max(${GLASS}, 0.6 * pixel);
  let damp = 1.0 + 0.6 * max(sky.y, sky.z); let power = max(tint.a * tint.a * 32.0, 1.2) * cBurn(sky.x, ${DAYTIME.neon}) * sun;
  var o = vec4f(0);
  for (var i = 0u; i < 4u; i++) {
    let g = groups[i]; if (g == 0u) { continue; }
    let whose = g >> 28u; let paint = pow(vec3f(f32((g >> 16u) & 255u), f32((g >> 8u) & 255u), f32(g & 255u)) / 255.0, vec3f(2.2));
    let raw = select(select(select(house.brg, house.gbr, whose == 2u), house, whose == 1u), paint, whose == 0u); let c = raw / max(max(raw.r, raw.g), max(raw.b, 1e-3));
    var on = f32((g >> (24u + step_)) & 1u); let order = f32(i) + 1.0;
    if (art < ${NEON_HOOP}u && (NEON_LAYERS[art] & 4096u) == 0u) {
      on = select(on, select(0.0, 1.0, (g & 0x0f000000u) != 0u), more == 9.0) * select(1.0, 0.0, more == order) * select(1.0, signBeat(0.951 + 0.04 * own, time), more == order + 4.0);
    }
    on *= signBeat(data.y, time);
    let q = min(near[i] / r, 1.0); let nv = sqrt(1.0 - q * q); let cover = clamp((r - near[i]) / max(pixel, 1e-5) + 0.5, 0.0, 1.0) * ${GLASS} / r;
    let core = mix(0.45, smoothstep(0.35, 0.8, nv), smoothstep(30.0, 8.0, dist));
    let glass = mix(c * c, mix(c, vec3f(1), 0.5), core) * (0.55 + 1.7 * core);
    let far = min(near[i] / 0.22, 1.0); let air = (1.0 - far * far) * (1.0 - far * far) / (1.0 + 24.0 * far * far) * 0.16 * damp;
    let past = min(wall[i] / 0.32, 1.0); let shine = 0.1 * (1.0 - past * past) * (1.0 - past * past) * ${STAND * STAND} / (${STAND * STAND} + wall[i] * wall[i]);
    o += vec4f(c * (air + shine) * power * on + cover * (glass * power * on + (1.0 - o.a) * (room * (0.25 + 0.3 * nv) + mirrored * 0.06)), (1.0 - o.a) * cover * mix(0.55, 0.95, min(on, 1.0)));
  }
  return o;
}`,
  [partsWgsl],
);
