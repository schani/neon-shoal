import { wgsl } from 'three/tsl';
import { SIGN_SLOTS } from '../signs';
import { commonWgsl } from './common';

const wide = SIGN_SLOTS.wide;
const vec = (v: readonly number[]): string => `vec4f(${v.map((x) => x.toFixed(6)).join(', ')})`;

/** Things that shine: signs, tubes and LED adverts. */
export const lightsWgsl = wgsl(
  /* wgsl */ `
/** The colour a sign maker would pair with c. */
fn companion(c: vec3f, h: f32) -> vec3f {
  if (h < 0.4) { return vec3f(1.0, 0.72, 0.42); }
  if (h < 0.7) { return mix(c.gbr, vec3f(cLum(c)), 0.15); }
  return mix(c.brg, vec3f(0.2, 0.8, 1.0), 0.3);
}
/** Steady for most seeds; the top of the range blinks, stutters or dies for a moment. */
fn signBeat(seed: f32, time: f32) -> f32 {
  let h = cH1(seed * 7.3);
  if (seed > 0.95) { return 0.2 + 0.8 * step(0.45, cH1(floor(time * 14.0) + h * 91.0)) * step(0.3, cH1(floor(time * 0.8) + h * 17.0)); }
  if (seed > 0.86) { return 0.18 + 0.82 * smoothstep(0.45, 0.5, abs(fract(time * (0.3 + 0.35 * h) + h) - 0.5) * 2.0); }
  return 1.0 - 0.65 * step(0.985, cH1(floor(time * 11.0) + h * 53.0)) * step(0.8, h);
}

fn signFace(f: Frag, e: Env, atlas: texture_2d<f32>, atlasS: sampler) -> Surf {
  let s = textureSampleGrad(atlas, atlasS, f.uv, f.dx, f.dy); let nv = max(dot(f.N, f.V), 0.0);
  let c1 = f.tint; let c2 = companion(f.tint, cH1(f.seed * 3.1 + 0.4)); let beat = signBeat(f.seed, e.time);
  let power = f.glow * f.glow * 32.0 * mix(0.45, 1.0, e.night); let lit = step(0.004, f.glow);
  let nearby = smoothstep(14.0, 4.0, f.dist);
  // Raised glass: light bends towards the middle of the tube, and the tube stands off the board.
  let t = 1.5 / 4096.0; var slope = vec2f(0);
  if (nearby > 0.0 && lit > 0.0) {
    let r = textureSampleGrad(atlas, atlasS, f.uv + vec2f(t, 0), f.dx, f.dy); let u = textureSampleGrad(atlas, atlasS, f.uv + vec2f(0, t), f.dx, f.dy);
    slope = vec2f(s.r + s.g - r.r - r.g, s.r + s.g - u.r - u.g) * nearby * 1.6;
  }
  let tube = clamp(s.r + s.g, 0.0, 1.0); let core = smoothstep(0.55, 1.0, tube) * nearby;
  var o: Surf;
  let board = mix(vec3f(0.028, 0.03, 0.036) + c1 * 0.02, vec3f(0.62, 0.6, 0.55), s.b);
  let paint = mix(mix(board, c1, s.r), mix(vec3f(0.85, 0.82, 0.74), c2, 0.25), s.g);
  o.albedo = mix(paint * (1.0 - 0.35 * f.wear), mix(board * (1.0 - s.b * 0.5), vec3f(0.3), tube * 0.6), lit);
  let g1 = cGlow(c1, power * beat); let g2 = cGlow(c2, power * beat * 0.85);
  let halo = s.a * s.a * 0.16 + s.a * 0.035;
  o.glow = lit * ((g1 * s.r + g2 * s.g) * (1.0 + 0.5 * core) + mix(g1, g2, s.g / max(s.r + s.g, 0.02) * 0.5) * halo + mix(cGlow(mix(c1, vec3f(1.0, 0.93, 0.8), 0.72), power * 0.34 * (0.75 + 0.25 * beat)), g1 * 0.2, 0.25) * s.b * (1.0 - tube));
  o.normal = normalize(f.N + f.T * slope.x + f.B * slope.y);
  o.metal = 0.0; o.rough = mix(0.3, 0.1, max(tube, s.b * 0.6)); o.ao = f.ao; o.f0 = vec3f(0.05); o.soft = 0.0;
  return o;
}

fn neonTube(f: Frag, e: Env) -> Surf {
  let nv = max(dot(f.N, f.V), 0.0); let power = max(f.glow * f.glow * 32.0, 1.2) * mix(0.45, 1.0, e.night) * signBeat(f.seed, e.time);
  let m = max(max(f.tint.r, f.tint.g), max(f.tint.b, 1e-3)); let c = f.tint / m; let nearby = smoothstep(30.0, 6.0, f.dist);
  var o: Surf;
  o.glow = cGlow(f.tint, power) * mix(1.0, 0.55 + 0.7 * nv * nv, nearby) + mix(c, vec3f(1), 0.4) * power * 0.16 * pow(nv, 5.0) * nearby;
  o.albedo = f.tint * 0.2 + 0.02; o.metal = 0.0; o.normal = f.N; o.rough = 0.12; o.ao = f.ao; o.f0 = vec3f(0.05); o.soft = 0.0;
  return o;
}

const SLOTS = array<vec4f, ${wide.length}>(${wide.map((s) => vec([s.uv[0], s.uv[1], s.uv[2] - s.uv[0], s.uv[3] - s.uv[1]])).join(', ')});
const ASPECTS = array<f32, ${wide.length}>(${wide.map((s) => s.aspect.toFixed(4)).join(', ')});

fn disc(p: vec2f, r: f32, a: f32) -> f32 { return smoothstep(a, -a, length(p) - r); }
fn boxy(p: vec2f, b: vec2f, a: f32) -> f32 { let q = abs(p) - b; return smoothstep(a, -a, length(max(q, vec2f(0))) + min(max(q.x, q.y), 0.0)); }
fn turn(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn seg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let v = b - a; return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0)); }

fn koiFish(p0: vec2f, t: f32) -> f32 {
  var p = p0; p.y += sin(p.x * 5.0 - t * 5.0) * 0.06 * (0.6 - p.x);
  let body = length(p * vec2f(1.0, 2.6 + 1.2 * p.x)) - 0.34; let tail = max(abs(p.y) - (-p.x - 0.28) * 0.55, abs(p.x + 0.44) - 0.16); let fin = length((p - vec2f(0.02, 0.0)) * vec2f(1.6, 0.9)) - 0.2;
  return min(min(body, tail), max(fin, -p.x - 0.12));
}

/** One LED programme. p: x -asp..asp, y -1..1. a: antialiasing width. */
fn programme(n: i32, p: vec2f, asp: f32, c1: vec3f, c2: vec3f, seed: f32, e: Env, a: f32, atlas: texture_2d<f32>, atlasS: sampler) -> vec3f {
  let t = e.time; let hot = mix(c1, vec3f(1.0, 0.9, 0.75), 0.6);
  switch (n) {
    case 0: { // Running text
      let k = i32(cH1(seed * 9.7) * ${wide.length}.0) % ${wide.length}; let r = SLOTS[k]; let w = ASPECTS[k]; let x = (p.x * 0.5 + t * 0.42) / (w + 0.35); let u = fract(x) * (w + 0.35) / w; let v = p.y * 0.62 + 0.5;
      let i = step(u, 1.0) * step(0.0, v) * step(v, 1.0); let s = textureSampleLevel(atlas, atlasS, r.xy + clamp(vec2f(u, v), vec2f(0.03), vec2f(0.97)) * r.zw, clamp(log2(a * 220.0), 0.0, 5.0)) * i;
      let bar = smoothstep(a, -a, abs(abs(p.y) - 0.92) - 0.035) * step(0.5, fract(p.x * 1.5 - t * sign(p.y) * 0.6));
      return c1 * 0.05 + (c1 * s.r + hot * s.g) * 1.5 + c2 * bar;
    }
    case 1: { // An eye that looks around and blinks
      let look = vec2f(sin(t * 0.7 + seed * 9.0) + sin(t * 0.31), sin(t * 0.53) * 0.6) * vec2f(0.2, 0.12); let blink = 1.0 - pow(max(0.0, sin(t * 0.9 + seed * 20.0)), 60.0);
      let q = p / max(1.0, 1.0 / max(asp, 0.2)) ; let lid = (0.62 - 0.55 * q.x * q.x) * blink; let white_ = smoothstep(a, -a, abs(q.y) - lid) ; let r = length(q - look); let ang = atan2(q.y - look.y, q.x - look.x);
      let iris = smoothstep(a, -a, r - 0.42); let rays = 0.55 + 0.45 * sin(ang * 22.0 + sin(r * 30.0) * 0.6); var c = mix(c2 * 0.05, vec3f(0.5, 0.55, 0.6), white_);
      c = mix(c, c1 * (0.35 + rays * smoothstep(0.42, 0.2, r)), iris * white_); c *= 1.0 - smoothstep(a, -a, r - 0.17) * white_; c += vec3f(1) * disc(q - look - vec2f(-0.13, 0.15), 0.06, a) * white_;
      return c + c2 * smoothstep(0.035, 0.0, abs(abs(q.y) - lid)) * step(abs(q.x), 1.06);
    }
    case 2: { // Two koi circling
      var c = c1 * (0.04 + 0.05 * smoothstep(0.8, 1.0, sin(length(p) * 9.0 - t * 1.4)));
      for (var i = 0; i < 2; i++) {
        let an = t * 0.5 + f32(i) * 3.14159; let at = vec2f(cos(an), sin(an)) * vec2f(min(asp, 1.2) * 0.5, 0.48); var q = turn(p - at, -(an + 1.5708)); let d = koiFish(q / 0.85, t + f32(i) * 2.0) * 0.85; let spot = smoothstep(0.1, 0.2, sin(q.x * 13.0 + f32(i)) * sin(q.y * 17.0 + 1.0));
        c = mix(c, mix(mix(c1, vec3f(1, 0.95, 0.9), 0.75), select(c1, c2, i == 1), spot) * 1.1, smoothstep(a, -a, d)); c += c1 * 0.3 * exp(-max(d, 0.0) * 14.0);
      }
      return c;
    }
    case 3: { // Equaliser
      let n = max(4.0, floor(asp * 7.0)); let i = floor((p.x / asp * 0.5 + 0.5) * n); let fx = abs(fract((p.x / asp * 0.5 + 0.5) * n) - 0.5); let beat = pow(1.0 - fract(t * 1.9), 2.0);
      let h = clamp(0.25 + 0.35 * sin(t * 2.6 + i * 1.7 + seed * 30.0) * sin(t * 1.1 + i * 0.6) + 0.35 * cH1(i + floor(t * 7.6)) + 0.25 * beat, 0.06, 1.0) ; let y = p.y * 0.5 + 0.5; let cell = abs(fract(y * 14.0) - 0.5);
      return mix(c1, c2, y * y) * step(floor(y * 14.0) / 14.0, h) * smoothstep(0.42, 0.36, fx) * smoothstep(0.42, 0.34, cell) * 1.2 + c1 * 0.03;
    }
    case 4: { // Ramen
      var c = c1 * 0.05; let q = p * vec2f(1.0, 1.0) / min(1.0, asp * 0.95); let bowl = max(length(q * vec2f(0.92, 1.0) - vec2f(0, -0.12)) - 0.72, q.y + 0.12);
      let soup = length((q + vec2f(0, 0.12)) * vec2f(1.0, 3.6)) - 0.72; c = mix(c, c1 * (0.7 + 0.3 * step(0.0, sin(q.x * 20.0)) * step(abs(q.y + 0.4), 0.06)), smoothstep(a, -a, bowl)); c = mix(c, vec3f(1.0, 0.5, 0.14), smoothstep(a, -a, soup));
      let nd = abs(fract((q.x + 0.05 * sin(q.y * 26.0 + t)) * 9.0) - 0.5); c = mix(c, vec3f(1.0, 0.86, 0.5), smoothstep(0.34, 0.24, nd) * smoothstep(a, -a, soup + 0.12));
      c = mix(c, vec3f(1.0, 0.95, 0.85), disc((q - vec2f(0.34, -0.1)) * vec2f(1.0, 2.0), 0.17, a)); c = mix(c, vec3f(1.0, 0.45, 0.05), disc((q - vec2f(0.34, -0.1)) * vec2f(1.0, 2.0), 0.08, a));
      let lift = 0.12 * sin(t * 1.6); let ch = min(seg(q, vec2f(-0.2, 0.0 + lift), vec2f(0.75, 0.75 + lift)), seg(q, vec2f(-0.12, -0.02 + lift), vec2f(0.88, 0.62 + lift))); c = mix(c, c2, smoothstep(a, -a, ch - 0.03));
      for (var i = 0; i < 3; i++) { let x = q.x + 0.42 - f32(i) * 0.36 + 0.09 * sin(q.y * 7.0 - t * 2.2 + f32(i)); c += vec3f(0.5, 0.52, 0.55) * smoothstep(0.06, 0.0, abs(x)) * smoothstep(0.05, 0.25, q.y) * smoothstep(0.95, 0.45, q.y); }
      return c;
    }
    case 5: { // Folding polygons
      var c = vec3f(0); let q = p / min(1.0, asp);
      for (var i = 0; i < 6; i++) { let s = fract(t * 0.16 + f32(i) / 6.0); let r = turn(q, t * 0.4 + s * 2.4); let sides = 3.0 + floor(seed * 40.0) % 4.0; let an = atan2(r.y, r.x); let w = 6.2831853 / sides; let d = cos(floor(0.5 + an / w) * w - an) * length(r) - s * 1.5; c += mix(c1, c2, s) * smoothstep(0.045 + a, 0.02, abs(d)) * (1.0 - s) * 1.6; }
      return c + c1 * 0.03;
    }
    case 6: { // Weather, and it is right
      let q = p / min(1.0, asp); let wet = smoothstep(0.02, 0.12, e.rain); var c = mix(c1, c2, 0.5 + 0.5 * p.y) * 0.1; let s = vec2f(-0.28, 0.3); let an = atan2(q.y - s.y, q.x - s.x) + t * 0.3; let r = length(q - s);
      let sun = max(disc(q - s, 0.26, a), smoothstep(0.3, 0.6, cos(an * 8.0)) * step(0.33, r) * step(r, 0.45)); let moon = disc(q - s, 0.3, a) * (1.0 - disc(q - s - vec2f(0.14, 0.08), 0.27, a)); c += mix(vec3f(1.0, 0.62, 0.12) * sun, vec3f(0.85, 0.88, 1.0) * moon, step(0.6, e.night));
      let bob = vec2f(0.03 * sin(t), 0.0); let cloud = max(max(disc(q - bob - vec2f(-0.22, 0.0), 0.24, a), disc(q - bob - vec2f(0.12, 0.1), 0.32, a)), max(disc(q - bob - vec2f(0.44, -0.02), 0.2, a), boxy(q - bob - vec2f(0.1, -0.12), vec2f(0.38, 0.11), a))); c = mix(c, vec3f(0.62, 0.68, 0.78), cloud * mix(0.0, 1.0, max(wet, step(0.5, cH1(seed)))));
      let rx = q.x * 5.0 + q.y * 1.2; let ry = q.y * 1.6 + t * 1.8 + cH1(floor(rx)) * 3.0; c += c1 * wet * smoothstep(0.2, 0.1, abs(fract(rx) - 0.5)) * smoothstep(0.35, 0.2, abs(fract(ry) - 0.5)) * step(q.y, -0.22) * step(-0.92, q.y) * step(abs(q.x - 0.1), 0.6) * 1.4;
      return c;
    }
    case 7: { // Test card
      let i = floor((p.x / asp * 0.5 + 0.5) * 7.0); var c = 0.75 * vec3f(step(fract(i / 2.0 + 0.01), 0.49), step(i, 3.5), step(fract(i / 4.0 + 0.01), 0.49)); c = mix(c, vec3f(cH1(i + floor(p.y * 6.0) * 3.0 + floor(t * 12.0))) * 0.5, step(p.y, -0.55));
      let q = p / min(1.0, asp); let ring = length(q); c = mix(c, vec3f(0.02), smoothstep(a, -a, ring - 0.62)); let face = smoothstep(a, -a, abs(ring - 0.56) - 0.03) + disc((q - vec2f(-0.2, 0.12)) * vec2f(1.0, 0.7), 0.06, a) + disc((q - vec2f(0.2, 0.12)) * vec2f(1.0, 0.7), 0.06, a) + smoothstep(a, -a, abs(length(q - vec2f(0.0, -0.04)) - 0.26) - 0.03) * step(q.y, -0.12);
      return c + c1 * face * 1.3;
    }
    case 8: { // Cat
      let q = p / min(1.0, asp) - vec2f(0.0, 0.06 * sin(t * 2.0)); var c = c1 * (0.06 + 0.1 * smoothstep(0.2, 0.0, abs(fract(length(p) * 2.5 - t * 0.4) - 0.5)));
      let ears = min(max(abs(abs(q.x) - 0.4) * 1.9 + q.y - 0.82, -(q.y - 0.2)), 9.0); let head = min(length(q * vec2f(0.88, 1.05) + vec2f(0, 0.08)) - 0.56, ears); c = mix(c, mix(c1, vec3f(1.0, 0.93, 0.84), 0.55), smoothstep(a, -a, head));
      let wink = step(0.86, fract(t * 0.21 + seed)); let open_ = mix(0.13, 0.015, wink); let ex = (abs(q.x) - 0.24); let sq = select(1.0, 0.13 / open_, q.x > 0.0); c = mix(c, vec3f(0.02), disc(vec2f(ex, q.y * sq), 0.11, a)); c += vec3f(1) * disc(vec2f(abs(q.x) - 0.27, q.y * sq - 0.04), 0.03, a);
      c = mix(c, c2, disc((q + vec2f(0, 0.2)) * vec2f(0.8, 1.2), 0.05, a)); let mouth = abs(length(vec2f(abs(q.x) - 0.09, q.y + 0.25)) - 0.09); c = mix(c, vec3f(0.05), smoothstep(a, -a, mouth - 0.014) * step(q.y, -0.25)); let wh = min(seg(vec2f(abs(q.x), q.y), vec2f(0.38, -0.16), vec2f(0.78, -0.08)), seg(vec2f(abs(q.x), q.y), vec2f(0.38, -0.24), vec2f(0.78, -0.3)));
      return c + c2 * smoothstep(a + 0.006, 0.0, wh - 0.008);
    }
    default: { // Drive into the sunset
      let hz = -0.12; var c = mix(c2, c1, clamp(p.y * 0.8 + 0.4, 0.0, 1.0)) * 0.16; let s = p - vec2f(0.0, 0.22); let cut = step(0.0, sin((p.y - 0.4) * 26.0 + t * 1.2) + clamp(p.y * 2.2 + 0.4, -1.0, 2.0)); c = mix(c, mix(vec3f(1.0, 0.28, 0.3), vec3f(1.0, 0.75, 0.25), clamp(s.y + 0.5, 0.0, 1.0)), disc(s, 0.5, a) * cut * step(hz, p.y));
      if (p.y < hz) { let z = 0.34 / (hz - p.y + 0.03); let gx = abs(fract(p.x * z * 1.4) - 0.5); let gz = abs(fract(z * 1.6 + t * 0.9) - 0.5); c = c1 * (smoothstep(0.44 - a * z, 0.5, gx) + smoothstep(0.4 - a * z, 0.5, gz)) * smoothstep(9.0, 2.0, z) + c2 * 0.03; }
      return c;
    }
  }
}

fn ledScreen(f: Frag, e: Env, atlas: texture_2d<f32>, atlasS: sampler) -> Surf {
  let size = max(round(f.scale * 25.0) / 25.0, vec2f(0.1)); let pitch = clamp(min(size.x, size.y) / 64.0, 0.012, 0.07); let fw = vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))) * size; let px = max(fw.x, fw.y);
  let g = f.uv * size / pitch; let see = smoothstep(0.75, 0.28, px / pitch); let uv = mix(f.uv, (floor(g) + 0.5) * pitch / size, see); let asp = size.x / size.y;
  let slot = f.seed * 9.999; let n = i32(slot); let own = cH1(fract(slot) + f.seed); let c1 = f.tint / max(max(f.tint.r, f.tint.g), max(f.tint.b, 1e-3)); let c2 = companion(c1, own);
  // A tear runs through the picture now and then.
  let tick = floor(e.time * 0.5 + own * 9.0); let tear = step(0.9, cH1(tick)) * step(fract(e.time * 0.5 + own * 9.0), 0.12); let row = floor(uv.y * 24.0); let slip = (cH1(row + floor(e.time * 20.0)) - 0.5) * 0.12 * tear;
  let a = max(px, pitch * 0.5) * 2.0 / size.y; var p = (vec2f(fract(uv.x + slip), uv.y) * 2.0 - 1.0) * vec2f(asp, 1.0);
  // Portrait boards stack square pictures.
  let stack = asp < 0.62 && n != 3 && n != 5 && n != 9; if (stack) { p = vec2f(p.x / asp, fract(uv.y / asp) * 2.0 - 1.0); }
  var c = max(programme(n, p, select(asp, 1.0, stack), c1, c2, own, e, a * select(1.0, 1.0 / asp, stack), atlas, atlasS), vec3f(0));
  let bar = 0.86 + 0.14 * sin(uv.y * 5.0 - e.time * 2.0); c *= bar;
  // Each LED is a round lens in a black mask.
  let q = fract(g) - 0.5; let led = mix(1.0, smoothstep(0.42, 0.3, length(q)) * 1.9, see);
  let power = max(f.glow * f.glow * 32.0, 1.5) * mix(0.6, 1.0, e.night);
  let rim = max(max(cBar(f.uv.x * size.x, 0.08, fw.x), cBar((1.0 - f.uv.x) * size.x, 0.08, fw.x)), max(cBar(f.uv.y * size.y, 0.08, fw.y), cBar((1.0 - f.uv.y) * size.y, 0.08, fw.y)));
  var o: Surf;
  o.glow = c * led * power * 0.42 / (1.0 + power * 0.03) * (1.0 - rim) * (0.35 + 0.65 * smoothstep(0.0, 0.5, dot(f.N, f.V)));
  o.albedo = vec3f(0.018); o.metal = 0.0; o.normal = f.N; o.rough = mix(0.28, 0.45, rim); o.ao = f.ao; o.f0 = vec3f(0.04); o.soft = 0.0;
  return o;
}
`,
  [commonWgsl],
);
