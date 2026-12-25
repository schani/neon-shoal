/** Tileable height fields and masks for every textured surface. One compute entry evaluates a layer, one resolves it, one filters mips. */
const noise = /* wgsl */ `
fn h1(n: u32) -> u32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn hu(p: vec2i, s: u32) -> u32 { return h1(u32(p.x) + h1(u32(p.y) + h1(s))); }
fn rnd(p: vec2i, s: u32) -> f32 { return f32(hu(p, s) & 0xffffffu) / 16777215.0; }
fn rnd2(p: vec2i, s: u32) -> vec2f { return vec2f(rnd(p, s), rnd(p, s + 71u)); }
fn wrap(p: vec2i, m: vec2i) -> vec2i { return ((p % m) + m) % m; }
fn grad(p: vec2i, m: vec2i, s: u32, f: vec2f) -> f32 { let a = rnd(wrap(p, m), s) * 6.2831853; return dot(vec2f(cos(a), sin(a)), f); }
/** Periodic gradient noise, about -0.7..0.7. */
fn gn(p: vec2f, m: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(grad(i, m, s, f), grad(i + vec2i(1, 0), m, s, f - vec2f(1, 0)), u.x),
             mix(grad(i + vec2i(0, 1), m, s, f - vec2f(0, 1)), grad(i + vec2i(1, 1), m, s, f - vec2f(1, 1)), u.x), u.y);
}
/** Fractal noise 0..1 over the unit square, \`f\` cells at the first octave. */
fn fbm(p: vec2f, f: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var r = 0.0; var m = f;
  for (var i = 0; i < oct; i++) { r += a * gn(p * vec2f(m), m, s + u32(i)); a *= 0.5; m *= 2; }
  return clamp(r * 0.95 + 0.5, 0.0, 1.0);
}
fn ridge(p: vec2f, f: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var r = 0.0; var m = f;
  for (var i = 0; i < oct; i++) { r += a * (1.0 - abs(gn(p * vec2f(m), m, s + u32(i))) * 2.2); a *= 0.5; m *= 2; }
  return clamp(r, 0.0, 1.0);
}
struct Cell { d: f32, e: f32, id: vec2i }
/** Periodic Voronoi: nearest distance, distance to the border, cell id. */
fn vor(p: vec2f, m: vec2i, s: u32, jitter: f32) -> Cell {
  let i = vec2i(floor(p)); let f = fract(p);
  var best = 9.0; var at = vec2f(0); var id = vec2i(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = vec2i(x, y); let w = wrap(i + c, m); let o = vec2f(c) + 0.5 + (rnd2(w, s) - 0.5) * jitter - f; let d = dot(o, o);
    if (d < best) { best = d; at = o; id = w; } } }
  var e = 9.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let c = vec2i(x, y); let o = vec2f(c) + 0.5 + (rnd2(wrap(i + c, m), s) - 0.5) * jitter - f; let v = o - at;
    if (dot(v, v) > 1e-5) { e = min(e, dot(0.5 * (at + o), normalize(v))); } } }
  return Cell(sqrt(best), e, id);
}
/** Order in which a finish gives way: ragged islands with fine teeth. */
fn chips(p: vec2f, f: vec2i, s: u32) -> f32 { return clamp(fbm(p, f, 6, s) * 0.62 + (ridge(p, f * 3, 4, s + 9u) - 0.55) * 0.35 + (fbm(p, f * 14, 3, s + 5u) - 0.5) * 0.3, 0.0, 1.0); }
fn ss(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
/** Inset of a rounded rectangle cell: f and size in the same units, r corner radius. */
fn inset(f: vec2f, size: vec2f, r: f32) -> f32 { let q = abs(f - size * 0.5) - size * 0.5 + r; return r - length(max(q, vec2f(0))) - min(max(q.x, q.y), 0.0); }
fn line(x: f32, n: f32) -> f32 { let f = fract(x * n); return min(f, 1.0 - f) / n; }
`;

/**
 * Metres covered by one repeat, and relief in metres, per texture layer.
 * Layers 0..15 follow the Mat ids; then hazard, rock, close-up grain, macro masks, bark.
 */
export const LAYERS: readonly { size: number; relief: number }[] = [
  { size: 3.4, relief: 0.012 }, // concrete
  { size: 3.4, relief: 0.02 }, // panel
  { size: 1.6, relief: 0.004 }, // tile
  { size: 2.8, relief: 0.012 }, // stucco
  { size: 2, relief: 0.003 }, // metal
  { size: 1.2, relief: 0.026 }, // corrugated
  { size: 2, relief: 0.012 }, // rust
  { size: 2, relief: 0.002 }, // darkMetal
  { size: 1.6, relief: 0.01 }, // wood
  { size: 1.8, relief: 0.07 }, // roofTile
  { size: 3.2, relief: 0.012 }, // asphalt
  { size: 2.4, relief: 0.022 }, // paving
  { size: 0.8, relief: 0.03 }, // grate
  { size: 1.5, relief: 0.0015 }, // plastic
  { size: 0.6, relief: 0.004 }, // fabric
  { size: 2, relief: 0.05 }, // soil
  { size: 1.2, relief: 0.001 }, // hazard
  { size: 4, relief: 0.25 }, // rock
  { size: 0.3, relief: 0.0012 }, // grain
  { size: 8, relief: 0.05 }, // macro
  { size: 1.3, relief: 0.035 }, // bark
];
export const GRAIN_LAYER = 18;
export const MACRO_LAYER = 19;
export const BARK_LAYER = 20;

/** Pat: height 0..1, roughness, tone (0.5 neutral), hue (0.5 neutral, up = rust, down = moss), wear (high goes first), occlusion. */
const patterns = /* wgsl */ `
struct Pat { h: f32, rough: f32, tone: f32, hue: f32, wear: f32, ao: f32 }

fn concrete(p: vec2f) -> Pat {
  let bi = i32(floor(p.y * 20.0)); let bf = fract(p.y * 20.0);
  let pi = vec2i(floor(p * 2.0));
  let board = rnd(vec2i(bi, pi.x), 3u);
  let grain = fbm(p + vec2f(board, 0), vec2i(5, 160), 3, 11u);
  let blot = fbm(p, vec2i(3), 5, 21u);
  let fin = 1.0 - ss(0.0, 0.05, min(bf, 1.0 - bf));
  let joint = min(line(p.x, 2.0), line(p.y, 2.0));
  let seam = 1.0 - ss(0.0006, 0.002, joint);
  let hc = fract(p * 4.0) - 0.5; let hd = length(hc) / 4.0;
  let hole = 1.0 - ss(0.0055, 0.0075, hd); let cup = 1.0 - ss(0.008, 0.013, hd);
  let bug = vor(p * 46.0, vec2i(46), 31u, 0.9); let pit = (1.0 - ss(0.07, 0.15, bug.d)) * step(0.93, rnd(bug.id, 5u));
  let drip = ss(0.0, 0.05, -hc.y) * ss(0.5, 0.0, -hc.y) * exp(-abs(hc.x + 0.02 * gn(p * vec2f(8, 24), vec2i(8, 24), 9u)) * 60.0);
  var o: Pat;
  o.h = 0.62 + (board - 0.5) * 0.16 + (grain - 0.5) * 0.22 + fin * 0.12 - seam * 0.35 - hole * 0.5 - cup * 0.12 - pit * 0.2 + (blot - 0.5) * 0.1;
  o.rough = 0.78 + (blot - 0.5) * 0.25 + hole * 0.1;
  o.tone = 0.5 + (board - 0.5) * 0.07 + (rnd(pi, 8u) - 0.5) * 0.09 + (blot - 0.5) * 0.34 + (grain - 0.5) * 0.1 - drip * 0.1 - hole * 0.16 - pit * 0.06 - seam * 0.1;
  o.hue = 0.5 + drip * 0.22 + (fbm(p, vec2i(4), 3, 77u) - 0.5) * 0.12;
  o.wear = chips(p, vec2i(5), 41u) + fin * 0.08 + seam * 0.15;
  o.ao = 1.0 - seam * 0.3 - hole * 0.5;
  return o;
}

fn panel(p: vec2f) -> Pat {
  let row = i32(floor(p.y * 3.0)); let sh = f32(row % 2) * 0.25;
  let q = vec2f(fract(p.x + sh) * 2.0, fract(p.y * 3.0)); let id = vec2i(i32(floor(fract(p.x + sh) * 2.0)), row);
  let sz = vec2f(1.7, 1.1333); let f = vec2f(fract(q.x), q.y) * sz; let d = inset(f, sz, 0.02);
  let r = rnd(id, 2u); let tilt = (rnd2(id, 6u) - 0.5) * 0.3;
  let body = ss(0.003, 0.011, d);
  let c = abs(f - sz * 0.5) - (sz * 0.5 - 0.1); let bd = length(c); let bolt = ss(0.02, 0.014, bd); let ring = ss(0.03, 0.026, bd) - bolt;
  let blot = fbm(p, vec2i(4), 5, 13u); let fine = fbm(p, vec2i(90), 2, 17u);
  let run = fbm(p, vec2i(34, 3), 3, 19u) * ss(0.5, 1.0, q.y);
  var o: Pat;
  o.h = body * (0.8 + dot(f / sz - 0.5, tilt) * 0.35) + bolt * 0.12 - ring * 0.1 + (fine - 0.5) * 0.03;
  o.rough = 0.5 + (blot - 0.5) * 0.3 + (1.0 - body) * 0.4 - bolt * 0.15;
  o.tone = 0.5 + (r - 0.5) * 0.12 + (blot - 0.5) * 0.14 - run * 0.1 - (1.0 - body) * 0.16 - ring * 0.1;
  o.hue = 0.5 + run * 0.08 + ring * 0.2;
  o.wear = chips(p, vec2i(7), 23u) + ss(0.05, 0.0, d) * 0.2 + ring * 0.2;
  o.ao = mix(0.65, 1.0, body) - ring * 0.15;
  return o;
}

fn mosaic(p: vec2f) -> Pat {
  let n = 32.0; let id = vec2i(floor(p * n)); let f = fract(p * n); let d = inset(f, vec2f(1), 0.16);
  let r = rnd(id, 1u); let t = (rnd2(id, 4u) - 0.5) * 0.5; let body = ss(0.05, 0.17, d);
  let blot = fbm(p, vec2i(4), 4, 9u); let lost = step(0.995, rnd(id, 12u));
  var o: Pat;
  o.h = body * (0.75 + dot(f - 0.5, t) * 0.5) * (1.0 - lost * 0.8);
  o.rough = mix(0.85, 0.16 + r * 0.12 + ss(0.5, 0.8, blot) * 0.25, body * (1.0 - lost));
  o.tone = 0.5 + ((r - 0.5) * 0.2 + (blot - 0.5) * 0.12) * body - (1.0 - body) * 0.13 - lost * 0.16;
  o.hue = 0.5 + (rnd(id, 14u) - 0.5) * 0.07 + (1.0 - body) * 0.05;
  o.wear = fbm((vec2f(id) + 0.5) / n, vec2i(6), 5, 15u) * 0.7 + (rnd(id, 16u) - 0.5) * 0.14;
  o.ao = mix(0.7, 1.0, body);
  return o;
}

fn stucco(p: vec2f) -> Pat {
  let w = vec2f(fbm(p, vec2i(4), 3, 3u), fbm(p, vec2i(4), 3, 5u));
  let trowel = fbm(p + (w - 0.5) * 0.1, vec2i(7, 11), 4, 7u); let sand = fbm(p, vec2i(150), 2, 8u);
  let c = vor((p + (w - 0.5) * 0.06) * 5.0, vec2i(5), 9u, 0.95); let crack = ss(0.02, 0.0, c.e) * ss(0.45, 0.7, fbm(p, vec2i(3), 3, 10u));
  let blot = fbm(p, vec2i(3), 5, 11u);
  var o: Pat;
  o.h = 0.4 + (trowel - 0.5) * 0.7 + (sand - 0.5) * 0.16 - crack * 0.4;
  o.rough = 0.86 + (blot - 0.5) * 0.12;
  o.tone = 0.5 + (blot - 0.5) * 0.26 + (trowel - 0.5) * 0.08 - crack * 0.22;
  o.hue = 0.5 + (fbm(p, vec2i(5), 3, 12u) - 0.5) * 0.1;
  o.wear = chips(p, vec2i(4), 13u) + crack * 0.12;
  o.ao = 1.0 - crack * 0.5;
  return o;
}

fn metal(p: vec2f) -> Pat {
  let brush = fbm(p, vec2i(3, 220), 3, 3u); let dent = fbm(p, vec2i(3), 3, 5u); let blot = fbm(p, vec2i(5), 5, 7u);
  let s = vor(p * vec2f(9, 7) + (blot - 0.5) * 0.5, vec2i(9, 7), 8u, 1.0); let scratch = ss(0.012, 0.0, s.e) * step(0.7, rnd(s.id, 9u));
  var o: Pat;
  o.h = 0.5 + (dent - 0.5) * 0.7 + (brush - 0.5) * 0.12 - scratch * 0.15;
  o.rough = 0.36 + (brush - 0.5) * 0.12 + (blot - 0.5) * 0.3 + scratch * 0.1;
  o.tone = 0.5 + (blot - 0.5) * 0.14 + (brush - 0.5) * 0.08;
  o.hue = 0.5 + ss(0.62, 0.8, blot) * 0.1;
  o.wear = chips(p, vec2i(6), 11u) + scratch * 0.12;
  o.ao = 1.0;
  return o;
}

fn corrugated(p: vec2f) -> Pat {
  let n = 10.0; let wave = cos(p.x * n * 6.2831853) * 0.5 + 0.5; let lap = p.y; let edge = ss(0.0, 0.012, lap);
  let sx = fract(p.x * n * 0.5) - 0.5; let sd = length(vec2f(sx / n * 2.0, p.y - 0.05)); let screw = ss(0.014, 0.009, sd);
  let blot = fbm(p, vec2i(4), 5, 5u); let run = fbm(p, vec2i(40, 2), 3, 6u);
  var o: Pat;
  o.h = (wave * 0.85 + screw * 0.15) * (0.88 + 0.12 * edge) - ss(0.03, 0.0, lap) * 0.06;
  o.rough = 0.42 + (blot - 0.5) * 0.35 + (run - 0.5) * 0.15;
  o.tone = 0.5 + (blot - 0.5) * 0.16 + (run - 0.5) * 0.12 + (wave - 0.5) * 0.1 - (1.0 - edge) * 0.2;
  o.hue = 0.5 + ss(0.5, 0.8, run) * ss(0.6, 0.0, abs(lap - 0.5)) * 0.12;
  o.wear = chips(p, vec2i(6, 4), 7u) + ss(0.2, 0.0, min(lap, 1.0 - lap)) * 0.2 + ss(0.03, 0.01, sd) * 0.2 + (run - 0.5) * 0.12;
  o.ao = 0.5 + 0.5 * wave;
  return o;
}

fn rust(p: vec2f) -> Pat {
  let w = fbm(p, vec2i(5), 4, 2u); let a = fbm(p + (w - 0.5) * 0.12, vec2i(6), 6, 3u); let fl = vor((p + (w - 0.5) * 0.05) * 12.0, vec2i(12), 4u, 1.0);
  let flake = ss(0.0, 0.1, fl.e) * step(0.55, rnd(fl.id, 5u)); let sp = fbm(p, vec2i(80), 3, 6u);
  var o: Pat;
  o.h = 0.35 + (a - 0.5) * 0.7 + flake * 0.18 + (sp - 0.5) * 0.25;
  o.rough = 0.88 - flake * 0.12;
  o.tone = 0.5 + (a - 0.5) * 0.5 + (sp - 0.5) * 0.2 - flake * 0.08;
  o.hue = clamp(0.66 + (a - 0.45) * 0.9 + (rnd(fl.id, 7u) - 0.5) * 0.12, 0.52, 1.0);
  o.wear = a * 0.55;
  o.ao = 1.0 - ss(0.45, 0.25, a) * 0.3;
  return o;
}

fn coated(p: vec2f) -> Pat {
  let peel = fbm(p, vec2i(120), 2, 3u); let blot = fbm(p, vec2i(4), 5, 5u);
  let s = vor(p * vec2f(5, 13) + (blot - 0.5) * 0.4, vec2i(5, 13), 6u, 1.0); let scratch = ss(0.01, 0.0, s.e) * step(0.75, rnd(s.id, 7u));
  var o: Pat;
  o.h = 0.5 + (peel - 0.5) * 0.4 + (blot - 0.5) * 0.4 - scratch * 0.2;
  o.rough = 0.42 + (blot - 0.5) * 0.35 + scratch * 0.1;
  o.tone = 0.5 + (blot - 0.5) * 0.18 + scratch * 0.12;
  o.hue = 0.5;
  o.wear = chips(p, vec2i(7), 9u) + scratch * 0.15;
  o.ao = 1.0;
  return o;
}

/** Boards 0.2 m wide and one repeat long; the first has no butt joint or nails, so it can serve as a post of any length. */
fn wood(p: vec2f) -> Pat {
  let n = 8.0; let i = i32(floor(p.y * n)); let f = fract(p.y * n); let r = rnd(vec2i(i, 1), 2u); let board = f32(i > 0);
  let x = fract(p.x + r); let v = rnd(vec2i(i, 0), 3u);
  let gap = ss(0.012, 0.04, min(f, 1.0 - f)); let butt = mix(1.0, ss(0.0006, 0.0026, min(x, 1.0 - x)), board);
  let warp = fbm(p, vec2i(4, 16), 3, 4u);
  let ring = 0.5 + 0.5 * sin((f * 5.0 + warp * 9.0 + v * 20.0) * 3.0); let grain = fbm(vec2f(p.x, p.y), vec2i(8, 230), 3, 5u);
  let end = abs(x - 0.5) - 0.482; let nd = min(length(vec2f(end * 1.6, (f - 0.25) * 0.2)), length(vec2f(end * 1.6, (f - 0.75) * 0.2)));
  let nail = ss(0.005, 0.0035, nd) * board; let body = gap * butt;
  var o: Pat;
  o.h = body * (0.72 + (v - 0.5) * 0.18 + (grain - 0.5) * 0.25 + (ring - 0.5) * 0.06) - nail * 0.1;
  o.rough = 0.66 + (grain - 0.5) * 0.25 - nail * 0.25;
  o.tone = 0.5 + (v - 0.5) * 0.22 * board + (ring - 0.5) * 0.12 + (grain - 0.5) * 0.24 - (1.0 - body) * 0.18 - nail * 0.18;
  o.hue = 0.52 + (rnd(vec2i(i, 0), 6u) - 0.5) * 0.12 + (ring - 0.5) * 0.06;
  o.wear = chips(p, vec2i(3, 18), 7u) + (1.0 - body) * 0.15;
  o.ao = mix(0.6, 1.0, body);
  return o;
}

fn kawara(p: vec2f) -> Pat {
  let n = 8.0; let fx = fract(p.x * n); let c = abs(fx - 0.5) * 2.0; let cap = c < 0.42;
  let arch = sqrt(max(0.0, 1.0 - (c / 0.42) * (c / 0.42))); let pan = pow(clamp((c - 0.42) / 0.58, 0.0, 1.0), 2.0);
  let y = p.y * n + select(0.16 * (1.0 - pan), 0.62 - 0.2 * arch, cap); let row = i32(floor(y)); let f = fract(y); let id = wrap(vec2i(i32(floor(p.x * n)) * 2 + i32(cap), row), vec2i(16, 8)); let r = rnd(id, 2u);
  let lip = ss(0.0, 0.05, f); let moss = fbm(p, vec2i(6), 5, 4u);
  var o: Pat;
  o.h = select(0.12 * pan, 0.3 + arch * 0.4, cap) + (1.0 - f) * 0.24 * lip + (r - 0.5) * 0.03;
  o.rough = 0.4 + r * 0.16 + (moss - 0.5) * 0.4;
  o.tone = 0.5 + (r - 0.5) * 0.24 + (moss - 0.5) * 0.12 - (1.0 - lip) * 0.2;
  o.hue = 0.5 + (rnd(id, 5u) - 0.5) * 0.1 - ss(0.58, 0.75, moss) * select(0.35, 0.08, cap);
  o.wear = chips(p, vec2i(5), 6u) + (1.0 - lip) * 0.1;
  o.ao = select(mix(0.5, 0.9, pan), 0.7 + 0.3 * arch, cap) * mix(0.5, 1.0, lip);
  return o;
}

fn asphalt(p: vec2f) -> Pat {
  let st = vor(p * 110.0, vec2i(110), 2u, 0.9); let low = fbm(p, vec2i(2), 4, 3u); let blot = fbm(p, vec2i(5), 5, 4u);
  let w = vec2f(blot, fbm(p, vec2i(5), 4, 6u)) - 0.5; let c = vor((p + w * 0.1) * 3.0, vec2i(3), 7u, 1.0); let crack = ss(0.012, 0.0, c.e) * ss(0.4, 0.6, fbm(p, vec2i(4), 3, 8u));
  let patch_ = ss(0.0, 0.01, inset(fract(p + vec2f(0.63, 0.2)) - vec2f(0.1, 0.55), vec2f(0.34, 0.22), 0.015));
  let stone = ss(0.55, 0.2, st.d);
  var o: Pat;
  o.h = 0.28 + low * 0.5 + stone * 0.14 * (1.0 - patch_ * 0.7) - crack * 0.3 + patch_ * 0.05;
  o.rough = 0.88 - stone * 0.12;
  o.tone = 0.5 + (rnd(st.id, 9u) - 0.5) * 0.3 * stone + (blot - 0.5) * 0.2 - crack * 0.25 - patch_ * 0.1;
  o.hue = 0.5;
  o.wear = fbm(p, vec2i(6), 5, 10u) * 0.9 + crack * 0.2;
  o.ao = 1.0 - crack * 0.6;
  return o;
}

fn setts(p: vec2f) -> Pat {
  let row = i32(floor(p.y * 12.0)); let big = f32(row % 3 == 0); let n = mix(8.0, 6.0, big); let x = p.x * n + f32(row % 2) * 0.5 + big * 0.25;
  let id = vec2i(wrap(vec2i(i32(floor(x)), row), vec2i(i32(n), 12))); let sz = vec2f(2.4 / n, 0.2); let f = vec2f(fract(x), fract(p.y * 12.0)) * sz;
  let wob = (vec2f(fbm(p, vec2i(24), 2, 2u), fbm(p, vec2i(24), 2, 3u)) - 0.5) * 0.02; let d = inset(f + wob, sz, 0.03);
  let r = rnd(id, 4u); let t = (rnd2(id, 5u) - 0.5) * 0.35; let body = ss(0.001, 0.017, d);
  let low = fbm(p, vec2i(2), 3, 7u); let grit = fbm(p, vec2i(70), 3, 8u); let blot = fbm(p, vec2i(4), 5, 9u);
  var o: Pat;
  o.h = body * (0.5 + (r - 0.5) * 0.16 + dot(f / sz - 0.5, t) * 0.4 + (grit - 0.5) * 0.12) + low * 0.32;
  o.rough = mix(0.92, 0.62 + (grit - 0.5) * 0.2, body);
  o.tone = 0.5 + ((r - 0.5) * 0.26 + (grit - 0.5) * 0.12 + (blot - 0.5) * 0.14) * body - (1.0 - body) * 0.09;
  o.hue = 0.5 + (rnd(id, 6u) - 0.5) * 0.12 * body - (1.0 - body) * ss(0.5, 0.7, blot) * 0.25;
  o.wear = chips(p, vec2i(6), 11u);
  o.ao = mix(0.72, 1.0, body);
  return o;
}

fn grating(p: vec2f) -> Pat {
  let bars = abs(fract(p.x * 20.0) - 0.5) * 2.0; let ties = abs(fract(p.y * 5.0) - 0.5) * 2.0;
  let b = ss(0.5, 0.62, bars); let t = ss(0.86, 0.9, ties); let k = max(b, t * 0.8); let serr = fract(p.y * 40.0);
  let blot = fbm(p, vec2i(4), 5, 5u);
  var o: Pat;
  o.h = k * (0.9 + 0.1 * ss(0.3, 0.5, abs(serr - 0.5)));
  o.rough = 0.45 + (blot - 0.5) * 0.3;
  o.tone = 0.5 * k + (blot - 0.5) * 0.14 * k;
  o.hue = 0.5 + ss(0.55, 0.8, blot) * 0.2;
  o.wear = fbm(p, vec2i(6), 5, 6u);
  o.ao = k * 0.95 + 0.05;
  return o;
}

fn plastic(p: vec2f) -> Pat {
  let peel = fbm(p, vec2i(70), 2, 3u); let blot = fbm(p, vec2i(3), 5, 4u); let scuff = fbm(p, vec2i(6, 60), 4, 5u);
  var o: Pat;
  o.h = 0.5 + (peel - 0.5) * 0.4 + (blot - 0.5) * 0.4;
  o.rough = 0.34 + (blot - 0.5) * 0.2 + ss(0.6, 0.8, scuff) * 0.2;
  o.tone = 0.5 + (blot - 0.5) * 0.12;
  o.hue = 0.5;
  o.wear = chips(p, vec2i(5), 6u) + ss(0.6, 0.8, scuff) * 0.12;
  o.ao = 1.0;
  return o;
}

fn cloth(p: vec2f) -> Pat {
  let n = 64.0; let q = p * n; let i = vec2i(floor(q)); let f = fract(q) - 0.5; let over = f32((i.x + i.y) % 2);
  let th = mix(cos(f.x * 3.14159) * (0.7 + 0.3 * cos(f.y * 6.2831)), cos(f.y * 3.14159) * (0.7 + 0.3 * cos(f.x * 6.2831)), over);
  let fold = fbm(p, vec2i(3, 1), 3, 4u); let blot = fbm(p, vec2i(3), 4, 5u);
  var o: Pat;
  o.h = th * 0.3 + fold * 0.7;
  o.rough = 0.92;
  o.tone = 0.5 + (th - 0.6) * 0.18 + (rnd(i, 6u) - 0.5) * 0.08 + (blot - 0.5) * 0.1 + (fold - 0.5) * 0.2;
  o.hue = 0.5;
  o.wear = fbm(p, vec2i(4), 5, 7u) * 0.8;
  o.ao = 0.7 + 0.3 * th;
  return o;
}

fn soil(p: vec2f) -> Pat {
  let a = fbm(p, vec2i(5), 6, 2u); let cl = vor(p * 16.0 + (a - 0.5) * 1.5, vec2i(16), 3u, 1.0); let clod = ss(0.5, 0.1, cl.d);
  let moss = ss(0.42, 0.66, fbm(p, vec2i(4), 5, 6u)); let peb = step(0.86, rnd(cl.id, 4u)) * (1.0 - moss);
  let fuzz = fbm(p, vec2i(110), 3, 7u); let tuft = fbm(p, vec2i(26), 4, 8u);
  var o: Pat;
  o.h = 0.2 + a * 0.45 + clod * mix(mix(0.12, 0.05, moss), 0.28, peb) + moss * (0.08 + (tuft - 0.5) * 0.3 + (fuzz - 0.5) * 0.12);
  o.rough = 0.95 - peb * clod * 0.25;
  o.tone = 0.44 + (a - 0.5) * 0.3 + peb * clod * 0.18 + (rnd(cl.id, 5u) - 0.5) * 0.08 * (1.0 - moss) + ((fuzz - 0.5) * 0.35 + (tuft - 0.5) * 0.4) * mix(0.4, 1.0, moss);
  o.hue = 0.53 - moss * 0.28;
  o.wear = fbm(p, vec2i(5), 5, 9u) * 0.9;
  o.ao = 0.7 + 0.3 * mix(clod, tuft, moss);
  return o;
}

fn hazard(p: vec2f) -> Pat {
  var o = coated(p); let s = abs(fract((p.x + p.y) * 4.0) - 0.5) * 2.0; let k = ss(0.485, 0.515, s);
  o.tone = mix(0.045, o.tone, k); o.h += k * 0.1; o.wear = o.wear + 0.04;
  return o;
}

fn rock(p: vec2f) -> Pat {
  let w = vec2f(fbm(p, vec2i(3), 4, 2u), fbm(p, vec2i(3), 4, 3u)) - 0.5; let c = vor((p + w * 0.16) * vec2f(4, 6), vec2i(4, 6), 4u, 1.0); let r = rnd(c.id, 5u);
  let a = ridge(p + w * 0.08, vec2i(4), 6, 6u); let fine = fbm(p, vec2i(40), 4, 7u); let cr = ss(0.0, 0.07, c.e);
  var o: Pat;
  o.h = (0.3 + r * 0.3 + a * 0.35) * (0.6 + 0.4 * cr) + (fine - 0.5) * 0.08;
  o.rough = 0.82 + (fine - 0.5) * 0.2;
  o.tone = 0.5 + (r - 0.5) * 0.2 + (a - 0.6) * 0.3 + (fine - 0.5) * 0.2 - (1.0 - cr) * 0.25;
  o.hue = 0.5 + (r - 0.5) * 0.1 - ss(0.55, 0.75, fbm(p, vec2i(5), 4, 8u)) * 0.2;
  o.wear = fbm(p, vec2i(5), 5, 9u);
  o.ao = mix(0.35, 1.0, cr);
  return o;
}

/** Long plates between fissures that run up the trunk. */
fn bark(p: vec2f) -> Pat {
  let w = vec2f(fbm(p, vec2i(4), 4, 2u), fbm(p, vec2i(4), 4, 3u)) - 0.5; let c = vor((p + w * vec2f(0.12, 0.2)) * vec2f(11, 3), vec2i(11, 3), 4u, 1.0); let r = rnd(c.id, 5u);
  let fibre = fbm(p + w * vec2f(0.05, 0.0), vec2i(56, 5), 4, 6u); let split = ss(0.17, 0.02, c.e + (fibre - 0.5) * 0.16); let moss = ss(0.56, 0.74, fbm(p, vec2i(4), 5, 8u));
  var o: Pat;
  o.h = (1.0 - split) * (0.55 + (r - 0.5) * 0.2) + (fibre - 0.5) * 0.5 + 0.2;
  o.rough = 0.88 + (fibre - 0.5) * 0.15;
  o.tone = 0.5 + (r - 0.5) * 0.14 + (fibre - 0.5) * 0.4 - split * 0.17;
  o.hue = 0.52 + (rnd(c.id, 7u) - 0.5) * 0.08 - moss * 0.2;
  o.wear = fbm(p, vec2i(5), 5, 9u) * 0.8;
  o.ao = 1.0 - split * 0.35;
  return o;
}

fn grain(p: vec2f) -> Pat {
  let a = fbm(p, vec2i(26), 4, 2u); let c = vor(p * 40.0, vec2i(40), 3u, 1.0);
  var o: Pat;
  o.h = a * 0.7 + ss(0.5, 0.0, c.d) * 0.3; o.rough = 0.5; o.tone = 0.5 + (a - 0.5) * 0.5; o.hue = 0.5; o.wear = a; o.ao = 1.0;
  return o;
}

/** tone: cloudy blotches; hue: vertical streaks; wear: ridged veins; ao: fine speckle. */
fn macroMasks(p: vec2f) -> Pat {
  var o: Pat;
  o.h = fbm(p, vec2i(3), 5, 2u); o.rough = 0.5;
  o.tone = ss(0.25, 0.75, fbm(p, vec2i(3), 6, 3u));
  o.hue = ss(0.35, 0.75, fbm(p + (fbm(p, vec2i(6), 3, 8u) - 0.5) * vec2f(0.015, 0.0), vec2i(40, 2), 4, 4u));
  o.wear = ridge(p, vec2i(4), 5, 5u);
  o.ao = fbm(p, vec2i(24), 4, 6u);
  return o;
}

fn pattern(layer: u32, p: vec2f) -> Pat {
  switch (layer) {
    case 0u: { return concrete(p); } case 1u: { return panel(p); } case 2u: { return mosaic(p); } case 3u: { return stucco(p); }
    case 4u: { return metal(p); } case 5u: { return corrugated(p); } case 6u: { return rust(p); } case 7u: { return coated(p); }
    case 8u: { return wood(p); } case 9u: { return kawara(p); } case 10u: { return asphalt(p); } case 11u: { return setts(p); }
    case 12u: { return grating(p); } case 13u: { return plastic(p); } case 14u: { return cloth(p); } case 15u: { return soil(p); }
    case 16u: { return hazard(p); } case 17u: { return rock(p); } case 18u: { return grain(p); } case 20u: { return bark(p); } default: { return macroMasks(p); }
  }
}
`;

/** Evaluates one layer into buffers, then derives normals, cavities and edge wear from the height field. */
export const PATTERN_WGSL = /* wgsl */ `
${noise}
${patterns}
struct Job { layer: u32, size: u32, metres: f32, relief: f32 }
@group(0) @binding(0) var<uniform> job: Job;
@group(0) @binding(1) var<storage, read_write> height: array<f32>;
@group(0) @binding(2) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(3) var surfaceOut: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var toneOut: texture_storage_2d<rgba8unorm, write>;

@compute @workgroup_size(8, 8) fn evaluate(@builtin(global_invocation_id) id: vec3u) {
  let r = pattern(job.layer, (vec2f(id.xy) + 0.5) / f32(job.size));
  let i = id.y * job.size + id.x;
  height[i] = clamp(r.h, 0.0, 1.0);
  masks[i] = vec2u(pack4x8unorm(vec4f(r.tone, r.hue, r.ao, r.wear)), pack4x8unorm(vec4f(r.rough, 0, 0, 0)));
}
fn at(p: vec2i) -> f32 { let n = i32(job.size); let q = (p + n * 4) % n; return height[u32(q.y * n + q.x)]; }
fn convexity(p: vec2i, r: i32) -> f32 {
  let d = i32(round(f32(r) * 0.7071));
  return at(p) - (at(p + vec2i(r, 0)) + at(p - vec2i(r, 0)) + at(p + vec2i(0, r)) + at(p - vec2i(0, r)) + at(p + vec2i(d, d)) + at(p - vec2i(d, d)) + at(p + vec2i(d, -d)) + at(p - vec2i(d, -d))) * 0.125;
}
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let k = job.relief * f32(job.size) / job.metres * 0.5;
  let g = vec2f(at(p + vec2i(1, 0)) - at(p - vec2i(1, 0)), at(p + vec2i(0, 1)) - at(p - vec2i(0, 1))) * k;
  let n = normalize(vec3f(-g, 1.0));
  textureStore(surfaceOut, id.xy, vec4f(n.xy * 0.5 + 0.5, unpack4x8unorm(masks[id.y * job.size + id.x].y).x, at(p)));
}
@compute @workgroup_size(8, 8) fn resolveTone(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy) * 2; let n = job.size; var m = vec4f(0);
  for (var i = 0u; i < 4u; i++) { m += unpack4x8unorm(masks[(id.y * 2u + (i >> 1u)) * n + id.x * 2u + (i & 1u)].x) * 0.25; }
  if (job.layer < 18u || job.layer == 20u) {
    let a = convexity(p, 5); let b = convexity(p, 18);
    m.z *= clamp(1.0 + min(a, 0.0) * 1.2 + min(b, 0.0) * 0.7, 0.35, 1.0);
    m.w = clamp(m.w + max(a, 0.0) * 1.1 + max(b, 0.0) * 0.4, 0.0, 1.0);
  }
  textureStore(toneOut, id.xy, m);
}
`;

/** Mip chain for the surface array: averages normals and turns the lost variance into roughness, so distant relief does not sparkle. */
export const MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn surfaceMip(@builtin(global_invocation_id) id: vec3u) {
  var n = vec3f(0); var r2 = 0.0; var h = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let t = textureLoad(src, id.xy * 2u + vec2u(i & 1u, i >> 1u), 0); let xy = t.xy * 2.0 - 1.0;
    n += vec3f(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))) * 0.25; r2 += t.z * t.z * 0.25; h += t.w * 0.25;
  }
  let len = clamp(length(n), 1e-3, 1.0); let variance = min(0.35, (1.0 - len) / len * 0.5);
  textureStore(dst, id.xy, vec4f(n.xy / len * 0.5 + 0.5, sqrt(clamp(r2 + variance, 0.0, 1.0)), h));
}
@compute @workgroup_size(8, 8) fn averageMip(@builtin(global_invocation_id) id: vec3u) {
  var s = vec4f(0);
  for (var i = 0u; i < 4u; i++) { s += textureLoad(src, id.xy * 2u + vec2u(i & 1u, i >> 1u), 0) * 0.25; }
  textureStore(dst, id.xy, s);
}
`;
