import { AdditiveBlending, DoubleSide, FrontSide, Mesh, MeshBasicNodeMaterial, type StorageTexture } from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, float, Fn, mix, normalWorld, positionLocal, positionView, positionWorld, smoothstep, vec2, vec3, viewportLinearDepth } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash21, tile } from '../sky/noise';

const F = Fn as N;

/** Metres of clear air behind this fragment, up to the nearest opaque surface. */
export const airBehind = (): N => (viewportLinearDepth as N).mul((cameraFar as N).sub(cameraNear)).add(cameraNear).add(positionView.z);

/** 0 where a transparent surface meets something solid → 1 at `range` metres in front of it. The mirror image skips it. */
export const depthFade = (range: number | N): N => (cameraPosition as N).y.lessThan(0).select(float(1), smoothstep(0, range, airBehind()));

/** Projected images burn a little dimmer by day but stay readable. */
export const holoLevel = (): N => mix(float(0.62), float(1), G.night);

export interface HologramOptions {
  /** Colour where the body is thick, and where it thins out. Linear. */
  color: N;
  edge: N;
  /** Place on the skin that moves with the body; tears follow it. */
  skin: N;
  /** 0..1 markings that dim the light. */
  marks?: N;
  /** World-space normal when the vertex stage moves the surface. */
  normal?: N;
  /** Object-space position after animation. */
  position?: N;
  /** 0..1 presence, for growing in. */
  presence?: N;
  gain?: number;
  /** Metres over which it fades into solid things. */
  softness?: number;
  /** Soft shell of lit haze around the body instead of the body. */
  aura?: boolean;
}

/**
 * Light standing in haze. It has no surface: it is brightest where the eye looks through most of it and fades to nothing at its outline.
 * Bands drop out, blocks lag behind, and dust drifts through the picture.
 */
export function hologram(fog: Fog, noise: StorageTexture, o: HologramOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.blending = AdditiveBlending;
  m.side = FrontSide;
  const band = (y: N): N => hash21(vec2(y.mul(1.3).floor(), G.time.mul(5).floor()));
  m.positionNode = F(() => {
    const p: N = (o.position ?? positionLocal).toVar();
    const slip: N = band(p.y).sub(0.965).max(0).mul(24);
    return p.add(vec3(slip, 0, slip.mul(-0.6)));
  })();
  m.colorNode = F(() => {
    const p: N = positionWorld;
    const v: N = (cameraPosition as N).sub(p).normalize().toVar();
    const n: N = (o.normal ?? normalWorld).normalize().toVar();
    const through: N = n.dot(v).clamp(0, 1).toVar();
    const dust: N = tile(noise, p.xz.mul(0.037).add(p.y.mul(0.05)).add(G.time.mul(vec2(0.008, 0.013)))).r.mul(1.3).add(0.3);
    const air: N = fog.transparent(vec3(1), p).sub(fog.transparent(vec3(0), p)).x.clamp(0, 1);
    const there: N = depthFade(o.softness ?? 1.2).mul(o.presence ?? float(1)).mul(air).mul(dust).mul(holoLevel()).mul(o.gain ?? 1);
    if (o.aura) return o.edge.mul(through.pow(5)).mul(there).mul(0.16);
    // Lost data: whole blocks of the picture dim, a few go out.
    const cell: N = o.skin.mul(vec2(26, 9)).floor();
    const tick: N = G.time.mul(1.6).add(hash21(cell).mul(9)).floor();
    const lost: N = smoothstep(0.86, 0.98, hash21(cell.add(tick.mod(61).mul(3.7)))).mul(0.8).oneMinus();
    const gone: N = band(p.y).greaterThan(0.93).select(float(0.35), float(1));
    const roll: N = smoothstep(0.12, 0, p.y.mul(0.06).sub(G.time.mul(0.11)).fract()).mul(0.45).add(1);
    const thick: N = through.pow(1.35).toVar();
    // The colours of the projector do not quite meet, which shows where the body thins.
    const split: N = vec3(through.pow(1.75), through.pow(1.35), through.pow(1.05));
    const body: N = mix(o.edge, o.color, thick).mul(split).mul((o.marks ?? float(0)).mul(-0.75).add(1));
    return body.mul(lost).mul(gone).mul(roll).mul(there).clamp(0, 6);
  })();
  return m;
}

/** Give a hologram a depth of its own once its light is drawn, so the lens focuses on it and not on what is behind. */
export function solidify(mesh: Mesh): void {
  const from = mesh.material as MeshBasicNodeMaterial;
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.colorWrite = false;
  m.side = DoubleSide;
  m.positionNode = from.positionNode;
  const twin = new Mesh(mesh.geometry, m);
  twin.name = `${mesh.name}:depth`;
  twin.renderOrder = 1;
  twin.frustumCulled = mesh.frustumCulled;
  mesh.add(twin);
  from.addEventListener('dispose', () => m.dispose());
}
