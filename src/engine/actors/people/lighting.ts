import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraPosition, cameraViewMatrix, float, metalness, mix, normalView, positionViewDirection, positionWorld, property, roughness, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import type { Body } from '../../lights/lights';
import { CityLighting, type SurfaceVars } from '../../materials/cityLighting';
import type { N } from '../../nodes';

export type BodyVars = Omit<Body, 'tint'>;

export const surfaceVars = (): SurfaceVars => ({
  albedo: property('vec3', 'pAlbedo'), metal: property('float', 'pMetal'), normal: property('vec3', 'pNormal'), rough: property('float', 'pRough'), ao: property('float', 'pAo'), f0: property('vec3', 'pF0'), soft: property('float', 'pSoft'),
});
export const bodyVars = (): BodyVars => ({ flesh: property('vec3', 'pFlesh'), strand: property('float', 'pStrand'), along: property('vec3', 'pAlong') });

/** City light on skin, cloth and hair. */
export class PeopleLighting extends CityLighting {
  constructor(
    private readonly surface: SurfaceVars,
    private readonly body: BodyVars,
    private readonly field: RadianceVolume,
  ) {
    super(surface, field, body);
  }

  override direct({ lightDirection: l, lightColor, reflectedLight }: { lightDirection: N; lightColor: N; reflectedLight: Record<string, N> }): void {
    const { surface: s, body } = this;
    const v: N = positionViewDirection;
    const n: N = normalView;
    const nl: N = n.dot(l).toVar();
    const nv: N = n.dot(v).clamp(1e-3, 1).toVar();
    const h: N = l.add(v).normalize().toVar();
    const lit: N = nl.clamp();
    const vh: N = v.dot(h).clamp();
    const fresnel: N = s.f0.add(s.f0.oneMinus().mul(vh.oneMinus().pow(5)));
    const lobe = (rough: N): N => {
      const a: N = rough.mul(rough).max(0.002);
      const a2: N = a.mul(a);
      const nh: N = n.dot(h).clamp();
      const d: N = nh.mul(nh).mul(a2.sub(1)).add(1);
      return a2.div(d.mul(d).mul(Math.PI)).min(4000).mul(float(0.5).div(mix(lit.mul(nv).mul(2), lit.add(nv), a).max(1e-3)));
    };
    // Skin shines twice: a broad sheen and a tight one from oil or rain.
    const skin: N = body.flesh.x.greaterThan(0.01).select(float(1), float(0));
    const shine: N = mix(lobe(s.rough), lobe(s.rough.mul(1.35).min(1)).mul(0.6).add(lobe(s.rough.mul(0.62)).mul(0.4)), skin);
    // Hair: highlights stretched across the strands, one white, one in its own colour further down.
    const t: N = (cameraViewMatrix as N).mul(vec4(body.along, 0)).xyz;
    const strandLobe = (shift: number, sharp: number): N => {
      const th: N = t.add(n.mul(shift)).normalize().dot(h);
      return th.mul(th).oneMinus().max(0).sqrt().pow(sharp);
    };
    const locks: N = vec3(strandLobe(0.12, 90).mul(0.12)).add(s.albedo.mul(strandLobe(-0.16, 24)).mul(0.5));
    const micro: N = nl.add(s.ao.mul(s.ao).mul(2)).sub(1).clamp();
    const wrap: N = vec3(s.soft.mul(0.6)).max(body.flesh.mul(0.42));
    const spread: N = vec3(nl).add(wrap).div(wrap.add(1)).clamp();
    const softened: N = spread.mul(spread).mul(skin).add(spread.mul(skin.oneMinus()));
    const through: N = nl.negate().clamp().mul(s.soft.max(body.strand.mul(0.7))).mul(v.dot(l).negate().clamp().pow(3).mul(1.5).add(0.3));
    const diffuse: N = s.albedo.div(Math.PI);
    reflectedLight.directDiffuse!.addAssign(lightColor.mul(diffuse).mul(softened.mul(micro.max(s.soft.max(skin.mul(0.6)))).add(s.albedo.sqrt().mul(through))));
    reflectedLight.directSpecular!.addAssign(lightColor.mul(lit).mul(micro).mul(mix(fresnel.mul(shine), locks.div(Math.PI), body.strand)));
  }

  override indirect(builder: unknown): void {
    super.indirect(builder);
    const { reflectedLight } = (builder as { context: Record<string, N> }).context;
    const { surface: s, body, field } = this;
    const view: N = (cameraPosition as N).sub(positionWorld).normalize();
    // Light from behind frays the outline of hair, cloth and ears.
    const edge: N = s.normal.dot(view).clamp().oneMinus().pow(4);
    const behind: N = field.irradiance((positionWorld as N).sub(view.mul(0.7)), view.negate());
    const fuzz: N = s.soft.mul(0.35).add(body.strand.mul(0.25)).add(body.flesh.x.mul(0.25));
    reflectedLight!.indirectDiffuse.addAssign(behind.mul(edge).mul(fuzz).mul(s.albedo.mul(0.8).add(0.03)).mul(s.ao));
  }
}

/** A living thing's material: `colorNode` fills the variables, everything else reads them. */
export class BodyMaterial extends MeshStandardNodeMaterial {
  constructor(
    readonly s: SurfaceVars,
    readonly body: BodyVars,
    private readonly gi: RadianceVolume,
  ) {
    super();
    this.userData.moves = true;
    this.normalNode = (cameraViewMatrix as N).mul(vec4(s.normal, 0)).xyz.normalize();
  }

  override setupLightingModel(): never {
    return new PeopleLighting(this.s, this.body, this.gi) as never;
  }

  override setupVariants(): void {
    (metalness as N).assign(this.s.metal);
    (roughness as N).assign(this.s.rough);
  }
}
