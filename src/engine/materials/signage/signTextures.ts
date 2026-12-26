import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { TextureArray } from '../../textures/textureArray';
import { gpuDevice } from '../bake';
import { ADVERT_LAYERS, ADVERT_SIZE } from './adverts';
import { neonField } from './figureField';
import { PAGES } from './letters';
import { SIGN_SIZE } from './pack';
import { SIGN_LAYERS } from './signs';

/** Metres that a sheet of signs is wide, and a picture on an LED wall. */
const SHEET = 8;
const WALL = 8;

/** Artwork of every sign with its light, the relief of letters, tubes and sheet metal with the alphabets behind it, the pictures of the LED walls, and the tubes of neon figures. */
export class SignTextures {
  readonly art: ExternalTexture;
  readonly relief: ExternalTexture;
  readonly film: ExternalTexture;
  readonly neon: ExternalTexture;
  readonly ready: Promise<void>;
  private readonly arrays: readonly TextureArray[];

  constructor(renderer: WebGPURenderer) {
    const art = new TextureArray(renderer, { label: 'signs', kind: 'color', size: SIGN_SIZE, layers: SIGN_LAYERS, flipY: true, glow: true, bare: true, counted: true });
    const relief = new TextureArray(renderer, { label: 'sign relief', kind: 'mask', size: SIGN_SIZE / 2, layers: SIGN_LAYERS + PAGES.length, flipY: true, planes: 4, bare: true, fixed: true, counted: true });
    const film = new TextureArray(renderer, { label: 'adverts', kind: 'color', size: ADVERT_SIZE, layers: ADVERT_LAYERS, bare: true, counted: true });
    ({ map: this.neon, ready: this.ready } = neonField(gpuDevice(renderer)));
    this.film = film.map;
    this.art = art.map;
    this.relief = relief.map;
    this.arrays = [art, relief, film];
    const load = (t: TextureArray, file: string, layer: number, across?: number, planes?: number) =>
      void t.load(layer, { small: `${import.meta.env.BASE_URL}assets/windows/${file}.s.webp`, across, full: `${import.meta.env.BASE_URL}assets/windows/${file}.webp`, planes }).catch((e: unknown) => console.warn(e));
    for (let i = 0; i < SIGN_LAYERS; i++) {
      load(art, `signs/${i}`, i, 512);
      load(relief, `relief/${i}`, i);
    }
    PAGES.forEach((page, i) => load(relief, `letters/${page}`, SIGN_LAYERS + i, 512, 1));
    for (let i = 0; i < ADVERT_LAYERS; i++) load(film, `films/${i}`, i, 128);
  }

  /** A metre of the closest sign and of the closest LED wall cover this many pixels on the screen. */
  see(sign: number, wall: number): void {
    const [art, relief, film] = this.arrays;
    for (let i = 0; i < SIGN_LAYERS; i++) art!.see(i, sign * SHEET);
    for (let i = 0; i < SIGN_LAYERS + PAGES.length; i++) relief!.see(i, sign * SHEET);
    for (let i = 0; i < ADVERT_LAYERS; i++) film!.see(i, wall * WALL);
  }
}
