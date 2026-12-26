import { type ExternalTexture, NearestFilter, StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { DECALS, type MatId, Mat } from '../geometry/meshWriter';
import { type Tiers, TextureArray } from '../textures/textureArray';
import { bakeMips, createBaked, gpuDevice, MIP_WGSL, pipelines } from './bake';
import { MARK_SETS, MARK_SHEETS } from './markSets';
import { PRINT_SHEETS } from './prints';
import { SURFACE_SETS, type SurfaceSet, type SurfaceSetName } from './surfaceSets';
import { NOISE_BAKE_WGSL } from './wgsl/noise';

/** How a surface id uses its scan. */
interface Look {
  set: SurfaceSetName;
  /** Metres per tile, where it differs from the scan's own. */
  size?: number;
  /** 0..1, how far the tint shifts surfaces that are not painted. */
  wash?: number;
  /** The colour is in the glaze: it takes the tint as it is, the scan adds joints and dirt. */
  glazed?: boolean;
  /** 0..1, how much water soaks in and darkens it. */
  porous?: number;
  /** Roughness = scan × scale + bias. */
  rough?: readonly [scale: number, bias: number];
  /** Light wrapped around and let through. */
  soft?: number;
  /** Ray-march the relief near the camera. */
  deep?: boolean;
  /** Finish that flakes off to rusty steel with wear. */
  rusts?: boolean;
}

const LOOKS: Partial<Record<MatId, Look>> = {
  [Mat.concrete]: { set: 'concrete', wash: 0.6, porous: 0.85 },
  [Mat.panel]: { set: 'castConcrete', wash: 0.6, porous: 0.75 },
  [Mat.tile]: { set: 'mosaic', wash: 0.85, porous: 0.1, rough: [0.7, 0] },
  [Mat.stucco]: { set: 'stucco', wash: 0.9, porous: 0.8 },
  [Mat.metal]: { set: 'metal', rusts: true, rough: [0.9, 0.12] },
  [Mat.corrugated]: { set: 'corrugated', deep: true, rusts: true },
  [Mat.rust]: { set: 'rust', wash: 0.25, porous: 0.5 },
  [Mat.darkMetal]: { set: 'darkMetal', wash: 0.8, rough: [0.9, 0.05] },
  [Mat.wood]: { set: 'wood', wash: 0.6, porous: 0.7 },
  [Mat.roofTile]: { set: 'roofTile', wash: 0.4, porous: 0.4, deep: true },
  [Mat.asphalt]: { set: 'asphalt', wash: 0.25, porous: 0.9 },
  [Mat.paving]: { set: 'paving', wash: 0.4, porous: 0.7, deep: true },
  [Mat.grate]: { set: 'grate', wash: 0.4, deep: true },
  [Mat.plastic]: { set: 'plastic', wash: 1, rough: [0.9, 0.05] },
  [Mat.fabric]: { set: 'fabric', wash: 1, porous: 0.7, soft: 0.4 },
  [Mat.soil]: { set: 'soil', wash: 0.2, porous: 1 },
  [Mat.hazard]: { set: 'chippedPaint' },
  [Mat.rock]: { set: 'rock', wash: 0.4, porous: 0.7 },
  [Mat.bark]: { set: 'bark', wash: 0.4, porous: 0.8 },
  [Mat.timber]: { set: 'timber', wash: 0.75, porous: 0.7 },
  [Mat.castConcrete]: { set: 'castConcrete', wash: 0.6, porous: 0.75 },
  [Mat.stainedConcrete]: { set: 'stainedConcrete', wash: 0.45, porous: 0.8 },
  [Mat.mossConcrete]: { set: 'mossConcrete', wash: 0.4, porous: 0.9 },
  [Mat.plaster]: { set: 'plaster', porous: 0.6 },
  [Mat.peelingPlaster]: { set: 'peelingPlaster', porous: 0.7, rough: [1, 0.15] },
  [Mat.brick]: { set: 'brick', wash: 0.35, porous: 0.7, deep: true, rough: [1, 0.2] },
  [Mat.paintedBrick]: { set: 'paintedBrick', porous: 0.5, deep: true },
  [Mat.mosaic]: { set: 'mosaic', size: 0.9, wash: 0.85, porous: 0.1, rough: [0.6, 0] },
  [Mat.whiteTile]: { set: 'whiteTile', wash: 0.7 },
  [Mat.glazedTile]: { set: 'whiteTile', glazed: true },
  [Mat.glazedMosaic]: { set: 'mosaic', size: 0.9, glazed: true, rough: [0.45, 0] },
  [Mat.grimyTile]: { set: 'grimyTile', wash: 0.7, rough: [0.8, 0] },
  [Mat.rustCorrugated]: { set: 'rustCorrugated', wash: 0.2, porous: 0.5, deep: true },
  [Mat.boxProfile]: { set: 'boxProfile', deep: true, rusts: true },
  [Mat.container]: { set: 'container', deep: true, rusts: true },
  [Mat.shutter]: { set: 'shutter', deep: true, rusts: true },
  [Mat.chippedPaint]: { set: 'chippedPaint', rusts: true },
  [Mat.galvanised]: { set: 'galvanised', wash: 0.35 },
  [Mat.diamondPlate]: { set: 'diamondPlate', wash: 0.5 },
  [Mat.planks]: { set: 'planks', wash: 0.6, porous: 0.8 },
  [Mat.paintedWood]: { set: 'paintedWood', porous: 0.5, rough: [1, 0.15] },
  [Mat.timberWall]: { set: 'timberWall', wash: 0.5, porous: 0.6, rough: [0.8, 0] },
  [Mat.plywood]: { set: 'plywood', wash: 0.4, porous: 0.8 },
  [Mat.clayTile]: { set: 'clayTile', wash: 0.3, porous: 0.5, deep: true },
  [Mat.bitumen]: { set: 'bitumen', wash: 0.3, porous: 0.6 },
  [Mat.crackedAsphalt]: { set: 'crackedAsphalt', wash: 0.25, porous: 0.9 },
  [Mat.stonePaving]: { set: 'stonePaving', wash: 0.35, porous: 0.6, deep: true },
  [Mat.cobble]: { set: 'cobble', wash: 0.35, porous: 0.5, deep: true },
  [Mat.terrazzo]: { set: 'terrazzo', wash: 0.5, porous: 0.1 },
  [Mat.polishedStone]: { set: 'polishedStone', wash: 0.5, rough: [0.3, 0] },
  [Mat.marble]: { set: 'marble', wash: 0.4, rough: [1, 0.06] },
  [Mat.moss]: { set: 'moss', wash: 0.2, porous: 1, soft: 0.3, rough: [0.4, 0.6] },
  [Mat.tarp]: { set: 'tarp', wash: 1, porous: 0.2, soft: 0.3, rough: [0.6, 0] },
  [Mat.leather]: { set: 'leather', wash: 1 },
  [Mat.rubber]: { set: 'plastic', wash: 1, rough: [0.6, 0.4] },
  [Mat.gravel]: { set: 'gravel', wash: 0.3, porous: 0.8 },
  [Mat.steel]: { set: 'steel', wash: 0.35, rough: [0.75, 0] },
  [Mat.chrome]: { set: 'steel', wash: 0.2, rough: [0.15, 0.03] },
  [Mat.concreteFloor]: { set: 'concreteFloor', wash: 0.5, porous: 0.8 },
  [Mat.ceiling]: { set: 'ceiling', wash: 0.5, porous: 0.8 },
};

/** Metres that a mark is wide. */
const MARK = 1.5;

const names = Object.keys(SURFACE_SETS) as SurfaceSetName[];
const HI = names.filter((n) => SURFACE_SETS[n].hi);
const LO = names.filter((n) => !SURFACE_SETS[n].hi);
/** 2K sets count from 0, 1K sets from LOW_LAYER. */
export const LOW_LAYER = 64;
export const layerOf = (n: SurfaceSetName): number => (SURFACE_SETS[n].hi ? HI.indexOf(n) : LOW_LAYER + LO.indexOf(n));

const LOOK_IDS = 128;
/** What the shader knows about each surface id: four vectors apiece, as `lookOf` reads them. */
function lookTable(): Float32Array {
  const out = new Float32Array(LOOK_IDS * 16);
  for (let id = 0; id < LOOK_IDS; id++) {
    const { set, size, wash = 0, porous = 0, rough = [1, 0], soft = 0, deep, rusts, glazed } = LOOKS[id as MatId] ?? LOOKS[Mat.concrete]!;
    const s: SurfaceSet = SURFACE_SETS[set];
    const k = size ? size / s.size[0] : 1;
    const flags = [s.painted, s.metal, deep, rusts, glazed].reduce((bits, on, i) => bits + (on ? 1 << i : 0), 0);
    out.set([layerOf(set) + 128 * flags, s.relief * k, s.spread, s.blend, s.size[0] * k, s.size[1] * k, ...s.grid, ...s.mean, wash, porous, soft, ...rough], id * 16);
  }
  return out;
}
export const LOOKS_PARAM = 'looks: ptr<storage, array<vec4f>, read>';
/** `lookOf(id, looks)`: how a surface id looks. */
export const LOOKS_WGSL = /* wgsl */ `
struct Look {
  layer: i32, size: vec2f, grid: vec2f, relief: f32, mean: half3, spread: half, blend: half, /** The mask marks paint. */ painted: half, metal: half,
  wash: half, porous: half, rough: half2, soft: half, deep: half, rusts: half, glazed: half,
}
fn lookOf(id: i32, ${LOOKS_PARAM}) -> Look {
  let i = u32(clamp(id, 0, ${LOOK_IDS - 1})) * 4u; let a = looks[i]; let b = looks[i + 1u]; let c = looks[i + 2u]; let d = looks[i + 3u];
  let bits = u32(a.x); let is = half4((vec4u(bits) >> vec4u(7u, 8u, 9u, 10u)) & vec4u(1u));
  return Look(i32(bits & 127u), b.xy, b.zw, a.y, half3(c.xyz), half(a.z), half(a.w), is.x, is.y, half(c.w), half(d.x), half2(d.zw), half(d.y), is.z, is.w, half((bits >> 11u) & 1u));
}`;

const URL_BASE = `${import.meta.env.BASE_URL}assets/surfaces/`;

/** The scans behind every surface id: colour, normal and masks, in an array each for 2K and 1K sets; decal art; shared large-scale noise. */
export class SurfaceLibrary {
  /** 2K colour, 1K normal and masks; then 1K colour and normal, half-size masks. The first one carries the sampler for all of them. */
  readonly maps: readonly ExternalTexture[];
  /** Sheets of decal art, colour and opacity, and noise. Both are sampled with the scans' sampler. */
  readonly marks: ExternalTexture;
  readonly noise: ExternalTexture;
  /** For `lookOf`. */
  readonly looks = new StorageBufferAttribute(lookTable(), 4);
  /** Resolves when the noise is drawn. */
  readonly ready: Promise<void>;
  /** Colour, normal and masks of both sizes. */
  private readonly scans: readonly (readonly TextureArray[])[];
  private readonly sheets: TextureArray;

  constructor(renderer: WebGPURenderer) {
    const missing = (e: unknown) => console.warn(e);
    this.scans = [HI, LO].map((sets, tier) => {
      const size = tier ? 1024 : 2048;
      return (['c', 'n', 'm'] as const).map((map, i) => {
        const array = new TextureArray(renderer, {
          label: `surfaces ${size} ${map}`,
          kind: map === 'c' ? 'color' : map === 'n' ? 'normal' : 'mask',
          size: map === 'c' ? size : map === 'm' ? size / 2 : 1024,
          layers: sets.length,
          planes: map === 'c' ? 1 : map === 'n' ? 2 : 4,
          flipY: true,
          bare: tier + i > 0,
          counted: true,
        });
        sets.forEach((name, layer) => array.load(layer, files(`${name}.${map}`, map === 'm' ? 256 : 512)).catch(missing));
        return array;
      });
    });
    this.maps = this.scans.flat().map((array) => array.map);
    this.sheets = new TextureArray(renderer, { label: 'marks', kind: 'color', size: 1024, layers: MARK_SHEETS + PRINT_SHEETS, flipY: true, bare: true, counted: true });
    this.marks = this.sheets.map;
    for (let i = 0; i < MARK_SHEETS; i++) this.sheets.load(i, files(`mark.${i}`)).catch(missing);
    for (let i = 0; i < PRINT_SHEETS; i++) this.sheets.load(MARK_SHEETS + i, { small: `${import.meta.env.BASE_URL}assets/street/print.${i}.s.webp`, full: `${import.meta.env.BASE_URL}assets/street/print.${i}.webp` }).catch(missing);
    const device = gpuDevice(renderer);
    const noise = createBaked(device, 'surface noise', 1024, 1024);
    noise.map.minFilter = noise.map.magFilter = NearestFilter;
    this.noise = noise.map;
    this.ready = bakeNoise(device, noise.gpu);
  }

  /** A scan is on something of which a metre covers `scale` pixels on the screen. `size`: metres per tile, where it differs from the scan's own. */
  see(set: SurfaceSetName, scale: number, size: number = SURFACE_SETS[set].size[0]): void {
    const at = layerOf(set);
    for (const array of this.scans[at < LOW_LAYER ? 0 : 1]!) array.see(at % LOW_LAYER, scale * size);
  }

  /** The same for the city, by surface id, and for marks by kind. */
  seeAll(surfaces: Float32Array, marks: Float32Array): void {
    for (const [id, { set, size }] of Object.entries(LOOKS)) this.see(set, surfaces[Number(id)]!, size);
    // Laid over all others: rust where paint has gone, and fine grain close by (wgsl/textured.ts).
    const most = surfaces.reduce((a, b) => Math.max(a, b), 0);
    this.see('rust', most, 1.3);
    this.see('asphalt', most, 0.37);
    DECALS.forEach((kind, i) => {
      if (kind === 'print') {
        for (let s = 0; s < PRINT_SHEETS; s++) this.sheets.see(MARK_SHEETS + s, marks[i]!);
        return;
      }
      const { first, sheets, side, across } = MARK_SETS[kind === 'crossing' ? 'line' : kind];
      for (let s = 0; s < sheets; s++) this.sheets.see(first + s, marks[i]! * side * (across || MARK));
    });
  }
}

const files = (name: string, across?: number): Tiers => ({ small: `${URL_BASE}${name}.s.avif`, across, full: `${URL_BASE}${name}.avif` });

async function bakeNoise(device: GPUDevice, target: GPUTexture): Promise<void> {
  const [[noise], [mip]] = await Promise.all([pipelines(device, NOISE_BAKE_WGSL, ['noise']), pipelines(device, MIP_WGSL, ['averageMip'])]);
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  pass.setPipeline(noise!);
  pass.setBindGroup(0, device.createBindGroup({ layout: noise!.getBindGroupLayout(0), entries: [{ binding: 0, resource: target.createView({ mipLevelCount: 1 }) }] }));
  pass.dispatchWorkgroups(target.width / 8, target.height / 8);
  bakeMips(device, pass, mip!, target);
  pass.end();
  device.queue.submit([encoder.finish()]);
}
