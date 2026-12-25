import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraPosition, cameraViewMatrix, float, metalness, normalView, positionViewDirection, positionWorld, property, roughness, vec4, wgslFn } from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { bodyWgsl } from '../../lights/body.wgsl';
import type { Body } from '../../lights/lights';
import { CityLighting, type SurfaceVars } from '../../materials/cityLighting';
import type { N } from '../../nodes';

export type BodyVars = Omit<Body, 'tint'>;

export const surfaceVars = (): SurfaceVars => ({
  albedo: property('vec3', 'pAlbedo'), metal: property('float', 'pMetal'), normal: property('vec3', 'pNormal'), rough: property('float', 'pRough'), ao: property('float', 'pAo'), f0: property('vec3', 'pF0'), soft: property('float', 'pSoft'),
});
export const bodyVars = (): BodyVars => ({ flesh: property('vec3', 'pFlesh'), strand: property('float', 'pStrand'), along: property('vec3', 'pAlong') });

/** Sunlight a surface scatters, to be multiplied by its albedo. */
const sunDiffuse = wgslFn(/* wgsl */ `
fn sunDiffuse(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, flesh: vec3f, hair: f32, soft: f32, ao: f32) -> vec3f {
  let nl = dot(n, l); let reach = bodyReach(flesh, soft + hair * 0.5); let against = pow(clamp(-dot(v, l), 0.0, 1.0), 3.0);
  // Crevices too small for shadow maps still block grazing light.
  let open = clamp(abs(nl) + reach.x + 2.0 * ao * ao - 1.0, 0.0, 1.0);
  let cloth = sqrt(albedo) * (clamp(-nl, 0.0, 1.0) * smoothstep(0.5, 0.8, soft) * (0.4 + 1.6 * against));
  // Bright sun bleaches the yellow of skin first.
  return (bodyEdge(nl, reach) * open + cloth) * (vec3f(1.0) + vec3f(0.01, -0.025, 0.03) * flesh.x) * 0.31831;
}`, [bodyWgsl]);

const sunSpecular = wgslFn(/* wgsl */ `
fn sunSpecular(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, f0: vec3f, rough: f32, along: vec3f, hair: f32, skin: f32, ao: f32) -> vec3f {
  let nl = dot(n, l); let nv = clamp(dot(n, v), 1e-3, 1.0); let h = normalize(l + v); let nh = clamp(dot(n, h), 0.0, 1.0); let lit = clamp(nl, 0.0, 1.0);
  let fresnel = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0); let micro = clamp(nl + 2.0 * ao * ao - 1.0, 0.0, 1.0);
  // Skin shines twice: a broad sheen and a tight one from oil or rain.
  let oily = select(0.0, 0.35, skin > 0.01); var shine = 0.0;
  for (var i = 0; i < 2; i++) {
    let share = select(1.0 - oily, oily, i == 1); if (share <= 0.0) { continue; }
    let r = min(rough * select(select(1.0, 1.3, oily > 0.0), 0.65, i == 1), 1.0); let a = max(r * r, 0.002); let d = nh * nh * (a * a - 1.0) + 1.0;
    shine += share * min(a * a / (3.14159 * d * d), 4000.0) * 0.5 / max(mix(2.0 * lit * nv, lit + nv, a), 1e-3);
  }
  var o = fresnel * (shine * lit * micro * (1.0 - hair));
  if (hair > 0.0) { o += bodyHair(l, v, normalize(along), albedo, f0.y * 50.0, pow(1.0 - nv, 4.0)) * (clamp(nl * 0.6 + 0.4, 0.0, 1.0) * ao * ao * hair); }
  return o;
}`, [bodyWgsl]);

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
    const look = [normalView, positionViewDirection, l];
    const { flesh, strand } = body;
    // Umbrellas and bags let the sun through; its shadows keep it out of everything thick.
    reflectedLight.directDiffuse!.addAssign(lightColor.mul(s.albedo).mul((sunDiffuse as N)(...look, s.albedo, flesh, strand, s.soft, s.ao)));
    const along: N = (cameraViewMatrix as N).mul(vec4(body.along, 0)).xyz;
    reflectedLight.directSpecular!.addAssign(lightColor.mul((sunSpecular as N)(...look, s.albedo, s.f0, s.rough, along, strand, flesh.x, s.ao)));
  }

  override indirect(builder: unknown): void {
    super.indirect(builder);
    const { reflectedLight } = (builder as { context: Record<string, N> }).context;
    const { surface: s, body, field } = this;
    const view: N = (cameraPosition as N).sub(positionWorld).normalize();
    // Light from behind frays the outline of hair and wool.
    const edge: N = s.normal.dot(view).clamp().oneMinus().pow(4);
    const behind: N = field.irradiance((positionWorld as N).sub(view.mul(0.7)), view.negate());
    const fuzz: N = s.soft.sub(0.1).max(0).mul(s.soft.lessThan(0.6).select(float(0.4), float(0))).add(body.strand.mul(0.12));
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
    this.userData.moves = this.userData.rounded = true;
    this.userData.lift = body.strand.mul(0.035);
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
