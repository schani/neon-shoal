import { attribute, cameraPosition, float, Fn, fract, max, mix, normalWorldGeometry, positionGeometry, positionWorld, smoothstep, uint, uv, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import { BodyMaterial, bodyVars, surfaceVars } from '../people/lighting';
import { frame } from '../people/material';
import type { RigPool } from '../rigPool';

/** Palette slots of a bird. */
export const Plume = { body: 0, wing: 1, tip: 2, beak: 3, neck: 4 } as const;
/** Parts of a model, as tools/assets/animals/birds.mjs numbers them. */
const Part = { wing: 1, tail: 2, beak: 3, neck: 4, eye: 5 } as const;

/** Small feathers: soft spots, 0..1. */
const down = wgslFn(/* wgsl */ `
fn down(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); var h: vec4f;
  for (var k = 0; k < 4; k++) { let c = i + vec2f(f32(k & 1), f32(k >> 1)); h[k] = fract(sin(dot(c, vec2f(127.1, 311.7))) * 43758.5); }
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}`) as N;

/** Feathers, beak and eyes of a gull or a pigeon. */
export function plumage(gi: RadianceVolume, rig: RigPool, scale: number, gull: boolean): BodyMaterial {
  const s = surfaceVars();
  const body = bodyVars();
  const m = new BodyMaterial(s, body, gi);
  m.positionNode = rig.skin(scale);
  const word: N = (attribute('rig', 'uvec4') as N).w;
  const part: N = word.bitAnd(7).toVarying('vPart');
  const shade: N = word.shiftRight(3).toFloat().div(31).toVarying('vShade');
  const who: N = attribute('who', 'uint').toVarying('vWho');
  const at: N = (positionGeometry as N).mul(scale).toVarying('vRest');
  const is = (p: number): N => part.equal(uint(p));

  m.colorNode = Fn(() => {
    const n: N = (normalWorldGeometry as N).toVar();
    s.ao.assign(shade);
    s.metal.assign(0);
    s.f0.assign(vec3(0.035));
    s.soft.assign(0.4);
    body.flesh.assign(vec3(0));
    body.strand.assign(0);
    // Feathers lie from head to tail.
    body.along.assign(frame(vec2(at.x.add(at.y.mul(0.2)), mix(at.y.negate(), at.z, smoothstep(0.1, 0.18, at.y)))).down.add(n.mul(0.01)).normalize());
    const [coat, wing, tip, beak, neck] = [Plume.body, Plume.wing, Plume.tip, Plume.beak, Plume.neck].map((slot) => rig.colour(who, slot)) as [N, N, N, N, N];
    const { x: span, y: chord } = uv() as N;
    // Vanes lie side by side, each a little darker at its edge.
    const row: N = chord.greaterThan(0.45).select(float(24), float(36));
    const vane: N = fract(span.mul(row).add(chord.mul(1.4)));
    const edge: N = smoothstep(0.75, 1, vane).mul(0.35).oneMinus().mul(mix(float(0.85), float(1.1), fract(chord.mul(3.1))));
    const ends: N = gull ? smoothstep(0.76, 0.84, span.add(chord.mul(0.08))) : max(smoothstep(0.6, 0.8, span).mul(smoothstep(0.2, 0.6, chord)), smoothstep(0.1, 0.02, chord.sub(0.62).abs()).max(smoothstep(0.1, 0.03, chord.sub(0.93).abs())).mul(smoothstep(0.55, 0.42, span)));
    const panel: N = mix(wing.rgb, tip.rgb, ends).mul(edge);
    const fan: N = (gull ? coat.rgb : mix(coat.rgb, tip.rgb, smoothstep(0.7, 0.8, chord))).mul(smoothstep(0.42, 0.5, fract(span.mul(7)).sub(0.5).abs()).mul(0.3).oneMinus());
    const soft: N = down((uv() as N).mul(vec2(150, 420))).mul(0.3).add(0.85);
    const view: N = (cameraPosition as N).sub(positionWorld).normalize();
    const sheen: N = gull ? neck.rgb : mix(neck.rgb, vec3(0.02, 0.075, 0.045), smoothstep(0.3, 0.8, n.dot(view)));
    const albedo: N = is(Part.wing).select(panel, is(Part.tail).select(fan, is(Part.beak).select(beak.rgb, is(Part.neck).select(sheen, coat.rgb).mul(soft)))).toVar();
    const rough: N = is(Part.beak).select(float(0.4), is(Part.neck).select(float(0.45), float(0.62))).toVar();
    const round: N = is(Part.eye);
    const q: N = (uv() as N).sub(0.5).mul(2);
    albedo.assign(round.select(mix(beak.rgb.mul(0.5), vec3(0.004), smoothstep(0.7, 0.6, q.length())), albedo));
    rough.assign(round.select(float(0.07), rough));
    // Wet feathers darken and shine.
    const soak: N = (G.wet as N).mul(smoothstep(0.2, 0.8, n.y.mul(0.5).add(0.5))).mul(rough.greaterThan(0.45).select(float(1), float(0)));
    s.albedo.assign(albedo.mul(mix(float(1), float(0.5), soak)).max(0.002).min(0.8));
    s.rough.assign(mix(rough, float(0.36), soak.mul(0.8)).clamp(0.06, 1));
    s.normal.assign(n);
    return vec4(s.albedo, 1);
  })();
  return m;
}
