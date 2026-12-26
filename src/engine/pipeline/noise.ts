import { DataTexture, LinearFilter, type MagnificationTextureFilter, NearestFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import type { N } from '../nodes';
import { ivec2, texture, uniform } from './tsl';

const SIZE = 128;

const picture = (name: string, size: number, filter: MagnificationTextureFilter): DataTexture => {
  const t = new DataTexture(new Uint8Array(size * size * 4), size, size, RGBAFormat, UnsignedByteType);
  t.name = name;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = filter;
  t.needsUpdate = true;
  return t;
};
const pictures = [picture('Blue noise', SIZE, NearestFilter), picture('Grain', 256, LinearFilter)] as const;

/** Fills the pictures below, which takes a tenth of a second, where nothing waits for it. */
export const drawNoise = (): Promise<void> =>
  new Promise((done, fail) => {
    const worker = new Worker(new URL('./noise.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<Uint8Array[]>) => {
      pictures.forEach((t, i) => {
        t.image.data!.set(data[i]!);
        t.needsUpdate = true;
      });
      worker.terminate();
      done();
    };
  });

const blue: N = texture(pictures[0]);
/** Index of the current sub-frame; advances the noise so temporal accumulation converges. */
export const noiseFrame: N = uniform(0);

/** Four independent blue-noise values in 0..1 at an integer pixel, changing every frame along the golden ratio. */
export const noiseAt = (pixel: N): N => blue.load(ivec2(pixel).bitAnd(SIZE - 1)).add(noiseFrame.mul(0.61803398875)).fract();

export const grain: N = texture(pictures[1]);
