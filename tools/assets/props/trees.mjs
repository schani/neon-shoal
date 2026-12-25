/**
 * Trees with a million scanned leaves, rebuilt for real time:
 *   level 0  scanned trunk and boughs, one textured card per leaf for part of the leaves
 *   1, 2     trunk, and cards showing rendered clumps of the same foliage
 *   3        three crossed pictures of the whole tree
 */
import { join } from 'node:path';
import { png } from './images.mjs';
import { KIND, levels, weld } from './lods.mjs';
import { material } from './materials.mjs';
import { bounds, place } from './place.mjs';
import { Sheet } from './raster.mjs';

const SHEET = 1024;
const TILE = 256;
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((c) => c / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (p, d, t) => p.map((c, k) => c + d[k] * t);

export function tree(raw, e, layerOf) {
  const g = place(raw, e);
  const parts = g.parts.map((s) => ({ ...s, material: material(raw, e.source, g.materials[s.material], e.leaf) }));
  const leaves = parts.find((s) => s.material.kind === KIND.leaf);
  const wood = parts.filter((s) => s !== leaves);
  const { lo, hi } = bounds(parts);
  const height = hi[1] - lo[1];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const all = split(leaves);
  const crown = all.reduce((s, l) => s.map((c, k) => c + l.center[k] / all.length), [0, 0, 0]);

  // Clumps of foliage photographed from outside the crown.
  const reach = height * 0.075;
  const sheet = new Sheet(SHEET);
  const clumps = 8;
  for (let i = 0; i < clumps; i++) {
    const outer = all.filter((_, k) => k % clumps === i);
    let best = null;
    for (let t = 0; t < 24; t++) {
      const l = outer[Math.floor(rnd() * outer.length)];
      if (Math.hypot(l.center[0] - crown[0], l.center[1] - crown[1], l.center[2] - crown[2]) < height * 0.16) continue;
      const near = all.filter((q) => Math.hypot(q.center[0] - l.center[0], q.center[1] - l.center[1], q.center[2] - l.center[2]) < reach);
      if (!best || near.length > best.near.length) best = { l, near };
    }
    const c = best.near.reduce((s, q) => s.map((v, k) => v + q.center[k] / best.near.length), [0, 0, 0]);
    const out = norm([c[0] - crown[0], (c[1] - crown[1]) * 0.6 + height * 0.05, c[2] - crown[2]]);
    const right = norm(cross([0, 1, 0], out));
    const up = cross(out, right);
    const twigs = wood.filter((s) => /branch|twig/.test(s.material.key)).map((s) => ({ ...s, pick: pickNear(s, c, reach * 1.05) }));
    sheet.draw([{ ...leaves, pick: best.near.flatMap((l) => l.tris) }, ...twigs], { center: c, right, up, half: [reach * 1.12, reach * 1.12] }, (i % 4) * TILE + 3, (i >> 2) * TILE + 3, TILE - 6, TILE - 6);
  }
  // The whole tree from three sides.
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const wide = Math.max(...[0, 1, 2].map((i) => {
    const a = (i * Math.PI) / 3;
    let w = 0;
    for (const s of parts) for (let k = 0; k < s.position.length; k += 30) w = Math.max(w, Math.abs((s.position[k] - mid[0]) * Math.cos(a) + (s.position[k + 2] - mid[2]) * Math.sin(a)));
    return w;
  })) * 1.02;
  const tall = (height / 2) * 1.02;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    sheet.draw(parts, { center: mid, right: [Math.cos(a), 0, Math.sin(a)], up: [0, 1, 0], half: [wide, tall] }, i * 341 + 3, 2 * TILE + 3, 335, 2 * TILE - 6);
  }
  sheet.bleed();
  const base = join(raw, '../gen', `${e.name}_cards`);
  png(`${base}.color.png`, sheet.color, SHEET, SHEET);
  png(`${base}.alpha.png`, sheet.alpha, SHEET, SHEET);
  png(`${base}.normal.png`, sheet.normal, SHEET, SHEET);
  png(`${base}.arm.png`, sheet.arm, SHEET, SHEET);
  const cards = { key: `${e.name}_cards`, kind: KIND.leaf, cut: true, files: { color: `${base}.color.png`, alpha: `${base}.alpha.png`, normal: `${base}.normal.png`, arm: `${base}.arm.png`, emissive: null }, factor: [1, 1, 1, 1], metal: 0, rough: 1 };

  const leafLayer = layerOf(leaves.material, e);
  const cardLayer = layerOf(cards, e);
  const sway = (p) => Math.min(1, ((p[1] - lo[1]) / height) * 0.5 + Math.hypot(p[0], p[2]) / height);
  // Shading normals lean outwards, so that the crown takes light as one body.
  const puff = (p, n, k) => norm(n.map((c, i) => c * (1 - k) + norm([p[0] - crown[0], (p[1] - crown[1]) * 0.8 + height * 0.06, p[2] - crown[2]])[i] * k));

  const quads = new Builder();
  const share = Math.min(1, (e.leaves ?? 14000) / all.length);
  const grow = Math.min(1.7, Math.sqrt(1 / share));
  all.forEach((l, i) => {
    if ((i * 0.61803398875) % 1 > share) return;
    const f = fit(leaves, l);
    if (!f) return;
    const n = norm(cross(f.du, f.dv));
    const at = (u, v) => l.foot.map((c, k) => c + (f.at(u, v)[k] - c) * grow);
    const [u0, v0, u1, v1] = l.uv;
    quads.quad([at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0)], [u0, v1, u1, v0], (p) => puff(p, n, 0.35), leafLayer, sway);
  });

  const card = (b, c, size, tile, n, roll) => {
    const right0 = norm(cross(Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], n));
    const up0 = cross(n, right0);
    const right = right0.map((v, k) => v * Math.cos(roll) + up0[k] * Math.sin(roll));
    const up = up0.map((v, k) => v * Math.cos(roll) - right0[k] * Math.sin(roll));
    const [u, v] = [(tile % 4) / 4 + 3 / SHEET, (tile >> 2) / 4 + 3 / SHEET];
    const w = (TILE - 6) / SHEET;
    b.quad([add(add(c, right, -size), up, -size), add(add(c, right, size), up, -size), add(add(c, right, size), up, size), add(add(c, right, -size), up, size)], [u, v + w, u + w, v], (p) => puff(p, n, 0.6), cardLayer, sway);
  };
  const clumped = (cell, perCell, size) => {
    const b = new Builder();
    const cells = new Map();
    for (const l of all) {
      const k = l.center.map((c) => Math.floor(c / cell)).join();
      if (!cells.has(k)) cells.set(k, { n: 0, c: [0, 0, 0] });
      const q = cells.get(k);
      q.n++;
      for (let i = 0; i < 3; i++) q.c[i] += l.center[i];
    }
    const mean = all.length / cells.size;
    for (const q of cells.values()) {
      if (q.n < mean * 0.22) continue;
      const c = q.c.map((v) => v / q.n);
      const s = size * Math.min(1.25, 0.6 + 0.4 * Math.sqrt(q.n / mean));
      for (let i = 0; i < perCell; i++) {
        const out = norm([c[0] - crown[0] + (rnd() - 0.5) * height * 0.3, (c[1] - crown[1]) * 0.7 + (rnd() - 0.2) * height * 0.25, c[2] - crown[2] + (rnd() - 0.5) * height * 0.3]);
        const n = i === 0 ? out : norm(cross(out, [rnd() - 0.5, rnd() * 0.4, rnd() - 0.5]));
        card(b, add(c, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], cell * 0.3), s, Math.floor(rnd() * clumps), n, (rnd() - 0.5) * 1.6);
      }
    }
    return b.done();
  };

  const far = new Builder();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const right = [Math.cos(a), 0, Math.sin(a)];
    const [u0, v0, u1, v1] = [(i * 341 + 3) / SHEET, (2 * TILE + 3) / SHEET, (i * 341 + 338) / SHEET, (4 * TILE - 3) / SHEET];
    const q = [[-wide, -tall], [wide, -tall], [wide, tall], [-wide, tall]].map(([x, y]) => [mid[0] + right[0] * x, mid[1] + y, mid[2] + right[2] * x]);
    far.quad(q, [u0, v1, u1, v0], (p) => puff(p, cross(right, [0, 1, 0]), 0.5), cardLayer, () => 0);
  }

  const trunk = levels(weld(wood.map((s) => ({ ...s, layer: layerOf(s.material, e), kind: KIND.solid }))), 9000);
  const none = { v: new Float32Array(0), index: new Uint32Array(0), error: 0 };
  return {
    solid: [trunk[0], trunk[1], trunk[2] ?? trunk.at(-1), none],
    cut: [quads.done(), clumped(reach * 0.92, 2, reach * 1.25), clumped(reach * 1.7, 2, reach * 1.9), far.done()].map((l, i) => ({ ...l, error: [0, height * 0.004, height * 0.012, height * 0.03][i] })),
  };
}

/** Separate leaves of a leaf mesh: triangles, centre, foot (vertex nearest the wood end of the picture) and picture rectangle. */
function split(s) {
  const n = s.position.length / 3;
  const root = new Uint32Array(n).map((_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const at = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(s.position[i * 3] * 1e4)},${Math.round(s.position[i * 3 + 1] * 1e4)},${Math.round(s.position[i * 3 + 2] * 1e4)}`;
    if (at.has(k)) root[find(i)] = find(at.get(k));
    else at.set(k, i);
  }
  for (let i = 0; i < s.index.length; i += 3) {
    root[find(s.index[i])] = find(s.index[i + 1]);
    root[find(s.index[i + 1])] = find(s.index[i + 2]);
  }
  const groups = new Map();
  for (let i = 0; i < s.index.length; i += 3) {
    const r = find(s.index[i]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  return [...groups.values()].filter((t) => t.length > 3).map((tris) => {
    const c = [0, 0, 0];
    const uv = [Infinity, Infinity, -Infinity, -Infinity];
    let foot = null;
    let low = Infinity;
    for (const t of tris)
      for (let k = 0; k < 3; k++) {
        const i = s.index[t + k];
        for (let a = 0; a < 3; a++) c[a] += s.position[i * 3 + a] / (tris.length * 3);
        const [u, v] = [s.uv[i * 2], s.uv[i * 2 + 1]];
        uv[0] = Math.min(uv[0], u);
        uv[1] = Math.min(uv[1], v);
        uv[2] = Math.max(uv[2], u);
        uv[3] = Math.max(uv[3], v);
        const d = s.position[i * 3] ** 2 + s.position[i * 3 + 2] ** 2;
        if (d < low) [low, foot] = [d, i];
      }
    return { tris, center: c, uv, foot: [s.position[foot * 3], s.position[foot * 3 + 1], s.position[foot * 3 + 2]] };
  });
}

/** Least-squares plane through a leaf as a function of its picture coordinates. */
function fit(s, l) {
  const ids = [...new Set(l.tris.flatMap((t) => [s.index[t], s.index[t + 1], s.index[t + 2]]))];
  const m = [0, 0, 0, 0, 0];
  for (const i of ids) {
    m[0] += s.uv[i * 2] / ids.length;
    m[1] += s.uv[i * 2 + 1] / ids.length;
    for (let k = 0; k < 3; k++) m[2 + k] += s.position[i * 3 + k] / ids.length;
  }
  let [uu, uv, vv] = [0, 0, 0];
  const [pu, pv] = [[0, 0, 0], [0, 0, 0]];
  for (const i of ids) {
    const [u, v] = [s.uv[i * 2] - m[0], s.uv[i * 2 + 1] - m[1]];
    uu += u * u;
    uv += u * v;
    vv += v * v;
    for (let k = 0; k < 3; k++) {
      pu[k] += u * (s.position[i * 3 + k] - m[2 + k]);
      pv[k] += v * (s.position[i * 3 + k] - m[2 + k]);
    }
  }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-14) return null;
  const du = pu.map((p, k) => (p * vv - pv[k] * uv) / det);
  const dv = pv.map((p, k) => (p * uu - pu[k] * uv) / det);
  return { du, dv, at: (u, v) => [0, 1, 2].map((k) => m[2 + k] + du[k] * (u - m[0]) + dv[k] * (v - m[1])) };
}

const pickNear = (s, c, r) => {
  const out = [];
  for (let t = 0; t < s.index.length; t += 3) {
    const i = s.index[t] * 3;
    if (Math.hypot(s.position[i] - c[0], s.position[i + 1] - c[1], s.position[i + 2] - c[2]) < r) out.push(t);
  }
  return out;
};

/** Quads as a welded level. */
class Builder {
  v = [];
  index = [];
  quad(points, [u0, v0, u1, v1], normal, layer, sway) {
    const i = this.v.length / 10;
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    points.forEach((p, k) => this.v.push(...p, ...normal(p), ...uv[k], layer | (KIND.leaf << 10), sway(p)));
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  done() {
    return { v: Float32Array.from(this.v), index: Uint32Array.from(this.index), error: 0 };
  }
}
