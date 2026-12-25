import { LightingModel } from 'three/webgpu';
import { cameraPosition, exp2, float, Fn, If, mix, normalView, positionViewDirection, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import type { Body } from '../lights/lights';
import { G } from '../globals';
import type { N } from '../nodes';
import { ambientOcclusion as screenOcclusion, lampContact, lampNoise, mirrored } from '../pipeline/screenLight';

/** Per-pixel surface properties, as shader variables. World-space normal. */
export interface SurfaceVars {
  albedo: N;
  metal: N;
  normal: N;
  rough: N;
  ao: N;
  f0: N;
  /** Light wrapped around and let through: cloth, paper, leaves. */
  soft: N;
}

/** Scale and bias of F0 for a split-sum GGX lobe (Karis' analytic fit). */
const envBrdf = /*@__PURE__*/ Fn(([rough, nv]: N[]): N => {
  const r: N = rough.mul(vec3(-1, -0.0275, -0.572)).add(vec3(1, 0.0425, 1.04));
  const w: N = rough.mul(0.022).sub(0.04);
  const a: N = r.x.mul(r.x).min(exp2(nv.mul(-9.28))).mul(r.x).add(r.y);
  return vec2(a.mul(-1.04).add(r.z), a.mul(1.04).add(w)).max(0);
});

/** Sun, lamps and voxel GI: GGX highlights, diffuse bounce, glossy reflections, occlusion that knows about small crevices. */
export class CityLighting extends LightingModel {
  constructor(
    private readonly s: SurfaceVars,
    private readonly gi: RadianceVolume,
    /** For skin, cloth and hair. */
    private readonly flesh?: Omit<Body, 'tint'>,
  ) {
    super();
  }

  direct({ lightDirection: l, lightColor, reflectedLight }: { lightDirection: N; lightColor: N; reflectedLight: Record<string, N> }): void {
    const s = this.s;
    const v: N = positionViewDirection;
    const n: N = normalView;
    const nl: N = n.dot(l).toVar();
    const nv: N = n.dot(v).clamp(1e-3, 1).toVar();
    const h: N = l.add(v).normalize();
    const nh: N = n.dot(h).clamp();
    const a: N = s.rough.mul(s.rough).max(0.002).toVar();
    const a2: N = a.mul(a);
    const lit: N = nl.clamp();
    const d: N = nh.mul(nh).mul(a2.sub(1)).add(1);
    const ggx: N = a2.div(d.mul(d).mul(Math.PI)).min(4000);
    const vis: N = float(0.5).div(mix(lit.mul(nv).mul(2), lit.add(nv), a).max(1e-3));
    const f: N = s.f0.add(s.f0.oneMinus().mul(v.dot(h).clamp().oneMinus().pow(5)));
    // Crevices too small for shadow maps still block grazing light.
    const micro: N = nl.add(s.ao.mul(s.ao).mul(2)).sub(1).clamp();
    const wrapped: N = nl.add(s.soft.mul(0.6)).div(s.soft.mul(0.6).add(1)).clamp();
    const through: N = nl.negate().clamp().mul(s.soft).mul(v.dot(l).negate().clamp().pow(3).mul(1.5).add(0.5));
    const diffuse: N = s.albedo.mul(s.metal.oneMinus()).div(Math.PI);
    reflectedLight.directDiffuse!.addAssign(lightColor.mul(diffuse).mul(wrapped.mul(micro.max(s.soft)).mul(f.oneMinus()).add(s.albedo.sqrt().mul(through))));
    reflectedLight.directSpecular!.addAssign(lightColor.mul(lit).mul(micro).mul(f).mul(ggx.mul(vis)));
  }

  override indirect(builder: unknown): void {
    const { reflectedLight, ambientOcclusion } = (builder as { context: Record<string, N> }).context;
    const s = this.s;
    const n: N = s.normal;
    const v: N = cameraPosition.sub(positionWorld).normalize().toVar();
    const nv: N = n.dot(v).clamp(1e-3, 1).toVar();
    const near: N = screenOcclusion().toVar();
    const ao: N = s.ao.min(ambientOcclusion).mul(near).toVar();
    const base: N = s.albedo.mul(s.metal.oneMinus()).toVar();
    const lab: N = envBrdf(s.rough, nv).toVar();
    // Single-scatter lobe plus the energy it loses to repeated bounces.
    const loss: N = s.f0.mul(lab.x.add(lab.y).clamp(0.2, 1).reciprocal().sub(1)).add(1);
    const spec: N = s.f0.mul(lab.x).add(lab.y).mul(loss).toVar();
    const bounced: N = this.gi.probes.irradiance(positionWorld, n).toVar();
    mirrored.assign(0);
    const glossy: N = bounced.toVar();
    const sharp: N = smoothstep(0.52, 0.4, s.rough).toVar();
    If(sharp.greaterThan(0.01).and(spec.x.max(spec.y).max(spec.z).greaterThan(0.012)), () => {
      const r: N = v.negate().reflect(n).toVar();
      // Bumps must not look below their own surface.
      glossy.assign(mix(bounced, this.gi.reflection(positionWorld.add(n.mul(0.12)), r.normalize(), s.rough), sharp));
    });
    const specAo: N = nv.add(ao).pow(exp2(s.rough.mul(-16).sub(1))).sub(1).add(ao).clamp();
    // Light bouncing inside a bright crevice keeps it brighter than its occlusion alone.
    const lift: N = base.mul(2.0404).sub(0.3324);
    const drop: N = base.mul(-4.7951).add(0.6417);
    const gain: N = base.mul(2.7552).add(0.6903);
    const open: N = ao.mul(lift).add(drop).mul(ao).add(gain).mul(ao).max(ao);
    const bolt: N = vec3(0.72, 0.84, 1).mul(G.flash).mul(n.dot(vec3(0.35, 0.86, 0.36)).mul(0.5).add(0.5)).mul(2.5);
    const lamps = this.gi.lamps.shade({ position: positionWorld, normal: n, view: v, rough: s.rough, f0: s.f0, soft: s.soft, open: s.ao.mul(s.ao).mul(near.sqrt()), mirror: mirrored.mul(sharp).oneMinus(), noise: lampNoise(), ...(this.flesh && { body: { ...this.flesh, tint: s.albedo } }) });
    const touch: N = lampContact(n, lamps.key, lamps.share);
    reflectedLight!.directDiffuse.addAssign(lamps.diffuse.mul(touch).add(s.albedo.sqrt().mul(lamps.through)).mul(base).mul(s.f0.oneMinus()));
    reflectedLight!.directSpecular.addAssign(lamps.specular.mul(touch));
    reflectedLight!.indirectDiffuse.addAssign(bounced.add(bolt).mul(base).mul(open).mul(spec.oneMinus().clamp()));
    reflectedLight!.indirectSpecular.addAssign(glossy.add(bolt.mul(sharp).mul(0.3)).mul(spec).mul(specAo));
  }
}
