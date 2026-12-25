import { CustomBlending, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type StorageTexture } from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, float, Fn, fwidth, mix, normalWorld, positionLocal, positionView, positionWorld, sin, smoothstep, vec2, vec3, viewportLinearDepth } from 'three/tsl';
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

/** Projected images pale by day. */
export const holoLevel = (): N => mix(float(0.4), float(1), G.night);

/** Light on a filmed subject: a broad soft lamp from `from`, wrapped round it. */
export const filmLight = (n: N, from: N): N => n.dot((from as N).normalize()).mul(0.5).add(0.5).clamp(0, 1).pow(1.8);

export interface ProjectionOptions {
  /** The filmed subject, linear light; 1 is white. Dark parts let the night through. */
  picture: N;
  /** Colour cast of the lamps that throw it. */
  tint: N;
  /** Height or length of the subject in metres. */
  size: number;
  /** World-space normal when the vertex stage moves the surface. */
  normal?: N;
  /** Object-space position after animation. */
  position?: N;
  /** False where the surface has holes. */
  solid?: N;
  /** 0..1, for growing in. */
  presence?: N;
  /** Metres over which it dissolves in front of solid things. */
  softness?: number;
  gain?: number;
}

/**
 * A film thrown into haze: soft picture, more light where the eye looks along its skin, raster lines in three colours that show from
 * close by, drifting density, rows that drop out.
 */
export function projection(fog: Fog, noise: StorageTexture, o: ProjectionOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  if (o.solid) m.maskNode = o.solid;
  const row = Math.max(0.012, o.size / 420);
  const slab = o.size / 34;
  /** Share of the light a row still gets: slabs lose their signal for a moment. */
  const signal = (y: N): N => {
    const k: N = y.div(slab).add(sin(G.time.mul(0.21)).mul(3)).floor();
    const lost: N = hash21(vec2(k.mul(7), G.time.mul(2.3).add(hash21(vec2(k, 3)).mul(5)).floor()));
    return smoothstep(0.995, 0.97, lost).mul(0.6).add(0.4);
  };
  m.positionNode = F(() => {
    const p: N = (o.position ?? positionLocal).toVar();
    const slip: N = signal(p.y).oneMinus().mul(o.size * 0.012);
    return p.add(vec3(slip, 0, slip.mul(0.4)));
  })();
  const there: N = depthFade(o.softness ?? 1.2).mul(o.presence ?? float(1)).toVar();
  const film: N = F(() => {
    const p: N = positionWorld;
    const v: N = (cameraPosition as N).sub(p).normalize().toVar();
    const n: N = (o.normal ?? normalWorld).normalize().toVar();
    const facing: N = n.dot(v).abs().clamp(0, 1).toVar();
    const seen: N = o.picture.toVar();
    const level: N = seen.dot(vec3(0.2126, 0.7152, 0.0722)).toVar();
    // Shadows take the colour of the lamps, lights stay near white.
    const c: N = mix(o.tint.mul(level).mul(1.4), seen, smoothstep(0, 0.6, level).mul(0.45).add(0.4)).toVar();
    c.addAssign(o.tint.mul(facing.oneMinus().pow(3).mul(0.22).add(0.035)));
    const y: N = p.y.div(row).sub(G.time.mul(1.7)).toVar();
    const raster: N = vec3(lines(y, 0.8), lines(y.add(0.31), 0.8), lines(y.add(0.62), 0.8)).mul(1.1).add(0.45).mul(lines(y.div(7), 0.9).mul(0.36).add(0.82));
    const near: N = smoothstep(0.6, 0.2, fwidth(y));
    const grain: N = hash21(vec2(p.x.add(p.z).div(row).floor(), y.floor().add(G.time.mul(11).floor().mul(17)))).sub(0.5).mul(near).mul(0.7).add(1);
    const density: N = tile(noise, p.xz.mul(vec2(0.031, 0.027)).add(p.y.mul(0.023)).add(G.time.mul(vec2(0.006, -0.009)))).r.mul(0.9).add(0.55);
    const roll: N = smoothstep(0.82, 1, p.y.div(o.size * 1.7).sub(G.time.mul(0.06)).fract()).mul(-0.3).add(1);
    const beat: N = hash21(vec2(G.time.mul(9).floor(), 3.7)).mul(0.07).add(0.93);
    const air: N = fog.transparent(vec3(1), p).sub(fog.transparent(vec3(0), p)).x.clamp(0, 1);
    return c.mul(raster).mul(grain).mul(density).mul(roll).mul(beat).mul(signal(p.y)).mul(air).mul(there).mul(holoLevel()).mul(o.gain ?? 1).clamp(0, 8);
  })().toVar();
  // Bright parts also veil what stands behind them.
  m.opacityNode = film.dot(vec3(0.3)).mul(0.5).clamp(0, 0.6);
  m.colorNode = film;
  return m;
}

/**
 * Lay down the depth of a projection before its light, so that only its near side shows and the lens focuses on it. The first
 * transparent object that asks for the depth behind it copies it, and this is one, so `depthFade` still sees the city.
 * `only`: the part that hides what is behind it.
 */
export function solidify(mesh: Mesh, only?: N): void {
  const from = mesh.material as MeshBasicNodeMaterial;
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.colorWrite = false;
  m.side = from.side;
  m.positionNode = from.positionNode;
  m.maskNode = only ?? from.maskNode;
  m.opacityNode = depthFade(1);
  m.polygonOffset = true;
  m.polygonOffsetFactor = m.polygonOffsetUnits = 1;
  const twin = new Mesh(mesh.geometry, m);
  twin.name = `${mesh.name}:depth`;
  mesh.renderOrder = 4;
  twin.renderOrder = 3;
  twin.frustumCulled = mesh.frustumCulled;
  mesh.add(twin);
  from.addEventListener('dispose', () => m.dispose());
}
