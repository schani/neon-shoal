import type { StorageInstancedBufferAttribute } from 'three/webgpu';
import {
  attribute, bool, cameraPosition, cameraProjectionMatrix, cross, float, Fn, interleavedGradientNoise, mix, normalGeometry, normalLocal, normalWorldGeometry, positionPrevious, positionWorld, property, screenCoordinate, screenSize, select, sin, smoothstep,
  storage, texture, uv, varyingProperty, vec2, vec3, vec4, wgslFn,
} from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import type { TextureArray } from '../../textures/textureArray';
import { BodyMaterial, bodyVars, surfaceVars } from '../people/lighting';
import { BONES } from './rig';

/** What a vertex belongs to, as tools/assets/animals/extras.mjs numbers them. */
const Part = { skin: 0, eye: 1, whisker: 2, collar: 3, metal: 4 } as const;

/**
 * vec4s that dress an animal. tint: factor of the photographed colour, and how much of it is replaced by the three that follow: dark: colour of its dark hairs, how far the eyes are closed;
 * base: of its light ones, how much its hair stands out; pale: of what is white in the picture, a number of its own. eye: iris, picture. light: of what it wears or is made of, power.
 * grain: how light its dark and light hairs were photographed, hairs per metre. cut: the joint at which a leg ends, and its first bone that is not there, or 0. paint: of metal.
 */
export const Dress = { tint: 0, dark: 1, base: 2, pale: 3, eye: 4, light: 5, grain: 6, cut: 7, paint: 8 } as const;
export const DRESS = 9;
/** Shells of hair above the skin at most. They are drawn as instances: number of the animal, of the shell from the skin up, and how many there are. */
export const SHELLS = 16;
export const instanceOf = (animal: number, shell = 0, of = 1): number => animal | (shell << 16) | (of << 24);
/** Of the hair's length, how much lies below the modelled surface, which was made with the hair on. */
const SUNK = 0.55;

/** Hairs cut across: distance from the nearest one in hairs, its height of 1, and a number of its own. */
const strands = wgslFn(/* wgsl */ `
fn strands(q: vec3f) -> vec3f {
  let base = floor(q - 0.5); var best = vec3f(9.0, 0.0, 0.0);
  for (var i = 0; i < 8; i++) {
    let c = base + vec3f(f32(i & 1), f32((i >> 1) & 1), f32(i >> 2));
    let u = vec3u(vec3i(c) + 32768); var h = (u.x * 1597334677u) ^ (u.y * 3812015801u) ^ (u.z * 2798796415u); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u;
    let d = distance(q, c + 0.15 + 0.7 * vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0);
    if (d < best.x) { best = vec3f(d, f32((h >> 7u) & 255u) / 255.0, f32((h >> 17u) & 255u) / 255.0); }
  }
  return best;
}`) as N;

/** Blotches and scratches of worn metal, 0..1 each, `p` in blotches. */
const wear = wgslFn(/* wgsl */ `
fn wear(p: vec3f) -> vec2f {
  var sum = vec2f(0.0); var q = p; var share = 0.55;
  for (var o = 0; o < 4; o++) {
    let c = floor(q); let f = q - c; let s = f * f * (3.0 - 2.0 * f); var v = 0.0;
    for (var i = 0; i < 8; i++) {
      let k = vec3f(f32(i & 1), f32((i >> 1) & 1), f32(i >> 2));
      let u = vec3u(vec3i(c + k) + 32768); var h = (u.x * 1597334677u) ^ (u.y * 3812015801u) ^ (u.z * 2798796415u); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u;
      let w = mix(1.0 - s, s, k); v += w.x * w.y * w.z * f32(h & 1023u) / 1023.0;
    }
    if (o < 2) { sum.x += v * share / 0.85; } else { sum.y += v * 0.5; }
    q = q * 3.1 + 7.3; share *= 0.55;
  }
  return sum;
}`) as N;

interface FurBuffers {
  /** Bones of this frame and of the last one, one animal after the other. */
  bones: StorageInstancedBufferAttribute;
  dress: StorageInstancedBufferAttribute;
  /** Metres of the longest hair. */
  hair: number;
  coats: TextureArray;
}

/** Skin and all that is solid, or, `loose`, the hairs above it and the whiskers. */
export function furMaterial(gi: RadianceVolume, { bones, dress, hair, coats }: FurBuffers, loose: boolean): BodyMaterial {
  const s = surfaceVars();
  const body = bodyVars();
  const m = new BodyMaterial(s, body, gi);
  const bone: N = (storage(bones, 'vec4') as N).toReadOnly();
  const worn: N = (storage(dress, 'vec4') as N).toReadOnly();
  const who: N = (attribute('who', 'uint') as N).bitAnd(0xffff);
  const flow: N = attribute('flow', 'vec4');
  const vRest: N = varyingProperty('vec3', 'vFurRest');
  const vAlong: N = varyingProperty('vec3', 'vFurAlong');
  /** Occlusion, height in the hair, length of the hair, and of a whisker how much of a pixel it covers. */
  const vHow: N = varyingProperty('vec4', 'vFurHow');

  m.positionNode = Fn(() => {
    const ids: N = attribute('bone', 'uvec4');
    const share: N = attribute('weight', 'vec4');
    const base: N = who.mul(BONES * 3 * 2).toVar();
    const row = (r: number): N => [0, 1, 2, 3].map((k) => bone.element(base.add((ids as N)['xyzw'[k]!].mul(3)).add(r)).mul((share as N)['xyzw'[k]!])).reduce((a, b) => a.add(b));
    const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
    const turned = (v: N): N => vec3(r0.xyz.dot(v), r1.xyz.dot(v), r2.xyz.dot(v));
    const placed = (x: N, y: N, z: N, p: N): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
    const { xyz: rest, w: length } = attribute('position', 'vec4') as N;
    const long: N = length.mul(hair).toVar();
    const n: N = normalGeometry;
    const lies: N = flow.xyz;
    const part: N = flow.w.mul(127).round();
    const p: N = rest.toVar();
    const fluff: N = worn.element(who.mul(DRESS).add(Dress.base)).w;
    const high: N = float(0).toVar();
    if (loose) {
      const id: N = attribute('who', 'uint');
      high.assign(id.shiftRight(16).bitAnd(255).toFloat().add(1).div(id.shiftRight(24).toFloat()));
    }
    const grown: N = select(part.equal(Part.skin), long.mul(fluff), float(0)).toVar();
    // Hairs stand up at the root and lie down towards the tip.
    p.addAssign((n as N).mul(grown).mul(high.mul(1.45).sub(high.mul(high).mul(0.5)).sub(SUNK)).add(lies.mul(grown).mul(high.mul(high)).mul(0.9)));
    // The skin of a leg that is gone closes the stump.
    const cut: N = worn.element(who.mul(DRESS).add(Dress.cut)).toVar();
    const gone: N = [0, 1, 2, 3].map((k) => { const b: N = (ids as N)['xyzw'[k]!].toFloat().sub(cut.w); return b.greaterThanEqual(0).and(b.lessThan(3)).select((share as N)['xyzw'[k]!], float(0)); }).reduce((a, b) => a.add(b));
    p.assign(part.equal(Part.skin).and(cut.w.greaterThan(0)).and(gone.greaterThan(0.2)).select(cut.xyz, p));
    (normalLocal as N).assign(turned(n).add(vec3(0, 1e-6, 0)).normalize());
    vRest.assign(rest);
    vAlong.assign(turned(lies).add(vec3(0, 1e-6, 0)).normalize());
    const at: N = placed(r0, r1, r2, p).toVar();
    const shift: N = vec3(0).toVar();
    const cover: N = float(1).toVar();
    if (loose) {
      // Whiskers are as wide as a pixel at least, and thinner ones cover less of it.
      const view: N = (cameraPosition as N).sub(at).toVar();
      const pixel: N = view.length().mul(2).div((cameraProjectionMatrix as N).element(1).y).div((screenSize as N).y).mul(1.1);
      const wide: N = long.max(pixel);
      const whisker: N = part.equal(Part.whisker);
      shift.assign(select(whisker, (cross as N)(vAlong, view.normalize()).normalize().mul(wide).mul((uv() as N).x.sub(0.5)), vec3(0)));
      cover.assign(select(whisker, long.div(wide), float(1)));
    }
    vHow.assign(vec4((attribute('normal', 'vec4') as N).w, high, grown, cover));
    (positionPrevious as N).assign(placed(row(BONES * 3), row(BONES * 3 + 1), row(BONES * 3 + 2), p).add(shift));
    return at.add(shift);
  })();

  const part: N = flow.w.mul(127).round().toVarying('vFurPart');
  const own: N = who.toVarying('vFurWho');
  const is = (p: number): N => part.sub(p).abs().lessThan(0.5);
  const row = (k: number): N => worn.element(own.mul(DRESS).add(k));
  /** What the nearest hair is like: distance, height, number. */
  const hairs: N = property('vec3', 'pHairs');

  if (loose) {
    const dither: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
    m.maskNode = Fn(() => {
      const q: N = vRest.mul(row(Dress.grain).z).toVar();
      hairs.assign(strands(q));
      const { y: high, z: long, w: cover } = vHow;
      const blur: N = (q as N).fwidth().length().mul(0.35).min(0.5);
      const thick: N = mix(float(0.72), float(0.16), high.mul(high)).mul(high.lessThan(hairs.y.mul(0.5).add(0.5)).select(float(1), float(0)));
      const hair: N = smoothstep(thick.add(blur), thick.sub(blur), hairs.x).mul(smoothstep(0.0008, 0.0016, long));
      return bool(is(Part.whisker).select(cover, hair).greaterThan(dither.mul(0.8).add(0.1)));
    })();
    m.side = 2;
  }

  const glow: N = property('vec3', 'pGlow');
  /** The eye of a cat, seen along its axis: the front half of a ball. */
  const eye = (albedo: N, rough: N, n: N, lid: N, closed: N): void => {
    const view: N = (cameraPosition as N).sub(positionWorld).normalize().toVar();
    // The iris lies behind the cornea.
    const across: N = (cross as N)(vec3(0, 1, 0), n).normalize();
    const sunk: N = vec2(view.dot(across), view.dot((cross as N)(n, across))).mul(-0.1);
    const ball: N = (uv() as N).mul(2).sub(1).toVar();
    const q: N = ball.add(sunk).toVar();
    const r: N = q.length().toVar();
    // A slit by day, nearly round at night.
    const pupil: N = smoothstep(0.03, -0.03, q.x.abs().sub(q.y.div(0.74).pow(2).oneMinus().max(0).sqrt().mul(mix(float(0.12), float(0.52), G.night)))).mul(smoothstep(0.74, 0.7, q.y.abs()));
    const spoke: N = q.y.atan(q.x).toVar();
    const fibres: N = sin(spoke.mul(61).add(sin(spoke.mul(17)).mul(2))).mul(0.5).add(sin(spoke.mul(97)).mul(0.5)).mul(0.13).add(1);
    const tint: N = row(Dress.eye).rgb;
    const iris: N = mix(tint.mul(vec3(1.15, 0.85, 0.6)), tint, smoothstep(0.3, 0.6, r)).mul(fibres).mul(smoothstep(0.92, 0.68, r).mul(0.92).add(0.08));
    const upper: N = mix(float(0.8), float(-0.12), closed).sub(ball.x.mul(ball.x).mul(0.45));
    const lower: N = mix(float(-0.86), float(-0.2), closed).add(ball.x.mul(ball.x).mul(0.5));
    const open: N = smoothstep(-0.03, 0.03, ball.y.sub(lower)).mul(smoothstep(-0.03, 0.03, upper.sub(ball.y)));
    const rim: N = smoothstep(0.14, 0.04, upper.sub(ball.y).abs().min(ball.y.sub(lower).abs()));
    albedo.assign(mix(mix(lid, vec3(0.012), rim), iris.mul(pupil.oneMinus()).add(0.003), open));
    rough.assign(mix(float(0.6), float(0.05), open));
    s.f0.assign(mix(vec3(0.03), vec3(0.04), open));
    // The back of the eye throws a little light the way it came.
    glow.assign(gi.irradiance(positionWorld, view).mul(tint).mul(pupil).mul(open).mul(G.night).mul(0.1));
  };

  m.colorNode = Fn(() => {
    const n: N = (normalWorldGeometry as N).toVar();
    const [tint, dark, base, pale, grain] = [row(Dress.tint), row(Dress.dark), row(Dress.base), row(Dress.pale), row(Dress.grain)].map((r) => r.toVar()) as [N, N, N, N, N];
    const { x: open, y: high, z: long } = vHow;
    const seen: N = texture(coats.map, uv()).depth(row(Dress.eye).w.toUint()).toVar();
    const light: N = seen.rgb.dot(vec3(0.3, 0.6, 0.1)).toVar();
    const most: N = seen.r.max(seen.g).max(seen.b).toVar();
    // White hair has no colour of its own.
    const white: N = smoothstep(0.5, 0.25, most.sub(seen.r.min(seen.g).min(seen.b)).div(most.max(0.01))).mul(smoothstep(0.1, 0.25, light));
    const dyed: N = mix(mix(dark.rgb, base.rgb, smoothstep(grain.x, grain.y, light)), pale.rgb.mul(light.mul(0.5).add(0.6)), white);
    const [wet, inPicture] = [seen.a, smoothstep(0.75, 0.95, seen.a)] as [N, N];
    const coat: N = mix(seen.rgb.mul(tint.rgb), dyed, tint.w.mul(smoothstep(0.1, 0.4, wet).oneMinus())).toVar();
    const damp: N = (G.wet as N).mul(smoothstep(0.2, 0.8, n.y.mul(0.5).add(0.5))).toVar();

    const albedo: N = coat.toVar();
    const rough: N = float(0.62).toVar();
    const along: N = vAlong.add(n.mul(0.35)).normalize().toVar();
    s.ao.assign(open);
    s.metal.assign(0);
    s.f0.assign(vec3(0.035));
    s.soft.assign(0.4);
    body.flesh.assign(vec3(0));
    body.strand.assign(0.4);
    glow.assign(vec3(0));
    if (loose) {
      const whisker: N = is(Part.whisker);
      const other: N = hairs.z.sub(0.5);
      // Deep between the hairs it is dark, and each has a shade of its own.
      s.ao.mulAssign(whisker.select(float(1), mix(float(0.5), float(1), high)));
      albedo.assign(whisker.select(vec3(0.62), coat.mul(other.mul(0.5).add(1)).mul(high.mul(0.35).add(0.75))));
      n.assign(n.add((cross as N)(n, along).mul(other.mul(0.7))).normalize());
      body.strand.assign(whisker.select(float(0.2), float(0.65)));
    } else {
      // Under standing hair the skin lies in the dark.
      const under: N = smoothstep(0.0005, 0.004, long);
      s.ao.mulAssign(mix(float(1), float(0.55), under));
      const nose: N = smoothstep(0.15, 0.5, wet).mul(inPicture.oneMinus());
      rough.assign(mix(rough, float(0.3), nose));
      body.strand.mulAssign(smoothstep(0.1, 0.3, wet).oneMinus());
      // Eyes that are part of the picture.
      const closed: N = dark.w;
      const lid: N = coat.mul(0.5).add(tint.w.select(dark.rgb, vec3(0.02)).mul(0.5));
      albedo.assign(mix(albedo, vec3(0.03, 0.022, 0.018), inPicture.mul(closed)));
      rough.assign(mix(rough, float(0.07), inPicture.mul(closed.oneMinus())));

      const [ea, er] = [vec3(0).toVar(), float(0).toVar()];
      const f0: N = s.f0.toVar();
      const light0: N = vec3(0).toVar();
      eye(ea, er, n, mix(base.rgb, dark.rgb, 0.6).mul(tint.w).add(lid.mul(tint.w.oneMinus())), closed);
      light0.assign(glow);
      const ball: N = is(Part.eye).toVar();
      albedo.assign(ball.select(ea, albedo));
      rough.assign(ball.select(er, rough));
      s.f0.assign(ball.select(s.f0, f0));

      // A strap with a line of light.
      const strap: N = is(Part.collar).toVar();
      const q: N = uv();
      const lit: N = row(Dress.light);
      const weave: N = sin(q.x.mul(900)).mul(sin(q.y.mul(60))).mul(0.25).add(1);
      const line: N = smoothstep(0.3, 0.36, q.y).mul(smoothstep(0.7, 0.64, q.y)).toVar();
      albedo.assign(strap.select(mix(vec3(0.022).mul(weave), lit.rgb.mul(0.3).add(0.05), line), albedo));
      rough.assign(strap.select(mix(float(0.7), float(0.25), line), rough));

      // Rubber, frame, paint, steel and glass, from 0 to 4; edges are bare and the feet dusty.
      const built: N = is(Part.metal).toVar();
      const kind: N = q.x.mul(4).round().toVar();
      const spots: N = (wear(vRest.mul(34)) as N).toVar();
      const coated: N = kind.greaterThan(0.5).and(kind.lessThan(2.5));
      const bare: N = kind.sub(3).abs().lessThan(0.5).select(float(1), coated.select(smoothstep(0.8, 0.95, q.y.mul(0.55).add(spots.x.mul(0.5)).add(spots.y.mul(0.35))), float(0))).toVar();
      const dust: N = smoothstep(0.3, 0, vRest.y).mul(spots.x).mul(0.7).add(smoothstep(0.55, 0.8, spots.x).mul(0.25)).mul(kind.lessThan(3.5).select(float(1), float(0.1))).toVar();
      const layer: N = kind.lessThan(0.5).select(vec3(0.018), kind.lessThan(1.5).select(vec3(0.045, 0.048, 0.052), kind.lessThan(3.5).select(row(Dress.paint).rgb.mul(spots.x.mul(0.3).add(0.85)), vec3(0.004))));
      const smooth: N = kind.lessThan(0.5).select(float(0.75), kind.lessThan(1.5).select(float(0.5), kind.lessThan(3.5).select(float(0.38), float(0.06)))).add(spots.y.sub(0.5).mul(0.16));
      albedo.assign(built.select(mix(mix(layer, vec3(0.42, 0.42, 0.43), bare), vec3(0.13, 0.11, 0.09), dust), albedo));
      rough.assign(built.select(mix(mix(smooth, float(0.32).add(spots.y.mul(0.2)), bare), float(0.85), dust).mul(damp.mul(0.5).oneMinus()), rough));
      s.metal.assign(built.select(bare.mul(dust.oneMinus()), float(0)));

      const hairless: N = strap.or(ball).or(built).toVar();
      body.strand.assign(hairless.select(float(0), body.strand));
      glow.assign(strap.select(lit.rgb.mul(lit.w).mul(line), ball.select(light0, vec3(0))));
      damp.mulAssign(hairless.select(float(0), float(1)));
    }

    // Wet hair clumps, darkens and shines.
    const soak: N = damp.mul(smoothstep(0.4, 0.5, rough));
    albedo.mulAssign(mix(float(1), float(0.5), soak));
    rough.assign(mix(rough, float(0.36), soak.mul(0.8)));
    s.albedo.assign(albedo.max(0.002).min(0.8));
    s.rough.assign(rough.clamp(0.05, 1));
    s.normal.assign(n);
    body.along.assign(along);
    return vec4(s.albedo, 1);
  })();
  m.emissiveNode = glow;
  return m;
}
