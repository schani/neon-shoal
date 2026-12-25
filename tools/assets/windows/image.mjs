import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Radiance .hdr → linear RGB floats. */
export function readHdr(path) {
  const b = readFileSync(path);
  let at = 0;
  const line = () => {
    const e = b.indexOf(10, at);
    const s = b.toString('latin1', at, e);
    at = e + 1;
    return s;
  };
  while (line() !== '');
  const [, h, w] = line().match(/-Y (\d+) \+X (\d+)/).map(Number);
  const data = new Float32Array(w * h * 3);
  const row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (b[at] !== 2 || b[at + 1] !== 2 || ((b[at + 2] << 8) | b[at + 3]) !== w) throw new Error(`${path}: only run-length encoded files`);
    at += 4;
    for (let c = 0; c < 4; c++)
      for (let x = 0; x < w; ) {
        const n = b[at++];
        if (n > 128) {
          row.fill(b[at++], c * w + x, c * w + x + n - 128);
          x += n - 128;
        } else {
          row.set(b.subarray(at, at + n), c * w + x);
          at += n;
          x += n;
        }
      }
    for (let x = 0; x < w; x++) {
      const e = row[w * 3 + x] ? 2 ** (row[w * 3 + x] - 136) : 0;
      for (let c = 0; c < 3; c++) data[(y * w + x) * 3 + c] = row[c * w + x] * e;
    }
  }
  return { w, h, data };
}

/** 8-bit RGB or RGBA pixels → WebP. Written beside the target first, then renamed. */
export function writeWebp(path, w, h, pixels, { q = 82, alphaQ = 80, lossless = false } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const alpha = pixels.length === w * h * 4;
  const pam = `${path}.pam`;
  const tmp = `${path}.tmp`;
  writeFileSync(pam, Buffer.concat([Buffer.from(`P7\nWIDTH ${w}\nHEIGHT ${h}\nDEPTH ${alpha ? 4 : 3}\nMAXVAL 255\nTUPLTYPE ${alpha ? 'RGB_ALPHA' : 'RGB'}\nENDHDR\n`), pixels]));
  const r = spawnSync('cwebp', ['-quiet', '-mt', '-m', '6', '-sharp_yuv', '-exact', ...(lossless ? ['-lossless'] : ['-q', `${q}`, '-alpha_q', `${alphaQ}`]), pam, '-o', tmp]);
  rmSync(pam);
  if (r.status) throw new Error(`${path}: ${r.stderr}`);
  renameSync(tmp, path);
}

/** Halve an 8-bit image by box filter, `times` times. */
export function shrink(w, h, pixels, times = 1) {
  const n = pixels.length / (w * h);
  for (; times > 0; times--) {
    const [hw, hh] = [w >> 1, h >> 1];
    const out = Buffer.alloc(hw * hh * n);
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < hw; x++)
        for (let c = 0; c < n; c++) {
          const i = (y * 2 * w + x * 2) * n + c;
          out[(y * hw + x) * n + c] = (pixels[i] + pixels[i + n] + pixels[i + w * n] + pixels[i + w * n + n] + 2) >> 2;
        }
    [w, h, pixels] = [hw, hh, out];
  }
  return { w, h, pixels };
}
