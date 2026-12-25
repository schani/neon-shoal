import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { ADVERT_LAYERS, ADVERT_SIZE } from './adverts';
import { SIGN_SIZE } from './pack';
import { SIGN_LAYERS } from './signs';

/** Artwork of every sign with its light, the relief of letters, tubes and sheet metal, and the pictures of the LED walls. */
export class SignTextures {
  readonly art: ExternalTexture;
  readonly relief: ExternalTexture;
  readonly film: ExternalTexture;
  /** Resolves when every sign can be read. */
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const art = new TextureArray(renderer, { label: 'signs', kind: 'color', size: SIGN_SIZE, layers: SIGN_LAYERS, flipY: true, glow: true, bare: true });
    const relief = new TextureArray(renderer, { label: 'sign relief', kind: 'mask', size: SIGN_SIZE / 2, layers: SIGN_LAYERS, flipY: true, planes: 4, bare: true, fixed: true });
    const film = new TextureArray(renderer, { label: 'adverts', kind: 'color', size: ADVERT_SIZE, layers: ADVERT_LAYERS, bare: true, fixed: true });
    this.film = film.map;
    this.art = art.map;
    this.relief = relief.map;
    const load = (t: TextureArray, folder: string, layer: number, priority: number) =>
      t.load(layer, { small: `/assets/windows/${folder}/${layer}.s.webp`, full: `/assets/windows/${folder}/${layer}.webp` }, priority);
    const each = (n: number, go: (layer: number) => Promise<void>) => Array.from({ length: n }, (_, i) => go(i));
    this.ready = Promise.all([
      ...each(SIGN_LAYERS, (i) => load(art, 'signs', i, 10 + i)),
      ...each(SIGN_LAYERS, (i) => load(relief, 'relief', i, 40 + i)),
      ...each(ADVERT_LAYERS, (i) => load(film, 'adverts', i, 50 + i)),
    ]).then(() => {});
  }
}
