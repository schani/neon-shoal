import { wgsl, wgslFn } from 'three/tsl';
import type { N } from '../nodes';
import { GAP, PARCELS } from './draught';
import { AGE, FLARE, FOOT, FRAMES, GAMMA, HIGH, RATE, SIDE, TALL } from './plumeShape';

const f = (x: number): string => x.toFixed(5);

/** Room around the cone that the solver's plume fills, for eddies and gusts to bend it into. */
export const ROOM = 1.08;
/** How much wider steam gets that somebody has walked through. */
const TORN = 0.6;
/** How much longer its cross-section gets at most when wind lays it over. */
const LAID = 2.2;
/** Extinction per unit of length where a source lets it out undiluted. */
const DENSE = 24;

const NODES = 'nodes: ptr<storage, array<vec4f>, read>';
const VOLUMES = 'shape: texture_3d<f32>, shapeS: sampler, lumps: texture_3d<f32>, lumpsS: sampler';

/** A plume of size 1 is `TALL` metres high. Lengths are in its own size, and so is time: one twice as large rises √2 times as fast. */
const common = wgsl(/* wgsl */ `
/** Seconds that air takes to get to a height. */
fn plumeAge(y: f32) -> f32 { return ${f(AGE[0])} * pow(max(y, 1e-4), ${f(AGE[1])}); }
/** Metres by which air so many seconds old has been blown aside, and how much it was stirred. at: of its line of parcels. */
fn plumeBend(${NODES}, at: u32, since: f32, age: f32) -> vec3f {
  let x = (age - since) / ${f(GAP)};
  if (x <= 0.0) { return (*nodes)[at].xyz * clamp(age / max(since, 1e-3), 0.0, 1.0); }
  let i = min(u32(x), ${PARCELS - 2}u);
  return mix((*nodes)[at + i].xyz, (*nodes)[at + i + 1u].xyz, vec3f(vec2f(min(x - f32(i), 4.0)), min(x - f32(i), 1.0)));
}

/** How much wider than round a plume is along the wind that slants it so, to stay as thick across. */
fn plumeLaid(slope: vec2f) -> f32 { return min(sqrt(1.0 + dot(slope, slope)), ${f(LAID)}); }

/** One plume at one moment. own: seed, thickness, how dry the air is · share: of its bend that it gets · laid: which way and how much shorter to look it up · flow: where the air around it was · picture: the last and the next, part: way from one to the other. */
struct Plume { size: f32, at: u32, share: f32, since: f32, own: vec3f, laid: vec3f, flow: vec2f, spin: vec2f, flip: f32, now: f32, picture: vec2f, part: f32, gust: f32 }
fn plumeNow(base: vec4f, lean: vec4f, kind: vec4f, clock: vec4f) -> Plume {
  let size = base.w; let laid = vec3f(lean.xy / max(length(lean.xy), 1e-4), 1.0 - 1.0 / plumeLaid(lean.xy)); let flow = (base.xz - clock.zw * (0.22 + 0.4 * clamp((base.y - 3.0) / 30.0, 0.0, 1.0))) / size;
  let seed = kind.y; let turn = seed * 61.7;
  let now = clock.x * (0.9 + 0.25 * fract(seed * 13.1)) / sqrt(size) + seed * 97.0; let frame = now * ${f(RATE)}; let k = floor(frame);
  // It comes in gusts.
  let gust = 0.85 + 0.25 * sin(now * 0.9 + seed * 40.0) + 0.15 * sin(now * 2.3 + seed * 90.0);
  return Plume(size, u32(kind.x) * ${PARCELS}u, lean.w, clock.y, kind.yzw, laid, flow, vec2f(cos(turn), sin(turn)), select(-1.0, 1.0, fract(seed * 7.3) > 0.5), now, vec2f(k, k + 1.0) % ${FRAMES}.0, frame - k, gust);
}
/** Where air at p is in either picture, and how thick the steam is there. */
struct Air { last: vec3f, next: vec3f, steam: f32 }
fn plumeAt(m: Plume, p: vec3f, ${NODES}, ${VOLUMES}) -> Air {
  let h = p.y / ${f(TALL)}; if (h <= 0.0 || h >= 1.0) { return Air(); }
  let age = plumeAge(p.y); let bend = plumeBend(nodes, m.at, m.since, age * sqrt(m.size));
  let off = p.xz - bend.xy * (m.share / m.size);
  // Out of its hole it is as wide as the hole, whatever the wind.
  let laid = m.laid.z * min(p.y * 2.5, 1.0);
  let s = (off - m.laid.xy * (dot(off, m.laid.xy) * laid)) / ((${f(FOOT)} + ${f(FLARE)} * p.y) * (1.0 + ${f(TORN)} * bend.z));
  if (dot(s, s) >= 1.0) { return Air(); }
  let x = vec2f((s.x * m.spin.x - s.y * m.spin.y) * m.flip, s.x * m.spin.y + s.y * m.spin.x);
  // Between two pictures it goes on rising: each is read where this air was, or will be, by its time.
  let climb = p.y / max(${f(AGE[1] * TALL * RATE)} * age, 1e-3); let v = pow(clamp(h - climb * vec2f(m.part, m.part - 1.0), vec2f(0), vec2f(1)), vec2f(${f(GAMMA)}));
  let u = (x * 0.5 + 0.5) * ${f((SIDE - 1) / SIDE)} + ${f(0.5 / SIDE)}; let w = v * ${f((HIGH - 1) / HIGH)} + ${f(0.5 / HIGH)};
  let last = vec3f(u.x, w.x, (u.y + m.picture.x) / ${FRAMES}.0); let next = vec3f(u.x, w.y, (u.y + m.picture.y) / ${FRAMES}.0);
  let thick = mix(textureSampleLevel(shape, shapeS, last, 0.0).r, textureSampleLevel(shape, shapeS, next, 0.0).r, m.part);
  // The wind slants the plume but not its lumps, so they tear it.
  let lump = textureSampleLevel(lumps, lumpsS, vec3f((p.xz + m.flow) * 0.6 + m.own.x * 31.0, (age - m.now) * 1.1), 0.0).r;
  // Steam that thins out dries up, the sooner the older it is.
  let steam = thick * thick * m.gust * (1.0 + (lump - 0.5) * (1.1 + bend.z * 1.4 + laid * 2.6)) * (1.0 - laid) / (1.0 + bend.z) - m.own.z * smoothstep(0.05, 0.3, h) * (0.6 + h);
  return Air(last, next, max(steam, 0.0) * smoothstep(1.0, 0.7, h) * m.own.y * ${f(DENSE)});
}
`);

export const plumeAge = wgslFn('fn plumeAgeAt(y: f32) -> f32 { return plumeAge(y); }', [common]) as N;
export const plumeLaid = wgslFn('fn plumeLaidAt(slope: vec2f) -> f32 { return plumeLaid(slope); }', [common]) as N;
export const plumeBend = wgslFn(`fn plumeBendAt(${NODES}, at: u32, since: f32, age: f32) -> vec3f { return plumeBend(nodes, at, since, age); }`, [common]) as N;

/**
 * Light that a plume adds (rgb) and what it hides (a) along a ray that ends after \`stop\` metres.
 * base: foot, size · lean: straight line that its bent axis keeps closest to, per height, how far it strays from that, share of the wind it gets ·
 * kind: place in nodes, seed, thickness, how dry the air is · light: see \`cloudLamps\` · clock: seconds, seconds since the last parcel, how far the wind has come · grain: noise, most steps.
 */
export const plumeMarch = wgslFn(
  /* wgsl */ `
fn plumeMarch(eye: vec3f, ray: vec3f, stop: f32, base: vec4f, lean: vec4f, kind: vec4f, light: mat4x4f, clock: vec4f, grain: vec2f, ${NODES}, ${VOLUMES}, glow: texture_3d<f32>, glowS: sampler) -> vec4f {
  let size = base.w; let o = (eye - base.xyz) / size;
  var near = 0.0; var far = stop / size;
  let up = select(ray.y, 1e-5, abs(ray.y) < 1e-5); let ends = vec2f(-o.y, ${f(TALL)} - o.y) / up;
  near = max(near, min(ends.x, ends.y)); far = min(far, max(ends.x, ends.y));
  // Leaning upright, the plume is a cone.
  let q = o.xz - lean.xy * o.y; let d = ray.xz - lean.xy * ray.y;
  let laid = plumeLaid(lean.xy); let wide = ${f(FLARE * ROOM)} * laid; let r = ${f(FOOT * ROOM)} * laid + lean.z + wide * o.y;
  let a = dot(d, d) - wide * wide * ray.y * ray.y; let b = dot(q, d) - wide * ray.y * r; let c = dot(q, q) - r * r;
  if (a > 1e-4) {
    let e = b * b - a * c; if (e <= 0.0) { return vec4f(0); }
    near = max(near, (-b - sqrt(e)) / a); far = min(far, (-b + sqrt(e)) / a);
  }
  if (far <= near) { return vec4f(0); }

  let way = far - near; let steps = clamp(ceil(way * 12.0), 6.0, grain.y); let part = way / steps;
  let m = plumeNow(base, lean, kind, clock); var sum = vec3f(0); var left = 1.0;
  for (var i = 0.0; i < steps; i += 1.0) {
    let one = plumeAt(m, o + ray * (near + (i + grain.x) * part), nodes, shape, shapeS, lumps, lumpsS);
    if (one.steam <= 0.0) { continue; }
    let g = mix(textureSampleLevel(glow, glowS, one.last, 0.0), textureSampleLevel(glow, glowS, one.next, 0.0), m.part); let t = g.xyz * 2.0 - 1.0;
    let lamp = light[3].rgb * g.w + light[0].rgb * (t.x * m.flip * m.spin.x + t.z * m.spin.y) + light[1].rgb * t.y + light[2].rgb * (t.z * m.spin.x - t.x * m.flip * m.spin.y);
    let kept = exp(-one.steam * part);
    sum += max(lamp, vec3f(0)) * (left * (1.0 - kept)); left *= kept; if (left < 0.04) { break; }
  }
  return vec4f(sum, 1.0 - left);
}`,
  [common],
) as N;

/** Share of its light that a plume keeps from a place p on the ground beside it. grain: noise. */
export const plumeShade = wgslFn(
  /* wgsl */ `
fn plumeShade(p: vec3f, base: vec4f, lean: vec4f, kind: vec4f, light: mat4x4f, clock: vec4f, grain: f32, ${NODES}, ${VOLUMES}) -> f32 {
  let grey = vec3f(0.3, 0.6, 0.1); let all = dot(light[3].rgb, grey); let to = vec3f(dot(light[0].rgb, grey), max(dot(light[1].rgb, grey), 0.0), dot(light[2].rgb, grey));
  let one = length(to); if (one < 1e-5) { return 0.0; }
  // The lower the lamp, the further off lies the plume's thick foot.
  let ray = to / one; let part = 1.6 / max(length(ray.xz) + ray.y * 0.6, 0.3) / 5.0;
  let m = plumeNow(base, lean, kind, clock); var deep = 0.0;
  for (var i = 0.0; i < 5.0; i += 1.0) { deep += plumeAt(m, (p - base.xyz) / base.w + ray * ((i + grain) * part), nodes, shape, shapeS, lumps, lumpsS).steam * part; }
  return (1.0 - exp(-0.45 * deep)) * min(one / max(all, 1e-5), 1.0);
}`,
  [common],
) as N;
