import { wgsl, wgslFn } from 'three/tsl';
import { bodyWgsl } from './body.wgsl';
import { BUFFERS, head, INDOORS, KIND, lampsWgsl, OIL, SHADOWS } from './lamps.wgsl';
import { FLAKE_ROUGH, FLAKES, TINTED } from './light';

/** Rougher surfaces than this show one highlight for all lamps together. */
const SMOOTH = 0.6;
/** Share of the light so far below which the shadow of a lamp has a hard edge. */
const FAINT = 0.1;
/**
 * As a gaffer would, faces get a little more light from where most of the lamplight on them comes, by this share of it. It stands lower than the lamps, by this share of
 * their height, so that it reaches under brows.
 */
const KEY = 0.6;
/** For the one the scene is about he adds this much. */
const STAGED = 1.2;
const LOWER = 0.45;
/** He also puts a net before a lamp that would burn a face out: all of it together lights a grey card no more than this many times as bright as middle grey. */
const HOT = 2;
/** Share of a neon colour that skin and hair take on: more of it turns heads into flat masks. */
export const ON_HEAD = 0.4;
/** Radius of an eyeball in metres, and how bright the light in it is over the light on the face. */
const EYEBALL = 0.012;
const CATCH = 1.6;
/** Radius of that light, seen from the middle of the ball: a twelfth of the iris' width. */
const POINT = 0.085;
/** Pixels as wide as this on the eyeball, in radians, show no light in it, and all of it: faces 50 and 95 pixels high. */
const FAR_EYES = '0.38, 0.2';
/** How much of the lamplight gets past brows and lids. */
const SHADED = 0.75;

/**
 * Lamps at one point of the picture. Columns:
 * diffuse irradiance / π, the strongest unmapped lamp's share of it · its flow: the sum of all directions it comes from, by luminance ·
 * the three lamps with the strongest highlights, as id + how much of them arrives (-1 none), of which people show all and walls two · direction to that strongest lamp.
 * `drift`: metres that P has moved since the last frame, and the number of this one. `face`: normal without the relief of the material. `back`: colour of light that passes through the surface. `gloss`: its F0 over the light it scatters; highlights that make no difference beside that are left out.
 */
export const gatherLamps = wgslFn(
  /* wgsl */ `
fn gatherLamps(P: vec3f, drift: vec4f, N: vec3f, face: vec3f, V: vec3f, rough: f32, matter: f32, gloss: f32, back: vec3f, clock: vec3f, noise: vec2f, taps: u32, ${BUFFERS}, ${SHADOWS}) -> mat4x4f {
  const L = vec3f(0.3, 0.6, 0.1);
  var s: LampSurface; s.N = N; s.V = V; let kind = lampKind(matter); let body = kind.x > 0u; let hair = kind.x == ${KIND.hair}u;
  // The edge of the light on a body is drawn with the flow. Only an umbrella or a bag is thin enough to let light through.
  let soft = select(lampSoft(kind), 0.0, body); s.soft = select(soft, kind.y * smoothstep(0.5, 0.8, kind.y), kind.x == ${KIND.cloth}u); let fine = rough * select(1.0, ${OIL}, kind.x == ${KIND.skin}u); s.rough = max(fine, 0.12);
  let least = select(0.02 / gloss, 0.0, hair);
  var hue = vec3f(0); var total = 0.0; var flow = vec3f(0); var key = vec4f(0); var picks = vec3f(-1); var best = vec3f(0);
  var list = lampList(cells, P, clock.z); let n = lampTotal(list);
  for (var i = 0u; i < n; i++) {
    ${head('a.w * a.w')}
    var l = v / d; let nl = dot(N, l); let flat = b.w > 1.5; let size = select(h.w, max(h.w, g.x), flat);
    if (nl < -size / d - select(0.0, 0.5, body) && s.soft <= 0.0) { continue; }
    var full = 1.0 / (max(d2, h.w * h.w + 0.01) * LAMP_PI);
    if (flat) {
      let k = dot(l, h.xyz); let area = 4.0 * h.w * g.x * select(max(facing, 0.0), sqrt(max(1.0 - k * k, 0.0)), b.w > 2.5);
      full = area / ((d2 + area) * LAMP_PI);
    }
    var here = full * clamp((nl + soft * 0.6) / (1.0 + soft * 0.6), 0.0, 1.0);
    let through = full * LAMP_PI * lampThrough(s, l, nl);
    if (flat && d < size * 3.0) {
      let up = N * (soft * 0.35 * d); let q = v + up;
      if (b.w > 2.5) {
        let to = lampBasis(N); here = min(lampLine((q - h.xyz * h.w) * to, (q + h.xyz * h.w) * to) * g.x, 1.0); full = max(full, here);
      } else {
        let ex = h.xyz * h.w; let ey = cross(c.xyz, h.xyz) * g.x;
        let n0 = normalize(q - ex - ey); let n1 = normalize(q + ex - ey); let n2 = normalize(q + ex + ey); let n3 = normalize(q - ex + ey);
        let f = lampEdge(n1, n0) + lampEdge(n2, n1) + lampEdge(n3, n2) + lampEdge(n0, n3);
        full = length(f); l = f / max(full, 1e-5); here = max((full * full + dot(f, N)) / (full + 1.0), 0.0);
      }
    }
    // Lamps behind a body leave its flow bit by bit.
    if (body) { full *= smoothstep(-0.5, -0.1, nl + size / d); }
    let bright = dot(b.rgb, L) * gain; var shine = 0.0;
    if (hair) { shine = bright * full; } else if ((body || fine < ${(SMOOTH + 0.02).toFixed(2)}) && nl > -size / d && lampCatches(s, v / d, size / d)) { let k = lampLobe(s, v, d, size); shine = bright * full * (k.x + 25.0 * k.y); }
    if (bright * (here + through + select(0.0, 0.3 * full, body)) < 0.02 * total && shine <= max(select(best.y, best.z, body), (gloss * best.x + total) * least)) { continue; }
    let e = (*lamps)[at + 5u];
    var lit = 1.0; var mapped = 0.0;
    if (slot >= 0) {
      let Q = lampThen(lamps, u32(slot), P, drift);
      // One lamp among many needs no soft edge.
      if (bright * select(here, full, body) < ${FAINT} * total && shine <= best.x) { let m = lampSeen(map, mapS, lamps, u32(slot), Q + N * 0.04); lit = max(m, 0.0); mapped = select(0.0, fade, m >= 0.0); }
      else { let m = lampShadow(map, mapS, lamps, u32(slot), Q, face, dot(face, l), clamp(size * 2.0, 0.12, 0.9), noise, taps); lit = m.x; mapped = fade * m.y; }
    }
    if (mapped < 1.0) { lit = mix(max(lampVeil(veil, id, a.w, c.xyz, front, e.xyz, P + N * 0.9, 1.3), 1.0 - smoothstep(${(INDOORS - 0.6).toFixed(1)}, ${INDOORS.toFixed(1)}, d)), lit, mapped); }
    if (lit <= 0.0) { continue; }
    let sent = lit * lampBeside(e.w, d);
    let light = b.rgb * (gain * sent); let add = light * here + light * back * through; let lum = dot(add, L);
    // On a body the strongest lamp sets the colour, or many together would wash each other out.
    total += lum; let own = add + light * full * 0.08; hue += own * select(1.0, dot(own, L), body); flow += l * (bright * sent * full); shine *= lit;
    let w = bright * sent * here * (1.0 - mapped) * (1.0 - smoothstep(6.0, 9.0, d));
    if (w > key.w) { key = vec4f(v / d, w); }
    let pick = f32(id) + min(lit, 0.998);
    if (shine > best.x) { best = vec3f(shine, best.xy); picks = vec3f(pick, picks.xy); }
    else if (shine > best.y) { best = vec3f(best.x, shine, best.y); picks = vec3f(picks.x, pick, picks.y); }
    else if (shine > best.z) { best.z = shine; picks.z = pick; }
  }
  let small = (gloss * best.x + total) * least; picks = select(picks, vec3f(-1), best <= vec3f(small));
  // Never quite dark, so that a bump turned towards the lamps still knows their colour.
  let fill = hue * (max(total, length(flow) * 0.01) / max(dot(hue, L), 1e-12));
  return mat4x4f(vec4f(fill, key.w / max(total, 1e-6)), vec4f(flow, 0), vec4f(picks, 0), vec4f(key.xyz, 0));
}`,
  [lampsWgsl],
);

/** For pictures at half the resolution, of which texel k was taken at pixel 2k + shift. */
const halfWgsl = wgsl(/* wgsl */ `
struct HalfTexel { at: vec2i, weight: f32, N: vec3f }
/**
 * One of the four texels around a pixel (i = 0..3): its place, what it counts for a surface at view depth z with normal N, and its own normal.
 * Alpha of \`depths\` is the view depth of the half picture, 0 where it holds nothing.
 */
fn halfTexel(i: u32, pixel: vec2i, shift: vec2i, z: f32, N: vec3f, depths: texture_2d<f32>, surface: texture_2d<f32>) -> HalfTexel {
  let off = pixel - shift; let base = off >> vec2u(1u); let f = vec2f(off - base * 2) * 0.5; let o = vec2i(vec2u(i & 1u, i >> 1u));
  let at = clamp(base + o, vec2i(0), vec2i(textureDimensions(depths)) - 1); let far = textureLoad(depths, at, 0).a;
  let g = textureLoad(surface, min(at * 2 + shift, vec2i(textureDimensions(surface)) - 1), 0).xy * 2.0 - 1.0; let gz = 1.0 - abs(g.x) - abs(g.y); let t = max(-gz, 0.0);
  let own = normalize(vec3f(g - select(vec2f(-t), vec2f(t), g >= vec2f(0)), gz)); let turn = max(dot(N, own), 0.0);
  let gap = (far - z) / (z * 0.01 + 0.01); let side = mix(1.0 - f, f, vec2f(o));
  return HalfTexel(at, step(0.01, far) * (side.x * side.y + 0.003) * (turn * turn * turn * turn + 0.02) / (0.02 + gap * gap), own);
}
/**
 * The lamps that shine in the texels at \`at\`, each as id + how much of it arrives (-1 none). All four count, because on a ribbed wall
 * a single one often lies on the other side of a groove. \`most\`: how many a texel names.
 */
fn halfPicks(picks: texture_2d<f32>, at: array<vec2i, 4>, weight: vec4f, most: u32) -> vec4f {
  var ids = vec4f(-1); var sent = vec4f(0); var sum = vec4f(1e-9);
  for (var i = 0u; i < 4u; i++) {
    if (weight[i] <= 0.0) { continue; }
    let found = textureLoad(picks, at[i], 0);
    for (var j = 0u; j < most && found[j] >= 0.0; j++) {
      let id = floor(found[j]);
      for (var k = 0u; k < 4u; k++) {
        if (ids[k] >= 0.0 && ids[k] != id) { continue; }
        ids[k] = id; sent[k] += fract(found[j]) * weight[i]; sum[k] += weight[i]; break;
      }
    }
  }
  return select(vec4f(-1), ids + sent / sum, ids >= vec4f(0));
}
`);

/**
 * Columns: light of all lamps from one pixel towards the eye, its open sky · what it mirrors, how much of that is on screen (-1 not known).
 * `staged`: 0..1 how much this is the one the scene is about. `grain`: size of a pixel at a distance of 1. `gain`: what the film multiplies light by. `paint` and `matter`: see `defer`. `fill`, `flow` and `picks` are the gathered picture at half
 * the resolution; alpha of `fill` is its view depth (0 nothing), alpha of `flow` its open sky.
 */
export const shineLamps = wgslFn(
  /* wgsl */ `
fn shineLamps(pixel: vec2i, shift: vec2i, z: f32, grain: f32, gain: f32, P: vec3f, N: vec3f, V: vec3f, rough: f32, paint: vec3f, tilt: f32, matter: vec4f, clock: vec2f, staged: f32,
  fill: texture_2d<f32>, flow: texture_2d<f32>, picks: texture_2d<f32>, mirrors: texture_2d<f32>, surface: texture_2d<f32>, lamps: ptr<storage, array<vec4f>, read>) -> mat4x4f {
  const L = vec3f(0.3, 0.6, 0.1);
  let metal = max(matter.x * 2.0 - 1.0, 0.0); let albedo = paint * paint; let f0 = mix(vec3f(select(matter.x * 0.32, 0.04, metal > 0.0)), albedo, metal);
  let kind = lampKind(matter.z); let skin = kind.x == ${KIND.skin}u; let hair = select(0.0, kind.y, kind.x == ${KIND.hair}u); let soft = lampSoft(kind); let body = kind.x > 0u;
  // Skin without any flesh is an eye.
  let eye = skin && kind.y < 0.1;
  // rest: light that is not in the flow, because lamps on all sides cancel out there or the surface is lit past its edge.
  var sum = vec4f(0); var way = vec4f(0); var seen = vec4f(0); var rest = 0.0; var at: array<vec2i, 4>; var weight = vec4f(0); var far = vec4f(0);
  for (var i = 0u; i < 4u; i++) {
    let h = halfTexel(i, pixel, shift, z, N, fill, surface); let w = h.weight; let e = textureLoad(fill, h.at, 0); let r = textureLoad(flow, h.at, 0);
    sum += vec4f(e.rgb, 1) * w; way += r * w; seen += textureLoad(mirrors, h.at, 0) * w; rest += (dot(e.rgb, L) - dot(r.xyz, h.N)) * max(dot(N, h.N), 0.0) * w;
    at[i] = h.at; weight[i] = w; far[i] = abs(e.a - z);
  }
  if (sum.a <= 0.0) { return mat4x4f(vec4f(0, 0, 0, 1), vec4f(0, 0, 0, -1), vec4f(0), vec4f(0)); }
  let near = way.w / sum.a; seen /= sum.a;
  let light = sum.rgb / sum.a; let R = way.xyz / sum.a; let lum = dot(light, L); if (lum <= 0.0) { return mat4x4f(vec4f(0, 0, 0, near), seen, vec4f(0), vec4f(0)); }
  rest /= sum.a; let D = R + N * rest; let hue = mix(vec3f(1), light / lum, select(1.0, mix(${ON_HEAD.toFixed(1)}, 1.0, smoothstep(${TINTED.join(', ')}, min(light.r, light.g) / max(light.r, max(light.g, light.b)))), skin || hair > 0.0)); let strong = max(length(D), 1e-6); let open = max(matter.y * matter.y, hair) * near * 2.0 - 1.0;
  let nl = dot(N, D); let micro = clamp(nl / strong + open, 0.0, 1.0);
  var diffuse = hue * (mix(max(nl, 0.0), lum, soft) * max(micro, max(soft, 0.12)));
  let pure = max(length(R), 1e-6); let nr = dot(N, R) / pure; let key = normalize(R * vec3f(1, ${LOWER}, 1) + vec3f(0, 1e-7, 0)); let face = (${KEY} + ${STAGED} * staged) * f32(skin || hair > 0.0);
  if (body) {
    let reach = bodyReach(select(vec3f(0), vec3f(1, 0.36, 0.2) * kind.y, skin), soft + hair * 0.5);
    let own = pure * bodyEdge(nr, reach) + max(nl - pure * max(nr, 0.0), 0.0); let side = dot(N, key);
    diffuse = hue * (own * clamp(abs(nr) + reach.x + open, 0.0, 1.0) + face * pure * bodyEdge(side, reach) * clamp(abs(side) + reach.x + open, 0.0, 1.0));
  }
  var s: LampSurface; s.N = N; s.V = V; s.rough = rough; s.soft = 0.0; s.micro = open;
  // The edge of a sleeve shines most in the lamps behind it, which the sum of all directions hides.
  let blunt = select(select(smoothstep(${(SMOOTH - 0.15).toFixed(2)}, ${SMOOTH.toFixed(2)}, rough), 0.0, body), 1.0, hair > 0.0); let seem = lampTrue(1.0, max(rough, hair)); var spec = vec3f(0);
  if (blunt > 0.0 && nl > 0.0) {
    let k = lampLobe(s, D / strong, 1.0, 0.25);
    spec = hue * (f0 * k.x + k.y) * (strong * LAMP_PI * micro * blunt * seem);
  }
  // What is seen on screen has the lamps in it.
  let mirror = select(1.0 - seen.a * (1.0 - smoothstep(0.4, 0.52, rough)), 1.0, hair > 0.0);
  var shining = vec4f(-1);
  if ((blunt < 1.0 && mirror > 0.004 && !eye) || hair > 0.0) {
    // Lamps that shine on what is behind only count for things too thin to have a texel of their own.
    let same = far < vec4f(z * 0.02 + 0.02); shining = halfPicks(picks, at, select(weight, select(vec4f(0), weight, same), any(same)), select(2u, 3u, body));
  }
  if (blunt < 1.0 && mirror > 0.004 && !eye) {
    var sharp = vec3f(0);
    for (var i = 0u; i < 4u && shining[i] >= 0.0; i++) {
      let l = lampPick(lamps, shining[i], P, clock); var k = vec2f(0);
      if (body) { if (skin) { k = lampSheen(s, l.v, l.d, l.size); } else { k = lampLobe(s, l.v, l.d, l.size); } k *= l.fall * lampMicro(s, dot(N, l.v) / l.d); }
      else if (l.kind > 1.5) { k = lampPanel(s, l.v, l.dir, l.along, l.half, l.kind > 2.5) * max(lampMicro(s, max(dot(N, l.v) / l.d, 0.0)), 0.3); }
      else { k = lampPoint(s, l.v, l.d, l.half.x).spec; }
      sharp += l.color * lampTrue(l.more, rough) * (f0 * k.x + k.y);
    }
    spec += sharp * ((1.0 - blunt) * (1.0 + 0.5 * face));
  }
  if (body) {
    let to = R / pure; let edge = pow(1.0 - clamp(dot(N, V), 1e-3, 1.0), 2.5);
    if (hair > 0.0) {
      let turn = matter.w * 2.0 * LAMP_PI; let lift = tilt * 2.0 - 1.0;
      let along = lampFrame(N) * vec3f(vec2f(cos(turn), sin(turn)) * sqrt(max(1.0 - lift * lift, 0.0)), lift); var locks = vec3f(0);
      for (var i = 0u; i < 4u && shining[i] >= 0.0; i++) {
        let l = lampPick(lamps, shining[i], P, clock); let nl = dot(N, l.v) / l.d;
        locks += l.color * (l.fall * clamp(nl * 0.6 + 0.4, 0.0, 1.0)) * bodyHair(l.v / l.d, V, along, albedo, f0.y * 50.0, edge);
      }
      spec = spec * (1.0 - hair) + locks * (clamp(open * 0.5 + 0.5, 0.0, 1.0) * hair * (1.0 + 0.5 * face));
    }
    // Down and stray fibres stand out against a lamp behind them.
    let behind = 0.4 + 2.6 * pow(clamp(-dot(V, to), 0.0, 1.0), 2.0); let down = max(bodyDown(soft), max(hair * 0.4, select(0.0, 0.12, skin && !eye)));
    spec += hue * mix(paint * 0.5 + 0.03, albedo * 0.6 / max(paint.r, 0.1), hair) * (edge * behind * clamp((nr + 0.5) / 1.5, 0.0, 1.0) * down * pure * seem);
    // The lids shade the ball. Its cornea, a smaller one in front, mirrors the lamp as a point; on set that is placed so that it shows below the lid.
    if (eye) {
      diffuse *= ${SHADED} * matter.y;
      let up = matter.w * 2.0 - 1.0; let round = tilt * 2.0 * LAMP_PI; let level = sqrt(max(1.0 - up * up, 0.0)); let gaze = vec3f(sin(round) * level, up, cos(round) * level);
      let bright = normalize(normalize(key + V) + 0.7 * gaze); var aside = bright - gaze * dot(bright, gaze); aside *= min(1.0, 0.36 / max(length(aside), 1e-4)); aside.y = min(aside.y, 0.22);
      let off = acos(clamp(dot(N, normalize(gaze + aside)), -1.0, 1.0)); let coarse = z * grain / ${EYEBALL};
      spec += hue * (${CATCH.toFixed(1)} * pure * smoothstep(-0.2, 0.2, dot(gaze, key)) * smoothstep(1.0, 0.6, off / max(${POINT}, 0.7 * coarse)) * smoothstep(${FAR_EYES}, coarse));
    }
  }
  if (body) { let hot = pure * (1.0 + face) * gain / ${HOT.toFixed(1)}; let net = 1.0 / sqrt(sqrt(1.0 + hot * hot * hot * hot)); diffuse *= net; spec *= net; }
  spec *= mirror;
  var pigment = albedo * (1.0 - metal);
  // Flakes under a clear coat: one broad highlight for all lamps together.
  if (matter.z < 0.002) {
    pigment *= ${1 - FLAKES}; var flakes = s; flakes.rough = ${FLAKE_ROUGH};
    if (nl > 0.0) { spec += hue * albedo * ((1.0 - metal) * ${FLAKES} * lampLobe(flakes, D / strong, 1.0, 0.25).x * strong * LAMP_PI * micro * lampTrue(1.0, flakes.rough)); }
  }
  return mat4x4f(vec4f(diffuse * pigment * (1.0 - f0) + spec, near), seen, vec4f(0), vec4f(0));
}`,
  [lampsWgsl, bodyWgsl, halfWgsl],
);
