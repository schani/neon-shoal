import { exp2, float, Fn, If, max, mix, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import { FLAKES } from '../lights/light';
import type { N } from '../nodes';
import type { RadianceVolume } from './radianceVolume';

/** A surface as light from all around sees it. World space; `view` points at the eye. */
interface Shaded {
  position: N;
  normal: N;
  view: N;
  albedo: N;
  metal: N;
  f0: N;
  rough: N;
  /** Occlusion of the material, and of what stands near it. */
  ao: N;
  near: N;
  /** How far light from behind frays the outline: hair and wool. */
  fuzz?: N;
  /** Clear coat, see `SurfaceVars`. */
  coat?: N;
  /** How thin it is: leaves and awnings glow with the light on their far side. */
  thin?: N;
}

/** How much of what mirrors at this roughness is a picture of its own rather than plain bounced light. Metal has nothing else to show, so there it changes slowly. */
export const sharpness = (rough: N, metal: N = float(0)): N => {
  const t: N = float(0.52).sub(rough).div(metal.mul(0.14).add(0.12)).clamp();
  return t.mul(t).mul(t.mul(-2).add(3));
};

/** Scale and bias of F0 for a split-sum GGX lobe (Karis' analytic fit). */
const envBrdf = /*@__PURE__*/ Fn(([rough, nv]: N[]): N => {
  const r: N = rough.mul(vec3(-1, -0.0275, -0.572)).add(vec3(1, 0.0425, 1.04));
  const w: N = rough.mul(0.022).sub(0.04);
  const a: N = r.x.mul(r.x).min(exp2(nv.mul(-9.28))).mul(r.x).add(r.y);
  return vec2(a.mul(-1.04).add(r.z), a.mul(1.04).add(w)).max(0);
});

/** Light of the sky and the city around on a surface, towards the eye. `mirror` is what it reflects, given the bounced light. */
export function ambient(gi: RadianceVolume, s: Shaded, mirror: (bounced: N) => N): N {
  const { normal: n, view: v } = s;
  const nv: N = n.dot(v).clamp(1e-3, 1).toVar();
  const ao: N = s.ao.mul(s.near).toVar();
  const base: N = s.albedo.mul(s.metal.oneMinus()).toVar();
  const lab: N = envBrdf(s.rough, nv).toVar();
  // Single-scatter lobe plus the energy it loses to repeated bounces.
  const loss: N = s.f0.mul(lab.x.add(lab.y).clamp(0.2, 1).reciprocal().sub(1)).add(1);
  const spec: N = s.f0.mul(lab.x).add(lab.y).mul(loss).toVar();
  // Bounced light is linear in the normal, so both sides together are one short normal. Leaves lie in what the probes take for the wall, so they ask in front of it.
  const past: N = (s.thin ?? float(0)).mul(0.7).toVar();
  const bounced: N = gi.probes.irradiance(s.position.add(v.mul(past.mul(1.4))), n.mul(past.oneMinus().div(past.add(1)))).mul(past.add(1)).toVar();
  const glossy: N = bounced.toVar();
  const sharp: N = sharpness(s.rough, s.metal).toVar();
  If(s.metal.greaterThan(0.3).and(sharp.lessThan(0.99)), () => {
    // Where a dull mirror looks on the whole.
    const a: N = s.rough.mul(s.rough).toVar();
    const lean: N = a.oneMinus().mul(a.oneMinus().sqrt().add(a));
    glossy.assign(gi.probes.irradiance(s.position, mix(n, v.negate().reflect(n), lean)));
  });
  If(sharp.greaterThan(0.01).and(max(spec.x, spec.y, spec.z).greaterThan(0.012)), () => {
    glossy.assign(mix(glossy, mirror(glossy), sharp));
  });
  const specAo: N = nv.add(ao).pow(exp2(s.rough.mul(-16).sub(1))).sub(1).add(ao).clamp();
  // Light bouncing inside a bright crevice keeps it brighter than its occlusion alone.
  const lift: N = base.mul(2.0404).sub(0.3324);
  const drop: N = base.mul(-4.7951).add(0.6417);
  const gain: N = base.mul(2.7552).add(0.6903);
  const open: N = ao.mul(lift).add(drop).mul(ao).add(gain).mul(ao).max(ao);
  const bolt: N = vec3(0.72, 0.84, 1).mul(G.flash).mul(n.dot(vec3(0.35, 0.86, 0.36)).mul(0.5).add(0.5)).mul(2.5);
  const out: N = bounced.add(bolt).mul(base).mul(open).mul(spec.oneMinus().clamp()).add(glossy.add(bolt.mul(sharp).mul(0.3)).mul(spec).mul(specAo)).toVar();
  const { fuzz, coat } = s;
  if (coat) {
    If(coat.greaterThan(0.004), () => {
      const broad: N = gi.probes.irradiance(s.position, v.negate().reflect(n)).sub(bounced);
      out.addAssign(broad.mul(base).mul(coat.mul(FLAKES)).mul(open).mul(spec.oneMinus().clamp()));
    });
  }
  if (fuzz) {
    If(fuzz.greaterThan(0.004), () => {
      const behind: N = gi.probes.irradiance(s.position.sub(v.mul(0.7)), v.negate());
      out.addAssign(behind.mul(nv.oneMinus().pow(4)).mul(fuzz).mul(s.albedo.mul(0.8).add(0.03)).mul(ao));
    });
  }
  return out;
}
