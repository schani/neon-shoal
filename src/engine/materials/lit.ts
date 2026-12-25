import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { float, mix, normalWorld, positionWorld } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';

/** Give any standard material the city's bounced light. `glow` is extra emission. */
export function lit<M extends MeshStandardNodeMaterial>(m: M, gi: RadianceVolume, albedo: N, glow?: N): M {
  const bounced: N = gi.irradiance(positionWorld, normalWorld).mul(albedo);
  m.colorNode = albedo;
  m.emissiveNode = glow ? bounced.add(glow) : bounced;
  return m;
}

/** 0 dry → 1 standing water, for upward-facing surfaces open to the sky. */
export const wetness = (normal: N): N => mix(float(0), normal.y.max(0), G.wet);
