import { wgslFn } from 'three/tsl';
import { BUFFERS, head, INDOORS, KIND, LAMP_STRIDE, lampsWgsl, OIL, SHADOWS } from './lamps.wgsl';
import { LIFT } from './light';

/** Rougher surfaces than this show one highlight for all lamps together. */
const SMOOTH = 0.6;

/**
 * Lamps at one point of the picture. Columns:
 * diffuse irradiance / π, the strongest unmapped lamp's share of it · its flow: the sum of all directions it comes from, by luminance ·
 * the three lamps with the strongest highlights, as id + how much of them arrives (-1 none) · direction to that strongest lamp.
 * `back`: colour of light that passes through the surface.
 */
export const gatherLamps = wgslFn(
  /* wgsl */ `
fn gatherLamps(P: vec3f, N: vec3f, V: vec3f, rough: f32, matter: f32, back: vec3f, clock: vec3f, noise: vec2f, taps: u32, ${BUFFERS}, ${SHADOWS}) -> mat4x4f {
  const L = vec3f(0.3, 0.6, 0.1);
  var s: LampSurface; s.N = N; s.V = V; let kind = lampKind(matter); let soft = lampSoft(kind); let fine = rough * select(1.0, ${OIL}, kind.x == ${KIND.skin}u); s.rough = max(fine, 0.12); s.soft = soft;
  var hue = vec3f(0); var total = 0.0; var flow = vec3f(0); var key = vec4f(0); var picks = vec3f(-1); var best = vec3f(0);
  var list = lampList(cells, P, clock.z); let n = lampTotal(list);
  for (var i = 0u; i < n; i++) {
    ${head('a.w * a.w')}
    var l = v / d; let nl = dot(N, l); let flat = b.w > 1.5; let size = select(h.w, max(h.w, g.x), flat);
    if (nl < -size / d && soft <= 0.0) { continue; }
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
        let f = lampEdge(n0, n1) + lampEdge(n1, n2) + lampEdge(n2, n3) + lampEdge(n3, n0);
        full = length(f); l = f / max(full, 1e-5); here = max((full * full + dot(f, N)) / (full + 1.0), 0.0);
      }
    }
    let bright = dot(b.rgb, L) * gain; var shine = 0.0;
    if (fine < ${(SMOOTH + 0.02).toFixed(2)} && nl > -size / d && lampCatches(s, v / d, size / d)) { shine = bright * full * lampLobe(s, v, d, size).x; }
    if (bright * (here + through) < 0.02 * total && shine <= best.z) { continue; }
    let e = (*lamps)[at + 5u];
    var lit = 1.0; var mapped = 0.0;
    if (slot >= 0) {
      let m = lampShadow(map, mapS, lamps, u32(slot), P, N, nl, clamp(size * 2.0, 0.12, 0.9), noise, taps);
      lit = m.x; mapped = fade * m.y;
    }
    if (mapped < 1.0) { lit = mix(max(lampVeil(veil, id, a.w, c.xyz, front, e.xyz, P + N * 0.9, 1.3), 1.0 - smoothstep(${(INDOORS - 0.6).toFixed(1)}, ${INDOORS.toFixed(1)}, d)), lit, mapped); }
    if (lit <= 0.0) { continue; }
    let light = b.rgb * (gain * lit); let add = light * here + light * back * through; let lum = dot(add, L);
    total += lum; hue += add + light * full * 0.08; flow += l * (bright * lit * full); shine *= lit;
    let w = bright * lit * here * (1.0 - mapped) * (1.0 - smoothstep(6.0, 9.0, d));
    if (w > key.w) { key = vec4f(v / d, w); }
    let pick = f32(id) + min(lit, 0.998);
    if (shine > best.x) { best = vec3f(shine, best.xy); picks = vec3f(pick, picks.xy); }
    else if (shine > best.y) { best = vec3f(best.x, shine, best.y); picks = vec3f(picks.x, pick, picks.y); }
    else if (shine > best.z) { best.z = shine; picks.z = pick; }
  }
  // Never quite dark, so that a bump turned towards the lamps still knows their colour.
  let fill = hue * (max(total, length(flow) * 0.01) / max(dot(hue, L), 1e-6));
  return mat4x4f(vec4f(fill, key.w / max(total, 1e-6)), vec4f(flow, 0), vec4f(picks, 0), vec4f(key.xyz, 0));
}`,
  [lampsWgsl],
);

/**
 * Light of all lamps from one pixel towards the eye. `paint` and `matter`: see `deferLamps`. `fill`, `flow` and `picks` are the gathered picture at half
 * the resolution, of which texel k was taken at pixel 2k + shift; alpha of `fill` is its view depth (0 nothing), alpha of `flow` its open sky.
 */
export const shineLamps = wgslFn(
  /* wgsl */ `
fn shineLamps(pixel: vec2i, shift: vec2i, z: f32, P: vec3f, N: vec3f, V: vec3f, rough: f32, paint: vec3f, matter: vec4f, ltc: vec4f, lobe: vec4f, clock: vec2f, noise: f32,
  fill: texture_2d<f32>, flow: texture_2d<f32>, picks: texture_2d<f32>, surface: texture_2d<f32>, lamps: ptr<storage, array<vec4f>, read>) -> vec3f {
  const L = vec3f(0.3, 0.6, 0.1);
  let metal = max(matter.x * 2.0 - 1.0, 0.0); let albedo = paint * paint; let f0 = mix(vec3f(select(matter.x * 0.32, 0.04, metal > 0.0)), albedo, metal);
  let kind = lampKind(matter.z); let skin = kind.x == ${KIND.skin}u; let hair = select(0.0, kind.y, kind.x == ${KIND.hair}u); let soft = lampSoft(kind);
  let off = pixel - shift; let base = off >> vec2u(1u); let f = vec2f(off - base * 2) * 0.5; let last = vec2i(textureDimensions(fill)) - 1; let edge = vec2i(textureDimensions(surface)) - 1;
  // rest: light that is not in the flow, because lamps on all sides cancel out there or the surface is lit past its edge.
  var sum = vec4f(0); var way = vec4f(0); var rest = 0.0; var chosen = vec2i(0); let slack = 1.0 / (z * 0.01 + 0.01);
  for (var i = 0u; i < 4u; i++) {
    let o = vec2i(vec2u(i & 1u, i >> 1u)); let at = clamp(base + o, vec2i(0), last); let e = textureLoad(fill, at, 0); let r = textureLoad(flow, at, 0);
    let g = textureLoad(surface, min(at * 2 + shift, edge), 0).xy * 2.0 - 1.0; let gz = 1.0 - abs(g.x) - abs(g.y); let t = max(-gz, 0.0); let m = normalize(vec3f(g - select(vec2f(-t), vec2f(t), g >= vec2f(0)), gz));
    let gap = (e.a - z) * slack; let side = mix(1.0 - f, f, vec2f(o)); let turn = max(dot(N, m), 0.0);
    let w = step(0.01, e.a) * (side.x * side.y + 0.003) * (turn * turn * turn * turn + 0.02) / (0.02 + gap * gap);
    sum += vec4f(e.rgb, 1) * w; way += r * w; rest += (dot(e.rgb, L) - dot(r.xyz, m)) * turn * w;
    if (fract(noise + f32(i) * 0.618034) * sum.a <= w) { chosen = at; }
  }
  if (sum.a <= 0.0) { return vec3f(0); }
  let light = sum.rgb / sum.a; let R = way.xyz / sum.a; let lum = dot(light, L); if (lum <= 0.0) { return vec3f(0); }
  rest /= sum.a; let D = R + N * rest; let hue = light / lum; let strong = max(length(D), 1e-6); let open = matter.y * matter.y * way.w / sum.a * 2.0 - 1.0;
  let nl = dot(N, D); let micro = clamp(nl / strong + open, 0.0, 1.0);
  var diffuse = hue * (mix(max(nl, 0.0), lum, soft) * max(micro, max(soft, 0.12)));
  let pure = max(length(R), 1e-6); let nr = dot(N, R) / pure;
  if (skin) {
    // Red travels furthest under the skin, so the edge of the light warms (after Penner's pre-integrated skin).
    let wrap = vec3f(0.42, 0.15, 0.084) * kind.y; let spread = clamp((nr + wrap) / (1.0 + wrap), vec3f(0), vec3f(1));
    diffuse = hue * ((pure * spread * spread + max(nl - pure * max(nr, 0.0), 0.0)) * max(clamp(nr + open, 0.0, 1.0), 0.6));
  }
  var s: LampSurface; s.N = N; s.V = V; s.rough = rough; s.soft = 0.0; s.micro = open; s.ltc = ltc; s.lobe = vec2f(lobe.x - lobe.y, lobe.y); s.analytic = 1.0;
  let blunt = smoothstep(${(SMOOTH - 0.15).toFixed(2)}, ${SMOOTH.toFixed(2)}, rough * select(1.0, ${OIL}, skin)); var spec = vec3f(0);
  if (blunt > 0.0 && nl > 0.0) {
    var k = vec2f(0); if (skin) { k = lampSheen(s, D / strong, 1.0, 0.25); } else { k = lampLobe(s, D / strong, 1.0, 0.25); }
    spec = hue * (f0 * k.x + k.y) * (strong * LAMP_PI * micro * blunt);
  }
  if (blunt < 1.0) {
    let flat = V - N * dot(V, N); let fl = length(flat); s.T = select(lampBasis(N)[0], flat / max(fl, 1e-5), fl > 1e-3); s.B = -cross(N, s.T);
    let three = textureLoad(picks, chosen, 0).xyz; var sharp = vec3f(0);
    for (var i = 0u; i < 3u; i++) {
      if (three[i] < 0.0) { break; }
      let at = u32(three[i]) * ${LAMP_STRIDE}u; let a = (*lamps)[at]; let b = (*lamps)[at + 1u]; let c = (*lamps)[at + 2u]; let h = (*lamps)[at + 3u]; let g = (*lamps)[at + 4u];
      let v = a.xyz - P; let d2 = dot(v, v); let d = max(sqrt(d2), 1e-3); var aim = 1.0;
      if (b.w > 0.5 && b.w < 1.5) { aim = lampCone(-dot(v, c.xyz) / d, c.w, g.x); }
      let gain = aim * lampPower(g.y, g.z, clock.x, clock.y) * lampWindow(d2, a.w) * fract(three[i]);
      var k = vec2f(0);
      if (skin) {
        // On the scale of a face every lamp is a disc.
        var area = 1.0; var fall = 1.0 / max(d2, h.w * h.w + 0.01); var size = h.w;
        if (b.w > 1.5) { let q = dot(v, h.xyz) / d; area = 4.0 * h.w * g.x * select(max(-dot(v, c.xyz) / d, 0.0), sqrt(max(1.0 - q * q, 0.0)), b.w > 2.5); fall = area / (d2 + area); size = sqrt(area) * 0.5; }
        k = lampSheen(s, v, d, size) * (fall * lampMicro(s, dot(N, v) / d));
      } else if (b.w > 2.5) { k = lampTube(s, v, d, h.xyz, h.w, g.x).spec; } else if (b.w > 1.5) { k = lampRect(s, v, d, c.xyz, h.xyz, vec2f(h.w, g.x)).spec; } else { k = lampPoint(s, v, d, h.w).spec; }
      sharp += b.rgb * gain * (f0 * k.x + k.y);
    }
    spec += sharp * (1.0 - blunt);
  }
  var mirror = matter.w;
  if (kind.x > 0u) {
    let to = R / pure; let tint = sqrt(albedo); var fibre = vec3f(0);
    if (hair > 0.0) {
      // One white streak and one in the hair's own colour further down (Kajiya, Kay; shifted after Scheuermann).
      let along = lampFrame(N) * vec3f(cos(matter.w * 2.0 * LAMP_PI), sin(matter.w * 2.0 * LAMP_PI), 0); mirror = 1.0; spec *= 1.0 - hair;
      let h = normalize(to + V); let t1 = dot(normalize(along + N * 0.12), h); let t2 = dot(normalize(along - N * 0.16), h);
      fibre = (vec3f(0.12 * pow(max(1.0 - t1 * t1, 0.0), 45.0)) + albedo * 0.5 * pow(max(1.0 - t2 * t2, 0.0), 12.0)) * (clamp(nr * 0.75 + 0.25, 0.0, 1.0) * hair);
    }
    // Down and stray fibres stand out against a lamp behind them.
    let rim = pow(1.0 - clamp(dot(N, V), 1e-3, 1.0), 2.5); let behind = 0.4 + 2.6 * pow(clamp(-dot(V, to), 0.0, 1.0), 2.0);
    fibre += (tint * 0.5 + 0.06) * (rim * behind * clamp((nr + 0.5) / 1.5, 0.0, 1.0) * max(soft, 0.5));
    spec += hue * fibre * pure;
  }
  spec *= mirror * mix(${(1 / LIFT).toFixed(4)}, 1.0, smoothstep(0.25, 0.6, max(rough, hair)));
  return diffuse * albedo * (1.0 - metal) * (1.0 - f0) + spec;
}`,
  [lampsWgsl],
);
