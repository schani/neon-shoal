/**
 * node build.mjs <raw models> [names...]   Geometry of the prop library; without names, layers are numbered anew.
 * Writes public/assets/props/m/<name>.<hash>.bin (coarse levels) and .fine.bin, and <raw>/../layers.json, the work list of textures.mjs.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bake } from './bake.mjs';
import { FAR } from './far.mjs';
import { compact, isCut, KIND, levels, pack, simplify, weld } from './lods.mjs';
import { HALF, material, quarter } from './materials.mjs';
import { build as buildCode } from './models.mjs';
import { place } from './place.mjs';
import { LIST } from './recipe.mjs';
import { heap } from './heap.mjs';
import { tree } from './trees.mjs';

const [, , raw, ...only] = process.argv;
const out = resolve(import.meta.dirname, '../../../public/assets/props');
mkdirSync(join(out, 'm'), { recursive: true });
const cache = join(raw, '../layers.json');
const none = { solid: [], cut: [], models: {} };
const before = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : none;
const state = only.length ? before : none;

/** Layer index of a material in its texture array; it stays the same when single models are built again. */
function layerOf(m, e) {
  if (m.kind === KIND.glass) return 0;
  const list = m.cut ? state.cut : state.solid;
  let at = list.findIndex((l) => l.key === m.key);
  if (at < 0) {
    const { done, ref } = before[m.cut ? 'cut' : 'solid'].find((l) => l.key === m.key) ?? {};
    at = list.push({ key: m.key, done, ref }) - 1;
  }
  const l = list[at];
  if (m.tile !== undefined) {
    (l.tiles ??= [])[m.tile] = { files: { ...m.files }, factor: m.factor, metal: m.metal, rough: m.rough };
    l.tex = 512;
    return at;
  }
  Object.assign(l, { files: { ...m.files }, factor: m.factor, metal: m.metal, rough: m.rough, tex: m.tex ?? (HALF.has(m.key) ? 512 : Math.max(l.tex ?? 0, e.tex ?? 512)), paint: m.paint ?? (l.paint || e.paint || 0), lamp: m.lamp ?? l.lamp, leaf: m.kind === KIND.leaf });
  return at;
}

const write = (file, data) => {
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
};

for (const e of LIST) {
  if (only.length && !only.includes(e.name)) continue;
  const t0 = performance.now();
  if (e.tree) {
    save(e, tree(raw, e, layerOf), t0);
    continue;
  }
  let parts;
  let g;
  if (e.source === 'code') parts = buildCode(raw, e.name);
  else {
    g = place(raw, e);
    if (e.heap) parts = heap(g, e);
    else parts = g.parts;
    parts = parts.map((s) => {
      const m = material(raw, e.source, g.materials[s.material], e.leaf);
      return { ...s, material: m, uv: m.tile === undefined || e.bake ? s.uv : quarter(s.uv, m.tile) };
    });
  }
  if (e.bake) {
    const { material: m, dress } = bake(raw, e, parts);
    save(e, { solid: dress(layerOf(m, e)) }, t0);
    continue;
  }
  const streams = { solid: [], cut: [] };
  const layered = (s) => ({ ...s, layer: layerOf(s.material, e), kind: s.material.kind });
  for (const s of parts) streams[isCut(s.material.kind) ? 'cut' : 'solid'].push({ ...layered(s), bend: s.bend ?? (s.material.kind === KIND.leaf ? bend(s, parts) : undefined) });
  const budget = e.tris ?? 6000;
  const total = parts.reduce((s, q) => s + q.index.length / 3, 0);
  const packed = {};
  for (const [k, list] of Object.entries(streams)) {
    if (!list.length) continue;
    const share = list.reduce((s, q) => s + q.index.length / 3, 0) / total;
    packed[k] = levels(weld(list), Math.max(60, Math.round(budget * share)), { foliage: k === 'cut' && list.some((q) => q.kind === KIND.leaf), last: e.last ?? (e.source.startsWith('modular') ? 90 : 110) });
  }
  const far = (FAR[e.name]?.(raw, e, g) ?? []).map(({ error, parts }) => ({ ...weld(parts.map(layered)), error }));
  if (far.length) {
    packed.solid.splice(-far.length, far.length, ...far);
    // Wire guards belong to the levels before.
    if (packed.cut) packed.cut = [packed.cut[0], compact(simplify(packed.cut[0], packed.cut[0].index.length / 6)), { v: new Float32Array(0), index: new Uint32Array(0), error: far[0].error }];
  }
  save(e, packed, t0);
}
for (const n of Object.keys(state.models)) if (!LIST.some((e) => e.name === n)) delete state.models[n];
write(cache, JSON.stringify(state, null, 1));

function save(e, streams, t0) {
  const { coarse, fine, info } = pack(streams);
  const hash = createHash('md5').update(coarse).update(fine).digest('hex').slice(0, 6);
  write(join(out, 'm', `${e.name}.${hash}.bin`), coarse);
  if (fine.length) write(join(out, 'm', `${e.name}.${hash}.fine.bin`), fine);
  state.models[e.name] = { hash, ...info };
  const tris = ['solid', 'cut'].filter((k) => info[k]).map((k) => `${k} ${info[k].map((l) => `${l[1] / 3}@${(l[2] * 1000).toFixed(1)}`).join(' ')}`);
  console.log(e.name.padEnd(24), `${(coarse.length / 1024).toFixed(0)}+${(fine.length / 1024).toFixed(0)}K`.padStart(8), tris.join(' | '), `${((performance.now() - t0) / 1000).toFixed(1)}s`);
}

/** Wind: 0 at the root, 1 at the outermost leaves. */
function bend(s, parts) {
  let [lo, hi] = [Infinity, -Infinity];
  for (const q of parts)
    for (let i = 1; i < q.position.length; i += 3) {
      lo = Math.min(lo, q.position[i]);
      hi = Math.max(hi, q.position[i]);
    }
  const h = Math.max(0.2, hi - lo);
  return Float32Array.from({ length: s.position.length / 3 }, (_, i) => Math.min(1, Math.max(0, (s.position[i * 3 + 1] - lo) / h) * 0.7 + (Math.hypot(s.position[i * 3], s.position[i * 3 + 2]) / h) * 0.6));
}
