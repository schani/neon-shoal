import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { ROOMS } from './roomList';

/**
 * What stands, hangs and sticks near a pane, one layer each. sheer, curtain: 2.4 m wide, grey is light let through. dust: grey is dust,
 * alpha dried drops. beads: grey is the height of the water. plants, sill, stock: four cut-outs. people: eight. thicket: 2.4 m of leaves
 * that repeat.
 */
export const PANES = ['sheer', 'curtain', 'dust', 'beads', 'plants', 'sill', 'stock', 'people', 'thicket'] as const;
export const paneLayer = (name: (typeof PANES)[number]): number => PANES.indexOf(name);

/** Photographs behind and on the glass. */
export class WindowTextures {
  readonly rooms: ExternalTexture;
  readonly panes: ExternalTexture;
  private readonly arrays: readonly TextureArray[];

  constructor(renderer: WebGPURenderer) {
    const rooms = new TextureArray(renderer, { label: 'rooms', kind: 'color', size: 1024, layers: ROOMS.length, bare: true, counted: true });
    const panes = new TextureArray(renderer, { label: 'panes', kind: 'color', size: 1024, layers: PANES.length, bare: true, counted: true, fixed: true });
    this.arrays = [rooms, panes];
    this.rooms = rooms.map;
    this.panes = panes.map;
    const load = (t: TextureArray, layer: number, name: string) =>
      t.load(layer, { small: `${import.meta.env.BASE_URL}assets/windows/${name}.s.webp`, full: `${import.meta.env.BASE_URL}assets/windows/${name}.webp` }).catch((e: unknown) => console.warn(e));
    ROOMS.forEach((_, i) => void load(rooms, i, `rooms/${i}`));
    PANES.forEach((p, i) => void load(panes, i, `panes/${p}`));
  }

  /** A metre of the closest window covers `scale` pixels on the screen. */
  see(scale: number): void {
    const [rooms, panes] = this.arrays;
    ROOMS.forEach((r, i) => rooms!.see(i, scale * r.size[0]!));
    PANES.forEach((_, i) => panes!.see(i, scale * 2.4));
  }
}
