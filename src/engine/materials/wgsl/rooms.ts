import { wgsl } from 'three/tsl';
import { commonWgsl } from './common';

/**
 * Rooms seen through glass, without geometry: a ray against a box plus two card planes.
 * Atlas (v up): 8 back walls in the top half, 4 furniture cards, 4 people and 4 sill cards below. See interiorArt.ts.
 */
export const roomsWgsl = wgsl(
  /* wgsl */ `
fn roomLamp(h: f32) -> vec3f {
  if (h < 0.5) { return vec3f(1.0, 0.56, 0.24); } if (h < 0.72) { return vec3f(1.0, 0.68, 0.38); } if (h < 0.84) { return vec3f(0.8, 0.9, 1.0); }
  if (h < 0.9) { return vec3f(0.45, 1.0, 0.86); } if (h < 0.96) { return vec3f(1.0, 0.4, 0.62); } return vec3f(1.0, 0.36, 0.12);
}
fn roomWall(h: f32) -> vec3f {
  let i = i32(h * 6.0);
  switch (i) { case 0: { return vec3f(0.62, 0.5, 0.36); } case 1: { return vec3f(0.3, 0.42, 0.4); } case 2: { return vec3f(0.56, 0.3, 0.2); }
    case 3: { return vec3f(0.42, 0.45, 0.3); } case 4: { return vec3f(0.55, 0.38, 0.4); } default: { return vec3f(0.5, 0.48, 0.44); } }
}
fn roomCard(room: texture_2d<f32>, roomS: sampler, rect: vec4f, uv: vec2f, lod: f32) -> vec4f {
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0); }
  let pad = exp2(lod) * 0.75 / 2048.0;
  let s = textureSampleLevel(room, roomS, clamp(rect.xy + uv * rect.zw, rect.xy + pad, rect.xy + rect.zw - pad), lod);
  return vec4f(s.rgb * s.rgb / max(s.a, 0.02), s.a);
}

/** Light leaving a room of size S towards the viewer. o: entry point in the room (z = 0 is the pane), d: ray, h: room dice. */
fn roomRadiance(room: texture_2d<f32>, roomS: sampler, o: vec3f, d0: vec3f, S: vec3f, h: vec4f, office: bool, px: f32, time: f32) -> vec3f {
  let d = select(d0, sign(d0 + 1e-6) * 1e-4, abs(d0) < vec3f(1e-4));
  let far = (select(vec3f(0), S, d > vec3f(0)) - o) / d; let t = min(far.x, min(far.y, far.z)); let q = o + d * t;
  let lod = clamp(log2(max(px, 1e-4) * 512.0 / S.y), 0.0, 8.0);
  let lampAt = vec3f(S.x * (0.35 + 0.3 * h.x), S.y - select(0.55, 0.08, office), S.z * 0.45);
  let paint = roomWall(h.y); var c = paint; var nl = 1.0;
  let to = lampAt - q; let r2 = dot(to, to);
  if (t == far.z) {
    let i = select(floor(h.z * 5.999), 6.0 + step(0.6, h.z), office);
    c = roomCard(room, roomS, vec4f((i % 4.0) * 0.25, 0.5 + 0.25 * floor(i / 4.0), 0.25, 0.25), q.xy / S.xy, lod).rgb;
    c = c * mix(vec3f(1), paint * 1.8, 0.55);
  } else if (t == far.x) { c = paint * (0.85 + 0.15 * cBar(q.y - 0.9, 0.05, px)); }
  else if (d.y < 0.0) { c = mix(vec3f(0.24, 0.13, 0.07), vec3f(0.2, 0.2, 0.19), select(h.z, 1.0, office)); c *= 0.85 + 0.15 * step(0.5, fract(q.x * 3.3)) * smoothstep(0.15, 0.05, px); }
  else { c = vec3f(0.6, 0.57, 0.52); }
  // Contact shade in the corners.
  let e = min(q, S - q); let corner = min(max(e.x, e.y), min(max(e.y, e.z), max(e.x, e.z))); c *= 0.45 + 0.55 * smoothstep(0.0, 0.7, corner);
  var light = 0.16 + 1.5 / (1.0 + r2 * 0.75);
  if (office) { light = 0.5 + 0.5 / (1.0 + r2 * 0.2); }
  c *= light;
  if (office && t == far.y && d.y > 0.0) { let g = abs(fract(q.xz / vec2f(1.5, 1.2)) - 0.5); c += 2.6 * smoothstep(0.02, -0.02, max(g.x - 0.32, g.y - 0.09) - px * 0.3); }

  // Furniture, then somebody at home.
  let z1 = S.z * 0.6; let t1 = z1 / d.z;
  if (t1 < t && d.z > 0.0) {
    let p = o + d * t1; let w = select(2.3, 2.0, office); let x0 = (S.x - w) * h.w; let s = roomCard(room, roomS, vec4f(select(floor(h.y * 2.999), 1.0 + 2.0 * step(0.3, h.y), office) * 0.25, 0.25, 0.25, 0.25), vec2f((p.x - x0) / w, p.y / 2.3), lod);
    c = c * (1.0 - s.a) + s.rgb * (0.25 + 1.1 / (1.0 + distance(p, lampAt)));
  }
  let z2 = S.z * 0.36; let t2 = z2 / d.z; let who = cH1(h.x * 7.1 + h.w);
  if (t2 < t && d.z > 0.0 && who > 0.55) {
    let p = o + d * t2; let sway = sin(time * (0.35 + h.y * 0.4) + h.x * 40.0); let x0 = S.x * (0.25 + 0.4 * h.z) + smoothstep(0.2, 0.9, sway) * 0.5;
    let s = roomCard(room, roomS, vec4f(floor(fract(who * 13.7) * 4.0) * 0.125, 0.0, 0.125, 0.25), vec2f((p.x - x0) / 0.9 + 0.5, p.y / 1.8), lod);
    c = c * (1.0 - s.a) + s.rgb * (0.2 + 0.9 / (1.0 + distance(p, lampAt)));
  }
  var lamp = roomLamp(cH1(h.z * 3.7 + h.x)); if (office) { lamp = mix(vec3f(1.0, 0.86, 0.68), vec3f(0.72, 0.88, 1.0), step(0.45, h.x)); }
  c *= lamp;
  if (!office) {
    let L = lampAt - o; let along = clamp(dot(L, d) / dot(d, d), 0.0, t); let near = length(L - d * along) ;
    c += lamp * (smoothstep(0.17 + px, 0.13 - px * 0.5, near) * 3.2 + 0.05 / (0.06 + near * near));
    // A television somewhere in the room.
    let tv = step(0.8, cH1(h.w * 5.3 + 0.2)); let fl = 0.45 + 0.35 * sin(time * 7.0 + h.x * 50.0) * sin(time * 2.3 + h.y * 9.0) + 0.3 * step(0.5, cH1(floor(time * 3.0) + h.z * 31.0));
    c = mix(c, c * vec3f(0.35, 0.4, 0.5) + vec3f(0.12, 0.3, 0.62) * fl * (0.35 + 0.65 * cLum(c)), tv * 0.75);
  }
  return c;
}

fn windowPane(f: Frag, e: Env, room: texture_2d<f32>, roomS: sampler) -> Surf {
  let size = max(round(f.scale * 25.0) / 25.0, vec2f(0.12)); let p = f.uv * size;
  let fw = vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))) * size; let px = max(fw.x, fw.y);
  let key = vec2f(f.seed * 255.0, fract(f.part * 97.13) * 61.0); let h = vec4f(cHash2(key), cHash2(key + 19.7));

  let nx = max(1.0, round(size.x / 0.95)); let cx = size.x / nx; let mx = abs(fract(p.x / cx + 0.5) - 0.5) * cx;
  var bars = max(max(cBar(p.x, 0.13, fw.x), cBar(size.x - p.x, 0.13, fw.x)), max(cBar(p.y, 0.13, fw.y), cBar(size.y - p.y, 0.13, fw.y)));
  bars = max(bars, cBar(mx, 0.055, fw.x) * step(1.5, nx));
  if (size.y > 1.1 && h.z > 0.35) { bars = max(bars, cBar(p.y - size.y * 0.7, 0.05, fw.y)); }

  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.02));
  let S = vec3f(max(size.x * 1.25, 2.6) + h.x, 2.65, 2.6 + h.y * 1.6);
  let sill = clamp(2.45 - size.y, 0.05, 0.9); let o = vec3f(p.x + (S.x - size.x) * h.w, min(p.y + sill, 2.62), 0.0);
  var c = roomRadiance(room, roomS, o, d, S, h, false, px, e.time);

  // What hangs just behind the pane.
  let g = p + d.xy / d.z * 0.07; let u = g.x / size.x; let v = g.y / size.y; let kind = cH1(h.x * 11.3 + h.y); let lampC = roomLamp(cH1(h.z * 3.7 + h.x)); let cloth = mix(roomWall(h.w), vec3f(0.7, 0.62, 0.5), 0.35);
  var cover = 0.0; var hang = vec3f(0); let glowThrough = 0.35 + 0.65 * smoothstep(1.3, 0.0, distance(vec2f(u, v), vec2f(0.3 + 0.4 * h.x, 0.75)));
  if (kind < 0.36) {
    let open_ = 0.42 + 0.5 * h.z; let a = abs(u - 0.5) * 2.0; cover = smoothstep(open_ - 0.02 - px, open_ + 0.02 + px, a + 0.03 * sin(v * 5.0 + h.x * 6.0));
    let fold = 0.62 + 0.38 * sin(g.x * 62.0 + sin(v * 4.0) * 0.8) * smoothstep(0.06, 0.02, px); hang = cloth * lampC * fold * glowThrough * 0.95;
  } else if (kind < 0.56) {
    let drop = 1.0 - (0.3 + 0.7 * h.w); let s = fract(g.y / 0.075); let slat = mix(0.62, smoothstep(0.02, 0.12, s) * smoothstep(0.78, 0.66, s), smoothstep(0.045, 0.02, px));
    cover = slat * step(drop, v); hang = vec3f(0.62, 0.58, 0.5) * lampC * (0.4 + 0.5 * s) * glowThrough * 0.8;
  } else if (kind < 0.68) {
    cover = 0.93; let gx = abs(fract(g.x / 0.3) - 0.5) * 0.3; let gy = abs(fract(g.y / 0.36) - 0.5) * 0.36; let wood = max(cBar(gx, 0.022, fw.x), cBar(gy, 0.022, fw.y));
    hang = mix(vec3f(0.95, 0.86, 0.7) * lampC * glowThrough * 1.15, vec3f(0.1, 0.05, 0.03), wood);
    let who = smoothstep(0.02, -0.03, min(length((vec2f(u * size.x, v * size.y) - vec2f(size.x * (0.4 + 0.12 * sin(e.time * 0.3 + h.x * 9.0)), size.y * 0.52)) * vec2f(1.0, 0.8)) - 0.13, max(abs(u * size.x - size.x * (0.4 + 0.12 * sin(e.time * 0.3 + h.x * 9.0))) - 0.24, v * size.y - size.y * 0.36)));
    hang *= 1.0 - 0.62 * who * step(0.5, h.w);
  } else if (kind < 0.9) {
    let i = floor(fract(kind * 41.0) * 4.0); let w = min(size.x * 0.9, 0.95); let x0 = (size.x - w) * h.z; let s = roomCard(room, roomS, vec4f(0.5 + 0.25 * floor(i / 2.0), 0.125 * (i % 2.0), 0.25, 0.125), vec2f((g.x - x0) / w, (g.y - 0.04) / (w * 0.5)), clamp(log2(max(px, 1e-4) * 512.0 / w), 0.0, 7.0));
    cover = s.a; hang = s.rgb / max(s.a, 0.02) * lampC * 0.42;
  }
  c = mix(c, hang, cover);

  let always = step(0.004, f.glow); var on = max(always, smoothstep(0.0, 0.004, e.lit - (1.0 - f.seed)));
  on *= mix(1.0, 0.3 + 0.7 * step(0.35, cH1(floor(e.time * 4.0) + f.seed * 77.0)) * step(0.25, cH1(floor(e.time * 1.3) + f.seed * 13.0)), f.restless);
  let power = mix(0.55, 1.35, e.night) * (1.0 + 1.6 * f.glow) * (0.75 + 0.5 * h.y);

  var s: Surf;
  let shade = 1.0 - 0.35 * max(smoothstep(0.16, 0.05, min(min(p.x, size.x - p.x), size.y - p.y)), 0.0);
  let glass = 1.0 - bars;
  let frame = f.tint * 0.55 + 0.015;
  s.glow = c * on * power * glass * shade;
  s.albedo = mix(c * (0.16 - 0.1 * on) + 0.004, frame, bars); s.metal = 0.0;
  let bow = (vec2f(sin(p.x * 2.6 + h.x * 40.0), cos(p.y * 2.1 + h.y * 40.0)) * 0.006 + (h.zw - 0.5) * 0.022) * glass;
  s.normal = normalize(f.N + f.T * bow.x + f.B * bow.y);
  s.rough = mix(0.05, 0.5, bars); s.ao = f.ao; s.f0 = vec3f(0.045); s.soft = 0.0;
  return s;
}

/** Curtain wall in metres: 1.5 m modules, a spandrel at each floor, offices behind. */
fn curtainWall(f: Frag, e: Env, room: texture_2d<f32>, roomS: sampler) -> Surf {
  let p = f.uv; let fw = vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))); let px = max(fw.x, fw.y);
  let story = floor(p.y / 3.4); let y = p.y - story * 3.4; let module_ = floor(p.x / 1.5); let mx = abs(fract(p.x / 1.5 + 0.5) - 0.5) * 1.5;
  let cell = floor(p.x / 4.5); let key = vec2f(cell + f.part * 311.0, story * 7.0 + f.seed * 63.0); let h = vec4f(cHash2(key), cHash2(key + 5.3));
  let spandrel = 1.0 - smoothstep(0.62 - fw.y, 0.62 + fw.y, y);
  var bars = max(cBar(mx, 0.07, fw.x), max(cBar(y - 0.62, 0.07, fw.y), cBar(y, 0.09, fw.y))); bars = max(bars, cBar(y - 3.4, 0.09, fw.y));

  let d = vec3f(-dot(f.V, f.T), -dot(f.V, f.B), max(dot(f.V, f.N), 0.02)); let S = vec3f(4.5, 2.75, 4.2);
  let always = step(0.004, f.glow); let on = max(always, smoothstep(0.0, 0.02, e.lit * 0.95 - h.y)) * (0.6 + 0.8 * h.z); var c = vec3f(0);
  if (spandrel < 1.0) {
    c = roomRadiance(room, roomS, vec3f(p.x - cell * 4.5, clamp(y - 0.62, 0.01, 2.74), 0.0), d, S, h, true, px, e.time);
    let blind = step(0.62, h.w) * step(1.0 - 0.75 * cH1(module_ + key.y), (y - 0.62) / 2.78); let s = fract(y / 0.06); c = mix(c, vec3f(0.5, 0.46, 0.4) * (0.35 + 0.3 * mix(0.5, s, smoothstep(0.05, 0.02, px))), blind * 0.85);
  }
  let through = mix(vec3f(0.55, 0.6, 0.62), sqrt(max(f.tint, vec3f(0.0))), 0.55); let glass = (1.0 - bars) * (1.0 - spandrel);

  var s: Surf;
  let mh = cHash2(vec2f(module_ + f.part * 77.0, story + 3.0)) - 0.5;
  s.glow = c * through * on * glass * mix(0.4, 0.85, e.night) * (1.0 + 2.0 * f.glow);
  s.albedo = mix(mix(c * through * 0.05 + f.tint * 0.03, f.tint * 0.12, spandrel), vec3f(0.06, 0.065, 0.075), bars); s.metal = 0.0;
  let bow = (mh * 0.012 + vec2f(sin(p.x * 1.7 + mh.x * 30.0), cos(p.y * 1.3)) * 0.0025) * (1.0 - bars);
  s.normal = normalize(f.N + f.T * bow.x + f.B * bow.y);
  s.rough = mix(mix(0.045, 0.12, spandrel), 0.32, bars); s.ao = f.ao; s.soft = 0.0;
  s.f0 = mix(mix(vec3f(0.1), f.tint, 0.25) * mix(1.0, 0.45, on * glass * e.night), vec3f(0.35, 0.37, 0.4), bars * 0.7);
  return s;
}
`,
  [commonWgsl],
);
