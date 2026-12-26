/**
 * The line-up drawn without a browser or a graphics card, in greys and hard light: every opening, balcony and thing on the wall is
 * where the game has it, textures and glow are missing. Good for trying things out; the pictures of the game have the last word.
 */
import { deflateSync } from 'node:zlib';
import { bare, DECK, EDGE, INSET, lineup } from './lineup.mjs';
import { STOREY } from './measure.mjs';

const SCALE = 14;
const none = () => {};

/** Strips of a district for `judge`. `load` imports a module of the game. */
export async function elevations(load, style) {
  const [{ createGrid, LEVELS, Town }, { CATALOG, Mat }, { SURFACE_SETS }, { Architecture }] = await Promise.all(['model/index.ts', 'engine/index.ts', 'engine/materials/surfaceSets.ts', 'scene/architecture/architecture.ts'].map(load));
  const names = Object.fromEntries(Object.entries(Mat).map(([k, v]) => [v, k]));
  const linear = (v) => (v / 255) ** 2.2;
  const albedo = (mat, tint) => {
    const name = names[mat];
    if (/window|glass/i.test(name)) return 0.03;
    const paint = 0.21 * linear(tint & 255) + 0.72 * linear((tint >> 8) & 255) + 0.07 * linear((tint >> 16) & 255);
    const set = SURFACE_SETS[name];
    return !set ? paint * 0.6 : set.painted ? paint : set.mean[1] * (0.4 + 1.2 * paint);
  };
  const chunks = new Map();
  const engine = { anim: { pop: none }, geometry: { set: (id, c) => void chunks.set(id, c) }, props: { set: none }, lights: { set: none }, scene: { add: none }, city: {}, invalidateShadows: none };
  const grid = createGrid();
  const { rooms, facades } = lineup(grid, style);
  const town = new Town(grid);
  const city = new Architecture(engine, town);
  bare(city);
  city.invalidate(town.apply([...rooms].flatMap((to, i) => (to ? [{ cell: Math.floor(i / LEVELS), level: i % LEVELS, to }] : []))));
  city.flush();
  const props = (id) => city.rooms.get(id)?.props ?? [];

  return facades.map(({ name, kind, walls, from, to }) => {
    const [y0, y1] = [DECK + (from - 1) * STOREY, DECK + to * STOREY];
    const parts = walls.map(({ ends: [a, b], normal: n }) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { l, n, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o: [a[0] - n[0] * INSET, a[1] - n[1] * INSET] };
    });
    const [width, height] = [Math.floor(parts.reduce((s, p) => s + p.l, 0) * SCALE), Math.floor((y1 - y0) * SCALE)];
    const light = new Float32Array(width * height).fill(0.3);
    const depth = new Float32Array(width * height).fill(-1e9);
    let start = 0;
    for (const { l, n, d, o } of parts) {
      const [left, right] = [Math.round(start * SCALE), Math.min(width, Math.round((start + l) * SCALE))];
      const at = start;
      const flat = (x, y, z) => [(at + (x - o[0]) * d[0] + (z - o[1]) * d[1]) * SCALE, (y1 - y) * SCALE, (x - o[0]) * n[0] + (z - o[1]) * n[1]];
      const fill = ([a, b, c], v) => {
        if (Math.max(a[2], b[2], c[2]) < -1.6 || Math.min(a[2], b[2], c[2]) > 3) return;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-6) return;
        const [i0, i1] = [Math.max(left, Math.floor(Math.min(a[0], b[0], c[0]))), Math.min(right - 1, Math.ceil(Math.max(a[0], b[0], c[0])))];
        const [j0, j1] = [Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1])))];
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const [x, y] = [i + 0.5, j + 0.5];
            const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
            const w = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
            if (u < 0 || w < 0 || u + w > 1) continue;
            const z = u * a[2] + w * b[2] + (1 - u - w) * c[2];
            if (z > depth[j * width + i]) [depth[j * width + i], light[j * width + i]] = [z, v];
          }
      };
      // The sun stands high over the viewer's shoulder.
      const sun = [n[0] * 0.48 + d[0] * 0.35, 0.8, n[1] * 0.48 + d[1] * 0.35];
      const middle = [o[0] + (d[0] * l) / 2, o[1] + (d[1] * l) / 2];
      for (const [id, room] of chunks) {
        const c = Math.floor(id / LEVELS) * 2;
        if (!room || Math.hypot(grid.centers[c] - middle[0], grid.centers[c + 1] - middle[1]) > 12) continue;
        for (const m of [room.core, room.detail, room.foliage]) {
          if (!m) continue;
          const p = (v) => [m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2]];
          for (let i = 0; i < m.index.length; i += 3) {
            const [a, b, c] = [p(m.index[i]), p(m.index[i + 1]), p(m.index[i + 2])];
            const [e, f] = [b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k])];
            const q = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
            if (q[0] * n[0] + q[2] * n[1] <= 0) continue;
            const lit = 0.35 + 0.9 * Math.max(0, (q[0] * sun[0] + q[1] * sun[1] + q[2] * sun[2]) / Math.hypot(...q));
            fill([flat(...a), flat(...b), flat(...c)], albedo(m.data[m.index[i]] & 255, m.tint[m.index[i]]) * lit);
          }
        }
        for (const { name, x, y, z, scale } of props(id)) {
          const [wide, tall, deep] = CATALOG[name].size.map((v) => v * scale);
          const [h, low] = [Math.min(wide, 2) / 2, /^(ac_|vent)/.test(name) ? y - tall / 2 : y];
          const q = [[-h, 0], [h, 0], [h, tall], [-h, tall]].map(([s, t]) => flat(x + d[0] * s + (n[0] * Math.min(deep, 1)) / 2, low + t, z + d[1] * s + (n[1] * Math.min(deep, 1)) / 2));
          const v = name.startsWith('ac_') ? 0.45 : 0.12;
          fill([q[0], q[1], q[2]], v);
          fill([q[0], q[2], q[3]], v);
        }
      }
      start += l;
    }
    // Shade under what stands out from the wall above.
    const shaded = Float32Array.from(light, (v, i) => {
      if (depth[i] < -1e8) return v;
      for (let k = 1; k <= 22 && i >= k * width; k += 3) if (depth[i - k * width] > depth[i] + (k / SCALE) * 0.55) return v * 0.42;
      return v;
    });
    const cut = Math.round(EDGE * SCALE);
    const w = width - 2 * cut;
    const data = new Float32Array(w * height);
    for (let y = 0; y < height; y++) data.set(shaded.subarray(y * width + cut, y * width + cut + w), y * w);
    return { name, kind, data, width: w, height, scale: SCALE };
  });
}

/** The strips in a row as a PNG, with the most alike pieces of each framed, the worst in red. */
export function picture(strips, rows) {
  const gap = 16;
  const [width, height] = [strips.reduce((s, q) => s + q.width + gap, gap), Math.max(...strips.map((s) => s.height)) + 2 * gap];
  const line = width * 3 + 1;
  const raw = Buffer.alloc(line * height, 24);
  const dot = (x, y, c) => x >= 0 && y >= 0 && x < width && y < height && c.forEach((v, k) => (raw[y * line + 1 + x * 3 + k] = v));
  const at = [];
  let x0 = gap;
  for (const s of strips) {
    const top = height - gap - s.height;
    at.push([x0, top]);
    for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) dot(x0 + x, top + y, Array(3).fill(Math.min(255, 255 * (s.data[y * s.width + x] * 1.3) ** (1 / 2.2))));
    x0 += s.width + gap;
  }
  const worst = Math.max(...rows.map((r) => r.twin?.score ?? 0));
  rows.forEach(({ twin }, i) => {
    if (!twin) return;
    const red = twin.score === worst;
    for (const [k, box] of [[i, twin.a], [twin.other < 0 ? i : twin.other, twin.b]]) {
      const [u, v, w, h] = box.map((m) => Math.round(m * SCALE));
      for (let t = 0; t < (red ? 5 : 2); t++) {
        const c = red ? [255, 48, 32] : [255, 208, 64];
        for (let x = 0; x <= w; x++) for (const y of [t, h - t]) dot(at[k][0] + u + x, at[k][1] + v + y, c);
        for (let y = 0; y <= h; y++) for (const x of [t, w - t]) dot(at[k][0] + u + x, at[k][1] + v + y, c);
      }
    }
  });
  for (let y = 0; y < height; y++) raw[y * line] = 0;
  return png(width, height, raw);
}

function png(width, height, raw) {
  const crc = (bytes) => {
    let c = -1;
    for (const b of bytes) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
