import { CustomBlending, DoubleSide, Mesh, NodeMaterial, OneFactor, PlaneGeometry } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, instanceIndex, luminance, max, mix, screenSize, smoothstep, uniform, uv, varying, vec2, vec3, vec4, vertexIndex } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { LAYER_FLEETING } from '../layers';
import type { N } from '../nodes';
import { behind } from '../pipeline/behind';
import { tap } from '../pipeline/screenPass';
import { clipToUv } from '../pipeline/view';
import { hash33 } from '../sky/noise';

const F = Fn as N;

/** A quad with corners at ±0.5 whose fragments only ever add light. */
export function lightMaterial(name: string): NodeMaterial {
  const m = new NodeMaterial();
  m.name = name;
  m.transparent = true;
  m.depthWrite = false;
  m.lights = false;
  m.fog = false;
  m.blending = CustomBlending;
  m.blendSrc = m.blendDst = OneFactor;
  m.side = DoubleSide;
  m.forceSinglePass = true;
  return m;
}

/** Strength below which there is no rain worth drawing. */
export const FAINT = 0.0166;

/** How much of it shows that lands or runs off something, by the strength of the rain. */
export const soaked = (): number => Math.min(1, (G.rain.value as number) * 12);

export const HIDDEN: N = vec4(0, 0, -2, 1);
/** The corner both triangles of a quad begin with. What it finds out goes for the whole quad, so a drop looks up its light once. */
const FIRST = 1;
export const first: N = vertexIndex.equal(FIRST);
export const perDrop = (from: N = vec3(0)): N => (varying as N)(from).setInterpolation('flat');
/** Metres beyond which nobody sees a single splash. */
export const SIGHT = 18;
/** Seconds the shutter stays open. */
export const SHUTTER = 1 / 50;
export const seedOf = (salt: number): N => hash33(vec3(float(instanceIndex.mod(4096)), float(instanceIndex.div(4096)).add(salt), salt * 1.7));

/** Tangent of half the field of view, doubled. */
export const view: N = (uniform as N)(0.6);
/** Radians per pixel. */
export const pixel: N = view.div(screenSize.y);

/** Many quads drawn as one mesh, hidden until told otherwise. */
export function swarm(m: NodeMaterial, count: number): Mesh & { count: number } {
  const quad = new PlaneGeometry(1, 1);
  quad.setIndex([FIRST, 0, 2, FIRST, 2, 3]);
  const mesh = Object.assign(new Mesh(quad, m), { count });
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 40;
  mesh.layers.set(LAYER_FLEETING);
  mesh.name = m.name;
  return mesh;
}

/**
 * Clip-space ribbon from a to b. Two pixels wide at least, so that a tent across it lights every pixel row alike and a thin line stays unbroken.
 * `thin`: share of that width the drop really fills.
 */
export const ribbon = (a: N, b: N, width: N, t: N, s: N): { clip: N; thin: N } => {
  const pa: N = cameraViewMatrix.mul(vec4(a, 1)).xyz.toVar();
  const pb: N = cameraViewMatrix.mul(vec4(b, 1)).xyz.toVar();
  const at: N = mix(pa, pb, t).toVar();
  const side: N = pb.sub(pa).cross(at).normalize();
  const px: N = at.z.negate().max(0.1).mul(pixel).toVar();
  const w: N = max(width, px.mul(2)).toVar();
  return { clip: cameraProjectionMatrix.mul(vec4(at.add(side.mul(w.mul(s))), 1)), thin: width.div(w) };
};

/** A drop falling at `speed` as the shutter smears it: how long, and how much of its light is left in any one spot. */
export const smear = (speed: N): { long: N; left: N } => {
  const long: N = speed.mul(SHUTTER).add(0.012).toVar();
  return { long, left: float(0.03).div(long).min(1) };
};

/** Drops out of the picture need no light. */
export const inPicture = (p: N): N => {
  const at: N = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
  return at.w.greaterThan(0).and(at.xy.abs().lessThan(at.w.mul(1.2)).all());
};

/** Brightness across a ribbon. */
export const tent = (): N => uv().x.sub(0.5).abs().mul(-2).add(1);

/** Light a falling drop catches: at night that of the strongest `lamps` near it and a little of the glow in the air, by day that of the sky and the sun behind it. */
export function caught(gi: RadianceVolume, p: N, lamps: number): N {
  const ray: N = p.sub(cameraPosition).normalize().toVar();
  const back: N = ray.dot(G.sunDir).max(0).pow(6).mul(0.5).add(0.05);
  return gi.lamps.air(p, ray, float(0.4), lamps).mul(9).add(gi.inscatter(p).mul(G.night)).add(G.skyHorizon.mul(G.night.oneMinus().mul(0.3))).add(G.sunColor.mul(back).mul(0.3)).add(vec3(0.6, 0.7, 1).mul(G.flash).mul(0.3));
}

/** How much brighter than what is behind it water gets that splashes or drips. */
const GLEAM = 2.4;
/** Light of splashes and drips at a point: that of the picture there, so they never shine by themselves, and greyer. */
export const gleam = (p: N): N => {
  const c: N = tap(behind.picture, clipToUv(cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))))).rgb.min(8).toVar();
  return mix(vec3(luminance(c)), c, 0.5).mul(GLEAM);
};

/** Half the width and the height of what a drop throws up, in metres, and the seconds it lasts. */
const SPREAD = 0.075;
const RISE = 0.08;
export const LASTS = 0.2;
/** How far a crown on the ground comes forward, so that the ground does not cut off its near side. */
const LIFT = 0.07;

/** What the fragments of a crown have to know. */
interface Crown {
  /** Seconds since the drop landed, size, metres per pixel, how far from edge-on the ground is seen. */
  info: N;
  seed: N;
}
export const crownVaryings = (): Crown => ({ info: perDrop(vec4(0)), seed: perDrop() });

/** Clip-space corner of the quad round a crown at `p`, upright and turned to the viewer. */
export function crownCorner({ info, seed }: Crown, p: N, since: N, size: N, which: N, lift: N = float(LIFT)): N {
  const base: N = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
  const up: N = (cameraViewMatrix as N).mul(vec4(0, 1, 0, 0)).xyz;
  const eye: N = base.normalize().toVar();
  const tilt: N = eye.dot(up).abs().max(0.04).toVar();
  info.assign(vec4(since, size, base.z.negate().mul(pixel), tilt));
  seed.assign(which);
  const high: N = mix(tilt.mul(-SPREAD), float(RISE), uv().y);
  const corner: N = base.add(vec3(uv().x.sub(0.5).mul(2 * SPREAD), high, 0).mul(size)).toVar();
  const clip: N = cameraProjectionMatrix.mul(vec4(corner, 1)).toVar();
  const front: N = cameraProjectionMatrix.mul(vec4(corner.sub(eye.mul(size.mul(lift))), 1)).toVar();
  return vec4(clip.xy, front.z.div(front.w).mul(clip.w), clip.w);
}

/** A wall of water that rises and falls, drops flung off its rim, and the ring that runs outwards on the ground. */
export const crownShape = ({ info, seed }: Crown): N => {
  const [t, px, tilt]: N[] = [info.x.toVar(), info.z.div(info.y).toVar(), info.w];
  const p: N = vec2(uv().x.sub(0.5).mul(2 * SPREAD), mix(tilt.mul(-SPREAD), float(RISE), uv().y)).toVar();
  /** Share of a line `wide` metres across in a pixel `off` metres from its middle. */
  const line = (off: N, wide: number): N => {
    const w: N = px.mul(0.75).max(wide).toVar();
    return exp(off.div(w).pow(2).negate()).mul(float(wide).div(w));
  };
  const sum: N = float(0).toVar();
  for (let i = 0; i < 8; i++) {
    const q: N = seed.mul(vec3(17 + i * 5.3, 31 + i * 7.9, 11 + i * 3.7)).fract().toVar();
    const v: N = vec2(q.x.sub(0.5).mul(1.1), q.y.mul(q.y).mul(0.9).add(0.25)).toVar();
    // The stretch of its path a drop covers while the shutter is open.
    const along: N = vec2(v.x, v.y.sub(t.mul(9.8))).mul(SHUTTER).toVar();
    const from: N = vec2(v.x.mul(t), v.y.sub(t.mul(4.9)).mul(t)).toVar();
    const k: N = p.sub(from).dot(along).div(along.dot(along).max(1e-7)).clamp(0, 1);
    // The further it gets in that time the fainter it is, and it has no hard ends.
    const spent: N = float(0.009).div(along.length().add(0.004)).mul(k.mul(k.oneMinus()).mul(2.8).add(0.3));
    sum.addAssign(line(p.sub(from).sub(along.mul(k)).length(), 0.0013).mul(q.z.pow(3).mul(2.4).add(0.3)).mul(spent).mul(from.y.greaterThan(-0.002).select(float(1), float(0))));
  }
  // The wall is ragged, and leans.
  const up: N = t.div(0.06).min(1).toVar();
  const ragged: N = p.x.mul(420).add(seed.x.mul(40)).sin().mul(0.3).add(p.x.mul(190).add(seed.y.mul(40)).sin().mul(0.3)).add(0.7);
  const tall: N = up.mul(up.oneMinus()).mul(4).mul(0.017).mul(ragged).max(1e-3).toVar();
  const wide: N = t.mul(0.2).add(0.004).mul(p.y.div(tall).clamp(0, 1).mul(0.35).add(0.8)).toVar();
  const wall: N = line(p.x.abs().sub(wide), 0.0013).add(p.x.abs().lessThan(wide).select(float(0.14), float(0)));
  sum.addAssign(wall.mul(smoothstep(tall.add(px), tall.mul(0.6), p.y)).mul(smoothstep(px.negate(), 0, p.y)).mul(up.lessThan(1).select(float(0.8), float(0))));
  // Every third or so throws up a thread where it closes again.
  const thread: N = t.sub(0.05).div(0.09).clamp(0, 1).toVar();
  const reach: N = thread.mul(thread.oneMinus()).mul(4).mul(seed.y.mul(0.03).add(0.012)).toVar();
  sum.addAssign(line(p.x, 0.0014).mul(smoothstep(reach.add(px), reach, p.y)).mul(smoothstep(px.negate(), 0, p.y)).mul(seed.z.greaterThan(0.62).and(reach.greaterThan(1e-3)).select(float(1), float(0))));
  // On the ground, seen as flat as the ground is.
  const flat: N = vec2(p.x, p.y.div(tilt)).toVar();
  const d: N = flat.length().max(1e-4).toVar();
  const slope: N = vec2(flat.x, flat.y.div(tilt)).div(d).length();
  const fade: N = t.div(LASTS).oneMinus().max(0).toVar();
  sum.addAssign(line(d.sub(t.mul(0.32).add(0.004)).div(slope), 0.0016).mul(fade.mul(fade)).mul(seed.x.mul(0.5)));
  return sum.mul(smoothstep(LASTS, LASTS * 0.75, t)).mul(4).min(1);
};

/** What a quad adds to the picture, given the share of the pixel that is water. */
export const shine = (light: N, share: () => N): N => F(() => vec4(light.mul(share()), 0))();
