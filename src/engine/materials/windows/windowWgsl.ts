import { wgsl } from 'three/tsl';
import { commonWgsl } from '../wgsl/common';
import { ROOM_BACK, ROOM_CURVE, ROOMS } from './roomList';
import { paneLayer } from './windowTextures';

const count = (use: string) => ROOMS.filter((r) => r.use === use).length;
const [HOMES, WORKS, SHOPS] = [count('home'), count('work'), count('shop')] as const;

/** Glazing with photographed rooms behind it. Colours are linear, 1 is 100 nits. */
export const windowWgsl = wgsl(
  /* wgsl */ `
const ROOM_SIZE = array<vec3f, ${ROOMS.length}>(${ROOMS.map((r) => `vec3f(${r.size.map((v) => v.toFixed(2)).join(', ')})`).join(', ')});

/** Lamps as a camera balanced for the street sees them: mostly tungsten, some tired fluorescent, few cold. */
fn lampTint(h: f32) -> vec3f {
  if (h < 0.42) { return vec3f(1.0, 0.56, 0.24); } if (h < 0.64) { return vec3f(1.0, 0.68, 0.4); } if (h < 0.78) { return vec3f(1.0, 0.86, 0.66); }
  if (h < 0.9) { return vec3f(0.78, 1.0, 0.8); } if (h < 0.965) { return vec3f(0.62, 0.84, 1.0); } if (h < 0.985) { return vec3f(1.0, 0.16, 0.12); } return vec3f(0.9, 0.3, 1.0);
}

/** kind: 0–0.4 lamp with a shade on a table, –0.6 pendant, –0.78 lit panel on the ceiling, above that a bare tube. */
struct Room { layer: i32, size: vec3f, flip: bool, lamp: vec3f, kind: f32 }
/** One of n rooms starting at \`first\`, with a lamp of its own somewhere. */
fn pickRoom(first: i32, n: i32, h: vec4f) -> Room {
  var r: Room; r.layer = first + min(n - 1, i32(h.x * f32(n))); r.size = ROOM_SIZE[r.layer]; r.flip = h.y > 0.5; r.kind = h.w;
  r.lamp = r.size * vec3f(0.2 + 0.6 * h.z, select(0.42, select(0.72, 0.93, h.w > 0.6), h.w > 0.4), 0.2 + 0.5 * fract(h.w * 7.31)); return r;
}

/** What a look into a room meets: the photograph, and where in the room that is. */
struct Seen { photo: vec3f, q: vec3f }
/** o: metres from its lower left front corner, d: into the room, px: metres one pixel covers at the pane, blur: extra mips. */
fn lookIn(rooms: texture_2d_array<f32>, roomsS: sampler, r: Room, o: vec3f, d0: vec3f, dist: f32, px: f32, blur: f32) -> Seen {
  let S = r.size; let d = select(d0, select(vec3f(-1e-4), vec3f(1e-4), d0 >= vec3f(0)), abs(d0) < vec3f(1e-4));
  let far = (select(vec3f(0), S, d > vec3f(0)) - o) / d; let t = max(min(far.x, min(far.y, far.z)), 0.0); var s: Seen; s.q = o + d * t;
  var p = clamp(s.q / S, vec3f(0), vec3f(1)); if (r.flip) { p.x = 1.0 - p.x; }
  let k = 1.0 / (1.0 + p.z * ${(1 / ROOM_BACK - 1).toFixed(5)}); let uv = vec2f(0.5 + (p.x - 0.5) * k, 0.5 - (p.y - 0.5) * k);
  let lod = max(log2(max(px * (dist + t) / max(dist, 0.1) * f32(textureDimensions(rooms).y) * k / S.y, 1e-3)), 0.0) + blur;
  let c = textureSampleLevel(rooms, roomsS, clamp(uv, vec2f(0.004), vec2f(0.996)), r.layer, lod).rgb; s.photo = c / (1.0 - ${ROOM_CURVE} * c); return s;
}
/** The room by its own lamp, with the contrast that brings: photographs with a long exposure are too even. */
fn lampLit(r: Room, s: Seen) -> vec3f {
  let l = cLum(s.photo); let w = s.q - r.lamp; return s.photo * (1.7 * l / (l + 0.16)) * (0.22 + 1.9 / (1.0 + dot(w, w) * 0.75));
}
/** The room by what falls in from the street, as a share of the light on the pane. */
fn dayLit(s: Seen) -> vec3f { return s.photo * 0.5 / (1.0 + 0.7 * s.q.z * s.q.z); }

/** Ten shades, foot at the bottom. x: metres outside of one, y: how much of the bulb it lets through there. */
fn shadeOf(n: i32, q: vec2f) -> vec2f {
  switch n {
    case 0: { let v = q.y / 0.2; return vec2f(max(abs(v) - 0.5, (abs(q.x) - mix(0.21, 0.1, v + 0.5)) / 0.2) * 0.2, 2.6 - 1.4 * v); }
    case 1: { return vec2f(max(abs(q.x) - 0.17, abs(q.y) - 0.1), 2.7 - 9.0 * abs(q.y)); }
    case 2: { return vec2f(length(q) - 0.11, 3.2); }
    case 3: { let v = clamp(q.y / 0.28 + 0.5, 0.0, 1.0); return vec2f(max(abs(q.y) - 0.14, abs(q.x) - mix(0.19, 0.045, sqrt(v))), 3.0 - 1.6 * v); }
    case 4: { let l = length(q * vec2f(1.0, 1.12)); return vec2f(l - 0.2, (2.4 - 5.0 * l) * (0.75 + 0.25 * step(0.3, fract(q.y / 0.036)))); }
    case 5: { return vec2f(max(abs(q.x) - 0.075, abs(q.y) - 0.25), 2.2 + 0.6 * sin(q.y * 95.0)); }
    case 6: { let x = abs(q.x) - 0.13; return vec2f(min(length(vec2f(x, q.y)), length(q + vec2f(0.0, 0.05))) - 0.055, 3.2 - 12.0 * q.y); }
    case 7: { return vec2f(max(length(q) - 0.19, -q.y), 0.25 + 9.0 * smoothstep(0.035, 0.01, q.y)); }
    case 8: { return vec2f(length(q) - 0.035, 13.0); }
    default: { return vec2f((length(q * vec2f(1.0, 5.0)) - 0.27) * 0.3, 3.0 - 20.0 * q.y); }
  }
}
/** The lamp itself, against the mean light of the room. */
fn roomLamp(r: Room, o: vec3f, d: vec3f, dist: f32, px: f32) -> f32 {
  let up = r.kind > 0.6 && r.kind <= 0.78; if (up && d.y < 0.02) { return 0.0; }
  let t = select(r.lamp.z / d.z, (r.size.y - 0.08 - o.y) / max(d.y, 0.02), up); let q = o + d * t - r.lamp; let a = px * (dist + t) / max(dist, 0.1);
  if (up) { let e = length(vec2f(q.x, q.z)) - 0.23; return 7.0 * smoothstep(a * 2.0, -a * 2.0, e) * min(1.0, 0.2 / a); }
  if (r.kind > 0.78) { return 11.0 * cBar(q.y, 0.035, a) * smoothstep(0.6 + a, 0.6 - a, abs(q.x)); }
  // In every third room it stands out of sight; of the shades only the first six stand on a table.
  if (fract(r.kind * 57.3) < 0.33) { return 0.0; } let s = 0.75 + 0.6 * fract(r.kind * 91.3);
  let b = shadeOf(i32(fract(r.kind * 23.7) * select(10.0, 6.0, r.kind <= 0.4)), q.xy / s); let near = q.xy / s; return smoothstep(a, -a, b.x * s) * min(1.0, 0.14 / a) * b.y * (0.09 + 0.42 * exp(-80.0 * dot(near, near)));
}

/** Card \`n\` of a grid of \`grid\` cells. p: 0..1 from its lower left. Premultiplied. */
fn paneCard(panes: texture_2d_array<f32>, panesS: sampler, layer: i32, grid: vec2f, n: f32, p: vec2f, lod: f32) -> vec4f {
  if (any(p < vec2f(0)) || any(p > vec2f(1))) { return vec4f(0); }
  let cell = vec2f(n % grid.x, floor(n / grid.x)); let pad = min(exp2(lod) * 0.75 / 1024.0, 0.4 / grid.y);
  let uv = (cell + vec2f(p.x, 1.0 - p.y)) / grid; let s = textureSampleLevel(panes, panesS, clamp(uv, cell / grid + pad, (cell + 1.0) / grid - pad), layer, lod); return vec4f(s.rgb * s.a, s.a);
}

/** Notices taped to the inside of a pane, yellowed and curling. rgb: paper as the street sees it, a: cover. */
fn tapedPaper(p: vec2f, size: vec2f, key: vec2f, px: f32) -> vec4f {
  var o = vec4f(0);
  for (var i = 0; i < 3; i++) {
    let k = cHash2(key + f32(i) * 7.3); let j = cHash2(key * 1.7 + f32(i) * 3.1 + 5.0); if (k.x > 0.72) { continue; }
    let half_ = select(vec2f(0.105, 0.148), select(vec2f(0.148, 0.105), vec2f(0.21, 0.297), j.y > 0.75), j.y > 0.5); let a = (j.x - 0.5) * 0.09;
    let m = p - half_ - vec2f(0.05, 0.06) - fract(k * 13.7) * max(size - 2.0 * half_ - 0.1, vec2f(0)); let q = vec2f(m.x + a * m.y, m.y - a * m.x + 0.012 * smoothstep(0.6, 1.0, m.x / half_.x) * j.x);
    let e = min(half_.x - abs(q.x), half_.y - abs(q.y)); let cover = clamp(0.5 + e / px, 0.0, 1.0);
    let row = q.y / 0.021; let word = cH1(floor(row) * 7.1 + floor(q.x / 0.017 + cH1(floor(row)) * 3.0) + j.x * 90.0); let inked = step(0.3, word) * smoothstep(0.25, 0.32, abs(fract(row) - 0.5) + 0.05) * step(0.022, e) * smoothstep(0.012, 0.004, px); let title = step(half_.y * 0.45, q.y) * step(q.y, half_.y * 0.72) * step(-half_.x * 0.75, q.x) * step(q.x, half_.x * (0.1 + 0.6 * j.x)) * step(0.16, fract(q.x / 0.027));
    let paper = mix(vec3f(0.62, 0.6, 0.53), vec3f(0.6, 0.47, 0.24), k.y * k.y) * (1.0 - 0.25 * noiseSlope(q * 23.0 + j * 40.0).x); let ink = mix(vec3f(0.06), vec3f(0.42, 0.04, 0.03), step(0.6, k.y));
    o = mix(o, vec4f(mix(paper, ink, max(inked * 0.7, title * 0.85)), 1.0), cover);
  }
  return o;
}

struct Bars { cover: f32, tilt: vec2f, edge: f32 }
/** Frame, mullions and one rail. edge: metres to the nearest of them. */
fn glazingBars(p: vec2f, size: vec2f, across: f32, rail: f32, frame: f32, bar: f32, fw: vec2f) -> Bars {
  let cx = size.x / across; let sx = (fract(p.x / cx + 0.5) - 0.5) * cx; let rim = min(p.x, size.x - p.x) < cx * 0.5; let hx = select(bar, frame, rim);
  let ey = min(p.y, size.y - p.y); let ry = p.y - rail; let nearRail = rail > 0.0 && abs(ry) - bar < ey - frame; let sy = select(select(-1.0, 1.0, p.y < size.y * 0.5) * ey, ry, nearRail); let hy = select(frame, bar, nearRail);
  var b: Bars; let ax = abs(sx) - hx; let ay = abs(sy) - hy;
  b.cover = max(clamp(0.5 - ax / max(fw.x, 1e-4), 0.0, 1.0), clamp(0.5 - ay / max(fw.y, 1e-4), 0.0, 1.0)); b.edge = max(min(ax, ay), 0.0);
  // Rounded arrises.
  b.tilt = vec2f(sign(sx) * smoothstep(-0.01, -0.001, ax) * step(ay, 0.0) * 0.0 + sign(sx) * smoothstep(-0.012, -0.002, ax) * step(0.0, ay + 0.002), sign(sy) * smoothstep(-0.012, -0.002, ay) * step(0.0, ax + 0.002));
  return b;
}

struct Film { dust: f32, spots: f32, water: f32, slope: vec2f, mist: f32 }
/** Everything on the outside of a pane, near enough to matter. m: metres, edge: distance to the frame, e: weather. */
fn paneFilm(panes: texture_2d_array<f32>, panesS: sampler, m: vec2f, edge: f32, px: f32, dirt: f32, wet: f32, time: f32) -> Film {
  var f: Film; let lod = log2(max(px * 1024.0 / 1.3, 1e-3)); let s = textureSampleLevel(panes, panesS, m / 1.3, ${paneLayer('dust')}, max(lod, 0.0));
  f.dust = dirt * (s.g * 0.55 + exp(-edge / 0.05) * (0.35 + 0.9 * s.g) + 0.25 * exp(-edge / 0.25) * s.g); f.spots = s.a * dirt * (1.0 - wet); f.water = 0.0; f.slope = vec2f(0); f.mist = 0.0;
  let nearby = wet * smoothstep(0.006, 0.0015, px) * smoothstep(0.1, 0.7, wet * 0.6 + 0.8 * noiseSlope(m * vec2f(1.7, 0.9)).x - 0.25);
  if (nearby > 0.01) {
    let scale = 1024.0 / 0.55; let bl = max(log2(max(px * scale, 1e-3)), 0.0); let u = m / 0.55; let k = 1.5 * exp2(bl) / 1024.0;
    let a = textureSampleLevel(panes, panesS, u, ${paneLayer('beads')}, bl); let r = textureSampleLevel(panes, panesS, u + vec2f(k, 0), ${paneLayer('beads')}, bl).g; let t = textureSampleLevel(panes, panesS, u + vec2f(0, k), ${paneLayer('beads')}, bl).g;
    f.water = a.a * nearby; f.slope = vec2f(a.g - r, a.g - t) * 1.6 * nearby;
    // Drops that run: one to a lane, dragging a clear track behind.
    let lane = floor(m.x / 0.085); let h = cHash2(vec2f(lane, 7.0)); let fall = time * (0.05 + 0.1 * h.x) + h.y * 9.0; let run = floor(fall); let y = m.y / 1.7 + fall; let g = cHash2(vec2f(lane, run + floor(m.y / 1.7 + fract(fall))));
    let at = fract(m.y / 1.7 + fract(fall)); let x = (fract(m.x / 0.085) - 0.5) * 0.085 - (g.x - 0.5) * 0.05 - 0.004 * sin(m.y * 21.0 + h.x * 40.0 + 2.0 * sin(m.y * 47.0));
    if (g.y > 0.45) {
      let track = smoothstep(0.004, 0.0015, abs(x)) * smoothstep(0.0, 0.02, at) * smoothstep(0.5, 0.05, at); f.water *= 1.0 - 0.9 * track; f.slope *= 1.0 - 0.9 * track; f.dust *= 1.0 - 0.7 * track;
      let q = vec2f(x, (at - 0.004) * 1.7) / vec2f(0.0045, 0.007); let d = dot(q, q); if (d < 1.0) { f.water = nearby; f.slope = -q * 0.8 * nearby; }
    }
  }
  return f;
}

/** Metres from the floor below to p, for walls of a building with 3.4 m storeys. */
fn aboveFloor(y: f32) -> f32 { return fract((y - 1.6) / 3.4 + 1e-4) * 3.4; }

struct Pane { size: vec2f, p: vec2f, fw: vec2f, px: f32, d: vec3f, h: vec4f, g: vec4f }
fn paneOf(f: Frag) -> Pane {
  var w: Pane; w.size = max(round(f.scale * 25.0) / 25.0, vec2f(0.12)); w.p = f.uv * w.size;
  w.fw = max(vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))) * w.size, vec2f(1e-4)); w.px = sqrt(w.fw.x * w.fw.y);
  w.d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.06)); let key = vec2f(f.seed * 255.0, fract(f.part * 97.13) * 61.0);
  w.h = vec4f(cHash2(key), cHash2(key + 19.7)); w.g = vec4f(cHash2(key + 41.3), cHash2(key + 67.9)); return w;
}

/** Glass over whatever is seen through it. id: which sheet, so that each hangs at its own slight angle. */
fn glaze(f: Frag, through: vec3f, inside: vec3f, haze: vec3f, film: Film, bars: Bars, frame: vec3f, m: vec2f, sheet: vec2f, size: vec2f, old: f32) -> Surf {
  var s: Surf; let glass = 1.0 - bars.cover; let lean = (cHash2(sheet + f.part * 311.0) - 0.5) * 0.024; let bow = (fract(m / max(size, vec2f(0.1))) - 0.5) * 0.007;
  var ripple = vec2f(0); if (f.dist < 45.0) { ripple = (noiseSlope(m * vec2f(2.3, 1.7) + sheet * 13.0).yz * 0.004 + noiseSlope(m * 7.1).yz * 0.0016) * old; }
  let tilt = mix(lean + bow + ripple + film.slope, bars.tilt * 0.7, bars.cover); s.normal = normalize(f.N + f.T * tilt.x + f.B * tilt.y);
  let shut = clamp(film.dust * 0.5 + film.spots * 0.22, 0.0, 0.85); let contact = 0.55 + 0.45 * smoothstep(0.0, 0.07, bars.edge);
  s.glow = (through * (1.0 - shut) + haze * shut * 0.35) * glass * contact;
  s.albedo = mix(inside * (1.0 - shut) + vec3f(0.17, 0.155, 0.13) * shut, frame, bars.cover); s.metal = 0.0; s.rough = mix(clamp(0.03 + film.dust * 0.4 + film.spots * 0.2 - film.water * 0.02, 0.03, 0.6), 0.42, bars.cover);
  s.ao = f.ao * mix(1.0, contact, 0.5); s.f0 = mix(mix(vec3f(0.12), vec3f(0.14, 0.18, 0.19), step(0.6, fract(f.part * 41.0))), vec3f(0.045), bars.cover); s.soft = 0.0; return s;
}

struct Break { hole: f32, line: f32 }
/** A pane with a stone through it: the hole, and cracks that run out from it to the frame. */
fn broken(p: vec2f, at: vec2f, k: f32, px: f32) -> Break {
  let q = p - at; let r = length(q); let turn = atan2(q.y, q.x) / 6.2831853 + 0.5; let n = 7.0 + floor(k * 5.0); let i = floor(turn * n); let u = fract(turn * n);
  let a = cH1(i + k * 31.0); let b = cH1((i + 1.0) % n + k * 31.0); var o: Break; o.hole = smoothstep(px, -px, r - mix(0.05 + 0.2 * a * a, 0.05 + 0.2 * b * b, u));
  let bend = (cH1(i * 3.7 + k) - 0.5) * 0.5; let off = (u - 0.5 - bend * smoothstep(0.0, 0.8, r)) / n * 6.2831853 * r; let ring = r - 0.16 - 0.22 * a; o.line = max(cBar(off, 0.0015, px), 0.6 * cBar(ring, 0.001, px)) * smoothstep(1.3, 0.3, r) * (1.0 - o.hole); return o;
}

/** A home or a workshop behind its window. */
fn windowPane(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let w = paneOf(f); let size = w.size; let h = w.h; let g = w.g; let d = w.d; let close = w.px < 0.02;
  // Whoever lives here has one kind of lamp in most rooms, and one idea of cleaning windows.
  let home = vec4f(cHash2(vec2f(f.part * 913.0, 3.0)), cHash2(vec2f(f.part * 617.0, 11.0)));
  let across = max(1.0, round(size.x / (0.75 + 0.5 * g.x))); let rail = select(0.0, size.y * 0.72, size.y > 1.2 && g.y > 0.45); let slim = select(0.045, 0.03, g.z > 0.5);
  var bars = glazingBars(w.p, size, across, rail, slim + 0.012, slim * 0.6, w.fw);
  // The sheet sits back in its frame.
  let slant = d.xy / max(d.z, 0.2); let p = w.p + slant * 0.035; let sheet = floor(p.x / size.x * across); let dirt = 0.25 + 1.1 * f.wear * (0.4 + home.w); var reveal = 0.0;
  var film: Film; film.dust = dirt * 0.22;
  if (close) {
    let back = glazingBars(p, size, across, rail, slim + 0.012, slim * 0.6, w.fw); reveal = clamp(back.cover - bars.cover, 0.0, 1.0);
    film = paneFilm(panes, panesS, p + h.xy * 7.0, back.edge, w.px, dirt, e.wet * step(0.02, e.wet), e.time);
  }

  let always = step(0.004, f.glow); var on = max(always, smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed)));
  on *= mix(1.0, 0.3 + 0.7 * step(0.35, cH1(floor(e.time * 4.0) + f.seed * 77.0)) * step(0.25, cH1(floor(e.time * 1.3) + f.seed * 13.0)), f.restless);
  var power = mix(0.45, 2.5, pow(fract(h.y * 5.7 + g.x), 1.6)) * (1.0 + 2.0 * f.glow) * mix(0.4, 1.0, e.night); var lamp = lampTint(select(home.x, fract(h.w * 3.1 + g.z), g.y > 0.7));
  let trade = home.y > 0.78; var r = pickRoom(select(0, ${HOMES}, trade), select(${HOMES}, ${WORKS}, trade), h); let sill = select(0.85, aboveFloor(f.P.y - dot(vec2f(w.p.y, 0.0), vec2f(f.B.y, 0.0))), abs(f.N.y) < 0.3);
  // Television: the only light in the room, low down and restless.
  let tv = step(0.86, fract(g.w * 9.7)); let beat = e.time * 2.2 + h.x * 90.0; let cut = 0.3 + 0.7 * mix(cH1(floor(beat)), cH1(floor(beat) + 1.0), smoothstep(0.75, 1.0, fract(beat))) + 0.08 * sin(e.time * 23.0);
  if (tv > 0.0) { lamp = mix(vec3f(0.3, 0.5, 1.0), vec3f(0.62, 0.6, 1.0), cH1(floor(beat * 0.5))); power = cut * (0.6 + 0.8 * h.y) * mix(0.15, 1.0, e.night); r.lamp.y = 0.8; r.kind = -1.0; }
  r.size.y = max(r.size.y, 2.6); let bottom = clamp(sill, 0.02, max(r.size.y - size.y - 0.08, 0.02)); r.size.y = max(r.size.y, bottom + size.y + 0.05); r.size.x = max(r.size.x, size.x + 0.4);
  let into = d + vec3f(film.slope * 0.9, 0.0); let o = vec3f(p.x + (r.size.x - size.x) * h.z, p.y + bottom, 0.0);
  // Breath and cooking on cold glass.
  var steam = 0.0; if (on > 0.0 && fract(g.x * 5.3) > 0.62) { steam = on * smoothstep(0.55, 0.0, p.y / size.y + 0.25 * (noiseSlope(p * vec2f(5.0, 3.0) + h.xy * 9.0).x - 0.5)) * (1.0 - film.water); }
  let kind = fract(h.x * 11.3 + g.y * 3.3); let sheer = kind < 0.17; let mean = vec3f(0.34);
  let seen = lookIn(rooms, roomsS, r, o, into, f.dist, w.px, 0.25 + 3.2 * steam + 1.5 * f32(sheer)); var c = lampLit(r, seen); var front = dayLit(seen);
  if (r.kind >= 0.0) { c += roomLamp(r, o, into, f.dist, w.px * (1.0 + 3.0 * steam)) * mix(vec3f(1.0), 0.6 / max(lamp, vec3f(0.3)), 0.35); }
  c = mix(c, mean * 0.8, steam * 0.45);

  // Somebody at home, out of focus: against the light by night, a paler shape in the dark by day.
  let someone = fract(g.z * 7.9 + h.w) > 0.7; let lodAt = max(log2(max(w.px * 270.0, 1e-3)), 0.0); let stand = vec2f(r.size.x * select(0.32 - 0.12 * g.x, 0.68 + 0.12 * g.x, r.lamp.x < r.size.x * 0.5), 0.0); let who = floor(g.x * 7.99);
  if (someone) {
    let z = 0.4 + 1.2 * g.w; let q = o + d * (z / d.z); let s = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), who, vec2f((q.x - stand.x) / 0.95 + 0.5, q.y / 1.9), lodAt + 1.7);
    c = c * (1.0 - 0.95 * s.a) + s.rgb * mean * 0.14; front = front * (1.0 - s.a) + s.rgb * 0.5 / (1.0 + z * z);
  }

  // Curtains and blinds: folds against the lamp by night, plain cloth in the shade of the lintel by day, when most are drawn aside. Each household has its own hour for that.
  let drawn = e.night > 0.15 + 0.7 * fract(h.y * 17.3 + home.z);
  let q = p + slant * 0.09; let u = q.x / size.x; let v = clamp(q.y / size.y, 0.0, 1.0); var cover = 0.0; var cloth = vec3f(0); var skin = vec3f(0);
  if (kind < 0.62) {
    let away = vec3f(o.xy + slant * 0.09, 0.09) - r.lamp; let pool = 0.12 + 1.9 / (0.6 + dot(away, away)); let hang = 1.0 - (size.y - q.y) / max(size.y + 0.12, 2.0); let lod = max(log2(max(w.px * 1024.0 / 2.4, 1e-3)), 0.0);
    let dye = mix(vec3f(0.72, 0.66, 0.55), mix(mix(vec3f(0.55, 0.2, 0.13), vec3f(0.16, 0.3, 0.34), step(0.5, h.w)), vec3f(0.62, 0.47, 0.17), step(0.8, h.y)), step(0.5, home.z) * 0.8);
    if (sheer) { let s = textureSampleLevel(panes, panesS, vec2f(q.x / 2.4 + h.w * 5.0, 1.0 - hang), ${paneLayer('sheer')}, lod); cover = s.a * 0.9 * max(f32(drawn || h.z > 0.5), smoothstep(0.004, -0.004, u - 0.3 - 0.35 * h.w)); cloth = s.g * pool * vec3f(0.62, 0.6, 0.56); skin = vec3f(0.7, 0.68, 0.62) * (0.12 + 1.3 * s.g * s.g); }
    else if (kind < 0.46) {
      // Two curtains, rarely quite closed.
      let gap = select(select(0.4 + 0.5 * h.w, 0.18 + 0.7 * h.w * h.w, drawn), 0.015 + 0.07 * h.w, kind > 0.36 && (drawn || h.y > 0.7)); let mid = 0.5 + 0.12 * (g.x - 0.5); let left = u < mid; let side = select(1.0 - u, u, left); let reach = (1.0 - gap) * select(1.0 - mid, mid, left) + 0.012 * sin(v * 7.0 + h.x * 9.0) + 0.02 * (1.0 - v);
      let squeeze = mix(1.0, 1.9, gap); let s = textureSampleLevel(panes, panesS, vec2f(side * size.x * squeeze / 2.4 + select(0.37, 0.0, left) + h.z, 1.0 - hang), ${paneLayer('curtain')}, lod + log2(squeeze)); let aa = w.fw.x / size.x;
      cover = smoothstep(reach + aa, reach - aa, side); cloth = s.g * s.g * pool * dye * mix(0.3, 1.2, g.w) * (1.0 + 1.5 * smoothstep(0.94, 1.0, v)); skin = dye * (0.15 + 1.1 * s.g * s.g);
    } else if (kind < 0.55) {
      // Venetian blind: bent, dusty, never level.
      let drop = 1.0 - (0.35 + 0.65 * step(select(0.6, 0.25, drawn), h.w) + 0.1 * h.z); let y = q.y + (h.z - 0.5) * 0.05 * (u - 0.5) + 0.004 * sin(u * 9.0 + h.x * 20.0); let n = floor(y / 0.026); let jog = cHash2(vec2f(n, h.x * 91.0)); let s = fract(y / 0.026);
      let tilt = (g.x - 0.35) * 1.4 + (jog.x - 0.5) * 0.35 + step(0.96, jog.y) * 0.8 * smoothstep(0.25, 0.0, abs(u - cH1(n + h.y))); let see = clamp(abs(tilt + slant.y * 0.8) * 0.75 + 0.22, 0.12, 1.0);
      let aa = w.fw.y / 0.026; let fine = smoothstep(1.2, 0.4, aa); cover = step(drop, v) * mix(1.0 - see, smoothstep(see - aa, see + aa, abs(s - 0.5) * 2.0), fine); cloth = vec3f(0.8, 0.76, 0.68) * pool * (0.1 + 0.25 * s * fine);
      skin = mix(vec3f(0.6, 0.58, 0.52), dye, 0.4 * step(0.7, h.y)) * mix(0.7, 0.3 + 0.8 * s, fine) * (0.85 + 0.3 * jog.x); cover = max(cover, step(drop, v) * cBar(abs(u - 0.5) * size.x - size.x * 0.3, 0.012, w.fw.x));
    } else {
      let drop = 1.0 - (0.3 + 0.7 * h.w) * select(0.5, 1.0, drawn); let crease = noiseSlope(vec2f(q.x * 3.0, q.y * 0.7) + h.xy * 20.0).x; let hem = 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(v - drop - 0.012)); cover = smoothstep(drop - 0.004, drop, v) * 0.985;
      cloth = dye * pool * (0.2 + 0.25 * crease) * mix(0.6, 1.5, g.x) * hem; skin = dye * (0.6 + 0.5 * crease) * hem;
    }
    // Whoever stands between the lamp and the cloth.
    if (someone && kind > 0.36) { let s = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), who, vec2f((o.x + slant.x * 0.09 - stand.x) / 1.15 + 0.5, (o.y + slant.y * 0.09) / 2.1), lodAt + 3.2); cloth *= 1.0 - 0.75 * s.a; }
    c = c * (1.0 - cover) + cloth * cover; front = mix(front, skin * 0.42, cover);
  }
  if (close && fract(h.z * 9.1 + g.y) > 0.5 && size.y > 0.7) {
    let z = p + slant * 0.2; let wide = min(0.85, size.x * 0.7); let at = (size.x - wide) * fract(g.w * 3.3); let n = floor(fract(g.x * 13.7) * 4.0); let set_ = select(${paneLayer('sill')}, ${paneLayer('plants')}, h.y > 0.45);
    let s = paneCard(panes, panesS, set_, vec2f(2, 2), n, vec2f((z.x - at) / wide, z.y / wide), max(log2(max(w.px * 512.0 / wide, 1e-3)), 0.0) + 0.6); let hide = 1.0 - 0.9 * cover;
    c = c * (1.0 - s.a * hide) + s.rgb * mean * 0.35 * hide; front = front * (1.0 - s.a * hide) + s.rgb * 0.8 * hide;
  }
  front *= 0.35 + 0.65 * smoothstep(0.0, 0.4, size.y - p.y + 0.1 * slant.y);
  if (close && fract(h.w * 5.3 + g.w) > 0.88) { let n = tapedPaper(p, size, h.xw * 31.0 + g.xz, w.px); c = mix(c, mean * 0.12 * n.rgb, n.a); front = mix(front, n.rgb, n.a); }
  // One in ten is open a sash wide; where nobody looks after things, some are broken, or patched with card.
  let fate = fract(h.y * 23.1 + g.z); let mine = sheet == floor(h.w * across); var bare = f32(mine && across > 1.0 && fate < 0.14); var crack = 0.0;
  if (f.wear > 0.6 && fate > 0.86 && mine) {
    if (fate > 0.94) { let card = mix(vec3f(0.34, 0.25, 0.15), vec3f(0.3, 0.31, 0.32), step(0.97, fate)) * (0.7 + 0.5 * noiseSlope(p * vec2f(3.0, 11.0) + h.xy * 40.0).x); c = card * 0.05; front = card; film.dust = 0.4; }
    else if (close) { let b = broken(p, vec2f((sheet + 0.3 + 0.4 * g.x) / across, 0.25 + 0.4 * g.w) * size, g.y, w.px); bare = b.hole; crack = b.line; }
  }
  // The side of the frame seen through the glass edge.
  c *= 1.0 - 0.8 * reveal; front = mix(front, f.tint * 0.2, reveal); if (bare > 0.0) { film.dust *= 1.0 - bare; film.spots *= 1.0 - bare; film.slope *= 1.0 - bare; }
  var frame = f.tint * 0.5 + 0.006; if (close) { frame *= 1.0 - 0.45 * f.wear * noiseSlope(w.p * vec2f(3.0, 9.0) + h.zw * 30.0).x; } else { frame *= 1.0 - 0.22 * f.wear; }
  let light = lamp * power * on; var s = glaze(f, c * light, front, mean * light * 2.0, film, bars, frame, p, vec2f(sheet, step(rail, p.y) + f.seed * 255.0), vec2f(size.x / across, size.y), 1.0);
  s.albedo = mix(s.albedo, vec3f(0.5, 0.55, 0.55), crack); s.f0 *= 1.0 - bare * (1.0 - bars.cover); s.rough = max(s.rough, max(bare, 0.5 * crack) * (1.0 - bars.cover)); return s;
}

/** A shop behind plate glass: deep, bright, stocked and staffed. */
fn shopWindow(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let w = paneOf(f); let size = w.size; let h = w.h; let g = w.g; let d = w.d; let across = max(1.0, round(size.x / 1.7)); let rail = select(0.0, size.y - 0.42, size.y > 2.0);
  let bars = glazingBars(w.p, size, across, rail, 0.05, 0.022, w.fw); let slant = d.xy / max(d.z, 0.2); let p = w.p + slant * 0.04; let back = glazingBars(p, size, across, rail, 0.05, 0.022, w.fw); let reveal = clamp(back.cover - bars.cover, 0.0, 1.0);
  let film = paneFilm(panes, panesS, p + h.xy * 7.0, back.edge, w.px, 0.18 + 0.8 * f.wear * (0.3 + g.w), e.wet * 0.55 * step(0.02, e.wet), e.time);
  let always = step(0.004, f.glow); var on = max(always, smoothstep(0.0, 0.004, min(e.lit * 1.6, 0.97) - (1.0 - f.seed))); on *= mix(1.0, 0.3 + 0.7 * step(0.35, cH1(floor(e.time * 4.0) + f.seed * 77.0)), f.restless);
  let night = 0.03 + 0.97 * on; let power = mix(1.3, 4.2, h.y) * (1.0 + 1.5 * f.glow) * mix(0.55, 1.0, e.night); let pick_ = fract(h.w * 3.1 + g.z); let lamp = select(select(vec3f(1.0, 0.64, 0.35), vec3f(1.0, 0.84, 0.64), pick_ > 0.4), vec3f(0.8, 1.0, 0.86), pick_ > 0.72);
  var r = pickRoom(${HOMES + WORKS}, ${SHOPS}, h); r.lamp = r.size * vec3f(0.2 + 0.6 * h.z, 0.98, 0.4); r.size.x = max(r.size.x, size.x + 0.3); let bottom = clamp(aboveFloor(f.P.y - w.p.y * f.B.y), 0.02, max(r.size.y - size.y - 0.05, 0.02)); r.size.y = max(r.size.y, bottom + size.y + 0.05);
  let o = vec3f(p.x + (r.size.x - size.x) * h.z, p.y + bottom, 0.0); let steam = step(0.7, g.x) * on * smoothstep(0.35, 0.0, p.y / size.y + 0.2 * (noiseSlope(p * vec2f(5.0, 3.0)).x - 0.5)) * (1.0 - film.water);
  let mean = vec3f(0.34); let seen = lookIn(rooms, roomsS, r, o, d + vec3f(film.slope * 0.9, 0.0), f.dist, w.px, 0.2 + 3.0 * steam); var c = mix(lampLit(r, seen), mean, steam * 0.45); var front = dayLit(seen);
  // Two people among the shelves, lit by the shop.
  for (var i = 0; i < 2; i++) {
    let k = cHash2(vec2f(f32(i) * 17.0 + f.seed * 255.0, f.part * 311.0)); if (k.x > 0.62) { continue; }
    let z = 1.1 + 2.6 * k.y; let q = o + d * (z / d.z); let s = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), floor(fract(k.x * 23.0) * 7.99), vec2f((q.x - r.size.x * (0.18 + 0.64 * fract(k.y * 7.7))) / 0.95 + 0.5, q.y / 1.9), max(log2(max(w.px * (1.0 + z / f.dist) * 270.0, 1e-3)), 0.0) + 0.7);
    c = c * (1.0 - s.a) + s.rgb * mean * (0.18 + 0.5 * k.y);
  }
  // Goods and plants on the floor behind the pane.
  if (g.y > 0.45) {
    let z = o.xy + slant * 0.45; let step_ = 1.15; let n = floor(z.x / step_); let k = cHash2(vec2f(n + f.seed * 255.0, 3.0 + f.part * 91.0)); let set_ = select(${paneLayer('stock')}, ${paneLayer('plants')}, k.x > 0.55);
    if (k.y > 0.6) { let s = paneCard(panes, panesS, set_, vec2f(2, 2), floor(fract(k.y * 31.0) * 4.0), vec2f(fract(z.x / step_), z.y / step_), max(log2(max(w.px * 540.0, 1e-3)), 0.0) + 0.6); c = c * (1.0 - s.a) + s.rgb * mean * 0.4; front = front * (1.0 - s.a) + s.rgb * 0.4; }
  }
  if (g.z > 0.55) { let n = tapedPaper(p, size, h.zy * 31.0 + g.yx, w.px); c = mix(c, mean * 0.14 * n.rgb, n.a); front = mix(front, n.rgb, n.a); }
  c *= 1.0 - 0.8 * reveal; front = mix(front, f.tint * 0.2, reveal); let light = lamp * power * night;
  return glaze(f, c * light, front, mean * light * 1.5, film, bars, f.tint * 0.4 + 0.006, p, vec2f(floor(p.x / size.x * across), step(rail, p.y) + f.seed * 255.0), vec2f(size.x / across, size.y), 0.7);
}

/** Rolled or etched glass: the room as soft patches of light, and whatever stands close behind as a stain. Dyed film gives both its own colour. */
fn frostedPane(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler, dyed: bool) -> Surf {
  let w = paneOf(f); let size = w.size; let h = w.h; let g = w.g; let across = max(1.0, round(size.x / 1.0)); let bars = glazingBars(w.p, size, across, 0.0, 0.05, 0.022, w.fw); let p = w.p; let close = w.px < 0.02;
  var film: Film; film.dust = 0.12 + 0.3 * f.wear; if (close) { film = paneFilm(panes, panesS, p + h.xy * 7.0, bars.edge, w.px, 0.3 + f.wear * (0.4 + g.w), e.wet, e.time); }
  let always = step(0.004, f.glow); let on = max(always, smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed))); let slant = w.d.xy / max(w.d.z, 0.2);
  // Rolled in a pattern of dimples, which break up whatever light comes through.
  let nearby = smoothstep(0.004, 0.001, w.px); let dimple = (noiseSlope(p * mix(70.0, 160.0, h.x) + h.zw * 50.0) - vec3f(0.5, 0.0, 0.0)) * nearby;
  var r = pickRoom(0, ${HOMES + WORKS}, h); r.size.x = max(r.size.x, size.x + 0.4); let o = vec3f(p.x + (r.size.x - size.x) * h.z, p.y + 0.9, 0.0);
  let seen = lookIn(rooms, roomsS, r, o, w.d * vec3f(0.5, 0.5, 1.0) + vec3f(dimple.yz * 0.2, 0.0), f.dist, w.px, 5.0); let hot = p + slant * 0.4 + dimple.yz * 0.06 - vec2f(size.x * (0.2 + 0.6 * h.w), size.y * (0.55 + 0.6 * g.w));
  var c = lampLit(r, seen) * 0.45 + 0.03; c += (0.05 + 1.5 * exp(-dot(hot, hot) * 9.0) + 0.5 * exp(-dot(hot, hot) * 1.7)) * mix(vec3f(0.5), seen.photo, 0.4); c *= 1.0 + 0.5 * dimple.x;
  // Rain has washed the soot down in runs; some of it is wired against burglars.
  let runs = noiseSlope(vec2f(p.x * 17.0, p.y * 0.9) + h.xy * 30.0).x; let soot = clamp((0.25 + 0.9 * f.wear) * (runs * 1.5 - 0.35) * (0.5 + 0.7 * (1.0 - p.y / size.y)), 0.0, 0.7); let wired = step(0.55, h.z); let mesh = abs(fract(p / 0.021) - 0.5) * 0.021;
  let wire = wired * mix(0.09, max(cBar(mesh.x, 0.0005, w.px), cBar(mesh.y, 0.0005, w.px)), smoothstep(0.012, 0.005, w.px)); c *= (1.0 - 0.6 * soot) * (1.0 - 0.7 * wire);
  var front = vec3f(0.022, 0.026, 0.024) * (0.75 + 0.5 * noiseSlope(p * vec2f(1.9, 1.3) + h.xy * 30.0).x) + dayLit(seen) * 0.16 + vec3f(0.05, 0.044, 0.035) * soot + 0.04 * wire; let blur = max(log2(max(w.px * 1024.0 / 3.8, 1e-3)), 0.0);
  let who = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), floor(g.x * 7.99), vec2f((p.x - size.x * (0.35 + 0.3 * h.z)) / 0.95 + 0.5, (p.y + 0.9) / 1.9), blur + 4.0) * step(0.72, g.y); c *= 1.0 - 0.8 * who.a; front = mix(front, who.rgb * 0.3 + 0.02, 0.5 * who.a);
  let wide = min(0.9, size.x); let thing = paneCard(panes, panesS, select(${paneLayer('sill')}, ${paneLayer('plants')}, h.x > 0.6), vec2f(2, 2), floor(fract(g.x * 13.7) * 4.0), vec2f((p.x - (size.x - wide) * g.z) / wide, p.y / wide + 0.05) + dimple.yz * 0.03, max(log2(max(w.px * 512.0 / wide, 1e-3)), 0.0) + 3.2) * step(0.3, fract(g.z * 5.1));
  c *= 1.0 - 0.8 * thing.a; front = front * (1.0 - 0.8 * thing.a) + thing.rgb * 0.45; front *= 0.4 + 0.6 * smoothstep(0.0, 0.4, size.y - p.y); let damp = exp(-p.y / 0.12) * noiseSlope(vec2f(p.x * 9.0, p.y * 3.0) + h.xy * 30.0).x; c *= 1.0 - 0.45 * damp;
  if (dyed) { front = mix(vec3f(cLum(f.tint)), f.tint, 0.7) * (0.12 + 2.0 * front); }
  let light = select(lampTint(select(fract(h.w * 3.1 + g.z), cHash(vec2f(f.part * 913.0, 3.0)), g.y < 0.5)) * mix(0.3, 1.6, h.y * h.y), f.tint / max(cLum(f.tint), 0.02) * mix(0.35, 0.9, h.y), dyed) * on * (1.0 + 2.0 * f.glow) * mix(0.25, 1.0, e.night);
  var s = glaze(f, c * light, front, vec3f(0.3) * light, film, bars, select(f.tint * 0.5 + 0.006, vec3f(0.03), dyed), p, vec2f(floor(p.x / size.x * across), f.seed * 255.0), size, 0.5); let glass = 1.0 - bars.cover; s.normal = normalize(s.normal + (f.T * dimple.y + f.B * dimple.z) * 0.1 * glass);
  // What a rough face throws back is scattered, and dulled by the soot.
  s.f0 *= mix(1.0, 0.7 - 0.5 * soot, glass); s.rough = mix(max(s.rough, mix(0.36, 0.2, nearby)), s.rough, max(film.water, bars.cover)); return s;
}

/** Glass block, uv in metres: 19 cm blocks that each show a small bent picture of the light behind. */
fn glassBlock(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let px = max(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))); let n = floor(f.uv / 0.195); let q = fract(f.uv / 0.195) * 2.0 - 1.0; let k = cHash2(n + f.part * 97.0); let edge = max(abs(q.x), abs(q.y));
  let joint = smoothstep(0.93 - px * 5.0, 0.93 + px * 5.0, edge); let wave = noiseSlope(q * 1.6 + k * 40.0).yz; let bulge = q * smoothstep(0.55, 0.95, edge) * 0.8 + wave * 0.22; let far = smoothstep(0.02, 0.09, px);
  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.06)); let h = vec4f(cHash2(vec2f(f.part * 61.0, f.seed * 255.0)), cHash2(vec2f(f.part * 61.0 + 9.0, f.seed * 255.0))); var r = pickRoom(0, ${HOMES}, h);
  let o = vec3f((n.x * 0.195) % r.size.x, 0.9 + (n.y * 0.195) % 1.4, 0.0); var c = lampLit(r, lookIn(rooms, roomsS, r, abs(o), normalize(vec3f(d.xy * 0.5 - bulge * 2.2 * (1.0 - far) + (k - 0.5) * 0.3, 1.0)), f.dist, px, 3.4 + 1.5 * far)) + 0.05; c *= 0.55 + 0.6 * smoothstep(1.0, 0.4, edge) + 0.5 * smoothstep(0.75, 0.9, edge) * (1.0 - joint);
  let on = max(step(0.004, f.glow), smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed))); let light = mix(lampTint(h.w), f.tint, 0.6) * mix(0.35, 1.2, h.y) * on * (1.0 + 3.0 * f.glow) * mix(0.6, 1.0, e.night); let grime = textureSampleLevel(panes, panesS, f.uv / 1.3, ${paneLayer('dust')}, max(log2(px * 790.0), 0.0)).g * f.wear;
  var s: Surf; s.glow = c * light * (1.0 - joint) * (1.0 - 0.5 * grime); s.albedo = mix(vec3f(0.1, 0.12, 0.11) + 0.1 * grime, vec3f(0.36, 0.35, 0.32) * (1.0 - 0.6 * grime), joint); s.metal = 0.0; s.normal = normalize(f.N - (f.T * bulge.x + f.B * bulge.y) * 0.32 * (1.0 - joint) * (1.0 - far));
  s.rough = mix(0.07 + 0.3 * grime, 0.85, joint); s.ao = f.ao * (1.0 - 0.4 * joint); s.f0 = vec3f(0.05); s.soft = 0.0; return s;
}

/**
 * Greenhouse glazing, uv in metres, and the lamp's colour in the mist behind it. The seed picks the glass, a quarter each: clean, green with
 * age, limewashed against the sun, or lined with polythene; and within its quarter the crop: a thicket, racks of trays, what has dried up.
 */
fn glasshouse(f: Frag, e: Env, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let fw = max(vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))), vec2f(1e-4)); let px = sqrt(fw.x * fw.y); let size = vec2f(0.62, 1.15); let sheet = floor(f.uv / size); let p = fract(f.uv / size) * size; let k = cHash2(sheet + f.part * 91.0);
  let sort = min(floor(f.seed * 4.0), 3.0); let crop = fract(f.seed * 4.0); let age = select(1.0, 0.3, sort < 0.5);
  let bars = glazingBars(p, size, 1.0, 0.0, 0.02, 0.02, fw); let film = paneFilm(panes, panesS, f.uv + k * 5.0, bars.edge, px, (0.9 + 0.8 * f.wear) * age, e.wet, e.time); let slant = vec2f(-dot(f.V, f.T), -dot(f.V, f.B)) / max(dot(f.V, f.N), 0.25);
  let wall = step(abs(f.N.y), 0.35); let rise = mix(1.7, aboveFloor(f.P.y), wall); let storey = floor((f.P.y - 1.6) / 3.4 + 1e-4); let mood = cHash2(vec2f(storey, floor(f.part * 977.0)));
  // Lamps hang a stride behind the glass, a few of them dead, and light the mist round them.
  let reach = vec2f(f.uv.x + mood.x * 2.6, rise) + slant * vec2f(1.1, 1.1 * wall); let lane = floor(reach.x / 2.6); let away = vec2f((fract(reach.x / 2.6) - 0.5) * 2.6, reach.y - 2.35); let spot = exp(-dot(away, away) * 1.7) * step(0.25, cHash(vec2f(lane, storey + 3.0)));
  let mist = 0.35 + 0.65 * noiseSlope(f.uv * vec2f(0.9, 0.6) + mood * 20.0).x; let high = smoothstep(0.0, 2.6, rise); let glare = mix(f.tint, vec3f(1.0), 0.3 * spot) * (0.05 + 0.13 * high * high + 0.95 * spot) * mist; var c = glare; var front = (vec3f(0.02) + vec3f(0.15, 0.17, 0.145) * mist) * mix(0.35, 1.0, age);
  if (crop > 0.45 && crop < 0.8) {
    // Trays on racks, a tube over each; from above, rows with paths between them.
    c *= 0.45;
    for (var i = 1; i >= 0; i--) {
      let z = f32(i); let deep = 0.2 + 0.95 * z; let x = f.uv.x + slant.x * deep + z * 1.7 + mood.y * 5.0; let up = select(f.uv.y + slant.y * 1.1, rise + slant.y * deep, wall > 0.5) / 0.62; let n = floor(up); let y = fract(up) * 0.62; let soft = 0.006 + px * (1.0 + 2.0 * z);
      let bay = floor(x / 1.55); let id = cHash2(vec2f(bay * 3.0 + z, n + storey * 7.0)); let tall = 0.1 + 0.24 * id.x + 0.12 * noiseSlope(vec2f(x * 4.0, n * 3.7 + z)).x; let s = textureSampleLevel(panes, panesS, vec2f(x / 1.3 + id.y, 1.0 - 0.8 * clamp(y / tall, 0.0, 1.0)), ${paneLayer('thicket')}, max(log2(max(px * 780.0, 1e-3)), 0.0) + 0.5 + z);
      let a = s.a * smoothstep(tall + soft, tall - soft, y) * step(0.14, id.y) * (1.0 - 0.35 * z); c = mix(c, s.rgb * f.tint * (0.12 + 0.7 * smoothstep(0.0, tall, y)) * (1.0 - 0.4 * z), a); front = mix(front, s.rgb * vec3f(0.4, 0.46, 0.34), a);
      let post = cBar((fract(x / 1.55) - 0.5) * 1.55 - 0.7, 0.04, soft); let shelf = max(cBar(y - 0.015, 0.03, soft), post) * wall; c *= 1.0 - 0.85 * shelf; front *= 1.0 - 0.7 * shelf; c += f.tint * 1.5 * cBar(y - 0.57, 0.02, soft) * step(0.18, id.x) * wall * (1.0 - 0.5 * z);
    }
  } else {
    // Beds of leaves one behind another in the lamp's mist, the first pressed against the glass.
    let dry = step(0.8, crop);
    for (var i = 2; i >= 0; i--) {
      let z = f32(i); let deep = 0.04 + 0.55 * z; let x = f.uv.x + slant.x * deep + z * 0.9 + floor(f.part * 97.0) * 0.5 + storey * 1.37; let sway = noiseSlope(vec2f(x * 0.45, z * 7.0 + f.part * 91.0)).x;
      let q = vec2f(x / (2.1 + 0.4 * z) + 0.5 * sway, (rise + slant.y * deep * wall) / (1.5 + 1.1 * sway + 0.25 * z)); let s = textureSampleLevel(panes, panesS, vec2f(q.x, 1.0 - clamp(q.y, 0.0, 0.995)), ${paneLayer('thicket')}, max(log2(max(px * 427.0, 1e-3)), 0.0) + 0.3 + 1.3 * z);
      let leaf = mix(s.rgb, cLum(s.rgb) * vec3f(1.5, 1.15, 0.7), dry); let a = s.a * step(q.y, 0.995) * mix(smoothstep(0.35, 0.65, sway), 1.0, wall) * (1.0 - dry * step(sway, 0.52)); c = mix(c, leaf * f.tint * (0.05 + 0.1 * z + 0.12 * high) + glare * 0.16 * z, a); front = mix(front, leaf * vec3f(0.42, 0.46, 0.36), a);
    }
  }
  let algae = exp(-bars.edge / 0.045) * (0.4 + 0.8 * film.dust) * age; let on = max(step(0.004, f.glow), smoothstep(0.0, 0.02, e.night - 0.25)); let light = (0.6 + 2.2 * f.glow) * on * mix(0.3, 1.8, mood.y * mood.y) * mix(0.04, 1.0, smoothstep(0.1, 0.7, e.night));
  var s = glaze(f, c * light, front, f.tint * light * 0.6, film, bars, vec3f(0.09, 0.075, 0.06), p, sheet, size, 1.6); s.albedo = mix(s.albedo, vec3f(0.035, 0.05, 0.02), clamp(algae, 0.0, 0.85) * (1.0 - bars.cover)); s.glow *= 1.0 - 0.7 * clamp(algae, 0.0, 1.0);
  if (sort > 1.5) {
    // Limewash went on with a broom and comes off with the rain; polythene hangs in folds.
    let foil = step(2.5, sort); let broom = noiseSlope(f.uv * vec2f(7.0, 1.3) + k * 9.0).x; let rain = noiseSlope(f.uv * vec2f(1.7, 0.7) + mood * 9.0).x; let fold = noiseSlope(f.uv * vec2f(1.1, 5.0) + mood * 30.0 + k.x);
    let coat = mix(smoothstep(0.42, 0.72, 0.5 * rain + 0.4 * broom + 0.45 * k.x), 0.72 + 0.2 * fold.x, foil) * 0.92 * (1.0 - bars.cover); let shade = mix(vec3f(0.55, 0.56, 0.5), vec3f(0.4, 0.43, 0.42), foil) * (0.7 + 0.35 * broom) * (1.0 - 0.45 * clamp(film.dust, 0.0, 1.0));
    s.albedo = mix(s.albedo, shade, coat); s.glow = mix(s.glow, (glare * 0.5 + c * 0.2) * light * (0.75 + 0.4 * rain), coat); s.rough = mix(s.rough, mix(0.8, 0.3, foil), coat); s.normal = normalize(s.normal + (f.T * fold.y + f.B * fold.z) * 0.05 * foil * coat);
  }
  return s;
}

/** Curtain wall in metres: 1.5 m modules, a spandrel at each floor, open-plan offices behind dark coated glass. */
fn curtainWall(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let p = f.uv; let fw = max(vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))), vec2f(1e-4)); let px = sqrt(fw.x * fw.y);
  let story = floor(p.y / 3.4); let y = p.y - story * 3.4; let module_ = floor(p.x / 1.5); let m = vec2f(p.x - module_ * 1.5, y); let glassy = y > 0.62;
  let bars = glazingBars(select(vec2f(m.x, y), vec2f(m.x, y - 0.62), glassy), vec2f(1.5, select(0.62, 2.78, glassy)), 1.0, 0.0, 0.028, 0.028, fw); let film = paneFilm(panes, panesS, p, bars.edge, px, 0.12 + 0.5 * f.wear, e.wet, e.time);
  let floorKey = vec2f(story * 7.0 + 3.0, f.seed * 63.0); let h = vec4f(cHash2(floorKey), cHash2(floorKey + 5.3)); let bay = floor(p.x / 9.0); let b = vec4f(cHash2(vec2f(bay, story) + h.xy * 50.0), cHash2(vec2f(bay, story) + h.zw * 70.0 + 9.0));
  // Whole floors stay lit for the cleaners; elsewhere one bay in a while.
  let always = step(0.004, f.glow); let lit = max(always, max(step(0.8, h.y) * step(0.12, b.x), step(0.9, b.y)) * smoothstep(0.02, 0.2, e.lit)); var c = vec3f(0); var front = vec3f(0.004);
  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.05)); let tone = select(select(vec3f(1.0, 0.86, 0.66), vec3f(0.86, 1.0, 0.88), h.z > 0.4), vec3f(0.8, 0.93, 1.0), h.z > 0.72);
  if (glassy) {
    let i = floor(p.x / 6.0); let k = cHash2(vec2f(i, story + h.x * 40.0)); var r: Room; r.layer = ${HOMES} + min(${WORKS - 1}, i32(k.x * ${WORKS}.0)); r.size = vec3f(6.0, 2.72, 6.5); r.flip = k.y > 0.5; r.lamp = vec3f(3.0, 2.6, 2.4);
    let seen = lookIn(rooms, roomsS, r, vec3f(p.x - i * 6.0, clamp(y - 0.62, 0.01, 2.7), 0.0), d, f.dist, px, 0.4); c = lampLit(r, seen); front = dayLit(seen) * 0.35;
    if (seen.q.y > r.size.y - 0.01) {
      // Recessed fittings in rows.
      let at = vec2f(i * 6.0 + seen.q.x, seen.q.z) / vec2f(1.8, 2.4) + vec2f(0.5, 0.3); let grid = abs(fract(at) - 0.5) * vec2f(1.8, 2.4); let a = max(px * (1.0 + seen.q.z / max(f.dist, 0.1)), 0.004);
      c = c * 0.4 + 8.0 * smoothstep(a, -a, grid.x - 0.15) * smoothstep(a, -a, grid.y - 0.6) * min(1.0, 0.3 / a) * step(cHash(floor(at) + story), 0.93);
    }
    let blind = step(0.7, b.z) * step(1.0 - 0.8 * cH1(module_ * 3.1 + story), (y - 0.62) / 2.78); let slat = fract(y / 0.05); c = mix(c, vec3f(0.2) * mix(0.8, 0.5 + 0.6 * slat, smoothstep(0.03, 0.008, px)), blind * 0.9); front = mix(front, vec3f(0.06), blind * 0.9);
  }
  let coat = mix(vec3f(0.42, 0.5, 0.5), sqrt(max(f.tint, vec3f(0))), 0.35) * 0.62; let light = tone * lit * mix(0.35, 1.0, e.night) * mix(0.6, 1.3, h.w) * (1.0 + 2.0 * f.glow);
  var s = glaze(f, c * coat * light, front, vec3f(0.05) * light, film, bars, vec3f(0.035, 0.037, 0.04), vec2f(p.x, y), vec2f(module_, story * 2.0 + f32(glassy)), vec2f(1.5, 3.4), 0.35);
  // Metal oxide on the glass throws back more than bare glass does.
  s.f0 = mix(mix(vec3f(0.17, 0.18, 0.2), f.tint * 0.3 + 0.08, 0.3), vec3f(0.3, 0.31, 0.33), bars.cover); s.rough = mix(s.rough, 0.3, bars.cover); return s;
}
`,
  [commonWgsl],
);
