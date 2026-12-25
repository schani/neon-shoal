import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { ROOMS } from './roomList';

/**
 * What stands, hangs and sticks near a pane, one layer each. sheer, curtain: 2.4 m wide, grey is light let through. dust: grey is dust,
 * alpha dried drops. beads: grey is the height of the water. plants, sill, stock: four cut-outs. people: eight.
 */
export const PANES = ['sheer', 'curtain', 'dust', 'beads', 'plants', 'sill', 'stock', 'people'] as const;
export const paneLayer = (name: (typeof PANES)[number]): number => PANES.indexOf(name);

/** Photographs behind and on the glass. */
export class WindowTextures {
  readonly rooms: ExternalTexture;
  readonly panes: ExternalTexture;
  /** Resolves when every layer can be seen. */
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const rooms = new TextureArray(renderer, { label: 'rooms', kind: 'color', size: 1024, layers: ROOMS.length, anisotropy: 2 });
    const panes = new TextureArray(renderer, { label: 'panes', kind: 'color', size: 1024, layers: PANES.length, anisotropy: 4 });
    this.rooms = rooms.map;
    this.panes = panes.map;
    const load = (t: TextureArray, layer: number, name: string) => t.load(layer, { small: `/assets/windows/${name}.s.webp`, full: `/assets/windows/${name}.webp` }, 20 + layer);
    this.ready = Promise.all([...ROOMS.map((_, i) => load(rooms, i, `rooms/${i}`)), ...PANES.map((p, i) => load(panes, i, `panes/${p}`))]).then(() => {});
  }
}
