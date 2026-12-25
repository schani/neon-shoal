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

/** Smudges and dust on the front element. */
function lensDirt(): DataTexture {
  const size = 256;
  const f = new Float32Array(size * size);
  const rnd = random(4242);
  for (let i = 0; i < 260; i++) {
    const r = 2 + rnd() ** 3 * 26;
    const cx = rnd() * size;
    const cy = rnd() * size;
    const a = (0.05 + rnd() * 0.3) / (1 + r * 0.08);
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d > 1) continue;
        f[(y & 255) * size + (x & 255)]! += a * (0.6 + 0.4 * d) * Math.min(1, (1 - d) * 4);
      }
  }
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < f.length; i++) out.fill(Math.min(255, f[i]! * 255), i * 4, i * 4 + 4);
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType);
  t.name = 'Lens dirt';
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

export const dirt: N = texture(lensDirt());
