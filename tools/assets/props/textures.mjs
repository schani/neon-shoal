/**
 * node textures.mjs <raw models> [--prune] [layer keys...]   Pictures of the prop library, after build.mjs.
 * Per layer, full and small (256 px): <key>.c colour (opacity in alpha for cut-outs), .n normal xy as two grey planes,
 * .m four grey planes: occlusion, roughness, metal (light let through for leaves), and paint below half / lamp above half.
 * Writes public/assets/props/t/ and src/engine/props/library.json; --prune drops files that are no longer listed.
 * Pictures are drawn again when their size or their sources change, or when named.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { reader } from './gutters.mjs';
import { avif, decode } from './images.mjs';
import { LIST } from './recipe.mjs';

const out = resolve(import.meta.dirname, '../../../public/assets/props');
const SMALL = 256;
const WORKERS = 6;
/** Raise to redraw every picture. */
const VERSION = 5;
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function oklab(r, g, b) {
  const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.026 * l + 0.7828 * m - 0.8087 * s];
}

/** Commonest colour of the non-metal surface and how much of each pixel is that paint. */
function paint(color, metal, n) {
  const lab = new Float32Array(n * 3);
  const bins = new Map();
  for (let i = 0; i < n; i++) {
    const c = oklab(...[0, 1, 2].map((k) => linear(color[i * 3 + k] / 255)));
    lab.set(c, i * 3);
    if (metal[i] > 128 || c[0] < 0.12) continue;
    const k = `${Math.round(c[0] * 7)},${Math.round(c[1] * 25)},${Math.round(c[2] * 25)}`;
    const b = bins.get(k) ?? [0, 0, 0, 0, 0, 0, 0];
    b[0] += 1 + Math.hypot(c[1], c[2]) * 14;
    b[1]++;
    for (let q = 0; q < 3; q++) b[2 + q] += c[q];
    bins.set(k, b);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  if (!top) return { mask: new Uint8Array(n), ref: [1, 1, 1] };
  const ref = [top[2] / top[1], top[3] / top[1], top[4] / top[1]];
  const mask = new Uint8Array(n);
  const mean = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(lab[i * 3 + 1] - ref[1], lab[i * 3 + 2] - ref[2]) / 0.055;
    const l = Math.max(0, Math.abs(lab[i * 3] - ref[0]) - 0.1) / 0.16;
    const m = Math.exp(-d * d - l * l) * (1 - Math.min(1, metal[i] / 128));
    mask[i] = m * 255;
    if (m > 0.6) {
      for (let k = 0; k < 3; k++) mean[k] += linear(color[i * 3 + k] / 255);
      mean[3]++;
    }
  }
  return { mask, ref: mean[3] ? mean.slice(0, 3).map((c) => +(c / mean[3]).toFixed(4)) : [1, 1, 1] };
}

function shrink(data, from, to) {
  const c = data.length / (from * from);
  const f = from / to;
  if (f === 1) return data;
  const o = Buffer.alloc(to * to * c);
  for (let y = 0; y < to; y++)
    for (let x = 0; x < to; x++)
      for (let k = 0; k < c; k++) {
        let s = 0;
        for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += data[((y * f + j) * from + x * f + i) * c + k];
        o[(y * to + x) * c + k] = Math.round(s / (f * f));
      }
  return o;
}

/** What a layer is made of, size × size: colour (with opacity), normal, [occlusion, roughness, metal], metal, paint and lamp. */
function read(l, size) {
  const { color, normal, arm, ao, rough, metal: shiny, alpha, emissive } = l.files;
  const n = size * size;
  const flat = (r, g, b) => Buffer.from(Uint8Array.from({ length: n * 3 }, (_, i) => [r, g, b][i % 3]));
  // Cut-outs bring their own ground.
  const open = reader(alpha ? null : color, size);
  const c = color ? open(color) : flat(255, 255, 255);
  const f = l.factor ?? [1, 1, 1, 1];
  if (f.slice(0, 3).some((v) => Math.abs(v - 1) > 0.001))
    for (let i = 0; i < c.length; i++) c[i] = Math.round(255 * Math.min(1, (linear(c[i] / 255) * f[i % 3]) ** (1 / 2.2)));
  const nr = normal ? open(normal) : flat(128, 128, 255);
  const a = arm ? open(arm) : flat(255, Math.round((l.rough ?? 0.5) * 255), Math.round((l.metal ?? 0) * 255));
  if (!arm)
    for (const [k, file, gain] of [[0, ao, 1], [1, rough, l.rough], [2, shiny, 1]])
      if (file) open(file, 1).forEach((v, i) => (a[i * 3 + k] = Math.min(255, v * gain)));
  // Some scans come without occlusion, or with it on a few parts only, and leave the rest of its channel black.
  let bright = 0;
  for (let i = 0; i < n; i++) if (a[i * 3] > 60) bright++;
  if (bright < n * 0.22) for (let i = 0; i < n; i++) a[i * 3] = 255;
  const metal = new Uint8Array(n);
  for (let i = 0; i < n; i++) metal[i] = a[i * 3 + 2] * (arm ? (l.metal ?? 1) : 1);
  // Leaves carry the light they let through in place of metal.
  if (l.leaf && !/_cards$/.test(l.key)) metal.fill(Math.round((l.through ?? 0.6) * 255));
  const extra = new Uint8Array(n);
  if (l.paint) {
    const p = paint(c, metal, n);
    l.ref = p.ref;
    for (let i = 0; i < n; i++) extra[i] = p.mask[i] * 0.45;
  }
  if (emissive) {
    const e = decode(emissive, size, size);
    let top = 1;
    for (let i = 0; i < n; i++) top = Math.max(top, e[i * 3], e[i * 3 + 1], e[i * 3 + 2]);
    for (let i = 0; i < n; i++) {
      const v = linear(Math.max(e[i * 3], e[i * 3 + 1], e[i * 3 + 2]) / top) ** 0.5;
      if (v > 0.08) extra[i] = 140 + v * 115;
    }
  }
  let picture = c;
  if (alpha) {
    const o = decode(alpha, size, size, 1);
    picture = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) picture.set([c[i * 3], c[i * 3 + 1], c[i * 3 + 2], o[i]], i * 4);
  }
  return { picture, nr, a, extra: Buffer.from(extra), metal: Buffer.from(metal) };
}

/** Four pictures of half the size in one, reading order. */
function join4(quarters, half) {
  const c = quarters.find(Boolean).length / (half * half);
  const o = Buffer.alloc(half * half * 4 * c);
  quarters.forEach((q, t) => {
    for (let y = 0; y < half; y++) q.copy(o, ((y + (t >> 1) * half) * 2 + (t & 1)) * half * c, y * half * c, (y + 1) * half * c);
  });
  return o;
}

function convert(l) {
  const base = join(out, 't', l.key);
  const size = l.tex;
  const quarters = l.tiles?.map((t) => read({ key: l.key, ...t }, size / 2));
  const { picture, nr, a, extra, metal } = quarters ? Object.fromEntries(Object.keys(quarters[0]).map((k) => [k, join4(quarters.map((q) => q[k]), size / 2)])) : read(l, size);
  let bytes = 0;
  for (const [edge, tail, q] of [[size, '', [48, 48, 48]], [SMALL, '.s', [50, 50, 50]]]) {
    if (edge > size) continue;
    const [p, m, g, x, mt] = [shrink(picture, size, edge), shrink(nr, size, edge), shrink(a, size, edge), shrink(extra, size, edge), shrink(metal, size, edge)];
    const planes = (count, at) => {
      const d = Buffer.alloc(edge * edge * count);
      for (let y = 0; y < edge; y++) for (let k = 0; k < count; k++) for (let i = 0; i < edge; i++) d[(y * count + k) * edge + i] = at(y * edge + i, k);
      return d;
    };
    bytes += avif(`${base}.c${tail}.avif`, p, edge, edge, q[0]);
    bytes += avif(`${base}.n${tail}.avif`, planes(2, (i, k) => m[i * 3 + k]), edge * 2, edge, q[1]);
    bytes += avif(`${base}.m${tail}.avif`, planes(4, (i, k) => (k < 2 ? g[i * 3 + k] : k === 2 ? mt[i] : x[i])), edge * 4, edge, q[2]);
  }
  return { key: l.key, ref: l.ref, bytes };
}

if (!isMainThread) {
  parentPort.on('message', (l) => parentPort.postMessage(convert(l)));
} else {
  await main();
}

async function main() {
  const [, , raw, ...only] = process.argv;
  mkdirSync(join(out, 't'), { recursive: true });
  const cache = join(raw, '../layers.json');
  const state = JSON.parse(readFileSync(cache, 'utf8'));
  const all = [...state.solid, ...state.cut];
  const save = () => writeFileSync(cache, JSON.stringify(state, null, 1));
  const kept = (l) => l.done === sign(l) && ['c', 'n', 'm'].every((k) => existsSync(join(out, 't', `${l.key}.${k}.avif`)) && existsSync(join(out, 't', `${l.key}.${k}.s.avif`)));
  const sign = (l) => JSON.stringify([VERSION, l.tex, l.files, l.factor, l.paint ? 1 : 0, ...(l.key.startsWith('kit_') ? [l.rough, l.metal] : []), ...(l.tiles ?? [])]);
  const queue = all.filter((l) => only.includes(l.key) || !kept(l));
  let total = 0;
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, queue.length) }, () => new Promise((done, fail) => {
      const w = new Worker(import.meta.filename);
      const next = () => {
        const l = queue.shift();
        if (l) w.postMessage(l);
        else void w.terminate().then(done);
      };
      w.on('error', fail);
      w.on('message', ({ key, ref, bytes }) => {
        const l = all.find((e) => e.key === key);
        Object.assign(l, { done: sign(l), ...(ref && { ref }) });
        total += bytes;
        console.log(key.padEnd(44), l.tex, `${Math.round(bytes / 1024)}K`, ref ? `paint ${ref}` : '');
        save();
        next();
      });
      next();
    })),
  );

  const layer = (l) => ({ key: l.key, size: l.tex, ...(l.ref && { paint: l.ref }), ...(l.lamp && { lamp: l.lamp.map((c) => +c.toFixed(3)) }) });
  const models = Object.fromEntries(LIST.filter((e) => state.models[e.name]).map((e) => [e.name, state.models[e.name]]));
  const rows = (o) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
  writeFileSync(join(import.meta.dirname, '../../../src/engine/props/library.json'), `{"solid":${JSON.stringify(state.solid.map(layer))},\n"cut":${JSON.stringify(state.cut.map(layer))},\n"models":{\n${rows(models)}\n}}\n`);
  const size = (l) => ['c', 'n', 'm'].reduce((s, k) => s + ['', '.s'].reduce((q, t) => q + (existsSync(join(out, 't', `${l.key}.${k}${t}.avif`)) ? statSync(join(out, 't', `${l.key}.${k}${t}.avif`)).size : 0), 0), 0);
  const pictures = all.reduce((s, l) => s + size(l), 0);
  const used = Object.entries(models).flatMap(([n, m]) => [`${n}.${m.hash}.bin`, `${n}.${m.hash}.fine.bin`]);
  if (only.includes('--prune')) {
    const keys = new Set(all.map((l) => l.key));
    for (const f of readdirSync(join(out, 'm'))) if (!used.includes(f)) rmSync(join(out, 'm', f));
    for (const f of readdirSync(join(out, 't'))) if (!keys.has(f.replace(/\.[cnm](\.s)?\.avif$/, ''))) rmSync(join(out, 't', f));
  }
  const mesh = used.reduce((s, f) => s + (existsSync(join(out, 'm', f)) ? statSync(join(out, 'm', f)).size : 0), 0);
  console.log(`${Object.keys(models).length} models ${(mesh / 1e6).toFixed(1)} MB, ${state.solid.length} + ${state.cut.length} layers ${(pictures / 1e6).toFixed(1)} MB (${(total / 1e6).toFixed(1)} new)`);
}
