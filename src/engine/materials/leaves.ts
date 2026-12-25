import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../textures/textureArray';

/** What a leaf card shows. cluster: a ragged bush. grass: blades or reeds from the stem edge. frond: one leaf along v. blossom: ivy and flowers. */
export const LEAF_KINDS = ['cluster', 'grass', 'frond', 'blossom'] as const;
export type LeafKind = (typeof LEAF_KINDS)[number];

/** `seed` for Mat.leaf: the kind sits in the quarter, `rnd` (0..1) picks the species and its variation. */
export const leafSeed = (kind: LeafKind, rnd: number): number => (LEAF_KINDS.indexOf(kind) + 0.02 + rnd * 0.96) / 4;

/** Three species of each kind, arranged from scanned leaves by tools/assets/surfaces/leaves.py. */
const CARDS = LEAF_KINDS.length * 3;

export class LeafTextures {
  /** Colour, cut out by alpha. */
  readonly map: ExternalTexture;
  /** Normal x and y, petal, openness. Sampled with the colour's sampler. */
  readonly mask: ExternalTexture;
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const color = new TextureArray(renderer, { label: 'leaf colour', kind: 'color', size: 1024, layers: CARDS, flipY: true, cutout: true, anisotropy: 4 });
    const mask = new TextureArray(renderer, { label: 'leaf masks', kind: 'mask', size: 512, layers: CARDS, planes: 4, flipY: true, bare: true });
    this.map = color.map;
    this.mask = mask.map;
    const tiers = (name: string) => ({ small: `/assets/surfaces/${name}.s.webp`, full: `/assets/surfaces/${name}.webp` });
    const jobs = Array.from({ length: CARDS }, (_, i) => [color.load(i, tiers(`leaf.${i}.c`), 150 + i), mask.load(i, tiers(`leaf.${i}.m`), 150 + i)]);
    this.ready = Promise.all(jobs.flat()).then(() => {});
  }
}
