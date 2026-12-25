import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../textures/textureArray';

/** What a leaf card shows. cluster: a ragged bush. grass: blades or reeds from the stem edge. frond: one leaf along v. blossom: creepers from v = 0, some in flower. */
export const LEAF_KINDS = ['cluster', 'grass', 'frond', 'blossom'] as const;
export type LeafKind = (typeof LEAF_KINDS)[number];

/** `seed` for Mat.leaf: the kind sits in the quarter, `rnd` (0..1) picks the species and its variation. */
export const leafSeed = (kind: LeafKind, rnd: number): number => (LEAF_KINDS.indexOf(kind) + 0.02 + rnd * 0.96) / 4;

const CARDS = 12;
const URL_BASE = `${import.meta.env.BASE_URL}assets/leaves/`;

/** Cards arranged from scanned leaves, three species of each kind. */
export class LeafTextures {
  /** Colour and opacity. */
  readonly map: ExternalTexture;
  /** Normal xy, occlusion, blossom. Sampled with the sampler of `map`. */
  readonly relief: ExternalTexture;
  private readonly arrays: readonly TextureArray[];

  constructor(renderer: WebGPURenderer) {
    const color = new TextureArray(renderer, { label: 'leaves', kind: 'color', size: 1024, layers: CARDS, flipY: true, cutout: true, anisotropy: 4, counted: true });
    const relief = new TextureArray(renderer, { label: 'leaf relief', kind: 'mask', size: 512, layers: CARDS, planes: 4, flipY: true, bare: true, counted: true });
    this.map = color.map;
    this.relief = relief.map;
    this.arrays = [color, relief];
    for (let i = 0; i < CARDS; i++)
      Promise.all([color.load(i, { small: `${URL_BASE}${i}.c.s.webp`, full: `${URL_BASE}${i}.c.webp` }), relief.load(i, `${URL_BASE}${i}.m.webp`)]).catch((e: unknown) => console.warn(e));
  }

  /** A metre of the closest leaves covers `scale` pixels on the screen. */
  see(scale: number): void {
    for (const t of this.arrays) for (let i = 0; i < CARDS; i++) t.see(i, scale);
  }
}
