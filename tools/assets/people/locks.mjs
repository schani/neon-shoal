// Locks of hair: narrow curved ribbons that lie along painted hair, come off it towards their ends and are cut into strands by the shader.
import { cross, random, unit } from './shell.mjs';

/** Locks per level, and the points along each. */
const LOCKS = [900, 600, 120];
const POINTS = 4;
/** In the number of a shell: what is a lock, its second edge, and how far along it a point lies (0 to 3). */
const [LOCK, EDGE, ALONG] = [32, 4, 8];
/** Whose hair is drawn back into a tail or a bun. */
const TIED = new Set(['Female_Adult_02', 'Female_Adult_17', 'Business_Female_01', 'Medical_Female_03']);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);

/** Which way strands run in a picture: per place, twice the angle as a vector, as long as they are clear. */
function grain({ size, data }) {
  const light = Float32Array.from({ length: size * size }, (_, i) => Math.sqrt((data[i * 4] * 0.3 + data[i * 4 + 1] * 0.6 + data[i * 4 + 2] * 0.1) / 255));
  const R = 5;
  return (u, v) => {
    const [x, y] = [u, v].map((c) => Math.floor((c - Math.floor(c)) * size));
    let [xx, xy, yy] = [1e-6, 0, 1e-6];
    for (let j = Math.max(1, y - R); j <= Math.min(size - 2, y + R); j++)
      for (let i = Math.max(1, x - R); i <= Math.min(size - 2, x + R); i++) {
        const k = j * size + i;
        const [gx, gy] = [light[k + 1] - light[k - 1], light[k + size] - light[k - size]];
        xx += gx * gx;
        xy += gx * gy;
        yy += gy * gy;
      }
    const turn = Math.atan2(2 * xy, xx - yy) / 2 + Math.PI / 2;
    return { way: [Math.cos(turn), Math.sin(turn)], clear: Math.hypot(xx - yy, 2 * xy) / (xx + yy) };
  };
}

/** Hair by welded corners: where they are, which way is out, and which way it is combed. */
function comb(name, { pos, nrm, uv }, tris, picture, crown, eye) {
  const nodes = new Map();
  const key = (v) => `${Math.round(pos[v * 3] * 2e3)},${Math.round(pos[v * 3 + 1] * 2e3)},${Math.round(pos[v * 3 + 2] * 2e3)}`;
  const at = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const of = (v) => {
    const k = key(v);
    if (!nodes.has(k)) nodes.set(k, { p: at(v), n: [0, 0, 0], runs: [], beside: new Set(), v });
    return nodes.get(k);
  };
  const run = grain(picture);
  for (const t of tris) {
    const own = t.map(of);
    own.forEach((o, k) => {
      o.n = add(o.n, [nrm[t[k] * 3], nrm[t[k] * 3 + 1], nrm[t[k] * 3 + 2]]);
      o.beside.add(own[(k + 1) % 3]).add(own[(k + 2) % 3]);
    });
    const [a, b, c] = t.map(at);
    const [e, f] = [add(b, a, -1), add(c, a, -1)];
    const [[u0, v0], [u1, v1], [u2, v2]] = t.map((v) => [uv[v * 2], uv[v * 2 + 1]]);
    const [du1, dv1, du2, dv2] = [u1 - u0, v1 - v0, u2 - u0, v2 - v0];
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-12) continue;
    const { way: [x, y], clear } = run((u0 + u1 + u2) / 3, (v0 + v1 + v2) / 3);
    const way = unit([0, 1, 2].map((k) => (x * (e[k] * dv2 - f[k] * dv1) + y * (f[k] * du1 - e[k] * du2)) / det));
    for (const o of own) o.runs.push([way, clear * Math.sqrt(Math.abs(det))]);
  }
  const list = [...nodes.values()];
  // The hairline over the brow. Where hair hangs over it, it falls from the whorl to all sides; else it is combed from there to the back.
  const front = Math.max(...list.map(({ p }) => p[2]));
  const over = list.filter(({ p }) => Math.abs(p[0]) < 0.03 && p[2] > front - 0.05).reduce((m, { p }) => Math.min(m, p[1]), Infinity) - eye;
  const tied = TIED.has(name);
  const from = over < 0.05 && !tied ? [crown[0], crown[1] + 0.1, crown[2] - 0.03] : [crown[0], eye + 0.05, crown[2] + 0.16];
  for (const o of list) {
    o.n = unit(o.n);
    const flat = (d) => add(d, o.n, -dot(d, o.n));
    const wish = unit(flat(tied ? add([crown[0], eye + 0.03, crown[2] - 0.16], o.p, -1) : add(unit(add(o.p, from, -1)), [0, -1.1, 0])));
    o.way = unit(add(o.runs.reduce((s, [way, w]) => { const d = unit(flat(way)); return add(s, d, dot(d, wish) < 0 ? -w : w); }, [0, 0, 0]), wish, 0.0005));
    o.flat = flat;
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = list.map((o) => unit(o.flat([...o.beside].reduce((s, b) => add(s, b.way, dot(b.way, o.way) < 0 ? -0.5 : 0.5), o.way.map((v) => v * 2)))));
    list.forEach((o, i) => (o.way = next[i]));
  }
  // Points between the corners as well, a centimetre apart.
  return tris.flatMap((t) => {
    const own = t.map(of);
    const steps = Math.ceil(Math.max(...own.map((o, k) => Math.hypot(...add(o.p, own[(k + 1) % 3].p, -1)))) / 0.01);
    const out = [];
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        const share = [i / steps, j / steps, (steps - i - j) / steps];
        const mean = (k) => own.reduce((s, o, c) => add(s, o[k], k === 'way' && dot(o.way, own[0].way) < 0 ? -share[c] : share[c]), [0, 0, 0]);
        out.push({ p: mean('p'), n: unit(mean('n')), way: unit(mean('way')) });
      }
    return out;
  });
}

/** Triangles per level, which share their corners, and how far solid hair may sink below them. `solid` and `cards`: hair, three corners at a time. */
export function locks(name, mesh, solid, cards, crown, eye, picture) {
  if (!solid.length) return { depth: 0, levels: LOCKS.map(() => []) };
  const { pos, uv } = mesh;
  const r = random(11);
  const nodes = comb(name, mesh, solid, picture, crown, eye);
  const low = Math.min(...nodes.map(({ p }) => p[1]), ...cards.flat().map((v) => pos[v * 3 + 1])) - eye;
  // Cropped hair stands off, long hair hangs.
  const tied = TIED.has(name);
  const long = tied ? 0.25 : Math.min(1, Math.max(0, (-0.03 - low) / 0.06));
  const near = (p) => nodes.reduce((best, o) => { const d = (o.p[0] - p[0]) ** 2 + (o.p[1] - p[1]) ** 2 + (o.p[2] - p[2]) ** 2; return d < best[0] ? [d, o] : best; }, [Infinity, null]);
  const area = solid.map((t) => { const [a, b, c] = t.map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]); return Math.hypot(...cross(add(b, a, -1), add(c, a, -1))); });
  const sum = area.reduce((s, v) => s + v, 0);
  const front = Math.max(...nodes.map(({ p }) => p[2]));
  const brow = cards.flat().some((v) => Math.abs(pos[v * 3]) < 0.02 && pos[v * 3 + 1] > eye + 0.02 && pos[v * 3 + 1] < eye + 0.04 && pos[v * 3 + 2] > front - 0.04) ? 0.022 : 0.045;
  /** Over the face, though not over a fringe, or, where hair is short, over bare skin. */
  const strays = (p) => (p[1] < eye + brow && p[2] > front - 0.05) || (long < 0.5 && near(p)[0] > 0.007 ** 2);
  const made = [];
  while (made.length < LOCKS[0]) {
    let left = r() * sum;
    const t = solid[Math.max(0, area.findIndex((v) => (left -= v) < 0))];
    const [u, v] = [r(), r()].sort((a, b) => a - b);
    const share = [u, v - u, 1 - v];
    const mean = (a, w) => Array.from({ length: w }, (_, k) => share.reduce((s, x, j) => s + x * a[t[j] * w + k], 0));
    let p = mean(pos, 3);
    const root = t[share.indexOf(Math.max(...share))];
    const colour = mean(uv, 2);
    const reach = (0.016 + 0.018 * r() + long * (0.03 + 0.04 * r())) / (POINTS - 1);
    const wide = (0.0026 + 0.002 * r()) * (1 + long * 0.7);
    // Most lie in the outline, a few come loose.
    const lift = (r() < 0.15 ? 0.006 + 0.008 * r() : 0.0015 + (tied ? 0.0015 : 0.005) * r()) * (1 + long * 0.4);
    const astray = (r() - 0.5) * (0.6 - 0.3 * long);
    const seed = r();
    const first = mesh.part.length;
    let way = null;
    const corners = { pos: [], nrm: [], shell: [] };
    for (let s = 0; s < POINTS; s++) {
      const [d, o] = near(p);
      const f = s / (POINTS - 1);
      if (d < 0.02 ** 2) {
        const side = cross(o.n, o.way);
        const lies = unit(add(o.way, side, astray * (0.4 + f)));
        way = way ? unit(add(way, lies)) : lies;
        const high = dot(add(p, o.p, -1), o.n);
        p = add(p, o.n, (s ? lift * f ** 1.4 + 0.0008 : -0.0005) - high);
      } else way = unit(add(way, [0, -0.7, 0]));
      const side = unit(cross(o.n, way));
      // Ribbons lean over a little, so that none is seen edge on from everywhere.
      const across = unit(add(side, o.n, (seed - 0.5) * 1.2));
      for (const e of [0, 1]) {
        corners.pos.push(...add(p, across, (e * 2 - 1) * wide * (1 - 0.35 * f)));
        corners.nrm.push(...unit(add(o.n, side, (e * 2 - 1) * 0.35)));
        corners.shell.push(3 + EDGE * e + ALONG * s + LOCK);
      }
      if (s < POINTS - 1) p = add(p, way, reach);
    }
    if (strays(p)) continue;
    for (const [k, list] of Object.entries(corners)) mesh[k].push(...list);
    for (let i = 0; i < POINTS * 2; i++) {
      uv.push(...colour);
      for (const [k, w] of Object.entries({ bone: 4, weight: 4, part: 1, region: 1 })) mesh[k].push(...mesh[k].slice(root * w, root * w + w));
      mesh.ao.push(seed);
    }
    made.push(Array.from({ length: POINTS - 1 }, (_, s) => [0, 1, 2, 1, 3, 2].map((k) => first + s * 2 + k)).flat());
  }
  return { depth: tied ? 0.002 : 0.0035 + 0.0025 * long, levels: LOCKS.map((n) => made.slice(0, n).flat()) };
}
