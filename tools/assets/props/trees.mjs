/**
 * Trees with a million scanned leaves, rebuilt for real time:
 *   level 0  scanned trunk and boughs, one textured card per leaf for part of the leaves
 *   1, 2     trunk, and cards showing rendered twigs, then tufts, of the same foliage
 *   3        one card that turns to the viewer and shows the scan from the nearest of 60 sides (see propMaterial.ts)
 * Leaves know how much of the sky reaches them, so the inside of the crown stays dark.
 */
import { join } from 'node:path';
import { png } from './images.mjs';
import { KIND, levels, weld } from './lods.mjs';
import { material } from './materials.mjs';
import { bounds, place } from './place.mjs';
import { Sheet } from './raster.mjs';

/** Sides of the far level: turns around the tree, heights from level to straight above; tiles per row of its sheet. */
const VIEWS = { size: 1024, turns: 12, heights: 5, row: 8 };
/** Twigs, then tufts: edge of the sheet, edge of a tile, tiles, first tile row, radius shown as a share of the tree's height. */
const SHEET = 512;
const TWIGS = { tile: 64, count: 32, top: 0, radius: 0.03 };
const TUFTS = { tile: 128, count: 8, top: 256, radius: 0.052 };
/** Width of such a piece as a share of its length, and area of its leaves as a share of its own. */
const [SLIM, COVER] = [0.55, 0.9];
const EDGE = 3;
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((c) => c / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (p, d, t) => p.map((c, k) => c + d[k] * t);
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function tree(raw, e, layerOf) {
  const g = place(raw, e);
  const parts = g.parts.map((s) => ({ ...s, material: material(raw, e.source, g.materials[s.material], e.leaf) }));
  const leaves = parts.find((s) => s.material.kind === KIND.leaf);
  const wood = parts.filter((s) => s !== leaves);
  const { lo, hi } = bounds(parts);
  const height = hi[1] - lo[1];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const any = () => norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);

  const all = split(leaves);
  const crown = all.reduce((s, l) => s.map((c, k) => c + l.center[k] / all.length), [0, 0, 0]);
  const light = daylight(all, lo, hi, height * 0.045);
  // Shading normals lean outwards, so that the crown takes light as one body.
  const puff = (p, n, k) => {
    const o = norm([p[0] - crown[0], (p[1] - crown[1]) * 0.8 + height * 0.06, p[2] - crown[2]]);
    return norm([n[0] * (1 - k) + o[0] * k, n[1] * (1 - k) + o[1] * k, n[2] * (1 - k) + o[2] * k]);
  };
  const sway = (p) => Math.min(1, ((p[1] - lo[1]) / height) * 0.5 + Math.hypot(p[0], p[2]) / height);

  // Pieces of foliage photographed from outside the crown.
  const sheet = new Sheet(SHEET);
  for (const { tile, count, top, radius } of [TWIGS, TUFTS]) {
    const reach = radius * height;
    const near = neighbours(all, reach);
    for (let i = 0; i < count; i++) {
      let best = null;
      for (let t = 0; t < 12; t++) {
        const l = all[Math.floor(rnd() * all.length)];
        const list = near(l.center);
        if (!best || list.length > best.length) best = list;
      }
      const c = best.reduce((s, q) => s.map((v, k) => v + q.center[k] / best.length), [0, 0, 0]);
      const out = norm(add(norm(c.map((v, k) => v - crown[k])), any(), 0.7));
      const right = norm(cross([0, 1, 0], out));
      const up = cross(out, right);
      // Longer than wide and with gaps: full discs would show as lobes.
      const flat = ([x, y, z]) => [right, up].map((a) => a[0] * x + a[1] * y + a[2] * z);
      const spray = best.filter((l) => {
        const [x, y] = flat(l.center.map((v, k) => v - c[k]));
        return Math.hypot(x * Math.cos(i) + y * Math.sin(i), (y * Math.cos(i) - x * Math.sin(i)) / SLIM) < reach;
      });
      const corner = (t) => flat(leaves.position.subarray(leaves.index[t] * 3, leaves.index[t] * 3 + 3));
      const area = spray.flatMap((l) => l.tris).reduce((s, t) => {
        const [p, q, r] = [corner(t), corner(t + 1), corner(t + 2)];
        return s + Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
      }, 0);
      const keep = (COVER * Math.PI * SLIM * reach * reach) / area;
      const per = SHEET / tile;
      sheet.draw([{ ...leaves, pick: spray.filter((_, k) => (k * 0.61803398875) % 1 < keep).flatMap((l) => l.tris) }], { center: c, right, up, half: [reach * 1.12, reach * 1.12] }, (i % per) * tile + EDGE, top + Math.floor(i / per) * tile + EDGE, tile - 2 * EDGE, tile - 2 * EDGE);
    }
  }
  sheet.bleed();
  const cards = save(raw, `${e.name}_cards`, sheet, SHEET);

  const leafLayer = layerOf(leaves.material, e);
  const cardLayer = layerOf(cards, e);
  const quads = new Builder(light);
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

  /** About `target` cards, one for the leaves of each cell of a grid. */
  const clumped = ({ tile, count, top, radius }, target) => {
    const reach = radius * height;
    let cells;
    let [small, large] = [0.01 * height, 0.3 * height];
    for (let t = 0; t < 14; t++) {
      const edge = (small + large) / 2;
      cells = new Map();
      for (const l of all) {
        const k = Math.floor(l.center[0] / edge) * 1e6 + Math.floor(l.center[1] / edge) * 1e3 + Math.floor(l.center[2] / edge);
        let q = cells.get(k);
        if (!q) cells.set(k, (q = { n: 0, c: [0, 0, 0] }));
        q.n++;
        for (let i = 0; i < 3; i++) q.c[i] += l.center[i];
      }
      if (cells.size > target) small = edge;
      else large = edge;
    }
    const mean = all.length / cells.size;
    const b = new Builder(light);
    const per = SHEET / tile;
    const w = (tile - 2 * EDGE) / SHEET;
    for (const q of cells.values()) {
      if (q.n < mean * 0.08) continue;
      const c = q.c.map((v) => v / q.n);
      const size = reach * 1.12 * Math.min(1.35, Math.max(0.6, Math.sqrt(q.n / mean) * 1.1));
      const n = norm(add(any(), norm(c.map((v, k) => v - crown[k])), 0.6));
      const roll = (rnd() - 0.5) * 1.8;
      const right0 = norm(cross(Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], n));
      const up0 = cross(n, right0);
      const right = right0.map((v, k) => v * Math.cos(roll) + up0[k] * Math.sin(roll));
      const up = up0.map((v, k) => v * Math.cos(roll) - right0[k] * Math.sin(roll));
      const i = Math.floor(rnd() * count);
      const [u, v] = [((i % per) * tile + EDGE) / SHEET, (top + Math.floor(i / per) * tile + EDGE) / SHEET];
      b.quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => add(add(c, right, x * size), up, y * size)), [u, v + w, u + w, v], (p) => puff(p, n, 0.6), cardLayer, sway);
    }
    return b.done();
  };
  const cut = [quads.done(), clumped(TWIGS, 2800), clumped(TUFTS, 1000)];

  const trunk = levels(weld(wood.map((s) => ({ ...s, layer: layerOf(s.material, e), kind: KIND.solid }))), 9000);
  const none = { v: new Float32Array(0), index: new Uint32Array(0), error: 0 };
  const solid = [trunk[0], trunk[1], trunk[2] ?? trunk.at(-1), none];

  // The whole tree from all sides, around the middle of everything built so far: that is where the shader puts the card.
  const box = bounds([...solid, ...cut].map(({ v }) => ({ position: v.filter((_, i) => i % 10 < 3) })));
  const mid = box.lo.map((c, k) => (c + box.hi[k]) / 2);
  const sides = Array.from({ length: VIEWS.turns * VIEWS.heights }, (_, i) => {
    const turn = ((i % VIEWS.turns) / VIEWS.turns) * 2 * Math.PI;
    const rise = (Math.floor(i / VIEWS.turns) / (VIEWS.heights - 1)) * (Math.PI / 2);
    const right = [Math.cos(turn), 0, -Math.sin(turn)];
    return { right, up: cross([Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)], right) };
  });
  let half = 0;
  for (const { right, up } of sides)
    for (const s of parts)
      for (let k = 0; k < s.position.length; k += 30)
        for (const a of [right, up]) half = Math.max(half, Math.abs((s.position[k] - mid[0]) * a[0] + (s.position[k + 1] - mid[1]) * a[1] + (s.position[k + 2] - mid[2]) * a[2]));
  half *= 1.02;
  const shaded = parts.map((s) => {
    const n = s.position.length / 3;
    const ao = new Float32Array(n);
    const normal = Float32Array.from(s.normal);
    for (let i = 0; i < n; i++) {
      const p = [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]];
      ao[i] = light(p);
      if (s === leaves) normal.set(puff(p, [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]], 0.5), i * 3);
    }
    return { ...s, ao, normal, through: s === leaves ? 0.6 : 0.05 };
  });
  const views = new Sheet(VIEWS.size);
  const tile = VIEWS.size / VIEWS.row;
  sides.forEach(({ right, up }, i) => views.draw(shaded, { center: mid, right, up, half: [half, half] }, (i % VIEWS.row) * tile + EDGE, Math.floor(i / VIEWS.row) * tile + EDGE, tile - 2 * EDGE, tile - 2 * EDGE));
  // Nothing casts shadows on the card itself, so its pictures carry them.
  views.relief(10, 0.9);
  views.bleed();
  const far = new Builder(() => 0, KIND.view);
  // An eighth of its size, so that it leaves the model's box alone.
  const f = half / 8;
  const [u0, u1] = [EDGE / VIEWS.size, (tile - EDGE) / VIEWS.size];
  far.quad([[-f, -f], [f, -f], [f, f], [-f, f]].map(([x, y]) => add(mid, [x, y, 0], 1)), [u0, u1, u1, u0], () => [0, 0, 1], layerOf(save(raw, `${e.name}_view_cards`, views, VIEWS.size), e), () => 0);

  // The pictures take over once their pixels are no larger than the screen's.
  const pixel = (half * 2 * 1.1) / (tile - 2 * EDGE);
  const error = [0, height * 0.004, pixel * 0.9, pixel];
  return { solid, cut: [...cut, far.done()].map((l, i) => ({ ...l, error: error[i] })) };
}

/** Write a sheet and describe it as a material. */
function save(raw, key, sheet, tex) {
  const base = join(raw, '../gen', key);
  png(`${base}.color.png`, sheet.color, tex, tex);
  png(`${base}.alpha.png`, sheet.alpha, tex, tex);
  png(`${base}.normal.png`, sheet.normal, tex, tex);
  png(`${base}.arm.png`, sheet.arm, tex, tex);
  return { key, kind: KIND.leaf, cut: true, files: { color: `${base}.color.png`, alpha: `${base}.alpha.png`, normal: `${base}.normal.png`, arm: `${base}.arm.png`, emissive: null }, factor: [1, 1, 1, 1], metal: 0, rough: 1, tex };
}

/** Leaves within `reach` of a point. */
function neighbours(all, reach) {
  const cells = new Map();
  const key = (x, y, z) => x * 1e6 + y * 1e3 + z;
  const cell = (c) => c.map((v) => Math.floor(v / reach));
  for (const l of all) {
    const k = key(...cell(l.center));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(l);
  }
  return (p) => {
    const [x, y, z] = cell(p);
    const out = [];
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const l of cells.get(key(x + i, y + j, z + k)) ?? []) if (apart(l.center, p) < reach) out.push(l);
    return out;
  };
}

/** Share of the sky that reaches a point of the crown, 0..1: leaves counted along rays through a grid. */
function daylight(all, lo, hi, edge) {
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / edge) + 2);
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? -1 : (z * n[1] + y) * n[0] + x);
  const count = new Float32Array(n[0] * n[1] * n[2]);
  for (const l of all) count[at(...l.center.map((v, k) => Math.floor((v - lo[k]) / edge) + 1))]++;
  const rays = Array.from({ length: 24 }, (_, i) => {
    const y = 1 - (i + 0.5) / 15;
    const a = i * 2.399963;
    return [Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)];
  });
  const depth = rays.map((r) => {
    const sum = new Float32Array(count.length);
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++)
      for (let t = 0.7; ; t++) {
        const q = at(Math.round(x + r[0] * t), Math.round(y + r[1] * t), Math.round(z + r[2] * t));
        if (q < 0) break;
        sum[at(x, y, z)] += count[q];
      }
    return sum;
  });
  const open = (k) => count.map((_, i) => depth.reduce((s, d) => s + Math.exp(-d[i] * k), 0) / rays.length);
  // Half of the sky for the average leaf.
  let [a, b] = [0, 1];
  for (let t = 0; t < 24; t++) {
    const k = (a + b) / 2;
    const o = open(k);
    if (count.reduce((s, c, i) => s + c * o[i], 0) / all.length > 0.5) a = k;
    else b = k;
  }
  const field = open(a);
  return (p) => {
    const f = p.map((v, k) => Math.min(n[k] - 1.001, Math.max(0, (v - lo[k]) / edge + 0.5)));
    const i = f.map(Math.floor);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const o = [c & 1, (c >> 1) & 1, c >> 2];
      sum += field[at(i[0] + o[0], i[1] + o[1], i[2] + o[2])] * o.reduce((w, q, k) => w * (q ? f[k] - i[k] : 1 - f[k] + i[k]), 1);
    }
    return sum;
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

/** Quads as a welded level; each carries the light at its middle. */
class Builder {
  v = [];
  index = [];
  constructor(light, kind = KIND.crown) {
    Object.assign(this, { light, kind });
  }
  quad(points, [u0, v0, u1, v1], normal, layer, sway) {
    const i = this.v.length / 10;
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const light = Math.round(this.light(points[0].map((c, k) => (c + points[2][k]) / 2)) * 255);
    for (let k = 0; k < 4; k++) this.v.push(...points[k], ...normal(points[k]), ...uv[k], layer | (this.kind << 10), sway(points[k]) * 0.999 + light);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  done() {
    return { v: Float32Array.from(this.v), index: Uint32Array.from(this.index), error: 0 };
  }
}
