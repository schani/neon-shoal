import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { ADVERT_LAYERS, ADVERT_SIZE } from './adverts';
import { PAGES } from './letters';
import { SIGN_SIZE } from './pack';
import { SIGN_LAYERS } from './signs';

/** Artwork of every sign with its light, the relief of letters, tubes and sheet metal with the alphabets behind it, and the pictures of the LED walls. */
export class SignTextures {
  readonly art: ExternalTexture;
  readonly relief: ExternalTexture;
  readonly film: ExternalTexture;
  /** Resolves when every sign can be read. */
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const art = new TextureArray(renderer, { label: 'signs', kind: 'color', size: SIGN_SIZE, layers: SIGN_LAYERS, flipY: true, glow: true, bare: true });
    const relief = new TextureArray(renderer, { label: 'sign relief', kind: 'mask', size: SIGN_SIZE / 2, layers: SIGN_LAYERS + PAGES.length, flipY: true, planes: 4, bare: true, fixed: true });
    const film = new TextureArray(renderer, { label: 'adverts', kind: 'color', size: ADVERT_SIZE, layers: ADVERT_LAYERS, bare: true, fixed: true });
    this.film = film.map;
    this.art = art.map;
    this.relief = relief.map;
    const load = (t: TextureArray, folder: string, file: number | string, priority: number, layer = Number(file), planes?: number) =>
      t.load(layer, { small: `/assets/windows/${folder}/${file}.s.webp`, full: `/assets/windows/${folder}/${file}.webp`, planes }, priority);
    const each = (n: number, go: (layer: number) => Promise<void>) => Array.from({ length: n }, (_, i) => go(i));
    this.ready = Promise.all([
      ...each(SIGN_LAYERS, (i) => load(art, 'signs', i, 10 + i)),
      ...each(SIGN_LAYERS, (i) => load(relief, 'relief', i, 40 + i)),
      ...PAGES.map((page, i) => load(relief, 'letters', page, 10 + i, SIGN_LAYERS + i, 1)),
      ...each(ADVERT_LAYERS, (i) => load(film, 'adverts', i, 50 + i)),
    ]).then(() => {});
  }
}
