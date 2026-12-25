import type { WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cos, float, Fn, fract, max, mix, normalWorldGeometry, positionGeometry, positionWorld, property, sin, smoothstep, step, texture, uint, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { TextureArray } from '../textures/textureArray';
import type { Animal } from './beastAssets';
import { picture } from './people/assets';
import { BodyMaterial, bodyVars, surfaceVars } from './people/lighting';
import { frame } from './people/material';
import type { RigPool } from './rigPool';

/** Palette slots of a cat: coat and how striped it is, pale parts and how far they reach, stripes, eyes. */
export const Fur = { base: 0, light: 1, mark: 2, eye: 3 } as const;
/** Palette slots of a bird. */
export const Plume = { body: 0, wing: 1, tip: 2, beak: 3, neck: 4 } as const;
/** Parts of a model, as tools/assets/people/beasts.mjs numbers them. */
const Part = { coat: 0, catEye: 1, wing: 1, tail: 2, beak: 3, neck: 4, birdEye: 5 } as const;

/** Eyelids: a quick close every few seconds, sometimes twice. */
const blink = (seed: N): N => {
  const t: N = (G.time as N).mul(0.27).add(seed.mul(13));
  const a: N = smoothstep(0.985, 0.992, cos(t.mul(6.2832)));
  const b: N = smoothstep(0.985, 0.995, cos(t.mul(6.2832).add(0.42))).mul(step(0.4, fract(t.floor().mul(0.37).add(seed))));
  return max(a, b);
};

export interface PeltTextures {
  color: TextureArray;
  relief: TextureArray;
  ready: Promise<unknown>;
}

const PICTURES = ['dog', 'fur'];
let pictures: PeltTextures | null = null;

/** The dog's coat, and strands that repeat. */
export function peltTextures(renderer: WebGPURenderer): PeltTextures {
  if (!pictures) {
    const layers = PICTURES.length;
    const color = new TextureArray(renderer, { label: 'animal colour', kind: 'color', size: 1024, layers });
    const relief = new TextureArray(renderer, { label: 'animal relief', kind: 'mask', size: 1024, layers, planes: 3 });
    pictures = { color, relief, ready: Promise.all(PICTURES.flatMap((n, i) => [color.load(i, picture(n)), relief.load(i, picture(`${n}.n`))]).map((p) => p.catch((e: unknown) => console.warn(e)))) };
  }
  return pictures;
}

/** Fur or feathers. `sleepy` 0..1 closes a cat's eyes. */
export function peltMaterial(gi: RadianceVolume, rig: RigPool, scale: number, tex: PeltTextures, animal: Animal, seedOf: N, sleepy: N = float(0)): BodyMaterial {
  const s = surfaceVars();
  const body = bodyVars();
  const m = new BodyMaterial(s, body, gi);
  m.positionNode = rig.skin(scale);
  const word: N = (attribute('rig', 'uvec4') as N).w;
  const part: N = word.bitAnd(7).toVarying('vPart');
  const shade: N = word.shiftRight(3).toFloat().div(31).toVarying('vShade');
  const who: N = attribute('who', 'uint').toVarying('vWho');
  const at: N = (positionGeometry as N).mul(scale).toVarying('vRest');
  const life: N = (vec2(seedOf, sleepy) as N).toVarying('vLife');
  const is = (p: number): N => part.equal(uint(p));
  const pick = (slot: number): N => rig.colour(who, slot);
  const map = (t: TextureArray, layer: number, q: N): N => texture(t.map, q).depth(uint(layer));

  /** The eye of a cat or bird: `slit` narrows the pupil, `open` parts the lids. */
  const eye = (tint: N, slit: N, open: N, lids: N, albedo: N, rough: N, glow: N): void => {
    const q: N = (uv() as N).sub(0.5).mul(2).toVar();
    const r: N = q.length();
    const pupil: N = smoothstep(1, 0.8, vec2(q.x.div(slit), q.y.div(0.72)).length() as N);
    const iris: N = tint.mul(mix(float(1), float(0.35), smoothstep(0.35, 0.85, r))).mul(smoothstep(0.98, 0.86, r));
    const lid: N = smoothstep(-0.08, 0.02, (q.y as N).abs().sub(open));
    albedo.assign(mix(iris.mul(pupil.oneMinus()).add(0.004), lids, lid));
    rough.assign(mix(float(0.07), float(0.6), lid));
    const view: N = (cameraPosition as N).sub(positionWorld).normalize();
    // The back of the eye throws light the way it came.
    glow.assign(gi.irradiance(positionWorld, view).mul(tint).mul(pupil).mul(lid.oneMinus()).mul(0.5));
  };

  const glow: N = property('vec3', 'pGlow');
  m.colorNode = Fn(() => {
    const n: N = (normalWorldGeometry as N).toVar();
    const albedo: N = vec3(0.1).toVar();
    const rough: N = float(0.6).toVar();
    s.ao.assign(shade);
    s.metal.assign(0);
    s.f0.assign(vec3(0.035));
    s.soft.assign(0.4);
    body.flesh.assign(vec3(0));
    body.strand.assign(0);
    glow.assign(vec3(0));
    // Hair and feathers lie from head to tail, and down the legs.
    const flow = frame(vec2(at.x.add(at.y.mul(0.2)), mix(at.y.negate(), at.z, smoothstep(0.1, 0.18, at.y))));
    body.along.assign(flow.down.add(n.mul(0.01)).normalize());
    const damp: N = (G.wet as N).mul(smoothstep(0.2, 0.8, n.y.mul(0.5).add(0.5))).toVar();
    const relief = (slope: N, amount: N): void => {
      const { across, down } = frame(uv());
      n.assign(n.add(across.mul(slope.x)).sub(down.mul(slope.y)).normalize());
      s.ao.mulAssign(slope.z.mul(amount).add(amount.oneMinus()));
    };

    if (animal === 'dog') {
      const strands: N = map(tex.relief, 1, (uv() as N).mul(5));
      const slope: N = map(tex.relief, 0, uv()).xy.mul(2).sub(1).add(strands.xy.mul(2).sub(1).mul(0.6));
      relief(vec3(slope, strands.z), float(0.6));
      albedo.assign(map(tex.color, 0, uv()).rgb.mul(map(tex.color, 1, (uv() as N).mul(5)).g.mul(1.6).add(0.62)).mul(0.8));
      body.strand.assign(0.35);
    } else if (animal === 'cat') {
      const q: N = (uv() as N).mul(2.2);
      const strands: N = map(tex.relief, 1, q);
      relief(vec3(strands.xy.mul(2).sub(1).mul(0.8), strands.z), float(0.7));
      const [base, light, mark, iris] = [pick(Fur.base), pick(Fur.light), pick(Fur.mark), pick(Fur.eye)];
      const seed: N = life.x;
      const x: N = at.x.abs();
      const cloud: N = map(tex.color, 1, (uv() as N).mul(0.31).add(seed)).g.mul(2).toVar();
      const warp: N = sin(at.z.mul(61).add(seed.mul(40))).mul(0.4).add(sin(at.y.mul(83).add(seed.mul(70))).mul(0.5));
      const flank: N = smoothstep(0.17, 0.215, at.y).mul(smoothstep(0.15, 0.12, at.z));
      const bars: N = smoothstep(0.15, 1.1, sin(at.z.mul(330).add(x.mul(120)).add(warp.mul(3)).add(cloud.mul(5))).add(cloud.sub(0.45))).mul(flank);
      const rings: N = smoothstep(0, 1.1, sin(at.y.mul(230).add(warp.mul(2)).add(cloud.mul(4)))).mul(smoothstep(0.17, 0.14, at.y)).max(smoothstep(0, 0.6, sin(at.z.mul(150))).mul(smoothstep(-0.2, -0.22, at.z)));
      const ridge: N = smoothstep(0.011, 0.005, x).mul(smoothstep(0.2, 0.24, at.y)).mul(smoothstep(0.17, 0.15, at.z));
      const brow: N = smoothstep(0.1, 0.8, cos(at.x.mul(520))).mul(smoothstep(0.313, 0.32, at.y)).mul(smoothstep(0.03, 0.02, x));
      const striped: N = bars.max(rings).max(ridge).max(brow).mul(base.w);
      const bib: N = smoothstep(0.26, 0.235, at.y.add(warp.mul(0.006))).mul(smoothstep(0.1, 0.13, at.z)).max(smoothstep(0.19, 0.17, at.y.add(warp.mul(0.005))).mul(smoothstep(0.03, 0.02, x)));
      const socks: N = smoothstep(0.05, 0.035, at.y.add(warp.mul(0.006)));
      const chin: N = smoothstep(0.024, 0.015, at.sub(vec3(0, 0.281, 0.213)).length());
      const pale: N = bib.max(socks).max(chin).mul(light.w);
      const coat: N = mix(mix(base.rgb, mark.rgb, striped), light.rgb, pale).mul(map(tex.color, 1, q).g.mul(1.1).add(0.72)).toVar();
      const nose: N = smoothstep(0.0062, 0.0045, at.sub(vec3(0, 0.2955, 0.2225)).length());
      coat.assign(mix(coat, vec3(0.13, 0.055, 0.05), nose));
      const inner: N = smoothstep(0.33, 0.337, at.y).mul(smoothstep(0.1635, 0.166, at.z));
      coat.assign(mix(coat, vec3(0.16, 0.09, 0.08), inner.mul(0.6)));
      albedo.assign(coat);
      rough.assign(mix(rough, float(0.3), nose));
      body.strand.assign(nose.oneMinus().mul(0.35));
      const open: N = max(blink(seed), life.y).oneMinus().mul(0.78);
      const [ea, er, eg] = [vec3(0).toVar(), float(0).toVar(), vec3(0).toVar()];
      eye(iris.rgb, mix(float(0.16), float(0.55), G.night), open, base.rgb.mul(0.7), ea, er, eg);
      const seen: N = is(Part.catEye);
      albedo.assign(seen.select(ea, albedo));
      rough.assign(seen.select(er, rough));
      body.strand.assign(seen.select(float(0), body.strand));
      n.assign(seen.select(normalWorldGeometry, n));
      glow.assign(seen.select(eg, vec3(0)));
    } else {
      const [coat, wing, tip, beak, neck] = [pick(Plume.body), pick(Plume.wing), pick(Plume.tip), pick(Plume.beak), pick(Plume.neck)];
      const gull = animal === 'gull';
      const { x: span, y: chord } = uv() as N;
      // Vanes lie side by side, each a little darker at its edge.
      const row: N = chord.greaterThan(0.45).select(float(24), float(36));
      const vane: N = fract(span.mul(row).add(chord.mul(1.4)));
      const edge: N = smoothstep(0.75, 1, vane).mul(0.35).oneMinus().mul(mix(float(0.85), float(1.1), fract(chord.mul(3.1))));
      const ends: N = gull ? smoothstep(0.76, 0.84, span.add(chord.mul(0.08))) : max(smoothstep(0.6, 0.8, span).mul(smoothstep(0.2, 0.6, chord)), smoothstep(0.1, 0.02, chord.sub(0.62).abs()).max(smoothstep(0.1, 0.03, chord.sub(0.93).abs())).mul(smoothstep(0.55, 0.42, span)));
      const panel: N = mix(wing.rgb, tip.rgb, ends).mul(edge);
      const fan: N = (gull ? coat.rgb : mix(coat.rgb, tip.rgb, smoothstep(0.7, 0.8, chord))).mul(smoothstep(0.42, 0.5, fract(span.mul(7)).sub(0.5).abs()).mul(0.3).oneMinus());
      const down: N = map(tex.color, 1, (uv() as N).mul(6)).g.mul(1.2).add(0.72);
      const view: N = (cameraPosition as N).sub(positionWorld).normalize();
      const sheen: N = gull ? neck.rgb : mix(neck.rgb, vec3(0.02, 0.075, 0.045), smoothstep(0.3, 0.8, n.dot(view)));
      albedo.assign(is(Part.wing).select(panel, is(Part.tail).select(fan, is(Part.beak).select(beak.rgb, is(Part.neck).select(sheen, coat.rgb).mul(down)))));
      rough.assign(is(Part.beak).select(float(0.4), is(Part.neck).select(float(0.45), float(0.62))));
      const round: N = is(Part.birdEye);
      const q: N = (uv() as N).sub(0.5).mul(2);
      albedo.assign(round.select(mix(beak.rgb.mul(0.5), vec3(0.004), smoothstep(0.7, 0.6, q.length())), albedo));
      rough.assign(round.select(float(0.07), rough));
    }

    // Wet hair clumps, darkens and shines.
    const soak: N = damp.mul(rough.greaterThan(0.45).select(float(1), float(0)));
    albedo.mulAssign(mix(float(1), float(0.5), soak));
    rough.assign(mix(rough, float(0.36), soak.mul(0.8)));
    s.albedo.assign(albedo.max(0.002).min(0.8));
    s.rough.assign(rough.clamp(0.06, 1));
    s.normal.assign(n);
    return vec4(s.albedo, 1);
  })();
  m.emissiveNode = glow;
  return m;
}
