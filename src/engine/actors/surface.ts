import { type Material, MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraPosition, cos, float, Fn, fract, max, mix, normalWorld, positionWorld, sin, smoothstep, step, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { lit } from '../materials/lit';
import type { N } from '../nodes';
import { Kind } from './sculpt';

export interface ActorSurface {
  /** Linear albedo; also the hue of glowing parts. */
  tint: N;
  /** Kind id as float. */
  kind: N;
  /** Baked occlusion 0..1. */
  ao: N;
  /** 0..1 per actor. */
  seed: N;
  /** 0..1 dimmer for everything that glows. */
  power?: N;
}

/** Shared shading for people, animals and vehicles: city light, wet sheen, soft rim, and the parts that glow. */
export function actorMaterial(gi: RadianceVolume, s: ActorSurface): Material {
  const is = (k: number): N => s.kind.sub(k).abs().lessThan(0.5);
  const m = new MeshStandardNodeMaterial();
  m.userData.moves = true;
  const view: N = (cameraPosition as N).sub(positionWorld).normalize();
  const facing: N = (normalWorld as N).dot(view).clamp(0, 1);
  const glowing: N = is(Kind.glow).or(is(Kind.blink)).or(is(Kind.lamp));
  const albedo: N = Fn(() => {
    const c: N = s.tint.mul(s.ao).toVar();
    c.assign(is(Kind.eye).select(vec3(0.012, 0.01, 0.012), c));
    c.assign(is(Kind.mouth).select(vec3(0.12, 0.02, 0.02), c));
    c.assign(is(Kind.cabin).select(vec3(0.01, 0.014, 0.018), c));
    return glowing.select(c.mul(0.25), c);
  })();
  const dim: N = s.power ?? float(1);
  const power: N = mix(float(0.9), float(5), G.night).mul(dim);
  const extra: N = Fn(() => {
    const e: N = vec3(0).toVar();
    e.addAssign(is(Kind.glow).select(s.tint.mul(power), vec3(0)));
    e.addAssign(is(Kind.blink).select(s.tint.mul(power).mul(2).mul(step(0.62, fract((G.time as N).mul(0.8).add(s.seed)))), vec3(0)));
    e.addAssign(is(Kind.lamp).select(vec3(1, 0.93, 0.8).mul(mix(float(2), float(14), G.night)).mul(dim), vec3(0)));
    // Lit interior seen through tinted glass, stronger face-on.
    e.addAssign(is(Kind.cabin).select(s.tint.mul(facing.mul(0.8).add(0.1)).mul(mix(float(0.15), float(0.9), G.night)).mul(dim), vec3(0)));
    // Catchlight that makes a bead read as an eye.
    const spark: N = smoothstep(0.86, 0.93, (normalWorld as N).dot(view.add(vec3(0.25, 0.75, 0)).normalize()));
    e.addAssign(is(Kind.eye).select(vec3(0.9).mul(spark), vec3(0)));
    // Light from behind catches cloth and hair at grazing angles.
    const rim: N = facing.oneMinus().pow(3).mul(0.55);
    const behind: N = gi.irradiance((positionWorld as N).sub(view.mul(0.8)), view.negate());
    e.addAssign(glowing.select(vec3(0), behind.mul(rim).mul(s.tint.mul(0.7).add(0.12)).mul(s.ao)));
    e.addAssign(is(Kind.skin).select(gi.irradiance(positionWorld, vec3(0, 0.4, 0)).mul(s.tint).mul(vec3(0.16, 0.05, 0.03)), vec3(0)));
    return e;
  })();
  lit(m, gi, albedo, extra);
  const soaked: N = max((normalWorld as N).y, 0).mul(G.wet);
  const rough: N = is(Kind.eye).or(is(Kind.cabin)).select(float(0.06), is(Kind.gloss).select(float(0.24), is(Kind.metal).select(float(0.32), mix(float(0.82), float(0.38), soaked))));
  m.roughnessNode = rough;
  m.metalnessNode = is(Kind.metal).select(float(0.85), float(0));
  return m;
}

/** Eyelids: a quick close every few seconds, sometimes twice. */
export const blink = (seed: N): N => {
  const t: N = (G.time as N).mul(0.27).add(seed.mul(13));
  const a: N = smoothstep(0.985, 0.992, cos(t.mul(6.2832)));
  const b: N = smoothstep(0.985, 0.995, cos(t.mul(6.2832).add(0.42))).mul(step(0.4, fract(t.floor().mul(0.37).add(seed))));
  return max(a, b);
};

/** 0..1 opening of a talking mouth. */
export const chatter = (seed: N): N => sin((G.time as N).mul(17).add(seed.mul(50))).mul(0.5).add(0.5).mul(sin((G.time as N).mul(2.7).add(seed.mul(9))).mul(0.5).add(0.5));
