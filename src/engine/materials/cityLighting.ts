import { LightingModel } from 'three/webgpu';
import { cameraPosition, float, mix, normalView, positionViewDirection, positionWorld } from 'three/tsl';
import { ambient } from '../gi/ambient';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { FLAKE_ROUGH, FLAKES } from '../lights/light';
import type { Body } from '../lights/lights';
import type { N } from '../nodes';
import { defer, mirrored, ambientOcclusion as screenOcclusion } from '../pipeline/screenLight';
import { sunShade } from '../pipeline/shadows';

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
  /** Clear coat, 0..1: `rough` and `f0` are the lacquer's, and pigment and flakes below it shine broadly in their own colour. */
  coat?: N;
  /** Its own light that nobody sees while the sun is on it. */
  drowned?: N;
}

/** Sun, lamps and voxel GI: GGX highlights, diffuse bounce, glossy reflections, occlusion that knows about small crevices. */
export class CityLighting extends LightingModel {
  constructor(
    private readonly s: SurfaceVars,
    private readonly gi: RadianceVolume,
    /** For skin, cloth and hair. */
    private readonly living?: Body,
  ) {
    super();
  }

  /** Even where there is no sun, as in the sea's mirror. */
  override isRequired(): boolean {
    return true;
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
    const under: N | undefined = s.coat && s.albedo.mul(s.coat).mul(s.metal.oneMinus()).mul(FLAKES);
    const diffuse: N = s.albedo.mul(s.metal.oneMinus()).sub(under ?? 0).div(Math.PI);
    reflectedLight.directDiffuse!.addAssign(lightColor.mul(diffuse).mul(wrapped.mul(micro.max(s.soft)).mul(f.oneMinus()).add(s.albedo.sqrt().mul(through))));
    reflectedLight.directSpecular!.addAssign(lightColor.mul(lit).mul(micro).mul(f).mul(ggx.mul(vis)));
    if (s.drowned) reflectedLight.directDiffuse!.subAssign(s.drowned.mul(sunShade).mul(lit.mul(4).min(1)));
    if (!under) return;
    const [b, b2] = [FLAKE_ROUGH ** 2, FLAKE_ROUGH ** 4];
    const e: N = nh.mul(nh).mul(b2 - 1).add(1);
    const broad: N = float(b2 / Math.PI).div(e.mul(e)).mul(float(0.5).div(mix(lit.mul(nv).mul(2), lit.add(nv), b).max(1e-3)));
    reflectedLight.directSpecular!.addAssign(lightColor.mul(lit).mul(micro).mul(under).mul(f.oneMinus()).mul(broad));
  }

  override indirect(builder: unknown): void {
    const { s, living, gi } = this;
    if (defer(builder, s, living)) return;
    const { reflectedLight } = (builder as { context: Record<string, N> }).context;
    const base: N = s.albedo.mul(s.metal.oneMinus());
    // Vehicles lie in the light of their own lamps, which the mirror leaves out.
    if (mirrored(builder)) return void reflectedLight!.indirectDiffuse.addAssign(gi.coarse(positionWorld, s.normal).mul(base).mul(s.ao).mul(s.coat ? G.night.mul(2).add(1) : 1));
    const position: N = positionWorld;
    const view: N = cameraPosition.sub(position).normalize().toVar();
    const { normal, rough } = s;
    const near: N = screenOcclusion().toVar();
    const lamps = gi.lamps.shade({ position, normal, view, rough, f0: s.f0, soft: s.soft, open: s.ao.mul(s.ao).mul(near.sqrt()) });
    reflectedLight!.directDiffuse.addAssign(lamps.diffuse.add(s.albedo.sqrt().mul(lamps.through)).mul(base).mul(s.f0.oneMinus()));
    reflectedLight!.directSpecular.addAssign(lamps.specular);
    const fuzz: N | undefined = living && s.soft.sub(0.1).max(0).mul(0.4).add(living.strand.mul(0.12));
    // Bumps must not look below their own surface.
    const mirror = (): N => gi.reflection(position.add(normal.mul(0.12)), view.negate().reflect(normal).normalize(), rough);
    reflectedLight!.indirectDiffuse.addAssign(ambient(gi, { ...s, position, view, near, fuzz, thin: living ? undefined : s.soft }, mirror));
  }
}
