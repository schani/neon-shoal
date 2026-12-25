/** Picture files in and out through ffmpeg, cwebp and avifenc, as plain byte arrays. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Pipes stall now and then on a busy machine, hence the second and third try. */
const run = (cmd, args, input, tries = 3) => {
  const r = spawnSync(cmd, args, { input, maxBuffer: 1 << 29, timeout: 45_000 });
  if (r.error && tries > 1) return run(cmd, args, input, tries - 1);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};

/** Decode to w × h with 1 (grey) or 3 (rgb) bytes per pixel. */
export const decode = (file, w, h, channels = 3) =>
  run('ffmpeg', ['-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', channels === 1 ? 'gray' : 'rgb24', '-']);

/** Write rgb, rgba or grey bytes as PNG. */
export function png(file, data, w, h) {
  mkdirSync(dirname(file), { recursive: true });
  const n = data.length / (w * h);
  const format = n === 1 ? 'gray' : n === 3 ? 'rgb24' : 'rgba';
  run('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', format, '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1', file], data);
}

/** Write bytes as WebP. Alpha is kept exact enough for cut-outs, colour under it is preserved. */
export function webp(file, data, w, h, quality) {
  mkdirSync(dirname(file), { recursive: true });
  const n = data.length / (w * h);
  let body = data;
  if (n === 1) {
    body = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) body.fill(data[i], i * 3, i * 3 + 3);
  }
  const head = n === 4 ? `P7\nWIDTH ${w}\nHEIGHT ${h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n` : `P6\n${w} ${h}\n255\n`;
  const out = run('cwebp', ['-quiet', '-q', String(quality), '-m', '5', '-sharp_yuv', '-exact', '-alpha_q', '60', '-o', '-', '--', '-'], Buffer.concat([Buffer.from(head), body]));
  writeFileSync(`${file}.tmp`, out);
  renameSync(`${file}.tmp`, file);
  return out.length;
}

/** Write rgb, rgba or grey bytes as AVIF, grey ones without colour planes. */
export function avif(file, data, w, h, quality) {
  mkdirSync(dirname(file), { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), 'props-'));
  const from = join(dir, 'a.png');
  png(from, data, w, h);
  run('avifenc', ['-s', '5', '-j', '2', '-q', String(quality), '--qalpha', '60', '-y', data.length === w * h ? '400' : '420', from, `${file}.tmp`]);
  rmSync(dir, { recursive: true });
  renameSync(`${file}.tmp`, file);
  return statSync(file).size;
}
