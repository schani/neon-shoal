import { Color, MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraViewMatrix, float, Fn, metalness, mix, normalWorld, property, roughness, uniform, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import type { N } from '../nodes';
import { CityLighting, type SurfaceVars } from './cityLighting';

/** Material under the light of the city. `colorNode` runs first and has to fill the surface. */
export class SurfaceMaterial extends MeshStandardNodeMaterial {
  constructor(
    protected readonly surface: SurfaceVars,
    protected readonly gi: RadianceVolume,
  ) {
    super();
  }

  override setupLightingModel(): never {
    return new CityLighting(this.surface, this.gi) as never;
  }

  override setupVariants(): void {
    (metalness as N).assign(this.surface.metal);
    (roughness as N).assign(this.surface.rough);
  }
}

/** Shader variables a `colorNode` writes and the lighting reads. */
export const surfaceVars = (): SurfaceVars => ({
  albedo: property('vec3', 'sAlbedo'),
  metal: property('float', 'sMetal'),
  normal: property('vec3', 'sNormal'),
  rough: property('float', 'sRough'),
  ao: property('float', 'sAo'),
  f0: property('vec3', 'sF0'),
  soft: property('float', 'sSoft'),
});

export interface Finish {
  /** Linear. The colour of the reflection where `metal` is 1. */
  albedo: N;
  rough: N;
  metal?: N;
  ao?: N;
  /** Light wrapped around and let through. */
  soft?: N;
  glow?: N;
  /** World space, when the vertex stage bends the surface. */
  normal?: N;
}

/** Material from plain nodes: sun, lamps, bounce and reflections as on any wall. */
export function lit(gi: RadianceVolume, f: Finish): SurfaceMaterial {
  const s = surfaceVars();
  const m = new SurfaceMaterial(s, gi);
  if (f.normal) m.normalNode = (cameraViewMatrix as N).transformDirection(f.normal);
  m.colorNode = Fn(() => {
    s.albedo.assign(f.albedo);
    s.rough.assign(f.rough);
    s.metal.assign(f.metal ?? 0);
    s.normal.assign((f.normal ?? normalWorld).normalize());
    s.ao.assign(f.ao ?? 1);
    s.soft.assign(f.soft ?? 0);
    s.f0.assign(mix(vec3(0.04), s.albedo, s.metal));
    return vec4(s.albedo, 1);
  })();
  if (f.glow) m.emissiveNode = f.glow;
  return m;
}

/** Galvanised tube. `glow` is light it gives off itself. */
export function steel(gi: RadianceVolume): { material: SurfaceMaterial; glow: { value: Color } } {
  const glow: N = uniform(new Color(0, 0, 0));
  const material = lit(gi, { albedo: vec3(0.42, 0.42, 0.41), rough: float(0.45), metal: float(0.6), glow });
  material.userData.moves = true;
  return { material, glow };
}
