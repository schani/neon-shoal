import { CustomBlending, DoubleSide, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type StorageTexture } from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, float, Fn, fwidth, mix, normalWorld, positionLocal, positionView, positionWorld, smoothstep, vec2, vec3, viewportLinearDepth } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash21, tile } from '../sky/noise';

const F = Fn as N;

/** Metres of clear air behind this fragment, up to the nearest opaque surface. */
export const airBehind = (): N => (viewportLinearDepth as N).mul((cameraFar as N).sub(cameraNear)).add(cameraNear).add(positionView.z);

/** 0 where a transparent surface meets something solid → 1 at `range` metres in front of it. The mirror image skips it. */
export const depthFade = (range: number | N): N => (cameraPosition as N).y.lessThan(0).select(float(1), smoothstep(0, range, airBehind()));

/** Lines at a fixed spacing that dissolve before they would shimmer. Mean stays at 0.5. */
export const lines = (x: N, sharp = 0.5): N => {
  const wave: N = x.fract().sub(0.5).abs().mul(2);
  return mix(smoothstep(0.5 - sharp / 2, 0.5 + sharp / 2, wave), float(0.5), smoothstep(0.35, 0.8, fwidth(x)));
};

/** Projected images burn a little dimmer by day but stay readable. */
export const holoLevel = (): N => mix(float(0.62), float(1), G.night);

export interface HologramOptions {
  /** Body colour, linear. */
  color: N;
  /** Rim colour. */
  rim: N;
  /** 0..1 pattern that brightens the body: markings, veins, glyphs. */
  detail?: N;
  /** World-space normal when the vertex stage moves the surface. */
  normal?: N;
  /** 0..1 presence, for growing in. */
  presence?: N;
  /** Body fill against rim, 0..1. */
  fill?: number;
  softness?: number;
  gain?: number;
  /** 0..1 share of the background it hides, so it keeps its colours in front of bright things. */
  cover?: number;
  /** Object-space position after animation. */
  position?: N;
}

/**
 * Light standing in the air: rim glow, scanlines, a slow refresh bar, torn slices now and then,
 * soft where it touches solid things, fogged like the rest.
 */
export function hologram(fog: Fog, noise: StorageTexture, o: HologramOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  m.side = DoubleSide;
  if (o.position || o.presence) {
    m.positionNode = F(() => {
      const p: N = (o.position ?? positionLocal).toVar();
      const beat: N = G.time.mul(9).floor();
      const slice: N = p.y.mul(1.7).floor();
      const torn: N = hash21(vec2(slice.mul(7), beat)).greaterThan(0.985);
      const slip: N = hash21(vec2(beat, slice)).sub(0.5).mul(0.7);
      return p.add(vec3(torn.select(slip, 0), 0, 0));
    })();
  }
  const there: N = depthFade(o.softness ?? 1.2).mul(o.presence ?? float(1)).toVar();
  m.opacityNode = there.mul(o.cover ?? 0).clamp(0, 1);
  m.colorNode = F(() => {
    const p: N = positionWorld;
    const v: N = (cameraPosition as N).sub(p).normalize().toVar();
    const n: N = (o.normal ?? normalWorld).normalize().toVar();
    const facing: N = n.dot(v).abs().toVar();
    const rim: N = facing.oneMinus().max(0).pow(2.4);
    const scan: N = lines(p.y.mul(4.5).sub(G.time.mul(0.35)), 0.7).mul(0.55).add(0.72);
    const bar: N = smoothstep(0.9, 1, p.y.mul(0.045).sub(G.time.mul(0.13)).fract()).mul(0.5).add(1);
    const mottle: N = tile(noise, p.xz.add(p.y).mul(0.045).add(G.time.mul(0.012))).r.mul(0.7).add(0.65);
    const beat: N = G.time.mul(13).floor();
    const flicker: N = hash21(vec2(beat, 3.7)).greaterThan(0.93).select(float(0.72), float(1));
    const body: N = o.color.mul(float(o.fill ?? 0.12).mul(mottle).add((o.detail ?? float(0)).mul(0.85)));
    const c: N = body.add(o.rim.mul(rim).mul(0.9)).mul(scan).mul(bar).mul(flicker);
    const air: N = fog.transparent(vec3(1), p).sub(fog.transparent(vec3(0), p)).x.clamp(0, 1);
    return c.mul(air).mul(there).mul(holoLevel()).mul(o.gain ?? 1).clamp(0, 6);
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
