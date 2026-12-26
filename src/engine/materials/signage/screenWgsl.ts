import { wgsl } from 'three/tsl';
import { commonWgsl } from '../wgsl/common';
import { ADVERTS, LETTERING_LAYER, MOVES, SCREEN_FAR, SCREEN_NIGHT, SCREEN_REACH, SCREEN_SIZES, SHOTS, TICKER_LAYER } from './adverts';

const TICKER = ADVERTS.findIndex((a) => a.id === 'ticker');
const cast = ADVERTS.map(({ shots: [a, b = a], move }: { shots: readonly [string, string?]; move: (typeof MOVES)[number] }) => `vec3i(${SHOTS.indexOf(a)}, ${SHOTS.indexOf(b)}, ${MOVES.indexOf(move)})`).join(', ');
const aims = ADVERTS.map((a) => `vec2f(${('aim' in a ? a.aim : [0, 0]).join(', ')})`).join(', ');

/** Share of a picture's width that is always to be seen. */
const LEAST_WIDTH = 0.8;
/** Mean luminance that every advert is brought to. */
const EVEN = 0.14;

/** LED walls playing filmed adverts. */
export const screenWgsl = wgsl(
  /* wgsl */ `
const CAST = array<vec3i, ${ADVERTS.length}>(${cast});
const AIM = array<vec2f, ${ADVERTS.length}>(${aims});

/** One shot, p -0.5..0.5 across the square picture. */
fn filmShot(shot: i32, move_: i32, p: vec2f, t: f32, lod: f32, film: texture_2d_array<f32>, filmS: sampler) -> vec3f {
  var q = p; var shade = 1.0;
  if (move_ == 1) {
    q += 0.007 * vec2f(sin(p.y * 17.0 + t * 1.1) + sin(p.x * 9.0 - p.y * 13.0 + t * 0.7), sin(p.x * 15.0 - t * 0.9) + sin(p.x * 7.0 + p.y * 11.0 + t * 1.3)) + 0.05 * vec2f(sin(t * 0.09), cos(t * 0.07));
    shade = 1.0 + 0.16 * sin(p.x * 21.0 + sin(p.y * 13.0 + t) * 2.0 + t * 1.4) * sin(p.y * 17.0 - t * 0.8);
  } else if (move_ == 2) {
    let w = p.x * 5.0 + p.y * 3.0 - t * 0.7 + sin(p.y * 4.0 + t * 0.3) * 1.3; q += vec2f(cos(w), sin(w * 0.8)) * 0.03; shade = 0.78 + 0.42 * sin(w + 0.8);
  } else if (move_ == 3) {
    let c = p - vec2f(-0.05, 0.06); let beat = pow(0.5 + 0.5 * sin(t * 1.7), 3.0); q = p + c * vec2f(0.1, -0.05) * beat * exp(-dot(c, c) * 9.0) + vec2f(0.004 * sin(p.y * 20.0 - t * 2.0), 0.02 * sin(t * 1.7 + 0.8));
  }
  if (move_ == 4) {
    let a = textureSampleLevel(film, filmS, p * 0.5 + 0.5 + 0.16 * vec2f(sin(t * 0.13), cos(t * 0.11)), shot, lod).rgb; let b = textureSampleLevel(film, filmS, p.yx * vec2f(0.55, -0.55) + 0.5 - 0.16 * vec2f(cos(t * 0.12), sin(t * 0.17)), shot, lod).rgb;
    return min(a, b) * 2.4;
  }
  return textureSampleLevel(film, filmS, clamp(vec2f(0.5 + q.x, 0.5 - q.y), vec2f(0.004), vec2f(0.996)), shot, lod).rgb * shade;
}

/** What advert n shows at uv on a wall asp times as wide as it is tall. texel: uv height one sample covers. */
fn advert(n: i32, uv: vec2f, asp: f32, seed: f32, time: f32, texel: f32, film: texture_2d_array<f32>, filmS: sampler) -> vec3f {
  let rows = f32(textureDimensions(film).y);
  if (n == ${TICKER} || asp > 3.4) {
    let line = i32(cH1(seed * 9.1 + 0.3) * 7.99); let band = (uv.y - 0.5) / 0.74 + 0.5; let x = fract(uv.x * asp / (0.74 * 8.0) + time * 0.045 + seed);
    let s = textureSampleLevel(film, filmS, vec2f(x, (f32(line) + clamp(1.0 - band, 0.02, 0.98)) / 8.0), ${TICKER_LAYER}, max(log2(texel * 1.35 * rows / 8.0), 0.0));
    return s.rgb * s.a * step(0.0, band) * step(band, 1.0) * 1.3 + vec3f(0.004);
  }
  let who = CAST[n]; let span = 15.0 + 6.0 * seed; let beat = time / span + seed * 7.0; let at = fract(beat); let turn = floor(beat);
  let second = at > 0.62; let shot = select(who.x, who.y, second); let since = select(at, at - 0.62, second) * span; let k = select(at / 0.62, (at - 0.62) / 0.38, second);
  // A tall wall shows most of the picture's width all the same: at its head, with the name below on a ground of the picture's colour.
  let high = min(asp / ${LEAST_WIDTH}, 1.0); let part = vec2f(clamp(asp, ${LEAST_WIDTH}, 1.0), 1.0 / max(asp, 1.0)); let at_ = vec2f(uv.x - 0.5, (uv.y - 1.0) / high + 0.5) * part;
  // The second shot goes closer. The same film is cut and mirrored a little differently on every wall.
  let cut = cHash2(vec2f(floor(seed * 9.0), f32(n))); let zoom = (0.94 - 0.13 * k * select(1.0, -0.6, cH1(turn + seed) > 0.5)) * select(1.0, 0.85, second) * (1.0 - 0.12 * cut.x);
  var p = at_ * zoom + vec2f(0.03, 0.02) * (k - 0.5) * select(1.0, -1.0, second); if (cut.y > 0.5) { p.x = -p.x; }
  let room = max(0.5 - 0.5 * part * zoom, vec2f(0)); p += clamp(AIM[n], -room, room);
  let lod = max(log2(texel * rows * 0.9 / select(high, asp, asp > 1.0)), 0.0);
  let mean = textureSampleLevel(film, filmS, vec2f(0.5), shot, 8.0).rgb;
  var c = filmShot(shot, who.z, p, time + seed * 40.0, lod, film, filmS) * (1.0 - 0.9 * min(dot(at_, at_), 0.5));
  if (high < 1.0) { c = mix(mean * mean / max(max(mean.r, max(mean.g, mean.b)), 0.001) * 0.25, c, smoothstep(-0.5, -0.32, at_.y)); }
  // Every advert is mastered to the same light, so a white one does not burn out beside a black one.
  c *= clamp(${EVEN} / max(dot(mean, vec3f(0.2126, 0.7152, 0.0722)), 0.001), 0.25, 1.6);
  // Lettering comes in over the lower third.
  let wide = min(0.86, 0.8 / asp); let tall = wide * asp * 0.5; let q = (uv - vec2f(0.5 - wide * 0.5, max(0.07, (1.0 - high - tall) * 0.5))) / vec2f(wide, tall);
  let show = select(smoothstep(2.2, 3.4, since), 1.0, second || high < 1.0);
  c *= 1.0 - 0.5 * show * smoothstep(1.7, 0.4, q.y);
  if (all(q > vec2f(0)) && all(q < vec2f(1))) {
    let s = textureSampleLevel(film, filmS, vec2f(q.x, (1.0 - q.y + f32(n % 2)) * 0.5), ${LETTERING_LAYER} + n / 2, max(log2(texel / tall * rows * 0.5), 0.0));
    c = mix(c, s.rgb * 1.15, s.a * show);
  }
  return c;
}

fn ledScreen(f: Frag, e: Env, film: texture_2d_array<f32>, filmS: sampler) -> Surf {
  let size = max(round(f.scale * 25.0) / 25.0, vec2f(0.1)); let least = min(size.x, size.y); let pitch = clamp(least / select(190.0, 44.0, size.x > 3.4 * size.y), 0.006, 0.05);
  let fw = vec2f(length(vec2f(f.dx.x, f.dy.x)), length(vec2f(f.dx.y, f.dy.y))) * size; let px = max(fw.x, fw.y);
  let g = f.uv * size / pitch; let see = smoothstep(0.42, 0.2, px / pitch); let cell = floor(g); let uv = mix(f.uv, (cell + 0.5) * pitch / size, see);
  let slot = f.seed * ${ADVERTS.length}.0 * 0.99999; let n = i32(slot); let own = fract(slot); let nv = max(dot(f.N, f.V), 0.0);
  var c = max(advert(n, uv, size.x / size.y, own, e.time, max(sqrt(fw.x * fw.y), pitch) / size.y, film, filmS), vec3f(0));
  // From afar the whole wall shines: its shadows come up, its lights do not burn out.
  let far = smoothstep(${SCREEN_REACH.join(', ')}, f.dist) * smoothstep(${SCREEN_SIZES.join(', ')}, least) * smoothstep(0.3, 0.8, e.night);
  c = mix(c, c * 2.4 / (1.0 + 2.4 * max(c.r, max(c.g, c.b))), far);
  // Cabinets never quite match.
  let cab = max(0.48, least / 6.0); let box_ = floor(f.uv * size / cab); let h = cHash(box_ + vec2f(own * 91.0, f.seed * 17.0));
  c *= 0.94 + 0.12 * h;
  let joint = f.uv * size / cab - box_; let seam = max(cBar(min(joint.x, 1.0 - joint.x) * cab, 0.004, fw.x), cBar(min(joint.y, 1.0 - joint.y) * cab, 0.004, fw.y));
  // Three dies in a white package, in a black mask; dead ones here and there.
  let q = fract(g) - 0.5; let die = vec3f(exp(-pow(length(q - vec2f(-0.13, 0.0)) * 7.0, 2.0)), exp(-pow(length(q) * 7.0, 2.0)), exp(-pow(length(q - vec2f(0.13, 0.0)) * 7.0, 2.0)));
  let lens = 1.0 - smoothstep(0.27, 0.33, max(abs(q.x), abs(q.y))); let dead = step(cHash(cell + own * 37.0), 0.9985);
  let led = mix(vec3f(1), (die * 9.5 + 0.55 * lens) * dead, see);
  let power = max(f.glow * f.glow * 32.0, 1.5) * mix(mix(1.0, mix(${SCREEN_NIGHT.join(', ')}, smoothstep(${SCREEN_SIZES.join(', ')}, least)), smoothstep(0.3, 0.8, e.night)), ${SCREEN_FAR}, far);
  let rim = 1.0 - step(0.0, min(min(f.uv.x, 1.0 - f.uv.x) * size.x, min(f.uv.y, 1.0 - f.uv.y) * size.y) - 0.03);
  var o: Surf;
  o.glow = c * led * power * (1.0 - rim) * (1.0 - seam * 0.8) * mix(vec3f(0.12, 0.16, 0.2), vec3f(1), smoothstep(0.02, 0.75, nv));
  o.albedo = vec3f(0.016) + 0.05 * lens * see; o.metal = 0.0; o.normal = f.N; o.rough = 0.42; o.ao = f.ao; o.f0 = vec3f(0.04); o.soft = 0.0;
  return o;
}
`,
  [commonWgsl],
);
