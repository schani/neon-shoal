import { wgsl } from 'three/tsl';
import { DAYTIME } from '../../globals';
import { Mat } from '../../geometry/meshWriter';
import { layerOf, LOOKS_PARAM, LOOKS_WGSL, LOW_LAYER } from '../library';
import { commonWgsl } from './common';
import type { N } from '../../nodes';
import { waterWgsl } from './water';

/** Parameters and arguments that hand the scans to a shader function. */
export const SCANS = 'hiC: texture_2d_array<f32>, samp: sampler, hiN: texture_2d_array<f32>, hiM: texture_2d_array<f32>, loC: texture_2d_array<f32>, loN: texture_2d_array<f32>, loM: texture_2d_array<f32>, noise: texture_2d<f32>';
export const SCAN_ARGS = 'hiC, samp, hiN, hiM, loC, loN, loM, noise';

/** Metres beyond which nothing shows of depth, grain and running water, and beyond which nothing shows of relief. */
export const MID = 26;
export const FAR = 91;

/** Every opaque, texture-mapped surface: scans without visible repeats, paint, weathering, water. `from`: how far off all that is drawn with it is at least. */
const written = (from: number) => wgsl(
  /* wgsl */ `
const CLOSE = ${from < MID}; const RELIEF = ${from < FAR};
${LOOKS_WGSL}

struct Tap { c: half3, n: half2, /** roughness, occlusion, paint or metal, height */ m: half4 }
fn tapMask(layer: i32, q: vec2f, gx: vec2f, gy: vec2f, hiM: texture_2d_array<f32>, loM: texture_2d_array<f32>, samp: sampler) -> vec4f {
  if (layer < ${LOW_LAYER}) { return textureSampleGrad(hiM, samp, q, layer, gx, gy); }
  return textureSampleGrad(loM, samp, q, layer - ${LOW_LAYER}, gx, gy);
}
fn tap(layer: i32, q: vec2f, gx: vec2f, gy: vec2f, relief: half, ${SCANS}) -> Tap {
  var n = half2(0.0);
  if (layer < ${LOW_LAYER}) {
    if (relief > 0.0) { n = (half2(textureSampleGrad(hiN, samp, q, layer, gx, gy).xy) * 2.0 - 1.0) * relief; }
    return Tap(half3(textureSampleGrad(hiC, samp, q, layer, gx, gy).rgb), n, half4(textureSampleGrad(hiM, samp, q, layer, gx, gy)));
  }
  let l = layer - ${LOW_LAYER};
  if (relief > 0.0) { n = (half2(textureSampleGrad(loN, samp, q, l, gx, gy).xy) * 2.0 - 1.0) * relief; }
  return Tap(half3(textureSampleGrad(loC, samp, q, l, gx, gy).rgb), n, half4(textureSampleGrad(loM, samp, q, l, gx, gy)));
}

/** The baked noise under a pixel foot tiles wide: too soft to need the scans' anisotropic filter. */
fn cloud(noise: texture_2d<f32>, samp: sampler, p: vec2f, foot: f32) -> half4 { return half4(textureSampleLevel(noise, samp, p, log2(max(foot * 1024.0, 1.0)))); }

fn hBar(x: f32, w: f32, px: f32) -> half { return half(cBar(x, w, px)); }
fn hLum(c: half3) -> half { return dot(c, half3(0.2126, 0.7152, 0.0722)); }
/** Old paint: chalky, a little lighter and greyer where sun and rain got at it. */
fn faded(tint: half3, age: half) -> half3 { let l = hLum(tint); return mix(tint, half3(l * 0.85 + 0.035), clamp(age, 0.0, 1.0) * 0.45); }

/** Rust from one row of fixings: bare around the few that leak, and the stain that runs down from them. Every one has its own reach, width and threads. */
fn leaks(along: f32, below: f32, row: f32, cell: f32, share: half, px: f32, noise: texture_2d<f32>, samp: sampler) -> half2 {
  let col = floor(along / cell); let r = cHash2(vec2f(col + cell * 90.0, row * 1.7)); let reach = half(mix(0.25, 1.6, r.y * r.y)); let down = half(below); if (half(r.x) > share || down > reach) { return half2(0.0); }
  let g = cHash2(vec2f(row * 3.1 + 7.7, col + cell * 40.0)); let off = half(along - (col + 0.35 + 0.3 * g.y) * cell); let wide = half(mix(0.03, 0.13, g.x * g.x));
  let thread = cloud(noise, samp, vec2f(along / 0.9 + r.y, below / 7.0 + g.y), px / 0.9); let across = off / wide; let swell = 1.0 - across * across;
  let bare = smoothstep(1.0, 0.7, length(half2(off, down * 0.7)) / (wide * 0.45) + (thread.b - 0.5) * 1.6);
  return half2(bare, half(0.55 + 0.45 * fract(r.y * 9.0)) * smoothstep(0.0, 1.0, swell + thread.b - 0.5) * smoothstep(0.0, 0.6, down / wide - across * across * 0.4) * smoothstep(1.0, 0.1, down / (reach * (0.1 + 1.5 * thread.g * max(swell, 0.0)))));
}

fn textured(f: Frag, e: Env, ${LOOKS_PARAM}, ${SCANS}) -> Surf {
  let k = lookOf(f.id, looks); let up = half(f.N.y); let lying = abs(up) > 0.7; let nv = half(max(dot(f.N, f.V), 0.0)); let far = half(min(f.dist, 1000.0)); let wear = half(f.wear); let open = half(f.open);
  // Metres along the wall and up, or across the ground. Curved walls unroll along their own uv.
  let H = normalize(select(vec3f(f.N.z, 0.0, -f.N.x), vec3f(1, 0, 0), lying) + vec3f(1e-5, 0, 0)); let U = select(vec3f(0, 1, 0), vec3f(0, 0, 1), lying);
  var w = vec2f(dot(f.P, H), dot(f.P, U)); var wx = vec2f(dot(f.px, H), dot(f.px, U)); var wy = vec2f(dot(f.py, H), dot(f.py, U));
  if (f.curved > 0.5 && !lying) { w.x = f.uv.x + f.part * 61.0; wx.x = f.dx.x; wy.x = f.dy.x; }
  // Large-scale variation: clouds, runs, flakes, grit.
  let px = sqrt(length(wx) * length(wy));
  let big = cloud(noise, samp, w / 17.0 + 0.37, px / 17.0); let mid = cloud(noise, samp, w.yx / 4.3, px / 4.3);
  // Walls are counted in storeys, sheets in lengths, also down a roof: water collects at the lower edge of one and drips onto the next.
  let ribbed = f.id == ${Mat.corrugated} || f.id == ${Mat.boxProfile}; let level_top = abs(up) > 0.97; let rise = f.P.y - 1.6;
  let climb = select(rise, f.uv.y * select(-1.0, 1.0, f.B.y >= 0.0), lying); let course = select(3.4, 1.7, ribbed); let row = floor(climb / course); let below = climb - row * course; let low = half(below); let high = half(course - below); let hx = half(min(px, 1000.0)); let above = half(clamp(rise, -100.0, 100.0));
  let along = select(w.x, f.uv.x, lying); var runs = half(0.5); if (!level_top) { runs = cloud(noise, samp, vec2f(along / 3.3 + row * 0.37, climb / 13.0), px / 3.3).g; }

  let texels = select(1024.0, 2048.0, k.layer < ${LOW_LAYER}); let sharp = 0.75;
  var q = f.uv / k.size; let gx = f.dx / k.size * sharp; let gy = f.dy / k.size * sharp;
  // Shifted copies of the scan side by side hide its repeat. Patterned scans shift by whole cells.
  let vast_ = textureSampleLevel(noise, samp, w / (max(k.size.x, k.size.y) * 7.3) + 0.11, 3.5); let vast = half4(vast_); let slow = vast_.r * 9.0; let pick = floor(slow); let seam = half(select(slow - pick, round(slow - pick), f.dist > 60.0));
  var s0 = cHash2(vec2f(pick, 3.7)); var s1 = cHash2(vec2f(pick + 1.0, 3.7));
  s0 = select(select(floor(s0 * k.grid) / max(k.grid, vec2f(1)), vec2f(0), k.grid == vec2f(0)), s0, k.grid < vec2f(0)); s1 = select(select(floor(s1 * k.grid) / max(k.grid, vec2f(1)), vec2f(0), k.grid == vec2f(0)), s1, k.grid < vec2f(0));

  // Parallax on deep surfaces near the camera.
  if (CLOSE && k.deep > 0.0 && f.dist < 22.0 && nv > 0.04) {
    let fade = smoothstep(22.0, 11.0, f.dist); let dir = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(f32(nv), 0.22) * k.relief * fade / k.size; let from_ = select(s0, s1, seam > 0.5);
    let steps = mix(16.0, 7.0, max(f32(nv), smoothstep(4.0, 16.0, f.dist))); var before = 0.0; var t = 0.0; var prev = 0.0;
    for (var i = 1.0; i <= steps; i += 1.0) {
      t = i / steps; let gap = 1.0 - t - tapMask(k.layer, q + from_ + dir * t, gx, gy, hiM, loM, samp).a;
      if (gap <= 0.0) { t = prev + (t - prev) * before / max(before - gap, 1e-4); break; }
      before = gap; prev = t;
    }
    q += dir * t;
  }
  // Further off a pixel spans whole ribs and courses, and one scan ends where the next begins.
  var a: Tap; let relief = select(half(0.0), smoothstep(90.0, 60.0, far), RELIEF); let zone = 0.12 * relief;
  if (seam <= 0.5 + zone) { a = tap(k.layer, q + s0, gx, gy, relief, ${SCAN_ARGS}); }
  if (seam > 0.5 - zone) {
    let b = tap(k.layer, q + s1, gx, gy, relief, ${SCAN_ARGS});
    if (seam >= 0.5 + zone) { a = b; } else { let t = clamp((seam - 0.5) * 8.0 / relief + (b.m.a - a.m.a) * 1.6 + 0.5, 0.0, 1.0); a.c = mix(a.c, b.c, t); a.n = mix(a.n, b.n, t); a.m = mix(a.m, b.m, t); }
  }
  var height = a.m.a; var n = a.n; var rough = a.m.r * k.rough.x + k.rough.y; let ao0 = half(f.ao); var ao = mix(1.0, a.m.g, 0.85) * ao0; var paint = a.m.b * k.painted; var metal = select(half(0.0), a.m.b, k.metal > 0.5);

  // Finishes fail where water stands or runs: along lower edges, under the ledge above, at the foot of the building.
  var weak = half(0.0); var chipped = a.c.g * 2.0; let edge = 1.02 - wear * 0.42; let plate = half2(cHash2(vec2f(floor(along / select(1.0, 0.754, f.id == ${Mat.corrugated})), row)));
  if (k.painted > 0.5) {
    let damp = 0.04 + 0.5 * smoothstep(0.35, 0.7, mid.r); weak = max(exp(-low / damp), 0.7 * exp(-high / (0.02 + 0.25 * mid.r)));
    if (k.rusts > 0.0) { weak = select(half(0.0), exp(-low / (0.01 + 0.05 * mid.b)) * smoothstep(0.45, 0.7, big.r), ribbed); }
    weak = select(weak, 0.5, level_top);
    if (!lying) { weak = max(weak, exp(-max(above, 0.0) / (damp + 0.1))); }
    weak = weak * 0.6 + (mid.b * 0.6 + big.b * 0.4) * 0.5 + select(half(0.0), (plate.y - 0.5) * 0.16, ribbed);
    let held = smoothstep(edge - 0.04, edge - 0.16, weak); let whole = held * max(1.0 - a.m.b, select(half(0.0), half(0.75), f.id == ${Mat.peelingPlaster}));
    chipped = mix(chipped, 1.0, whole); n *= 1.0 - 0.8 * whole; paint = mix(a.m.b, 1.0, held); a.m.g = mix(a.m.g, 1.0, whole); height = mix(height, 0.6, whole);
  } else if (f.id == ${Mat.stainedConcrete} || f.id == ${Mat.mossConcrete}) { a.c = mix(k.mean * hLum(a.c) / hLum(k.mean), a.c, 0.4); a.c = mix(k.mean, a.c, 0.55 + 0.45 * smoothstep(0.4, 0.8, runs * 0.6 + big.b * 0.4)); }

  // Colour. Paint takes the tint and ages; bare matter keeps the scan's colour and is only washed towards it.
  let sunny = clamp(0.3 + 0.7 * half(f.N.x) + 0.3 * max(up, 0.0), 0.0, 1.0) * open * smoothstep(1.0, 16.0, above + 1.6);
  let age = 0.25 + 0.75 * wear; let patchy = big.r * 0.6 + mid.r * 0.4;
  let own = half3(f.tint); var tint = own;
  if (f.id == ${Mat.hazard}) { tint = select(half3(0.02), own, fract((w.x + w.y) * 2.2) > 0.5); }
  let coat = faded(tint, age * (0.35 + patchy) + 0.5 * sunny) * chipped * (1.0 + 0.15 * sunny);
  let plain = step(2.985, dot(own, half3(1))); let grey = mix(half3(hLum(own)), own, 0.72); let shift = select(exp(log(clamp((grey + 0.004) / (k.mean + 0.004), half3(0.12), half3(6.0))) * k.wash * (1.0 - plain)), own / k.mean, k.glazed > 0.5);
  var alb = mix(a.c * shift, coat, paint); let dust = hLum(alb);
  // Years of sun: whole stretches of wall and roof have paled more than others.
  alb = mix(half3(hLum(alb)), alb, mix(0.8, 1.2, smoothstep(0.36, 0.64, vast.g))) * mix(0.86, 1.1, smoothstep(0.36, 0.64, vast.b));
  alb *= 0.82 + 0.36 * patchy; rough += (mid.a - 0.5) * 0.1;

  if (ribbed) {
    // Sheets of different batches, lapped over each other.
    alb *= (0.88 + 0.24 * plate.x) * (1.0 - 0.5 * hBar(below - 0.012, 0.024, px)) * (1.0 - 0.3 * hBar(fract(along / 0.754) * 0.754 - 0.01, 0.012, px));
  }
  // Finish flaked off to steel and rust; rust runs down from a fixing here and there.
  if (k.rusts > 0.0) {
    var leak = half2(0.0);
    if (!level_top) {
      let share = smoothstep(0.05, 0.7, wear) * smoothstep(0.3, 0.6, big.r) * 0.75; let mid_ = below + select(course * 0.5, -course * 0.5, below > course * 0.5);
      leak = max(leaks(along, course - below, row, 0.31, share, px, noise, samp), leaks(along, course - mid_, floor(climb / course + 0.5) + 0.5, 0.47, share * 0.6, px, noise, samp));
    }
    let gone = max(smoothstep(edge, edge + 0.04, weak), leak.x) * paint; let halo = smoothstep(edge - 0.12, edge, weak);
    alb = mix(alb, alb * half3(0.8, 0.45, 0.25) + half3(0.02, 0.006, 0.0), clamp(halo * 0.5 + leak.y, 0.0, 0.92) * paint);
    if (gone > 0.0) {
      var r = Tap(half3(0.08, 0.036, 0.021), half2(0.0), half4(0.8, 1.0, 0.0, 0.5)); if (CLOSE && f.dist < 25.0) { r = tap(${layerOf('rust')}, w / 1.3, wx / 1.3, wy / 1.3, 1.0, ${SCAN_ARGS}); }
      alb = mix(alb, r.c * half3(0.8, 0.7, 0.62), gone); rough = mix(rough, 0.86, gone); n += r.n * gone;
    }
  }
  if (!lying && (f.id == ${Mat.castConcrete} || f.id == ${Mat.panel} || f.id == ${Mat.concrete} || f.id == ${Mat.stainedConcrete})) {
    // Each storey was one pour: a rough joint, and lime washed out of it.
    alb *= 1.0 - 0.45 * hBar(below - 0.035 + (f32(mid.r) - 0.5) * 0.04, 0.014, px);
    alb = mix(alb, half3(0.42, 0.4, 0.35), 0.28 * smoothstep(0.62, 0.95, 1.0 - runs) * exp(-high / 0.9) * smoothstep(0.45, 0.7, big.a));
    if (f.id == ${Mat.castConcrete} || f.id == ${Mat.panel}) {
      // Shutters of the scan, 0.675 × 1.35 m: no two gave the same grey, and some castings were made good.
      let cell = (f.uv - vec2f(0.039, 0.571)) / vec2f(0.675, 1.35); let shutter = half2(cHash2(floor(cell))); let q_ = half2(fract(cell)); alb *= 0.9 + 0.2 * shutter.x;
      if (shutter.y > 0.93) { let d = min(min(q_.x - 0.08, 0.95 - q_.x) * 0.675, min(q_.y - 0.3 * shutter.x, 0.9 - q_.y) * 1.35) + (mid.a - 0.5) * 0.06; let mend = smoothstep(0.0, 0.012 + hx, d); alb = mix(alb, k.mean * half3(1.02, 1.05, 1.08), mend * 0.55); n *= 1.0 - 0.7 * mend; }
    }
    if (f.id == ${Mat.panel}) {
      // Cast against sawn boards.
      let b = f.uv.x / 0.118; let board = half2(cHash2(vec2f(floor(b), row))); let see = select(half(0.0), smoothstep(45.0, 15.0, far), RELIEF);
      alb *= 0.91 + 0.18 * board.x; alb *= 1.0 - 0.3 * hBar((fract(b) - 0.04) * 0.118, 0.007, px); n.x += (board.y - 0.5) * 0.14 * see; n.x += 0.35 * see * (hBar(fract(b) * 0.118, 0.006, px) - hBar((fract(b) - 0.08) * 0.118, 0.006, px));
    }
  }

  // Close-up grain.
  let near = smoothstep(5.0, 1.2, far);
  if (CLOSE && near > 0.0 && k.metal < 0.5) { let g = half2(textureSampleGrad(hiN, samp, f.uv / 0.37, ${layerOf('asphalt')}, f.dx / 0.37, f.dy / 0.37).xy) * 2.0 - 1.0; n += g * near * mix(0.12, 0.4, k.porous); }

  // Dirt: washed down from ledges, splashed up from the ground, settled in every recess.
  let grime = half3(0.036, 0.031, 0.026); let recess = clamp((1.0 - a.m.g) * 1.2 + (0.35 - height) * 0.5, 0.0, 1.0); var streak = half(0.0);
  alb = mix(alb, grime + dust * 0.25, recess * (0.25 + 0.5 * wear) * (1.0 - metal * 0.6));
  if (!lying) {
    let ledge = half(below / course);
    // Not every floor has a ledge that sheds water, nor all of it.
    let sheds = smoothstep(-0.2, 0.45, big.g - 0.5 + 0.45 * half(sin(row * 2.4 + f32(big.b) * 9.0)));
    let under = pow(ledge, 2.2) * smoothstep(1.0, 0.95, ledge) * sheds; streak = smoothstep(0.35, 0.95, runs * 0.75 + under * 0.45 + (big.r - 0.5) * 0.3) * (0.15 + 0.85 * under) * (0.2 + wear);
    let foot = smoothstep(1.5, 0.0, above + (mid.b - 0.5) * 0.9) * step(-0.05, above) * (0.25 + 0.6 * wear); let dirt = clamp(streak * 0.75 + foot * 0.6, 0.0, 0.88);
    alb = mix(alb, alb * half3(0.34, 0.31, 0.27) + grime * 0.25, dirt); rough = mix(rough, 0.82, dirt * 0.5);
    // Algae on the damp side, near the ground and under ledges.
    let algae = smoothstep(0.5, 0.85, mid.b * 0.4 + runs * 0.3 + 0.18 - 0.18 * half(f.N.x)) * max(exp(-max(above, 0.0) / 1.1), 0.7 * under) * k.porous * (0.3 + 0.7 * wear) * open;
    alb = mix(alb, half3(0.034, 0.043, 0.018) * (0.6 + mid.a), algae * 0.8);
    // Dark and wet up to the last high water, stained above it, overgrown with weed further down.
    let tide = above + 1.6 + (mid.r - 0.5) * 0.4 + (big.r - 0.5) * 0.7;
    if (tide < 1.6) {
      let soaked = smoothstep(0.68, 0.52, tide); let weed = smoothstep(0.45, 0.15, tide + (mid.b - 0.5) * 0.7) * 0.92;
      alb *= mix(half3(1), half3(0.55, 0.56, 0.47), smoothstep(1.6, 0.7, tide)); alb *= 1.0 - 0.6 * soaked;
      alb = mix(alb, mix(half3(0.02, 0.028, 0.008), half3(0.022, 0.016, 0.007), smoothstep(0.4, 0.6, big.b)) * (0.4 + 1.1 * mid.a), weed); rough = mix(rough, 0.2, soaked * 0.75);
    }
  } else if (up > 0.0) {
    let moss = smoothstep(0.74, 0.96, mid.b * 0.5 + big.r * 0.3 + recess * 0.5 + wear * 0.25 - 0.1) * k.porous * step(0.3, wear);
    alb = mix(alb, half3(0.028, 0.036, 0.014) * (0.5 + mid.a), moss * 0.7); alb *= 1.0 - 0.3 * smoothstep(0.55, 0.9, big.b);
  }

  // What the pixel can no longer resolve of the relief turns into roughness; water levels it.
  let lod = half(log2(max(max(length(gx), length(gy)) * texels, 1.0))); let lost = k.spread * lod * lod / (lod * lod + k.blend * k.blend);

  // Water: soaked pores, a film over the grain, puddles in the lows, rivulets on tight walls.
  // Under a roof the ground is only as wet as the feet that cross it, and the rain blows in unevenly; walls are splashed at the foot.
  let reached = smoothstep(0.1, 0.9, open + (mid.b - 0.5) * 0.6); let rain = half(e.rain); let sky = select(clamp(0.5 + 0.35 * streak + 0.3 * rain + rain * exp(-max(above, 0.0) / 0.3), 0.0, 1.0), half(1.0), up > 0.6) * smoothstep(-0.5, 0.1, up) * mix(select(half(0.0), 0.1 + 0.4 * mid.r, up > 0.75), 1.0, reached); let wet = half(e.wet) * sky; let soak = wet * k.porous; var f0 = mix(half3(0.04), alb, metal);
  var film = select(wet * mix(0.72, 0.62, k.porous), 1.0 - exp(-wet * 4.0), up > 0.75); alb *= select(mix(half3(1), pow(clamp(alb, half3(0.0), half3(1.0)), half3(0.24)) * 0.88, soak), half3(1.0 - (0.6 + 0.25 * smoothstep(0.1, 0.35, alb.g)) * film), up > 0.75); if (k.deep > 0.0 && up > 0.75) { alb *= 1.0 - 0.5 * film; } var level_ = half(0.0); var shore = half(0.0);
  if (up > 0.75 && k.soft == 0.0) {
    let basin = cloud(noise, samp, f.P.xz / 9.7 + 0.21, px / 9.7); let drift = (basin.r - 0.5) * 1.1 + (mid.r - 0.5) * 0.8 + (basin.a - 0.5) * 0.12;
    // Modelled ground says through its seed where water gathers: gutters and hollows.
    let sag = select(drift, drift * 0.55 + half(f.seed) * 1.1 - 0.62, f.seed > 0.0);
    let depth = mix(-0.75, 0.42, wet) + sag - (min(height, 0.7) - 0.5) * 0.3; let flat_ = smoothstep(0.75, 0.95, up) * step(0.02, wet);
    level_ = smoothstep(0.0, 0.24, depth) * flat_;
    // Joints fill first.
    if (k.deep > 0.0) { level_ = max(level_, smoothstep(0.38, 0.24, height) * smoothstep(0.1, 0.45, wet) * flat_); }
    // Around a puddle the ground is soaked and gleams before it drowns.
    shore = smoothstep(-0.3, 0.1, depth) * flat_; film = max(film, shore); alb *= 1.0 - 0.25 * shore * k.porous;
  }
  // Even without a puddle, water stands between the grains and only their tips break it.
  let tips = smoothstep(0.35, 0.8, height) * (1.0 - shore * 0.8); rough = mix(rough, select(mix(0.13, 0.2 + 0.12 * tips, k.porous), select(0.1 + 0.08 * tips, 0.07 + 0.03 * tips, k.deep > 0.0), up > 0.75) + (mid.a - 0.5) * 0.08, film); n *= 1.0 - (film * 0.5 + shore * 0.3) * select(half(1.0), half(0.3), k.deep > 0.0); let keep = (1.0 - film * 0.75) * (1.0 - film * 0.75);
  if (level_ > 0.0) {
    var slope = vec2f(0.0); if (CLOSE) { slope = puddleSlope(f.P.xz, f.dist, e.time, e.rain); } else if (RELIEF) { slope = puddleShiver(f.P.xz, f.dist, e.time, e.rain); }
    let ripple = half2(vec2f(dot(vec3f(slope.x, 0.0, slope.y), f.T), dot(vec3f(slope.x, 0.0, slope.y), f.B)));
    n = mix(n, ripple, level_); alb *= 1.0 - 0.35 * level_ * k.porous; rough = mix(rough, 0.05, level_); metal *= 1.0 - level_; ao = mix(ao, ao0, level_);
    if (f.id == ${Mat.asphalt} || f.id == ${Mat.crackedAsphalt}) { let oil = smoothstep(0.7, 0.85, big.b + (mid.a - 0.5) * 0.2) * level_; f0 = mix(f0, half3(oilFilm(f32(big.r + mid.a * 0.35), f32(nv))) * 0.09, oil * 0.6); }
  } else if (CLOSE && k.porous < 0.3 && abs(up) < 0.5 && wet > 0.05 && k.soft == 0.0 && f.dist < 12.0) {
    // Trickles that wander down with a heavy head and a thinning tail, and the beads they leave between them.
    let grain_ = max(length(wx), length(wy)); var slope = vec2f(0.0); var smooth_ = 0.0; let soaked = f32(wet);
    let col = floor(w.x / 0.19); let q = cHash2(vec2f(col, 5.0)); let pace = 2.1 + 2.7 * q.y;
    let sway = vec2f(cloud(noise, samp, vec2f(q.x, w.y / 3.1 + q.y), px / 3.1).rb) - 0.5;
    let tail = fract(w.y / pace + q.x * 9.0 + e.time * (0.04 + 0.1 * q.y) * smoothstep(0.0, 0.2, e.rain)); let reach = (0.25 + 0.6 * q.x) * soaked;
    let half_ = 0.0045 * mix(0.55, 1.5, smoothstep(0.06, 0.0, tail)); let d = ((fract(w.x / 0.19) - 0.5 - (q.y - 0.5) * 0.4) * 0.19 - (sway.x + sway.y) * 0.07) / half_;
    let run = smoothstep(1.0, 0.8, abs(d)) * smoothstep(0.0, 0.004, tail) * smoothstep(reach, reach * 0.6, tail) * step(q.x * 0.9, soaked) * smoothstep(half_ * 1.6, half_ * 0.5, grain_);
    slope.x = d * run * 0.95; smooth_ = run;
    let b = w / 0.024; let h = cHash2(floor(b)); let size = 0.12 + 0.24 * h.x * h.x; let v = fract(b) - 0.5 - (h - 0.5) * (0.9 - 2.0 * size);
    let drop = smoothstep(size, size * 0.8, length(v)) * step(fract(h.x * 7.0 + h.y), soaked * smoothstep(0.25, 0.7, f32(mid.r))) * smoothstep(size * 0.03, size * 0.01, grain_) * (1.0 - run);
    slope += v / size * drop * 0.7; smooth_ = max(smooth_, drop);
    n += half2(vec2f(slope.x * dot(H, f.T) + slope.y * dot(U, f.T), slope.x * dot(H, f.B) + slope.y * dot(U, f.B))); rough = mix(rough, 0.06, half(smooth_));
  }
  f0 = mix(f0, half3(0.022), max(film * 0.6, level_) * (1.0 - metal));

  var o: Surf;
  let nz = sqrt(max(0.05, 1.0 - dot(n, n))); let r2 = f32(rough) * f32(rough); let m = vec2f(n);
  o.normal = normalize(f.T * m.x + f.B * m.y + mix(f.N, vec3f(0.0, 1.0, 0.0), f32(level_)) * f32(nz));
  let lasting = clamp(alb, half3(0.0), half3(0.85)); o.albedo = vec3f(lasting); o.metal = f32(metal); o.rough = clamp(sqrt(sqrt(r2 * r2 + f32(lost * keep * (1.0 - level_)))), 0.02, 1.0);
  o.ao = f32(clamp(ao, 0.0, 1.0)); o.f0 = vec3f(mix(f0, lasting, metal)); o.soft = f32(k.soft); o.glow = vec3f(0);
  // Painted lamps, shades and lanterns: any plain surface may shine.
  if (f.glow > 0.0) { o.glow = cGlow(vec3f(alb), f.glow * f.glow * 32.0) * cBurn(e.night, ${DAYTIME.face}) * (0.6 + 0.4 * f32(nv)); }
  return o;
}
`,
  [commonWgsl, waterWgsl],
);

export const [texturedWgsl, midWgsl, farWgsl] = [0, MID, FAR].map(written) as [N, N, N];
