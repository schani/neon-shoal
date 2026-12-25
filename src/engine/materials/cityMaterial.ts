import { AdditiveBlending, CustomBlending, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeMaterial } from 'three/webgpu';
import {
  attribute,
  bool,
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  faceDirection,
  float,
  Fn,
  interleavedGradientNoise,
  metalness,
  normalWorldGeometry,
  positionLocal,
  positionView,
  positionWorld,
  property,
  roughness,
  screenCoordinate,
  sin,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Fog } from '../fog/fog';
import { Mat, type Stream } from '../geometry/meshWriter';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Roofs } from '../weather/roofs';
import { ArtAtlases } from './atlases';
import { CityLighting, type SurfaceVars } from './cityLighting';
import type { FieldLens } from './fieldLens';
import { LeafTextures } from './leaves';
import { SurfaceLibrary } from './library';
import type { PartAnim } from './partAnim';
import { WindowTextures } from './windows/windowTextures';
import { citySurface, decalSurface, foliageMask, foliageSurface, holoGlow } from './wgsl/city';

/** Hour → share of windows lit. */
const WAKING: readonly (readonly [number, number])[] = [[0, 0.24], [1.5, 0.15], [3, 0.09], [5, 0.09], [6.5, 0.22], [8, 0.16], [10, 0.08], [13, 0.07], [16, 0.12], [17.5, 0.28], [19, 0.42], [21, 0.44], [22.5, 0.36], [24, 0.24]];
const litShare = (hour: number): number => {
  const i = Math.max(1, WAKING.findIndex(([h]) => h >= hour));
  const [h0, a] = WAKING[i - 1]!;
  const [h1, b] = WAKING[i]!;
  return a + ((b - a) * (hour - h0)) / (h1 - h0);
};

export interface CityMaterials {
  streams: Record<Stream, NodeMaterial>;
  /** Resolves when textures and signs are drawn. */
  ready: Promise<void>;
}

class SurfaceMaterial extends MeshStandardNodeMaterial {
  constructor(
    private readonly surface: SurfaceVars,
    private readonly gi: RadianceVolume,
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

/** One material per MeshWriter stream. All surfaces of the city share them. */
export function createCityMaterials(gi: RadianceVolume, anim: PartAnim, lens: FieldLens, fog: Fog, roofs: Roofs): CityMaterials {
  const { renderer } = gi;
  const surfaces = new SurfaceLibrary(renderer);
  const art = new ArtAtlases(renderer);
  const windows = new WindowTextures(renderer);
  const leaves = new LeafTextures(renderer);

  const lit: N = (uniform(0) as N).onFrameUpdate(() => litShare(G.hour.value));
  const sky: N = vec4(G.night, G.wet, G.rain, lit);
  const tint: N = attribute('tint', 'vec4');
  const data: N = attribute('data', 'vec4');
  const partHash: N = (attribute('part', 'uint') as N).toFloat().mul(0.6180339887).fract();
  const map = (t: N): N[] => [texture(t), texture(t)];
  const [first, ...others] = [...surfaces.maps, surfaces.noise];
  const scans = [...map(first), ...others.map((t) => texture(t as N))];
  const marks = [...map(first), texture(surfaces.marks), texture(surfaces.noise)];
  const pixel = () => {
    const turn = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;
    const away: N = (cameraPosition as N).sub(positionWorld).toVar();
    const dist: N = away.length().toVar();
    return { px: turn((positionView as N).dFdx()).toVar(), py: turn((positionView as N).dFdy()).toVar(), dx: (uv() as N).dFdx().toVar(), dy: (uv() as N).dFdy().toVar(), dist, view: away.div(dist.max(1e-4)).toVar() };
  };

  const solid = (stream: 'core' | 'detail' | 'foliage' | 'decal'): NodeMaterial => {
    const foliage = stream === 'foliage';
    const decal = stream === 'decal';
    const s: SurfaceVars = {
      albedo: property('vec3', 'sAlbedo'),
      metal: property('float', 'sMetal'),
      normal: property('vec3', 'sNormal'),
      rough: property('float', 'sRough'),
      ao: property('float', 'sAo'),
      f0: property('vec3', 'sF0'),
      soft: property('float', 'sSoft'),
    };
    const glow: N = property('vec3', 'sGlow');
    const m = new SurfaceMaterial(s, gi);
    const state = lens.state();
    // Runs first; every other slot reads the variables it fills.
    m.colorNode = Fn(() => {
      const { px, py, dx, dy, dist, view } = pixel();
      const n: N = foliage ? (normalWorldGeometry as N).mul(faceDirection) : normalWorldGeometry;
      const args = [positionWorld, n, view, dist, px, py, uv(), dx, dy, tint, data, partHash, state.y, sky, vec2(G.time, G.flash), roofs.open(positionWorld, n), ...(decal ? marks : scans)];
      const r: N = decal ? (decalSurface as N)(...args) : foliage ? (foliageSurface as N)(...args, ...map(leaves.map)) : (citySurface as N)(...args, ...map(art.signs), ...map(windows.rooms), ...map(windows.panes));
      const o: N = r.toVar();
      const [a, b, c, d] = [0, 1, 2, 3].map((i) => o.element(i).toVar()) as [N, N, N, N];
      s.albedo.assign(a.xyz);
      s.metal.assign(a.w);
      s.normal.assign(b.xyz);
      s.rough.assign(b.w);
      glow.assign(c.xyz);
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
        const isLeaf: N = data.x.mul(255).round().equal(Mat.leaf);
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
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    m.colorNode = Fn(() => {
      const { px, py, dx, dy, dist, view } = pixel();
      const n: N = (normalWorldGeometry as N).mul(faceDirection).toVar();
      const r1: N = py.cross(n);
      const r2: N = n.cross(px);
      const area: N = px.dot(r1).abs();
      const size: N = vec2(area.div(r1.mul(dx.x).add(r2.mul(dy.x)).length().max(1e-9)), area.div(r1.mul(dx.y).add(r2.mul(dy.y)).length().max(1e-9)));
      const mirrored: N = gi.reflection(positionWorld, view.negate().reflect(n), float(0.08));
      const c: N = (holoGlow as N)(positionWorld, n, view, dist, uv(), dx, dy, size, tint, data, sky, G.time, mirrored, ...map(art.signs)).toVar();
      // Added light only fades with distance; the haze itself is already behind it.
      return c.mul(fog.transparent(vec3(1), positionWorld).sub(fog.transparent(vec3(0), positionWorld)).clamp());
    })();
    m.positionNode = Fn(() => {
      const isGlass: N = data.x.mul(255).round().equal(Mat.glass);
      const slice: N = positionLocal.y.mul(5).floor();
      const tick: N = G.time.mul(7).floor();
      const jump: N = sin(tick.mul(12.9).add(slice.mul(78.2)).add(data.y.mul(40))).mul(43758.5).fract();
      const burst: N = sin(tick.mul(3.7).add(data.y.mul(91))).mul(9713.1).fract().greaterThan(0.94);
      const off: N = jump.sub(0.5).mul(0.35).mul(burst.and(isGlass.not()).select(float(1), float(0)));
      return anim.position().add(vec3(off, 0, off.mul(0.6)));
    })();
    return m;
  };

  return {
    streams: { core: solid('core'), detail: solid('detail'), foliage: solid('foliage'), decal: solid('decal'), holo: holo() },
    ready: Promise.all([surfaces.ready, art.ready, windows.ready, leaves.ready]).then(() => {}),
  };
}
