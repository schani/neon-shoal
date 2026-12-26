import { CustomBlending, DoubleSide, MeshBasicNodeMaterial, type NodeMaterial, OneFactor, OneMinusSrcAlphaFactor } from 'three/webgpu';
import {
  attribute,
  bool,
  cameraPosition,
  cameraViewMatrix,
  faceDirection,
  float,
  Fn,
  frontFacing,
  If,
  interleavedGradientNoise,
  luminance,
  normalWorldGeometry,
  positionLocal,
  positionView,
  positionWorld,
  property,
  screenCoordinate,
  sin,
  storage,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Fog } from '../fog/fog';
import { Mat } from '../geometry/meshWriter';
import type { RadianceVolume } from '../gi/radianceVolume';
import { VOXEL } from '../gi/grid';
import { DUSK, G, SUNLIT } from '../globals';
import { type N, toWorld } from '../nodes';
import type { Draw } from '../scene-gpu/clusters';
import type { Roofs } from '../weather/roofs';
import type { FieldLens } from './fieldLens';
import { LeafTextures } from './leaves';
import { SurfaceLibrary } from './library';
import { SurfaceMaterial, surfaceVars } from './lit';
import type { PartAnim } from './partAnim';
import { neonArt } from './signage/figureWgsl';
import { SignTextures } from './signage/signTextures';
import { WindowTextures } from './windows/windowTextures';
import { decalSurface, farSurface, foliageMask, foliageSurface, holoGlow, madeSurface, midSurface, nearSurface } from './wgsl/city';

/** Hour → share of windows lit in a big city. */
const WAKING: readonly (readonly [number, number])[] = [[0, 0.34], [1.5, 0.2], [3, 0.12], [5, 0.12], [6.5, 0.26], [8, 0.18], [10, 0.08], [13, 0.07], [16, 0.14], [17.5, 0.36], [19, 0.56], [21, 0.62], [22.5, 0.54], [24, 0.34]];
const litShare = (hour: number, homely: number): number => {
  const i = Math.max(1, WAKING.findIndex(([h]) => h >= hour));
  const [h0, a] = WAKING[i - 1]!;
  const [h1, b] = WAKING[i]!;
  const dark = 1 - (a + ((b - a) * (hour - h0)) / (h1 - h0));
  return 1 - dark ** (1 + 4 * homely);
};

/** Everything with a photographed room or pane behind it. */
const GLAZING = [Mat.glass, Mat.window, Mat.shopWindow, Mat.glassFrosted, Mat.glassBlock, Mat.glasshouse];

interface CityMaterials {
  streams: Record<Draw, NodeMaterial>;
  /** The scans, for other materials to share. */
  surfaces: SurfaceLibrary;
  /** Pictures of the LED walls, by `SHOTS`. */
  film: SignTextures['film'];
  /** Resolves when textures made on the GPU are there. */
  ready: Promise<void>;
  /** Pixels that a metre covers on the screen at the closest spot of each surface id, and of each kind of mark. */
  see(surfaces: Float32Array, marks: Float32Array): void;
}

/** Share of a sign's light that direct sun takes away. */
const outshone = (): N => luminance(G.sunColor).div(8).min(1).mul((G.night as N).smoothstep(...DUSK).oneMinus()).mul(1 - SUNLIT);

/** One material per draw. All surfaces of the city share them. */
export function createCityMaterials(gi: RadianceVolume, anim: PartAnim, lens: FieldLens, fog: Fog, roofs: Roofs): CityMaterials {
  const { renderer } = gi;
  const surfaces = new SurfaceLibrary(renderer);
  const signs = new SignTextures(renderer);
  const windows = new WindowTextures(renderer);
  const leaves = new LeafTextures(renderer);

  const lit: N = (uniform(0) as N).onFrameUpdate(() => litShare(G.hour.value, G.homely.value));
  const sky: N = vec4(G.night, G.wet, G.rain, lit);
  const tint: N = attribute('tint', 'vec4');
  const data: N = attribute('data', 'vec4');
  const partHash: N = (attribute('part', 'uint') as N).toFloat().mul(0.6180339887).fract();
  const awake: N = varying(anim.wake(attribute('part', 'uint'), partHash));
  const map = (t: N): N[] => [texture(t), texture(t)];
  const [first, ...others] = [...surfaces.maps, surfaces.noise];
  const scans = [...map(first), ...others.map((t) => texture(t as N)), storage(surfaces.looks, 'vec4').toReadOnly()];
  const marks = [...map(first), texture(surfaces.marks), texture(surfaces.noise)];
  const art = [texture(signs.art), ...[signs.art, signs.relief, signs.film, windows.rooms, windows.panes].map((t) => texture(t as N))];
  const pixel = () => {
    const away: N = (cameraPosition as N).sub(positionWorld).toVar();
    const dist: N = away.length().toVar();
    return { px: toWorld((positionView as N).dFdx().mul(G.fine)).toVar(), py: toWorld((positionView as N).dFdy().mul(G.fine)).toVar(), dx: (uv() as N).dFdx().mul(G.fine).toVar(), dy: (uv() as N).dFdy().mul(G.fine).toVar(), dist, view: away.div(dist.max(1e-4)).toVar() };
  };

  const solid = (kind: Exclude<Draw, 'holo'>): NodeMaterial => {
    const foliage = kind === 'foliage';
    const decal = kind === 'decal';
    const made = kind === 'made';
    const s = { ...surfaceVars(), ...(made && { drowned: property('vec3', 'sDrowned') }) };
    const glow: N = property('vec3', 'sGlow');
    const m = new SurfaceMaterial(s, gi);
    const state = lens.state();
    const isLeaf: N = data.x.mul(255).round().equal(Mat.leaf);
    // Runs first; every other slot reads the variables it fills.
    m.colorNode = Fn(() => {
      const { px, py, dx, dy, dist, view } = pixel();
      // Normals of leaf cards describe the whole plant, from either side.
      const n: N = foliage ? (normalWorldGeometry as N).mul(isLeaf.select(float(1), faceDirection)) : normalWorldGeometry;
      const args = [positionWorld, n, view, dist, px, py, uv(), dx, dy, tint, data, partHash, state.y, sky, vec2(G.time, G.flash), roofs.open(positionWorld, n), ...(decal ? marks : made ? art : scans)];
      const r: N = decal ? (decalSurface as N)(...args) : foliage ? (foliageSurface as N)(...args, ...map(leaves.map), texture(leaves.relief)) : ({ near: nearSurface, mid: midSurface, far: farSurface, made: madeSurface }[kind as 'near'] as N)(...args);
      const o: N = r.toVar();
      const [a, b, c, d] = [0, 1, 2, 3].map((i) => o.element(i).toVar()) as [N, N, N, N];
      s.albedo.assign(a.xyz);
      s.metal.assign(a.w);
      s.normal.assign(b.xyz);
      s.rough.assign(b.w);
      glow.assign(c.xyz.mul(awake));
      if (made) {
        const pane: N = [Mat.window, Mat.shopWindow, Mat.glassFrosted, Mat.glassDyed].map((k) => data.x.mul(255).round().equal(k)).reduce((x, y) => x.or(y));
        const sign: N = [Mat.sign, Mat.neon].map((k) => data.x.mul(255).round().equal(k)).reduce((x, y) => x.or(y));
        s.drowned!.assign(glow.mul(sign.select(outshone(), float(0))));
        // Fewer lamps to compete with: the windows of a hamlet are its street light.
        glow.mulAssign(pane.select(G.homely.mul(0.8).add(1), float(1)));
      }
      s.ao.assign(c.w);
      s.f0.assign(d.xyz);
      s.soft.assign(decal ? 0 : d.w);
      lens.apply(state, s.albedo, glow, s.normal);
      return vec4(s.albedo, decal ? d.w : 1);
    })();
    m.normalNode = (cameraViewMatrix as N).mul(vec4(s.normal, 0)).xyz.normalize();
    m.emissiveNode = glow;
    m.positionNode = anim.position();
    if (decal) {
      // Blended, yet drawn with the opaque surfaces, so that fog, occlusion and reflections see it.
      m.blending = CustomBlending;
      m.depthWrite = false;
      m.polygonOffset = true;
      m.polygonOffsetFactor = m.polygonOffsetUnits = -2;
    }
    if (foliage) {
      m.side = DoubleSide;
      m.positionNode = Fn(() => {
        const v: N = uv().y.clamp(0, 1);
        const phase: N = positionLocal.x.mul(0.35).add(positionLocal.z.mul(0.27)).add(data.y.mul(6));
        const gust: N = sin(G.time.mul(1.3).add(phase)).mul(0.6).add(sin(G.time.mul(3.1).add(phase.mul(2.3))).mul(0.3)).add(0.5);
        const flutter: N = sin(G.time.mul(7.3).add(positionLocal.y.mul(9)).add(phase.mul(5))).mul(0.008);
        const bend: N = v.mul(v).mul(isLeaf.select(float(1), float(0)));
        const push: N = G.wind.mul(gust.mul(0.03).add(flutter));
        return anim.position().add(vec3(push.x, push.length().mul(-0.3), push.y).mul(bend));
      })();
      const noise: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
      const mask = (dither: N): N => bool((foliageMask as N)(uv(), (uv() as N).dFdx(), (uv() as N).dFdy(), data, dither, ...map(leaves.map)));
      m.maskNode = mask(noise);
      m.maskShadowNode = mask(float(0.5));
    }
    return m;
  };

  const holo = (): NodeMaterial => {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending });
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    m.colorNode = Fn(() => {
      const { px, py, dx, dy, dist, view } = pixel();
      const n: N = (normalWorldGeometry as N).mul(faceDirection).toVar();
      const mirrored: N = gi.reflection(positionWorld, view.negate().reflect(n), float(0.08));
      const sun: N = outshone().mul(gi.sunVisibility(positionWorld.add(n.mul(VOXEL)))).mul(n.dot(G.sunDir).mul(4).saturate()).oneMinus().toVar();
      const c: N = vec4(0).toVar();
      If(data.x.mul(255).round().equal(Mat.neonArt), () => {
        If(frontFacing, () => {
          c.assign((neonArt as N)(n, view, dist, px, py, uv(), dx, dy, tint, data, sky, sun, G.time, gi.irradiance(positionWorld, n), mirrored, texture(signs.neon), texture(signs.neon)));
        });
      }).Else(() => {
        c.assign(vec4((holoGlow as N)(n, view, px, py, uv(), dx, dy, tint, data, sky, sun, G.time, frontFacing, mirrored), 0));
      });
      const haze: N = fog.transparent(vec3(0), positionWorld).toVar();
      // Added light only fades with distance; the haze is already behind it, but for what covers that.
      return vec4(c.xyz.mul(fog.transparent(vec3(1), positionWorld).sub(haze).clamp()).add(haze.mul(c.w)), c.w);
    })();
    m.positionNode = anim.position();
    return m;
  };

  return {
    surfaces,
    film: signs.film,
    streams: { near: solid('near'), mid: solid('mid'), far: solid('far'), made: solid('made'), foliage: solid('foliage'), decal: solid('decal'), holo: holo() },
    ready: Promise.all([surfaces.ready, signs.ready]).then(() => {}),
    see: (near, marks) => {
      surfaces.seeAll(near, marks);
      signs.see(near[Mat.sign]!, near[Mat.screen]!);
      windows.see(Math.max(...GLAZING.map((id) => near[id]!)));
      leaves.see(near[Mat.leaf]!);
    },
  };
}
