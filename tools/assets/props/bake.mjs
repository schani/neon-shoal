/**
 * Small things with dense detail: the shape is cut from what can be seen of the scan alone, and wears pictures taken of it from
 * the four sides and from above. Keeps panels, dials and keys at a few hundred triangles.
 */
import { join } from 'node:path';
import { png } from './images.mjs';
import { coarsest, compact, KIND, weld } from './lods.mjs';
import { quarter, shared } from './materials.mjs';
import { bounds } from './place.mjs';
import { facing, picture, Sheet, TEX, trace } from './raster.mjs';

const SIDES = [
  { right: [1, 0, 0], up: [0, 1, 0] },
  { right: [-1, 0, 0], up: [0, 1, 0] },
  { right: [0, 0, -1], up: [0, 1, 0] },
  { right: [0, 0, 1], up: [0, 1, 0] },
  { right: [1, 0, 0], up: [0, 0, -1] },
];
const MARGIN = 4;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((c) => c / (Math.hypot(...v) || 1));

/** → { material, levels } for the recipe entry `e`, whose `parts` carry their materials. */
export function bake(raw, e, parts) {
  const { lo, size } = bounds(parts);
  const center = lo.map((v, i) => v + size[i] / 2);
  const key = `${e.name}_baked`;
  const place = shared(key);
  const tex = place.tile === undefined ? (e.tex ?? 512) : 256;
  const views = arrange(size, tex).map((v) => ({ ...v, center, dir: facing(v), depth: null }));
  const sheet = new Sheet(tex);
  for (const v of views) shoot(sheet, parts, v);
  sheet.bleed(MARGIN * 3);
  const file = (k) => join(raw, '../gen', `${key}.${k}.png`);
  for (const k of ['color', 'normal', 'arm']) png(file(k), sheet[k], tex, tex);
  const material = { key, ...place, kind: KIND.solid, cut: false, files: { color: file('color'), normal: file('normal'), arm: file('arm') }, factor: [1, 1, 1, 1], metal: 1, rough: 1, tex: 512 };

  const shape = seen(parts, center, Math.hypot(...size) / 2);
  const levels = [];
  for (const goal of [e.tris / 1.2, e.tris / 3, e.last / 1.2].map(Math.round)) {
    const m = coarsest(shape, goal);
    levels.push({ ...m, error: levels.length ? Math.max(m.error, levels.at(-1).error * 1.5, 1e-4) : 0 });
  }
  return { material, dress: (layer) => levels.map((m) => ({ ...compact({ ...weld([{ ...dress(m, views, tex, place.tile), layer, kind: KIND.solid }]), error: m.error }) })) };
}

/** Rectangles of the five pictures, as large as fit into tex × tex. */
function arrange([w, h, d], tex) {
  const sizes = [[w, h], [w, h], [d, h], [d, h], [w, d]];
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1]);
  const fit = (scale) => {
    let [x, y, row] = [0, 0, 0];
    const out = [];
    for (const i of order) {
      const [a, b] = sizes[i].map((v) => Math.max(1, Math.floor(v * scale)));
      if (x + a + MARGIN > tex) [x, y, row] = [0, y + row, 0];
      if (x + a + MARGIN > tex || y + b + MARGIN > tex) return null;
      out[i] = { ...SIDES[i], half: [sizes[i][0] / 2, sizes[i][1] / 2], x: x + MARGIN / 2, y: y + MARGIN / 2, w: a, h: b };
      x += a + MARGIN;
      row = Math.max(row, b + MARGIN);
    }
    return out;
  };
  let [low, high] = [0, tex / Math.max(w, h, d)];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (fit(mid)) low = mid;
    else high = mid;
  }
  return fit(low);
}

/** Take the picture of one side: colour, normals with those of the scan's own picture, occlusion, roughness and metal. */
function shoot(sheet, parts, view) {
  const S = 4;
  const { x: x0, y: y0, w, h, right, up, dir } = view;
  const [W, H] = [w * S, h * S];
  const depth = (view.depth = new Float32Array(W * H).fill(-Infinity));
  const got = new Float32Array(W * H * 8);
  for (const s of parts) {
    const { position: p, normal: nr, uv, index, material: m } = s;
    const [color, normal, arm] = [m.files.color, m.files.normal, m.files.arm].map((f) => picture(f, 3));
    const flat = m.factor.slice(0, 3).map((c) => 255 * c ** (1 / 2.2));
    let last = -1;
    let [across, down] = [null, null];
    trace(s, view, W, H, depth, (at, z, c, weight, t) => {
      const mix = (from, n, k) => c.reduce((sum, i, q) => sum + from[i * n + k] * weight[q], 0);
      const [u, v] = [0, 1].map((k) => mix(uv, 2, k)).map((q) => Math.min(TEX - 1, Math.floor((q - Math.floor(q)) * TEX)));
      const o = (v * TEX + u) * 3;
      let n = unit([0, 1, 2].map((k) => mix(nr, 3, k)));
      if (normal) {
        if (t !== last) {
          last = t;
          const edge = (i, from, count) => Array.from({ length: count }, (_, k) => from[i * count + k] - from[c[0] * count + k]);
          const [e1, e2, a, b] = [edge(c[1], p, 3), edge(c[2], p, 3), edge(c[1], uv, 2), edge(c[2], uv, 2)];
          const r = Math.sign(a[0] * b[1] - a[1] * b[0]);
          across = unit(e1.map((q, k) => (q * b[1] - e2[k] * a[1]) * r));
          down = unit(e1.map((q, k) => (e2[k] * a[0] - q * b[0]) * r));
        }
        const [nx, ny] = [normal[o] / 127.5 - 1, normal[o + 1] / 127.5 - 1];
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        n = unit(n.map((q, k) => q * nz + across[k] * nx - down[k] * ny));
      }
      if (dot(n, dir) < 0) n = n.map((q) => -q);
      got.set(color ? color.subarray(o, o + 3) : flat, at * 8);
      got.set([dot(n, right), dot(n, up)], at * 8 + 3);
      got.set(arm ? arm.subarray(o, o + 3) : [255, m.rough * 255, m.metal * 255], at * 8 + 5);
      return true;
    });
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sum = new Float32Array(8);
      let hit = 0;
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const at = (y * S + j) * W + x * S + i;
          if (depth[at] === -Infinity) continue;
          hit++;
          for (let k = 0; k < 8; k++) sum[k] += got[at * 8 + k];
        }
      if (!hit) continue;
      const o = (y0 + y) * sheet.size + x0 + x;
      const q = Array.from(sum, (v) => v / hit);
      sheet.alpha[o] = 255;
      sheet.color.set(q.slice(0, 3).map(Math.round), o * 3);
      sheet.normal.set([...q.slice(3, 5).map((v) => Math.round((v * 0.5 + 0.5) * 255)), 255], o * 3);
      sheet.arm.set(q.slice(5).map(Math.round), o * 3);
    }
}

/** What shows from the sides and above, as one shape whose corners know their places only. */
function seen(parts, center, radius) {
  const N = 700;
  const kept = parts.map(() => new Set());
  for (const x of [-1, 0, 1])
    for (const y of [0, 1])
      for (const z of [-1, 0, 1]) {
        if (!x && !y && !z) continue;
        const dir = unit([x, y, z]);
        const right = unit(cross(x || z ? [0, 1, 0] : [0, 0, -1], dir));
        const view = { center, right, up: cross(dir, right), half: [radius, radius] };
        const depth = new Float32Array(N * N).fill(-Infinity);
        const who = new Int32Array(N * N).fill(-1);
        const part = new Uint16Array(N * N);
        parts.forEach((s, i) => trace(s, view, N, N, depth, (at, _z, _c, _w, t) => ((who[at] = t), (part[at] = i), true)));
        who.forEach((t, at) => t >= 0 && kept[part[at]].add(t));
      }
  const v = [];
  const index = [];
  const places = new Map();
  parts.forEach((s, i) => {
    for (const t of kept[i])
      for (let k = 0; k < 3; k++) {
        const at = s.index[t + k] * 3;
        const p = s.position.subarray(at, at + 3);
        const id = p.reduce((name, c) => `${name},${Math.round(c * 5e3)}`, '');
        if (!places.has(id)) places.set(id, v.push(...p, 0, 0, 0, 0, 0, 0, 0) / 10 - 1);
        index.push(places.get(id));
      }
  });
  const whole = (i) => new Set(index.slice(i, i + 3)).size === 3;
  return { v: Float32Array.from(v), index: Uint32Array.from(index.filter((_, i) => whole(i - (i % 3)))) };
}

/** Give each triangle the picture of the side it faces most, unless something hides it there. */
function dress({ v, index }, views, tex, tile) {
  const [position, normal, uv] = [[], [], []];
  for (let i = 0; i < index.length; i += 3) {
    const c = [0, 1, 2].map((k) => Array.from(v.subarray(index[i + k] * 10, index[i + k] * 10 + 3)));
    const n = unit(cross(c[1].map((q, k) => q - c[0][k]), c[2].map((q, k) => q - c[0][k])));
    const mid = [0, 1, 2].map((k) => (c[0][k] + c[1][k] + c[2][k]) / 3);
    const flat = (p, view) => {
      const d = p.map((q, k) => q - view.center[k]);
      return [(dot(d, view.right) / view.half[0] + 1) / 2, (1 - dot(d, view.up) / view.half[1]) / 2, dot(d, view.dir)].map((q, k) => (k < 2 ? Math.min(0.9999, Math.max(0, q)) : q));
    };
    const worth = (view) => {
      const [x, y, z] = flat(mid, view);
      const W = view.w * 4;
      const hidden = view.depth[Math.floor(y * view.h * 4) * W + Math.floor(x * W)] - z > 0.05 * Math.hypot(...view.half);
      return dot(n, view.dir) - (hidden ? 0.5 : 0);
    };
    const best = views.reduce((a, b) => (worth(b) > worth(a) + 1e-6 ? b : a));
    for (const p of c) {
      const [x, y] = flat(p, best);
      position.push(...p);
      normal.push(...best.dir);
      uv.push((best.x + x * best.w) / tex, (best.y + y * best.h) / tex);
    }
  }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv: tile === undefined ? uv : quarter(uv, tile), index: Uint32Array.from(index.keys()) };
}
