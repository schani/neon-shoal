import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { ADVERT_LAYERS, ADVERT_SIZE } from './adverts';
import { SIGN_SIZE } from './pack';
import { SIGN_LAYERS } from './signs';

/** Metres that a sheet of signs is wide, and an LED wall. */
const SHEET = 8;
const WALL = 6;

/** Artwork of every sign with its light, the relief of letters, tubes and sheet metal, and the pictures of the LED walls. */
export class SignTextures {
  readonly art: ExternalTexture;
  readonly relief: ExternalTexture;
  readonly film: ExternalTexture;
  private readonly arrays: readonly TextureArray[];

  constructor(renderer: WebGPURenderer) {
    const art = new TextureArray(renderer, { label: 'signs', kind: 'color', size: SIGN_SIZE, layers: SIGN_LAYERS, flipY: true, glow: true, bare: true, counted: true });
    const relief = new TextureArray(renderer, { label: 'sign relief', kind: 'mask', size: SIGN_SIZE / 2, layers: SIGN_LAYERS, flipY: true, planes: 4, bare: true, fixed: true, counted: true });
    const film = new TextureArray(renderer, { label: 'adverts', kind: 'color', size: ADVERT_SIZE, layers: ADVERT_LAYERS, bare: true, fixed: true, counted: true });
    this.film = film.map;
    this.art = art.map;
    this.relief = relief.map;
    this.arrays = [art, relief, film];
    const load = (t: TextureArray, folder: string, layers: number) => {
      for (let i = 0; i < layers; i++) t.load(i, { small: `/assets/windows/${folder}/${i}.s.webp`, full: `/assets/windows/${folder}/${i}.webp` }).catch((e: unknown) => console.warn(e));
    };
    load(art, 'signs', SIGN_LAYERS);
    load(relief, 'relief', SIGN_LAYERS);
    load(film, 'adverts', ADVERT_LAYERS);
  }

  /** A metre of the closest sign and of the closest LED wall cover this many pixels on the screen. */
  see(sign: number, wall: number): void {
    const [art, relief, film] = this.arrays;
    for (let i = 0; i < SIGN_LAYERS; i++) for (const t of [art!, relief!]) t.see(i, sign * SHEET);
    for (let i = 0; i < ADVERT_LAYERS; i++) film!.see(i, wall * WALL);
  }
}
