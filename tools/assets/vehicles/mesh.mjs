/** Solids to triangles by way of net.c, and triangles to fewer triangles. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as file } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Program } from './sdf.mjs';
import { tape } from './tape.mjs';

/** The compiled net.c, kept between runs. */
function tool() {
  const source = file(import.meta.dirname, 'net.c');
  const path = file(tmpdir(), `net-${createHash('sha1').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
  if (!existsSync(path)) execFileSync('cc', ['-O3', '-fno-math-errno', '-o', path, source, '-lm'], { stdio: 'inherit' });
  return path;
}

/** A set of solids ready for cutting. */
export class Mill {
  constructor(solids) {
    this.dir = mkdtempSync(file(tmpdir(), 'mill-'));
    const parts = solids.flatMap((s) => {
      const e = new Program();
      const d = e.of(s, 'x', 'y', 'z');
      const { length, data } = tape(e.lines, d);
      return [Buffer.from(new Int32Array([length]).buffer), data];
    });
    writeFileSync(file(this.dir, 'tapes'), Buffer.concat([Buffer.from(new Int32Array([solids.length]).buffer), ...parts]));
  }

  run(mode, input) {
    const [a, b] = [file(this.dir, 'in'), file(this.dir, 'out')];
    writeFileSync(a, input);
    execFileSync(tool(), [mode, file(this.dir, 'tapes'), a, b], { stdio: 'inherit' });
    return readFileSync(b);
  }

  /** Triangles per job of { solid, h, bounds: [x0, y0, z0, x1, y1, z1] }. */
  meshes(jobs) {
    const input = Buffer.alloc(jobs.length * 32);
    jobs.forEach(({ solid, h, bounds }, i) => {
      input.writeInt32LE(solid, i * 32);
      [h, ...bounds].forEach((v, k) => input.writeFloatLE(v, i * 32 + 4 + k * 4));
    });
    const { buffer, byteOffset } = this.run('mesh', input);
    let at = byteOffset;
    const take = (Type, n) => {
      const a = new Type(buffer.slice(at, at + n * 4));
      at += n * 4;
      return a;
    };
    return jobs.map(() => {
      const [v, t] = take(Uint32Array, 2);
      return { position: take(Float32Array, v * 3), normal: take(Float32Array, v * 3), index: take(Uint32Array, t * 3) };
    });
  }

  /** Openness, sharpness and hollowness of a solid at the vertices of each mesh, three numbers each. */
  wear(solid, meshes) {
    const parts = meshes.flatMap((m) => [Buffer.from(new Int32Array([solid, m.position.length / 3]).buffer), Buffer.from(m.position.buffer, m.position.byteOffset, m.position.byteLength), Buffer.from(m.normal.buffer, m.normal.byteOffset, m.normal.byteLength)]);
    const { buffer, byteOffset } = this.run('wear', Buffer.concat(parts));
    let at = byteOffset;
    return meshes.map((m) => {
      const a = new Float32Array(buffer.slice(at, at + m.position.length * 4));
      at += m.position.length * 4;
      return a;
    });
  }

  /** Points carried along `dir` until they meet the solid: { position, normal } for each list. */
  drop(lists) {
    const { buffer, byteOffset } = this.run('drop', Buffer.concat(lists.flatMap(({ solid, position, dir }) => [new Int32Array([solid, position.length / 3]), position, dir].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)))));
    let at = byteOffset;
    return lists.map(({ position }) => {
      const [p, n] = [0, 1].map((i) => new Float32Array(buffer.slice(at + i * position.length * 4, at + (i + 1) * position.length * 4)));
      at += position.length * 8;
      return { position: p, normal: n };
    });
  }

  close() {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

/** Drop vertices nobody uses. */
export function compact(m) {
  const map = new Int32Array(m.position.length / 3).fill(-1);
  let n = 0;
  const index = m.index.map((i) => (map[i] < 0 ? (map[i] = n++) : map[i]));
  const out = { index };
  for (const [k, a] of Object.entries(m)) {
    if (k === 'index' || !ArrayBuffer.isView(a)) continue;
    const size = a.length / map.length;
    const b = new a.constructor(n * size);
    map.forEach((to, from) => {
      if (to >= 0) for (let c = 0; c < size; c++) b[to * size + c] = a[from * size + c];
    });
    out[k] = b;
  }
  return out;
}

await MeshoptSimplifier.ready;
/** Fewer triangles: at most `error` metres off, with a normal that is wrong by 1 counting as `bend` metres. No error: as it is. */
export function thin(m, error, bend) {
  if (!m.index.length || !error) return m;
  const size = m.wear ? 6 : 3;
  const n = m.position.length / 3;
  const attr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) {
    attr.set(m.normal.subarray(i * 3, i * 3 + 3), i * size);
    if (size > 3) attr.set(m.wear.subarray(i * 4, i * 4 + 3), i * size + 3);
  }
  const weights = [bend, bend, bend, bend * 0.35, bend * 0.2, bend * 0.35].slice(0, size);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.position, 3, attr, size, weights, null, 0, error, ['ErrorAbsolute', 'Prune']);
  return compact({ ...m, index });
}

/**
 * Splits long edges `reach` metres from the end with more wear on it, so that the dirt of a panel gap is not smeared over
 * the whole panel. New vertices come after the old ones and still need their wear.
 */
export function refine(m, reach) {
  const count = m.position.length / 3;
  const worn = (i) => 1 - m.wear[i * 4] + m.wear[i * 4 + 1] + m.wear[i * 4 + 2];
  const [position, normal, uv, index] = [[...m.position], [...m.normal], [...m.uv], []];
  const cut = new Map();
  /** The vertex an edge is split at, or -1. */
  const split = (a, b) => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    if (cut.has(key)) return cut.get(key);
    let at = -1;
    const [from, to] = worn(a) > worn(b) ? [a, b] : [b, a];
    const l = Math.hypot(...[0, 1, 2].map((c) => m.position[a * 3 + c] - m.position[b * 3 + c]));
    if (l > reach * 2 && worn(from) - worn(to) > 0.12) {
      at = position.length / 3;
      for (const [list, size] of [[position, 3], [normal, 3], [uv, 2]]) for (let c = 0; c < size; c++) list.push(list[from * size + c] + ((list[to * size + c] - list[from * size + c]) * reach) / l);
    }
    cut.set(key, at);
    return at;
  };
  for (let i = 0; i < m.index.length; i += 3) {
    const v = [m.index[i], m.index[i + 1], m.index[i + 2]];
    const s = [split(v[0], v[1]), split(v[1], v[2]), split(v[2], v[0])];
    const n = s.filter((e) => e >= 0).length;
    if (!n) index.push(...v);
    else if (n === 3) index.push(v[0], s[0], s[2], s[0], v[1], s[1], s[2], s[1], v[2], s[0], s[1], s[2]);
    else {
      // Turned so that the first edge is split and, of two, the second as well.
      const k = n === 1 ? s.findIndex((e) => e >= 0) : (s.findIndex((e) => e < 0) + 1) % 3;
      const [a, b, c] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]];
      const [p, q] = [s[k], s[(k + 1) % 3]];
      if (n === 1) index.push(a, p, c, p, b, c);
      else index.push(p, b, q, a, p, q, a, q, c);
    }
  }
  return { ...m, position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from(index) };
}

export function merge(meshes) {
  const total = (k) => meshes.reduce((s, m) => s + m[k].length, 0);
  const out = {};
  for (const k of Object.keys(meshes[0])) {
    if (k === 'index') continue;
    out[k] = new meshes[0][k].constructor(total(k));
    let at = 0;
    for (const m of meshes) {
      out[k].set(m[k], at);
      at += m[k].length;
    }
  }
  out.index = new Uint32Array(total('index'));
  let [at, base] = [0, 0];
  for (const m of meshes) {
    for (let i = 0; i < m.index.length; i++) out.index[at + i] = m.index[i] + base;
    at += m.index.length;
    base += m.position.length / 3;
  }
  return out;
}
