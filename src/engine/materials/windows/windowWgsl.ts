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
/** Value noise with its slope in yz. */
fn noiseSlope(p: vec2f) -> vec3f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = cHash(i); let b = cHash(i + vec2f(1, 0)); let c = cHash(i + vec2f(0, 1)); let d = cHash(i + 1.0); let k = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2f(b - a, c - a) + k * u.yx));
}

struct Room { layer: i32, size: vec3f, flip: bool, lamp: vec3f }
/** One of n rooms starting at \`first\`, with a lamp of its own somewhere. */
fn pickRoom(first: i32, n: i32, h: vec4f) -> Room {
  var r: Room; r.layer = first + min(n - 1, i32(h.x * f32(n))); r.size = ROOM_SIZE[r.layer]; r.flip = h.y > 0.5;
  r.lamp = r.size * vec3f(0.2 + 0.6 * h.z, select(0.42, 0.95, h.w > 0.4), 0.25 + 0.55 * fract(h.w * 7.31)); return r;
}

/** Light from the walls of a room. o: metres from its lower left front corner, d: into the room, sharp: metres one pixel covers per metre of travel, blur: extra mips. */
fn roomLight(rooms: texture_2d_array<f32>, roomsS: sampler, r: Room, o: vec3f, d0: vec3f, dist: f32, px: f32, blur: f32) -> vec3f {
  let S = r.size; let d = select(d0, select(vec3f(-1e-4), vec3f(1e-4), d0 >= vec3f(0)), abs(d0) < vec3f(1e-4));
  let far = (select(vec3f(0), S, d > vec3f(0)) - o) / d; let t = max(min(far.x, min(far.y, far.z)), 0.0); let q = o + d * t;
  var p = clamp(q / S, vec3f(0), vec3f(1)); if (r.flip) { p.x = 1.0 - p.x; }
  let k = 1.0 / (1.0 + p.z * ${(1 / ROOM_BACK - 1).toFixed(5)}); let uv = vec2f(0.5 + (p.x - 0.5) * k, 0.5 - (p.y - 0.5) * k);
  let lod = max(log2(max(px * (dist + t) / max(dist, 0.1) * 1024.0 * k / S.y, 1e-3)), 0.0) + blur;
  let s = textureSampleLevel(rooms, roomsS, clamp(uv, vec2f(0.004), vec2f(0.996)), r.layer, lod).rgb; var c = s / (1.0 - ${ROOM_CURVE} * s);
  // Contrast of a lamp-lit room: photographs with a long exposure are too even.
  let l = cLum(c); c *= 1.7 * l / (l + 0.16);
  let w = distance(q, r.lamp); return c * (0.22 + 1.9 / (1.0 + w * w * 0.75));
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
  var s: Surf; let glass = 1.0 - bars.cover; let lean = (cHash2(sheet + f.part * 311.0) - 0.5) * 0.016; let bow = (fract(m / max(size, vec2f(0.1))) - 0.5) * 0.007;
  let ripple = (noiseSlope(m * vec2f(2.3, 1.7) + sheet * 13.0).yz * 0.004 + noiseSlope(m * 7.1).yz * 0.0016) * old;
  let tilt = mix(lean + bow + ripple + film.slope, bars.tilt * 0.7, bars.cover); s.normal = normalize(f.N + f.T * tilt.x + f.B * tilt.y);
  let shut = clamp(film.dust * 0.5 + film.spots * 0.22, 0.0, 0.85); let contact = 0.55 + 0.45 * smoothstep(0.0, 0.07, bars.edge);
  s.glow = (through * (1.0 - shut) + haze * shut * 0.35) * glass * contact;
  s.albedo = mix(inside * (1.0 - shut) + vec3f(0.17, 0.155, 0.13) * shut, frame, bars.cover); s.metal = 0.0; s.rough = mix(clamp(0.03 + film.dust * 0.4 + film.spots * 0.2 - film.water * 0.02, 0.03, 0.6), 0.42, bars.cover);
  s.ao = f.ao * mix(1.0, contact, 0.5); s.f0 = vec3f(mix(0.055, 0.045, bars.cover)); s.soft = 0.0; return s;
}

/** A home or a workshop behind its window. */
fn windowPane(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let w = paneOf(f); let size = w.size; let h = w.h; let g = w.g; let d = w.d;
  let across = max(1.0, round(size.x / (0.75 + 0.5 * g.x))); let rail = select(0.0, size.y * 0.72, size.y > 1.2 && g.y > 0.45); let slim = select(0.045, 0.03, g.z > 0.5);
  var bars = glazingBars(w.p, size, across, rail, slim + 0.012, slim * 0.6, w.fw);
  // The sheet sits back in its frame.
  let slant = d.xy / max(d.z, 0.2); let p = w.p + slant * 0.035; let back = glazingBars(p, size, across, rail, slim + 0.012, slim * 0.6, w.fw); let reveal = clamp(back.cover - bars.cover, 0.0, 1.0);
  let film = paneFilm(panes, panesS, p + h.xy * 7.0, back.edge, w.px, 0.25 + 1.1 * f.wear * (0.4 + g.w), e.wet * step(0.02, e.wet), e.time);

  let always = step(0.004, f.glow); var on = max(always, smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed)));
  on *= mix(1.0, 0.3 + 0.7 * step(0.35, cH1(floor(e.time * 4.0) + f.seed * 77.0)) * step(0.25, cH1(floor(e.time * 1.3) + f.seed * 13.0)), f.restless);
  // A few rooms are bright, most are lit by one lamp in a corner or the next room.
  var power = mix(0.6, 2.4, pow(fract(h.y * 5.7 + g.x), 1.6)) * (1.0 + 2.0 * f.glow) * mix(0.6, 1.0, e.night); var lamp = lampTint(fract(h.w * 3.1 + g.z));
  let tv = step(0.9, fract(g.w * 9.7)) * on; let beat = e.time * 2.2 + h.x * 90.0; let cut = 0.35 + 0.65 * mix(cH1(floor(beat)), cH1(floor(beat) + 1.0), smoothstep(0.75, 1.0, fract(beat))) + 0.08 * sin(e.time * 23.0);
  lamp = mix(lamp, mix(vec3f(0.35, 0.55, 1.0), vec3f(0.6, 0.62, 1.0), cH1(floor(beat * 0.5))), tv * 0.85); power *= mix(1.0, cut * 0.9, tv);

  var r = pickRoom(select(0, ${HOMES}, fract(g.y * 3.7) > 0.72), select(${HOMES}, ${WORKS}, fract(g.y * 3.7) > 0.72), h); let sill = select(0.85, aboveFloor(f.P.y - dot(vec2f(w.p.y, 0.0), vec2f(f.B.y, 0.0))), abs(f.N.y) < 0.3);
  r.size.y = max(r.size.y, 2.6); let bottom = clamp(sill, 0.02, max(r.size.y - size.y - 0.08, 0.02)); r.size.y = max(r.size.y, bottom + size.y + 0.05); r.size.x = max(r.size.x, size.x + 0.4);
  let refract_ = vec3f(film.slope * 0.9, 0.0); let o = vec3f(p.x + (r.size.x - size.x) * h.z, p.y + bottom, 0.0);
  // Breath and cooking on cold glass.
  let warm = step(0.62, fract(g.x * 5.3)) * on; let steam = warm * smoothstep(0.55, 0.0, p.y / size.y + 0.25 * (noiseSlope(p * vec2f(5.0, 3.0) + h.xy * 9.0).x - 0.5)) * (1.0 - film.water);
  let kind = fract(h.x * 11.3 + g.y * 3.3); let veil = step(kind, 0.17);
  let room = roomLight(rooms, roomsS, r, o, d + refract_, f.dist, w.px, 0.25 + 3.2 * steam + 1.5 * veil); let mean = vec3f(0.34); var c = mix(room, mean * 0.8, steam * 0.45);

  // Somebody at home, out of focus.
  let lodAt = log2(max(w.px * 1024.0 / 3.8, 1e-3));
  if (fract(g.z * 7.9 + h.w) > 0.86) {
    let z = 0.5 + 1.3 * g.w; let q = o + d * (z / d.z); let s = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), floor(g.x * 7.99), vec2f((q.x - r.size.x * (0.3 + 0.4 * h.z)) / 0.95 + 0.5, q.y / 1.9), max(lodAt, 0.0) + 2.4);
    c = c * (1.0 - 0.94 * s.a) + s.rgb * mean * 0.16;
  }

  // Curtains, blinds, things on the sill.
  let q = p + slant * 0.09; let u = q.x / size.x; let v = clamp(q.y / size.y, 0.0, 1.0); let pool = 0.4 + 0.9 * smoothstep(1.1, 0.0, distance(vec2f(u, v), vec2f(0.2 + 0.6 * h.z, 0.75 - 0.4 * h.w))); var cloth = vec3f(0); var cover = 0.0;
  if (kind < 0.62) {
    let dye = mix(vec3f(0.78, 0.7, 0.58), mix(vec3f(0.62, 0.3, 0.2), vec3f(0.3, 0.42, 0.44), h.w), step(0.6, g.w) * 0.75); let lod = max(log2(max(w.px * 1024.0 / 2.4, 1e-3)), 0.0); let hang = 1.0 - (size.y - q.y) / max(size.y + 0.12, 2.0);
    if (kind < 0.17) { let s = textureSampleLevel(panes, panesS, vec2f(q.x / 2.4 + h.w * 5.0, 1.0 - hang), ${paneLayer('sheer')}, lod); cover = s.a * 0.92; cloth = s.g * pool * vec3f(0.95, 0.92, 0.86) * 0.75; }
    else if (kind < 0.46) {
      // Two curtains, rarely quite closed.
      let gap = select(0.18 + 0.7 * h.w * h.w, 0.015 + 0.05 * h.w, kind > 0.36); let mid = 0.5 + 0.12 * (g.x - 0.5); let left = u < mid; let side = select(1.0 - u, u, left); let reach = (1.0 - gap) * select(1.0 - mid, mid, left) + 0.012 * sin(v * 7.0 + h.x * 9.0) + 0.02 * (1.0 - v);
      let squeeze = mix(1.0, 1.9, gap); let s = textureSampleLevel(panes, panesS, vec2f(side * size.x * squeeze / 2.4 + select(0.37, 0.0, left) + h.z, 1.0 - hang), ${paneLayer('curtain')}, lod + log2(squeeze)); let aa = w.fw.x / size.x;
      cover = smoothstep(reach + aa, reach - aa, side); cloth = s.g * pool * dye * mix(0.3, 0.75, g.w) * (1.0 + 1.5 * smoothstep(0.94, 1.0, v));
    } else if (kind < 0.55) {
      // Venetian blind: bent, dusty, never level.
      let drop = 1.0 - (0.35 + 0.65 * step(0.25, h.w) + 0.1 * h.z); let y = q.y + (h.z - 0.5) * 0.05 * (u - 0.5) + 0.004 * sin(u * 9.0 + h.x * 20.0); let n = floor(y / 0.026); let jog = cHash2(vec2f(n, h.x * 91.0)); let s = fract(y / 0.026);
      let tilt = (g.x - 0.35) * 1.4 + (jog.x - 0.5) * 0.35 + step(0.96, jog.y) * 0.8 * smoothstep(0.25, 0.0, abs(u - cH1(n + h.y))); let see = clamp(abs(tilt + slant.y * 0.8) * 0.75 + 0.22, 0.12, 1.0);
      let aa = w.fw.y / 0.026; cover = step(drop, v) * mix(see, smoothstep(see + aa, see - aa, abs(s - 0.5) * 2.0), smoothstep(1.2, 0.4, aa)); cloth = vec3f(0.8, 0.76, 0.68) * pool * (0.12 + 0.3 * s * smoothstep(1.2, 0.4, aa) + 0.1);
      cover = max(cover, step(drop, v) * cBar(abs(u - 0.5) * size.x - size.x * 0.3, 0.012, w.fw.x));
    } else {
      let drop = 1.0 - (0.3 + 0.7 * h.w); let crease = noiseSlope(vec2f(q.x * 3.0, q.y * 0.7) + h.xy * 20.0).x; cover = smoothstep(drop - 0.004, drop, v) * 0.985; cloth = dye * pool * (0.22 + 0.2 * crease) * mix(0.7, 1.3, g.x) * (1.0 - 0.6 * smoothstep(0.012, 0.0, abs(v - drop - 0.012)));
    }
    c = c * (1.0 - cover) + cloth * cover;
  }
  var front = mix(room * 0.05, vec3f(0.3) * (0.4 + cloth), cover) * 0.5;
  if (fract(h.z * 9.1 + g.y) > 0.6 && size.y > 0.7) {
    let z = p + slant * 0.2; let wide = min(0.85, size.x * 0.7); let at = (size.x - wide) * fract(g.w * 3.3); let n = floor(fract(g.x * 13.7) * 4.0); let set_ = select(${paneLayer('sill')}, ${paneLayer('plants')}, h.y > 0.45);
    let s = paneCard(panes, panesS, set_, vec2f(2, 2), n, vec2f((z.x - at) / wide, z.y / wide), max(log2(max(w.px * 512.0 / wide, 1e-3)), 0.0) + 0.6); let hide = 1.0 - 0.9 * cover;
    c = c * (1.0 - s.a * hide) + s.rgb * mean * 0.35 * hide; front = front * (1.0 - s.a * hide) + s.rgb * 0.6 * hide;
  }
  if (fract(h.w * 5.3 + g.w) > 0.88) { let n = tapedPaper(p, size, h.xw * 31.0 + g.xz, w.px); c = mix(c, mean * 0.12 * n.rgb, n.a); front = mix(front, n.rgb, n.a); }
  // The side of the frame seen through the glass edge.
  c *= 1.0 - 0.8 * reveal; front = mix(front, f.tint * 0.2, reveal);
  let frame = (f.tint * 0.5 + 0.006) * (1.0 - 0.45 * f.wear * noiseSlope(w.p * vec2f(3.0, 9.0) + h.zw * 30.0).x);
  let light = lamp * power * on; return glaze(f, c * light, front, mean * light * 2.0, film, bars, frame, p, vec2f(floor(p.x / size.x * across), step(rail, p.y) + f.seed * 255.0), vec2f(size.x / across, size.y), 1.0);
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
  let mean = vec3f(0.34); var c = mix(roomLight(rooms, roomsS, r, o, d + vec3f(film.slope * 0.9, 0.0), f.dist, w.px, 0.2 + 3.0 * steam), mean, steam * 0.45); var front = c * 0.03;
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

/** Etched or film-covered glass: the room as soft patches of light, in the film's own colour if it is dyed. */
fn frostedPane(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler, dyed: bool) -> Surf {
  let w = paneOf(f); let size = w.size; let h = w.h; let g = w.g; let across = max(1.0, round(size.x / 1.0)); let bars = glazingBars(w.p, size, across, 0.0, 0.05, 0.022, w.fw); let p = w.p;
  let film = paneFilm(panes, panesS, p + h.xy * 7.0, bars.edge, w.px, 0.3 + f.wear * (0.4 + g.w), e.wet, e.time); let always = step(0.004, f.glow); let on = max(always, smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed)));
  var r = pickRoom(0, ${HOMES + WORKS}, h); r.size.x = max(r.size.x, size.x + 0.4); let o = vec3f(p.x + (r.size.x - size.x) * h.z, p.y + 0.9, 0.0); let grain = noiseSlope(p * 210.0) - vec3f(0.5, 0.0, 0.0); let nearby = smoothstep(0.004, 0.001, w.px);
  var c = roomLight(rooms, roomsS, r, o, w.d * vec3f(0.5, 0.5, 1.0), f.dist, w.px, 5.2) * 0.8 + 0.06; c *= 1.0 + 0.35 * grain.x * nearby;
  let who = paneCard(panes, panesS, ${paneLayer('people')}, vec2f(4, 2), floor(g.x * 7.99), vec2f((p.x - size.x * (0.35 + 0.3 * h.z)) / 0.95 + 0.5, (p.y + 0.9) / 1.9), max(log2(max(w.px * 270.0, 1e-3)), 0.0) + 4.0); c *= 1.0 - 0.75 * who.a * step(0.72, g.y);
  // A lamp behind it burns through as a soft spot; what stands on the sill leaves a stain of shadow.
  let hot = p + w.d.xy / max(w.d.z, 0.2) * 0.5 - vec2f(size.x * (0.2 + 0.6 * h.w), size.y * (0.7 + 0.5 * g.w)); c *= 0.4 + 1.5 * exp(-dot(hot, hot) * 1.6 / max(size.y, 0.6));
  let wide = min(0.9, size.x); let thing = paneCard(panes, panesS, select(${paneLayer('sill')}, ${paneLayer('plants')}, h.x > 0.5), vec2f(2, 2), floor(fract(g.x * 13.7) * 4.0), vec2f((p.x - (size.x - wide) * g.z) / wide, p.y / wide + 0.05), max(log2(max(w.px * 512.0 / wide, 1e-3)), 0.0) + 3.6); c *= 1.0 - 0.6 * thing.a * step(0.35, fract(g.z * 5.1));
  c *= 1.0 - 0.45 * exp(-p.y / 0.12) * noiseSlope(vec2f(p.x * 9.0, p.y * 3.0) + h.xy * 30.0).x;
  let light = select(lampTint(fract(h.w * 3.1 + g.z)) * mix(0.25, 1.3, h.y * h.y), f.tint / max(cLum(f.tint), 0.02) * mix(0.35, 0.9, h.y), dyed) * on * (1.0 + 2.0 * f.glow) * mix(0.6, 1.0, e.night);
  var s = glaze(f, c * light, select(vec3f(0.16), mix(vec3f(cLum(f.tint)), f.tint, 0.7) * 0.2 + 0.012, dyed), vec3f(0.3) * light, film, bars, select(f.tint * 0.5 + 0.006, vec3f(0.03), dyed), p, vec2f(floor(p.x / size.x * across), f.seed * 255.0), size, 0.5); s.normal = normalize(s.normal + (f.T * grain.y + f.B * grain.z) * 0.05 * nearby * (1.0 - bars.cover)); s.rough = mix(max(s.rough, 0.38), s.rough, max(film.water, bars.cover)); return s;
}

/** Glass block, uv in metres: 19 cm blocks that each show a small bent picture of the light behind. */
fn glassBlock(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let px = max(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))); let n = floor(f.uv / 0.195); let q = fract(f.uv / 0.195) * 2.0 - 1.0; let k = cHash2(n + f.part * 97.0); let edge = max(abs(q.x), abs(q.y));
  let joint = smoothstep(0.93 - px * 5.0, 0.93 + px * 5.0, edge); let wave = noiseSlope(q * 1.6 + k * 40.0).yz; let bulge = q * smoothstep(0.55, 0.95, edge) * 0.8 + wave * 0.22; let far = smoothstep(0.02, 0.09, px);
  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.06)); let h = vec4f(cHash2(vec2f(f.part * 61.0, f.seed * 255.0)), cHash2(vec2f(f.part * 61.0 + 9.0, f.seed * 255.0))); var r = pickRoom(0, ${HOMES}, h);
  let o = vec3f((n.x * 0.195) % r.size.x, 0.9 + (n.y * 0.195) % 1.4, 0.0); var c = roomLight(rooms, roomsS, r, abs(o), normalize(vec3f(d.xy * 0.5 - bulge * 2.2 * (1.0 - far) + (k - 0.5) * 0.3, 1.0)), f.dist, px, 3.4 + 1.5 * far) + 0.05; c *= 0.55 + 0.6 * smoothstep(1.0, 0.4, edge) + 0.5 * smoothstep(0.75, 0.9, edge) * (1.0 - joint);
  let on = max(step(0.004, f.glow), smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed))); let light = mix(lampTint(h.w), f.tint, 0.6) * mix(0.35, 1.2, h.y) * on * (1.0 + 3.0 * f.glow) * mix(0.6, 1.0, e.night); let grime = textureSampleLevel(panes, panesS, f.uv / 1.3, ${paneLayer('dust')}, max(log2(px * 790.0), 0.0)).g * f.wear;
  var s: Surf; s.glow = c * light * (1.0 - joint) * (1.0 - 0.5 * grime); s.albedo = mix(vec3f(0.1, 0.12, 0.11) + 0.1 * grime, vec3f(0.36, 0.35, 0.32) * (1.0 - 0.6 * grime), joint); s.metal = 0.0; s.normal = normalize(f.N - (f.T * bulge.x + f.B * bulge.y) * 0.32 * (1.0 - joint) * (1.0 - far));
  s.rough = mix(0.07 + 0.3 * grime, 0.85, joint); s.ao = f.ao * (1.0 - 0.4 * joint); s.f0 = vec3f(0.05); s.soft = 0.0; return s;
}

/** Old greenhouse glazing, uv in metres: green panes, algae, wet leaves pressed close, and the lamp's colour in the mist. */
fn glasshouse(f: Frag, e: Env, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let fw = max(vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))), vec2f(1e-4)); let px = sqrt(fw.x * fw.y); let size = vec2f(0.62, 1.15); let sheet = floor(f.uv / size); let p = fract(f.uv / size) * size; let k = cHash2(sheet + f.part * 91.0);
  let bars = glazingBars(p, size, 1.0, 0.0, 0.02, 0.02, fw); var film = paneFilm(panes, panesS, f.uv + k * 5.0, bars.edge, px, 0.9 + 0.8 * f.wear, e.wet, e.time); let slant = vec2f(-dot(f.V, f.T), -dot(f.V, f.B)) / max(dot(f.V, f.N), 0.25);
  let wall = step(abs(f.N.y), 0.35); let rise = mix(1.7, aboveFloor(f.P.y), wall); let storey = floor((f.P.y - 1.6) / 3.4 + 1e-4); let mood = cHash2(vec2f(storey, floor(f.part * 977.0)));
  // Lamps hang a stride behind the glass, a few of them dead, and light the mist round them.
  let reach = vec2f(f.uv.x + mood.x * 2.6, rise) + slant * vec2f(1.1, 1.1 * wall); let lane = floor(reach.x / 2.6); let away = vec2f((fract(reach.x / 2.6) - 0.5) * 2.6, reach.y - 2.35); let spot = exp(-dot(away, away) * 1.7) * step(0.25, cHash(vec2f(lane, storey + 3.0)));
  let mist = 0.35 + 0.65 * noiseSlope(f.uv * vec2f(0.9, 0.6) + mood * 20.0).x; let high = smoothstep(0.0, 2.6, rise); let glare = mix(f.tint, vec3f(1.0), 0.3 * spot) * (0.1 + 0.14 * high * high + 0.95 * spot) * mist; var c = glare; var front = vec3f(0.02) + vec3f(0.15, 0.17, 0.145) * mist;
  // Beds of leaves one behind another in the lamp's mist, the first pressed against the glass.
  for (var i = 2; i >= 0; i--) {
    let z = f32(i); let deep = 0.04 + 0.55 * z; let x = f.uv.x + slant.x * deep + z * 0.9 + floor(f.part * 97.0) * 0.5 + storey * 1.37; let sway = noiseSlope(vec2f(x * 0.45, z * 7.0 + f.part * 91.0)).x;
    let q = vec2f(x / (2.1 + 0.4 * z) + 0.5 * sway, (rise + slant.y * deep * wall) / (1.5 + 1.1 * sway + 0.25 * z)); let s = textureSampleLevel(panes, panesS, vec2f(q.x, 1.0 - clamp(q.y, 0.0, 0.995)), ${paneLayer('thicket')}, max(log2(max(px * 427.0, 1e-3)), 0.0) + 0.3 + 1.3 * z);
    let a = s.a * step(q.y, 0.995) * mix(smoothstep(0.35, 0.65, sway), 1.0, wall); c = mix(c, s.rgb * f.tint * (0.05 + 0.1 * z + 0.12 * high) + glare * 0.16 * z, a); front = mix(front, s.rgb * vec3f(0.42, 0.46, 0.36), a);
  }
  let algae = exp(-bars.edge / 0.045) * (0.4 + 0.8 * film.dust); let on = max(step(0.004, f.glow), smoothstep(0.0, 0.02, e.night - 0.25)); let light = (1.0 + 4.0 * f.glow) * on * mix(0.3, 1.8, mood.y * mood.y);
  var s = glaze(f, c * light, front, f.tint * light * 0.6, film, bars, vec3f(0.09, 0.075, 0.06), p, sheet, size, 1.6); s.albedo = mix(s.albedo, vec3f(0.035, 0.05, 0.02), clamp(algae, 0.0, 0.85) * (1.0 - bars.cover)); s.glow *= 1.0 - 0.7 * clamp(algae, 0.0, 1.0); return s;
}

/** Curtain wall in metres: 1.5 m modules, a spandrel at each floor, open-plan offices behind dark coated glass. */
fn curtainWall(f: Frag, e: Env, rooms: texture_2d_array<f32>, roomsS: sampler, panes: texture_2d_array<f32>, panesS: sampler) -> Surf {
  let p = f.uv; let fw = max(vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))), vec2f(1e-4)); let px = sqrt(fw.x * fw.y);
  let story = floor(p.y / 3.4); let y = p.y - story * 3.4; let module_ = floor(p.x / 1.5); let m = vec2f(p.x - module_ * 1.5, y); let glassy = y > 0.62;
  let bars = glazingBars(select(vec2f(m.x, y), vec2f(m.x, y - 0.62), glassy), vec2f(1.5, select(0.62, 2.78, glassy)), 1.0, 0.0, 0.028, 0.028, fw); let film = paneFilm(panes, panesS, p, bars.edge, px, 0.12 + 0.5 * f.wear, e.wet, e.time);
  let floorKey = vec2f(story * 7.0 + 3.0, floor(f.part * 977.0) * 0.0 + f.seed * 63.0); let h = vec4f(cHash2(floorKey), cHash2(floorKey + 5.3)); let bay = floor(p.x / 9.0); let b = vec4f(cHash2(vec2f(bay, story) + h.xy * 50.0), cHash2(vec2f(bay, story) + h.zw * 70.0 + 9.0));
  // Whole floors stay lit for the cleaners; elsewhere one bay in a while.
  let always = step(0.004, f.glow); let lit = max(always, max(step(0.8, h.y) * step(0.12, b.x), step(0.9, b.y)) * smoothstep(0.02, 0.2, e.lit)); var c = vec3f(0); var front = vec3f(0.004);
  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.05)); let tone = select(vec3f(1.0, 0.86, 0.66), vec3f(0.8, 0.95, 1.0), h.z > 0.35);
  if (glassy) {
    let S = vec3f(1e4, 2.72, 7.5); let o = vec3f(p.x, clamp(y - 0.62, 0.01, 2.7), 0.0); let up = d.y > 0.0; let ty = select(-o.y, S.y - o.y, up) / select(min(d.y, -1e-4), max(d.y, 1e-4), up); let tz = S.z / d.z; let t = min(ty, tz); let q = o + d * t; let far = px * (f.dist + t) / max(f.dist, 0.1);
    if (tz < ty) {
      // The core wall, photographed.
      let i = floor(q.x / 6.0); let k = cHash2(vec2f(i, story + h.x * 40.0)); let r = ROOM_SIZE[${HOMES} + i32(k.x * ${WORKS}.0)]; var u = fract(q.x / 6.0); if (k.y > 0.5) { u = 1.0 - u; }
      let s = textureSampleLevel(rooms, roomsS, vec2f(0.5 + (u - 0.5) * ${ROOM_BACK * 0.98}, 0.5 - (q.y / S.y - 0.5) * ${ROOM_BACK * 0.98}), ${HOMES} + i32(k.x * ${WORKS}.0), max(log2(max(far * ${(1024 * ROOM_BACK).toFixed(1)} / 5.0, 1e-3)), 0.0) + 0.5).rgb; c = s / (1.0 - ${ROOM_CURVE} * s) * 0.75;
    } else {
      // Recessed fittings in rows, and their sheen on the floor.
      let grid = abs(fract(q.xz / vec2f(1.8, 2.4) + vec2f(0.5, 0.3)) - 0.5) * vec2f(1.8, 2.4); let dead = step(cHash(floor(q.xz / vec2f(1.8, 2.4) + vec2f(0.5, 0.3)) + story), 0.93); let a = max(far, 0.004); let lampFace = smoothstep(a, -a, grid.x - 0.15) * smoothstep(a, -a, grid.y - 0.6) * min(1.0, 0.3 / a) * dead;
      if (up) { let seam = max(cBar((fract(q.x / 0.6 + 0.5) - 0.5) * 0.6, 0.015, far), cBar((fract(q.z / 0.6 + 0.5) - 0.5) * 0.6, 0.015, far)); c = vec3f(0.16) * (1.0 - 0.4 * seam) + 9.0 * lampFace; } else {
        // Desks in rows on grey carpet: what a lit floor shows to anyone above it.
        let island = q.xz / vec2f(3.6, 2.4); let at = abs(fract(island) - 0.5); let desk = step(at.x, 0.36) * step(at.y, 0.3) * step(0.12, cHash(floor(island) + story)); c = mix(vec3f(0.07, 0.072, 0.08), vec3f(0.3, 0.28, 0.25), desk) + 0.12 * lampFace;
      }
    }
    let blind = step(0.7, b.z) * step(1.0 - 0.8 * cH1(module_ * 3.1 + story), (y - 0.62) / 2.78); let slat = fract(y / 0.05); c = mix(c, vec3f(0.2) * mix(0.8, 0.5 + 0.6 * slat, smoothstep(0.03, 0.008, px)), blind * 0.9); front = vec3f(0.012) + blind * 0.05;
  }
  let coat = mix(vec3f(0.42, 0.5, 0.5), sqrt(max(f.tint, vec3f(0))), 0.35) * 0.62; let light = tone * lit * mix(0.35, 1.0, e.night) * mix(0.6, 1.3, h.w) * (1.0 + 2.0 * f.glow);
  var s = glaze(f, c * coat * light, front, vec3f(0.05) * light, film, bars, vec3f(0.035, 0.037, 0.04), vec2f(p.x, y), vec2f(module_, story * 2.0 + f32(glassy)), vec2f(1.5, 3.4), 0.35);
  // Metal oxide on the glass throws back more than bare glass does.
  s.f0 = mix(mix(vec3f(0.1, 0.105, 0.115), f.tint * 0.25 + 0.05, 0.3), vec3f(0.3, 0.31, 0.33), bars.cover); s.rough = mix(s.rough, 0.3, bars.cover); return s;
}
`,
  [commonWgsl],
);
