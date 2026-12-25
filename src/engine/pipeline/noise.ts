import { DataTexture, LinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import type { N } from '../nodes';
import { ivec2, texture, uniform } from './tsl';

const SIZE = 128;

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White noise pushed towards blue: repeatedly remove low frequencies, then restore the uniform histogram by rank. */
function blueNoise(): DataTexture {
  const n = SIZE * SIZE;
  const mask = SIZE - 1;
  const out = new Uint8Array(n * 4);
  const kernel = [0.06, 0.24, 0.4, 0.24, 0.06];
  const order = new Uint32Array(n);
  for (let ch = 0; ch < 4; ch++) {
    const rnd = random(1337 + ch * 7919);
    let v = Float32Array.from({ length: n }, rnd);
    for (let pass = 0; pass < 5; pass++) {
      const h = new Float32Array(n);
      const b = new Float32Array(n);
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) for (let k = 0; k < 5; k++) h[y * SIZE + x]! += v[y * SIZE + ((x + k - 2) & mask)]! * kernel[k]!;
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) for (let k = 0; k < 5; k++) b[y * SIZE + x]! += h[((y + k - 2) & mask) * SIZE + x]! * kernel[k]!;
      const d = new Float32Array(n);
      for (let i = 0; i < n; i++) d[i] = v[i]! - b[i]!;
      for (let i = 0; i < n; i++) order[i] = i;
      order.sort((i, j) => d[i]! - d[j]!);
      v = new Float32Array(n);
      for (let r = 0; r < n; r++) v[order[r]!] = (r + 0.5) / n;
    }
    for (let i = 0; i < n; i++) out[i * 4 + ch] = Math.floor(v[i]! * 256);
  }
  const t = new DataTexture(out, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  t.name = 'Blue noise';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Silver grain: noise with neither pixels nor clouds in it. Channels share most of their pattern. Mean 0.5, deviation 0.16. */
function silver(): DataTexture {
  const size = 256;
  const n = size * size;
  const rnd = random(4242);
  const layer = (): Float32Array => {
    const white = Float32Array.from({ length: n }, () => rnd() + rnd() + rnd() + rnd() - 2);
    const soft = (src: Float32Array, sigma: number): Float32Array => {
      const reach = Math.ceil(sigma * 2.5);
      const kernel = Array.from({ length: reach * 2 + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)));
      const total = kernel.reduce((a, b) => a + b);
      const pass = (from: Float32Array, dx: number, dy: number): Float32Array =>
        from.map((_, i) => kernel.reduce((sum, w, k) => sum + w * from[(((i >> 8) + (k - reach) * dy) & 255) * size + (((i & 255) + (k - reach) * dx) & 255)]!, 0) / total);
      return pass(pass(src, 1, 0), 0, 1);
    };
    const fine = soft(white, 0.75);
    const broad = soft(white, 2.6);
    const out = fine.map((v, i) => v - broad[i]!);
    const deviation = Math.sqrt(out.reduce((a, v) => a + v * v, 0) / n);
    return out.map((v) => v / deviation);
  };
  const common = layer();
  const out = new Uint8Array(n * 4).fill(255);
  for (let ch = 0; ch < 3; ch++) layer().forEach((v, i) => (out[i * 4 + ch] = Math.min(255, Math.max(0, 128 + (common[i]! * 0.85 + v * 0.53) * 41))));
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType);
  t.name = 'Grain';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const blue: N = texture(blueNoise());
/** Index of the current sub-frame; advances the noise so temporal accumulation converges. */
export const noiseFrame: N = uniform(0);

/** Four independent blue-noise values in 0..1 at an integer pixel, changing every frame along the golden ratio. */
export const noiseAt = (pixel: N): N => blue.load(ivec2(pixel).bitAnd(SIZE - 1)).add(noiseFrame.mul(0.61803398875)).fract();

export const grain: N = texture(silver());
