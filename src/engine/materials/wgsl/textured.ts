import { wgsl } from 'three/tsl';
import { Mat } from '../../geometry/meshWriter';
import { layerOf, LOOKS_WGSL, LOW_LAYER } from '../library';
import { commonWgsl } from './common';
import { waterWgsl } from './water';

/** Parameters and arguments that hand the scans to a shader function. */
export const SCANS = 'hiC: texture_2d_array<f32>, samp: sampler, hiN: texture_2d_array<f32>, hiM: texture_2d_array<f32>, loC: texture_2d_array<f32>, loN: texture_2d_array<f32>, loM: texture_2d_array<f32>, noise: texture_2d<f32>';
export const SCAN_ARGS = 'hiC, samp, hiN, hiM, loC, loN, loM, noise';

/** Every opaque, texture-mapped surface: scans without visible repeats, paint, weathering, water. */
export const texturedWgsl = wgsl(
  /* wgsl */ `
${LOOKS_WGSL}

struct Tap { c: vec3f, n: vec2f, /** roughness, occlusion, paint or metal, height */ m: vec4f }
fn tapMask(layer: i32, q: vec2f, gx: vec2f, gy: vec2f, hiM: texture_2d_array<f32>, loM: texture_2d_array<f32>, samp: sampler) -> vec4f {
  if (layer < ${LOW_LAYER}) { return textureSampleGrad(hiM, samp, q, layer, gx, gy); }
  return textureSampleGrad(loM, samp, q, layer - ${LOW_LAYER}, gx, gy);
}
fn tap(layer: i32, q: vec2f, gx: vec2f, gy: vec2f, ${SCANS}) -> Tap {
  if (layer < ${LOW_LAYER}) { return Tap(textureSampleGrad(hiC, samp, q, layer, gx, gy).rgb, textureSampleGrad(hiN, samp, q, layer, gx, gy).xy * 2.0 - 1.0, textureSampleGrad(hiM, samp, q, layer, gx, gy)); }
  let l = layer - ${LOW_LAYER}; return Tap(textureSampleGrad(loC, samp, q, l, gx, gy).rgb, textureSampleGrad(loN, samp, q, l, gx, gy).xy * 2.0 - 1.0, textureSampleGrad(loM, samp, q, l, gx, gy));
}

/** Old paint: chalky, a little lighter and greyer where sun and rain got at it. */
fn faded(tint: vec3f, age: f32) -> vec3f { let l = cLum(tint); return mix(tint, vec3f(l * 0.85 + 0.035), clamp(age, 0.0, 1.0) * 0.45); }

fn textured(f: Frag, e: Env, ${SCANS}) -> Surf {
  let k = lookOf(f.id); let up = f.N.y; let lying = abs(up) > 0.7; let nv = max(dot(f.N, f.V), 0.0);
  // Metres along the wall and up, or across the ground. Curved walls unroll along their own uv.
  let H = normalize(select(vec3f(f.N.z, 0.0, -f.N.x), vec3f(1, 0, 0), lying) + vec3f(1e-5, 0, 0)); let U = select(vec3f(0, 1, 0), vec3f(0, 0, 1), lying);
  var w = vec2f(dot(f.P, H), dot(f.P, U)); var wx = vec2f(dot(f.px, H), dot(f.px, U)); var wy = vec2f(dot(f.py, H), dot(f.py, U));
  if (f.curved > 0.5 && !lying) { w.x = f.uv.x + f.part * 61.0; wx.x = f.dx.x; wy.x = f.dy.x; }
  // Large-scale variation: clouds, runs, flakes, grit.
  let big = textureSampleGrad(noise, samp, w / 17.0 + 0.37, wx / 17.0, wy / 17.0); let mid = textureSampleGrad(noise, samp, w.yx / 4.3, wx.yx / 4.3, wy.yx / 4.3);

  let texels = select(1024.0, 2048.0, k.layer < ${LOW_LAYER}); let sharp = 0.75;
  var q = f.uv / k.size; let gx = f.dx / k.size * sharp; let gy = f.dy / k.size * sharp;
  // Shifted copies of the scan side by side hide its repeat. Patterned scans shift by whole cells.
  let vast = textureSampleLevel(noise, samp, w / (max(k.size.x, k.size.y) * 7.3) + 0.11, 4.0); let slow = vast.r * 9.0; let pick = floor(slow); let seam = slow - pick;
  var s0 = cHash2(vec2f(pick, 3.7)); var s1 = cHash2(vec2f(pick + 1.0, 3.7));
  s0 = select(select(floor(s0 * k.grid) / max(k.grid, vec2f(1)), vec2f(0), k.grid == vec2f(0)), s0, k.grid < vec2f(0)); s1 = select(select(floor(s1 * k.grid) / max(k.grid, vec2f(1)), vec2f(0), k.grid == vec2f(0)), s1, k.grid < vec2f(0));

  // Parallax on deep surfaces near the camera.
  if (k.deep > 0.0 && f.dist < 22.0 && nv > 0.04) {
    let fade = smoothstep(22.0, 11.0, f.dist); let dir = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(nv, 0.22) * k.relief * fade / k.size; let from_ = select(s0, s1, seam > 0.5);
    let steps = mix(16.0, 7.0, max(nv, smoothstep(4.0, 16.0, f.dist))); var before = 0.0; var t = 0.0; var prev = 0.0;
    for (var i = 1.0; i <= steps; i += 1.0) {
      t = i / steps; let gap = 1.0 - t - tapMask(k.layer, q + from_ + dir * t, gx, gy, hiM, loM, samp).a;
      if (gap <= 0.0) { t = prev + (t - prev) * before / max(before - gap, 1e-4); break; }
      before = gap; prev = t;
    }
    q += dir * t;
  }
  var a: Tap;
  if (seam < 0.62) { a = tap(k.layer, q + s0, gx, gy, ${SCAN_ARGS}); }
  if (seam > 0.38) {
    let b = tap(k.layer, q + s1, gx, gy, ${SCAN_ARGS});
    if (seam >= 0.62) { a = b; } else { let t = clamp((seam - 0.5) * 8.0 + (b.m.a - a.m.a) * 1.6 + 0.5, 0.0, 1.0); a.c = mix(a.c, b.c, t); a.n = mix(a.n, b.n, t); a.m = mix(a.m, b.m, t); }
  }
  let height = a.m.a; var n = a.n; var rough = a.m.r * k.rough.x + k.rough.y; var ao = mix(1.0, a.m.g, 0.85) * f.ao; let paint = a.m.b * k.painted; var metal = select(0.0, a.m.b, k.metal > 0.5);

  // Colour. Paint takes the tint and ages; bare matter keeps the scan's colour and is only washed towards it.
  let age = 0.25 + 0.75 * f.wear; let patchy = big.r * 0.6 + mid.r * 0.4;
  var tint = f.tint;
  if (f.id == ${Mat.hazard}) { tint = select(vec3f(0.02), f.tint, fract((w.x + w.y) * 2.2) > 0.5); }
  let coat = faded(tint, age * (0.35 + patchy)) * a.c.g * 2.0;
  let plain = step(2.985, dot(f.tint, vec3f(1))); let grey = mix(vec3f(cLum(f.tint)), f.tint, 0.72); let shift = select(exp(log(clamp((grey + 0.004) / (k.mean + 0.004), vec3f(0.12), vec3f(6.0))) * k.wash * (1.0 - plain)), f.tint / k.mean, k.glazed > 0.5);
  var alb = mix(a.c * shift, coat, paint); let dust = cLum(alb);
  // Years of sun: whole stretches of wall and roof have paled more than others.
  alb = mix(vec3f(cLum(alb)), alb, mix(0.8, 1.2, smoothstep(0.36, 0.64, vast.g))) * mix(0.86, 1.1, smoothstep(0.36, 0.64, vast.b));
  alb *= 0.82 + 0.36 * patchy; rough += (mid.a - 0.5) * 0.1;

  // Finish flaked off to steel and rust, first where two sheets overlap; rust weeps down from every chip.
  var gone = 0.0;
  if (k.rusts > 0.0) {
    let flake = vec2f(0.75, 1.5); let chips = textureSampleGrad(noise, samp, w / flake + 0.6, wx / flake, wy / flake);
    let sheet = abs(fract(vec2f(w.x / 0.92, (f.P.y - 1.6) / 3.4) + 0.5) - 0.5) * vec2f(0.92, 3.4); let joint = select(1.0 - smoothstep(0.0, 0.42, min(sheet.x * 1.7 + 0.12, sheet.y) + (mid.g - 0.5) * 0.35), 0.5, lying);
    let order = chips.b * 0.36 + mid.b * 0.26 + big.b * 0.15 + (1.0 - a.m.g) * 0.25 + abs(height - 0.5) * 0.12 + joint * 0.22; let edge = 1.09 - f.wear * 0.46;
    gone = smoothstep(edge, edge + 0.08, order) * paint; let lifted = smoothstep(edge - 0.035, edge, order) * (1.0 - gone) * paint; let halo = smoothstep(edge - 0.22, edge, order) * paint;
    let runs = textureSampleGrad(noise, samp, vec2f(w.x / 2.7, w.y / 11.0), vec2f(wx.x / 2.7, wx.y / 11.0), vec2f(wy.x / 2.7, wy.y / 11.0)).g;
    alb = mix(alb, alb * vec3f(0.95, 0.62, 0.38) + vec3f(0.02, 0.006, 0.0), clamp(halo * 0.7 + smoothstep(0.55, 0.95, runs + joint * 0.1) * f.wear * 0.75 * smoothstep(0.3, 0.75, big.b), 0.0, 0.9));
    if (gone > 0.0) { let r = tap(${layerOf('rust')}, w / 1.3, wx / 1.3, wy / 1.3, ${SCAN_ARGS}); alb = mix(alb, r.c * vec3f(0.8, 0.7, 0.62), gone); rough = mix(rough, 0.86, gone); n += r.n * gone; }
    alb = mix(alb, vec3f(0.3, 0.29, 0.28), lifted * 0.35);
  }

  // Close-up grain.
  let near = smoothstep(5.0, 1.2, f.dist);
  if (near > 0.0 && k.metal < 0.5) { let g = textureSampleGrad(hiN, samp, f.uv / 0.37, ${layerOf('asphalt')}, f.dx / 0.37, f.dy / 0.37).xy * 2.0 - 1.0; n += g * near * mix(0.12, 0.4, k.porous); }

  // Dirt: washed down from ledges, splashed up from the ground, settled in every recess.
  let grime = vec3f(0.036, 0.031, 0.026); let recess = clamp((1.0 - a.m.g) * 1.2 + (0.35 - height) * 0.5, 0.0, 1.0); var streak = 0.0;
  alb = mix(alb, grime + dust * 0.25, recess * (0.25 + 0.5 * f.wear) * (1.0 - metal * 0.6));
  if (!lying) {
    let ledge = fract((f.P.y - 1.6) / 3.4); let long = vec2f(4.1, 15.0); let runs = textureSampleGrad(noise, samp, w / long, wx / long, wy / long).g;
    // Not every floor has a ledge that sheds water, nor all of it.
    let sheds = smoothstep(-0.2, 0.45, big.g - 0.5 + 0.45 * sin(floor((f.P.y - 1.6) / 3.4) * 2.4 + big.b * 9.0));
    let under = pow(ledge, 2.2) * smoothstep(1.0, 0.95, ledge) * sheds; streak = smoothstep(0.35, 0.95, runs * 0.75 + under * 0.45 + (big.r - 0.5) * 0.3) * (0.15 + 0.85 * under) * (0.2 + f.wear);
    let foot = smoothstep(1.5, 0.0, f.P.y - 1.6 + (mid.b - 0.5) * 0.9) * step(1.55, f.P.y) * (0.25 + 0.6 * f.wear); let dirt = clamp(streak * 0.75 + foot * 0.6, 0.0, 0.88);
    alb = mix(alb, alb * vec3f(0.34, 0.31, 0.27) + grime * 0.25, dirt); rough = mix(rough, 0.82, dirt * 0.5);
    // Dark and wet up to the last high water, stained above it, overgrown with weed further down.
    let tide = f.P.y + (mid.r - 0.5) * 0.4 + (big.r - 0.5) * 0.7;
    if (tide < 1.6) {
      let soaked = smoothstep(0.68, 0.52, tide); let weed = smoothstep(0.45, 0.15, tide + (mid.b - 0.5) * 0.7) * 0.92;
      alb *= mix(vec3f(1), vec3f(0.55, 0.56, 0.47), smoothstep(1.6, 0.7, tide)); alb *= 1.0 - 0.6 * soaked;
      alb = mix(alb, mix(vec3f(0.02, 0.028, 0.008), vec3f(0.022, 0.016, 0.007), smoothstep(0.4, 0.6, big.b)) * (0.4 + 1.1 * mid.a), weed); rough = mix(rough, 0.2, soaked * 0.75);
    }
  } else if (up > 0.0) {
    let moss = smoothstep(0.74, 0.96, mid.b * 0.5 + big.r * 0.3 + recess * 0.5 + f.wear * 0.25 - 0.1) * k.porous * step(0.3, f.wear);
    alb = mix(alb, vec3f(0.028, 0.036, 0.014) * (0.5 + mid.a), moss * 0.7); alb *= 1.0 - 0.3 * smoothstep(0.55, 0.9, big.b);
  }

  // What the pixel can no longer resolve of the relief turns into roughness; water levels it.
  let lod = log2(max(max(length(gx), length(gy)) * texels, 1.0)); let lost = k.spread * lod * lod / (lod * lod + k.blend * k.blend);

  // Water: soaked pores, a film over the grain, puddles in the lows, rivulets on tight walls.
  let sky = select(clamp(0.5 + 0.35 * streak + 0.3 * e.rain, 0.0, 1.0), 1.0, up > 0.6) * smoothstep(-0.5, 0.1, up) * mix(select(0.0, 0.4, up > 0.75), 1.0, f.open); let wet = e.wet * sky; let soak = wet * k.porous; var f0 = mix(vec3f(0.04), alb, metal);
  alb *= mix(vec3f(1), pow(clamp(alb, vec3f(0.0), vec3f(1.0)), vec3f(0.16)) * 0.9, soak);
  var film = select(wet * mix(0.72, 0.62, k.porous), 1.0 - exp(-wet * 4.0), up > 0.75); var level_ = 0.0; var shore = 0.0;
  if (up > 0.75 && k.soft == 0.0) {
    let basin = textureSampleGrad(noise, samp, f.P.xz / 9.7 + 0.21, f.px.xz / 9.7, f.py.xz / 9.7); let drift = (basin.r - 0.5) * 1.15 + (big.r - 0.5) * 0.8 + (basin.a - 0.5) * 0.12;
    // Modelled ground says through its seed where water gathers: gutters and hollows.
    let sag = select(drift, drift * 0.55 + f.seed * 1.1 - 0.62, f.seed > 0.0);
    let depth = mix(-0.75, 0.42, wet) + sag - (height - 0.5) * 0.3; let flat_ = smoothstep(0.75, 0.95, up) * step(0.02, wet);
    level_ = smoothstep(0.0, 0.24, depth) * flat_;
    // Around a puddle the ground is soaked and gleams before it drowns.
    shore = smoothstep(-0.3, 0.1, depth) * flat_; film = max(film, shore); alb *= 1.0 - 0.25 * shore * k.porous;
  }
  // Even without a puddle, water stands between the grains and only their tips break it.
  let tips = smoothstep(0.35, 0.8, height) * (1.0 - shore * 0.8); rough = mix(rough, mix(0.13, 0.2 + 0.12 * tips, k.porous) + (mid.a - 0.5) * 0.08, film); n *= 1.0 - film * 0.5 - shore * 0.3; let keep = (1.0 - film * 0.75) * (1.0 - film * 0.75);
  if (level_ > 0.0) {
    var ripple = puddleSlope(f.P.xz, f.dist, e.time, e.rain);
    ripple = vec2f(dot(vec3f(ripple.x, 0.0, ripple.y), f.T), dot(vec3f(ripple.x, 0.0, ripple.y), f.B));
    n = mix(n, ripple, level_); alb *= 1.0 - 0.35 * level_ * k.porous; rough = mix(rough, 0.025, level_); metal *= 1.0 - level_; ao = mix(ao, f.ao, level_);
    if (f.id == ${Mat.asphalt} || f.id == ${Mat.crackedAsphalt}) { let oil = smoothstep(0.7, 0.85, big.b + (mid.a - 0.5) * 0.2) * level_; f0 = mix(f0, oilFilm(big.r + mid.a * 0.35, nv) * 0.09, oil * 0.6); }
  } else if (k.porous < 0.3 && abs(up) < 0.5 && wet > 0.05 && k.soft == 0.0 && f.dist < 20.0) {
    // Trickles that wander down with a heavy head and a thinning tail, and the beads they leave between them.
    let grain_ = max(length(wx), length(wy)); var slope = vec2f(0.0); var smooth_ = 0.0;
    let col = floor(w.x / 0.19); let q = cHash2(vec2f(col, 5.0)); let pace = 2.1 + 2.7 * q.y;
    let sway = textureSampleGrad(noise, samp, vec2f(q.x, w.y / 3.1 + q.y), vec2f(0.0, wx.y / 3.1), vec2f(0.0, wy.y / 3.1)).rb - 0.5;
    let tail = fract(w.y / pace + q.x * 9.0 + e.time * (0.04 + 0.1 * q.y) * smoothstep(0.0, 0.2, e.rain)); let reach = (0.25 + 0.6 * q.x) * wet;
    let half_ = 0.0045 * mix(0.55, 1.5, smoothstep(0.06, 0.0, tail)); let d = ((fract(w.x / 0.19) - 0.5 - (q.y - 0.5) * 0.4) * 0.19 - (sway.x + sway.y) * 0.07) / half_;
    let run = smoothstep(1.0, 0.8, abs(d)) * smoothstep(0.0, 0.004, tail) * smoothstep(reach, reach * 0.6, tail) * step(q.x * 0.9, wet) * smoothstep(half_ * 1.6, half_ * 0.5, grain_);
    slope.x = d * run * 0.95; smooth_ = run;
    let b = w / 0.024; let h = cHash2(floor(b)); let size = 0.12 + 0.24 * h.x * h.x; let v = fract(b) - 0.5 - (h - 0.5) * (0.9 - 2.0 * size);
    let drop = smoothstep(size, size * 0.8, length(v)) * step(fract(h.x * 7.0 + h.y), wet * smoothstep(0.25, 0.7, mid.r)) * smoothstep(size * 0.03, size * 0.01, grain_) * (1.0 - run);
    slope += v / size * drop * 0.7; smooth_ = max(smooth_, drop);
    n += vec2f(slope.x * dot(H, f.T) + slope.y * dot(U, f.T), slope.x * dot(H, f.B) + slope.y * dot(U, f.B)); rough = mix(rough, 0.06, smooth_);
  }
  f0 = mix(f0, vec3f(0.022), max(film * 0.6, level_) * (1.0 - metal));

  var o: Surf;
  let nz = sqrt(max(0.05, 1.0 - dot(n, n))); let r2 = rough * rough;
  o.normal = normalize(f.T * n.x + f.B * n.y + mix(f.N, vec3f(0.0, 1.0, 0.0), level_) * nz);
  o.albedo = clamp(alb, vec3f(0.0), vec3f(0.85)); o.metal = metal; o.rough = clamp(sqrt(sqrt(r2 * r2 + lost * keep * (1.0 - level_))), 0.02, 1.0);
  o.ao = clamp(ao, 0.0, 1.0); o.f0 = mix(f0, o.albedo, metal); o.soft = k.soft; o.glow = vec3f(0);
  // Painted lamps, shades and lanterns: any plain surface may shine.
  if (f.glow > 0.0) { o.glow = cGlow(alb, f.glow * f.glow * 32.0) * mix(0.35, 1.0, e.night) * (0.6 + 0.4 * nv); }
  return o;
}
`,
  [commonWgsl, waterWgsl],
);
