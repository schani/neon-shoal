import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraPosition, cameraViewMatrix, luminance, metalness, normalView, positionViewDirection, positionWorld, property, roughness, vec4, wgslFn } from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { bodyWgsl } from '../../lights/body.wgsl';
import type { Body } from '../../lights/lights';
import { CityLighting, type SurfaceVars } from '../../materials/cityLighting';
import { G } from '../../globals';
import type { N } from '../../nodes';
import { sunShade } from '../../pipeline/shadows';

export const surfaceVars = (): SurfaceVars => ({
  albedo: property('vec3', 'pAlbedo'), metal: property('float', 'pMetal'), normal: property('vec3', 'pNormal'), rough: property('float', 'pRough'), ao: property('float', 'pAo'), f0: property('vec3', 'pF0'), soft: property('float', 'pSoft'),
});
export const bodyVars = (): Body => ({ flesh: property('vec3', 'pFlesh'), strand: property('float', 'pStrand'), along: property('vec3', 'pAlong') });

/** Sunlight a surface scatters, to be multiplied by its albedo. */
const sunDiffuse = wgslFn(/* wgsl */ `
fn sunDiffuse(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, flesh: vec3f, hair: f32, soft: f32, ao: f32, shade: f32) -> vec3f {
  // Lips and noses are so thin that the edge of the light is wider on them than on a cheek.
  let nl = dot(n, l); let reach = bodyReach(flesh * 2.4, soft + hair * 0.5); let against = pow(clamp(-dot(v, l), 0.0, 1.0), 3.0);
  // Crevices too small for shadow maps still block grazing light, though not between hairs.
  let open = clamp(abs(nl) + reach.x + 2.0 * max(ao * ao, hair) - 1.0, 0.0, 1.0);
  let cloth = sqrt(albedo) * (clamp(-nl, 0.0, 1.0) * smoothstep(0.5, 0.8, soft) * (0.4 + 1.6 * against));
  // The edge of a shadow on skin is red, and what lies in the sun a little.
  let past = 1.0 + mix(1.0, 0.3, shade) * flesh * vec3f(0.7, 0.4, 0.2);
  // Bright sun bleaches the yellow of skin first.
  return (bodyEdge(nl, reach) * open * past + cloth) * (vec3f(1.0) + vec3f(0.01, -0.025, 0.03) * flesh.x) * 0.31831;
}`, [bodyWgsl]);

/** Of the sunlight on it, how much an eye sends back at most: half as bright again as lit skin. */
const EYE_SHINE = 0.25;
const sunSpecular = wgslFn(/* wgsl */ `
fn sunSpecular(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, f0: vec3f, rough: f32, along: vec3f, hair: f32, skin: f32, ao: f32) -> vec3f {
  let nl = dot(n, l); let nv = clamp(dot(n, v), 1e-3, 1.0); let h = normalize(l + v); let nh = clamp(dot(n, h), 0.0, 1.0); let lit = clamp(nl, 0.0, 1.0);
  // Cloth and dull plastic never turn into mirrors, however flat one looks along them.
  let fresnel = f0 + max(min(f0 * 14.0, vec3f(1.0)) - f0, vec3f(0.0)) * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0); let micro = clamp(nl + 2.0 * ao * ao - 1.0, 0.0, 1.0);
  // Skin shines twice: a broad sheen and a tight one from oil or rain.
  let oily = select(0.0, 0.35, skin > 0.01); var shine = 0.0;
  for (var i = 0; i < 2; i++) {
    let share = select(1.0 - oily, oily, i == 1); if (share <= 0.0) { continue; }
    let r = min(rough * select(select(1.0, 1.3, oily > 0.0), 0.65, i == 1), 1.0); let a = max(r * r, 0.002); let d = nh * nh * (a * a - 1.0) + 1.0;
    shine += share * min(a * a / (3.14159 * d * d), 4000.0) * 0.5 / max(mix(2.0 * lit * nv, lit + nv, a), 1e-3);
  }
  var o = fresnel * (shine * lit * micro * (1.0 - hair));
  // On eyes it stays near the skin around them.
  if (skin > 0.01 && skin < 0.1) { o = min(o, vec3f(${EYE_SHINE})); }
  if (hair > 0.0) { o += bodyHair(l, v, normalize(along), albedo, f0.y * 50.0, pow(1.0 - nv, 4.0)) * (clamp(nl * 0.6 + 0.4, 0.0, 1.0) * ao * ao * hair * 0.6); }
  return o;
}`, [bodyWgsl]);

/** Closer than this bodies shade themselves, so what throws their shadow has their shape. */
export const DETAILED = 4;
const FILL = 0.7;

/** City light on skin, cloth and hair. */
class PeopleLighting extends CityLighting {
  constructor(
    private readonly surface: SurfaceVars,
    private readonly body: Body,
    private readonly field: RadianceVolume,
  ) {
    super(surface, field, body);
  }

  override direct({ lightDirection: l, lightColor, reflectedLight }: { lightDirection: N; lightColor: N; reflectedLight: Record<string, N> }): void {
    const { surface: s, body } = this;
    const look = [normalView, positionViewDirection, l];
    const { flesh, strand } = body;
    // Umbrellas and bags let the sun through; its shadows keep it out of everything thick.
    reflectedLight.directDiffuse!.addAssign(lightColor.mul(s.albedo).mul((sunDiffuse as N)(...look, s.albedo, flesh, strand, s.soft, s.ao, sunShade)));
    // By day faces in the shade get a little more light than walls, as from a reflector, pale ones less: at most four times less than those in the sun.
    const fill: N = this.field.irradiance(positionWorld, s.normal).mul((luminance as N)(G.sunColor).smoothstep(2, 12)).mul(flesh.x).mul(s.ao).mul((luminance as N)(s.albedo).smoothstep(0.2, 0.5).mul(-0.6).add(1)).mul(FILL);
    reflectedLight.directDiffuse!.addAssign(fill.mul(s.albedo));
    const along: N = (cameraViewMatrix as N).mul(vec4(body.along, 0)).xyz;
    reflectedLight.directSpecular!.addAssign(lightColor.mul((sunSpecular as N)(...look, s.albedo, s.f0, s.rough, along, strand, flesh.x, s.ao)));
  }
}

/** A living thing's material: `colorNode` fills the variables, everything else reads them. */
export class BodyMaterial extends MeshStandardNodeMaterial {
  constructor(
    readonly s: SurfaceVars,
    readonly body: Body,
    private readonly gi: RadianceVolume,
  ) {
    super();
    this.userData.moves = this.userData.rounded = true;
    // Further off, what throws the shadow is simpler than the body and must not fall on it; near by, only locks are too thin.
    this.userData.lift = (cameraPosition as N).distance(positionWorld).smoothstep(DETAILED * 0.8, DETAILED).mul(0.22).max(body.strand.mul(0.06)).add((cameraPosition as N).distance(positionWorld).smoothstep(24, 28).mul(0.23));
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
