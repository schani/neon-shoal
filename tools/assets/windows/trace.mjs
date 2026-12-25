/** Turns a silhouette into the lines a tube bender would follow. Everything on a square of 1000 units, y up. */

export const GRID = 1000;
const MARGIN = 95;

/** Polygons of an SVG path of M, L, H, V, C and Z in either case, y down. */
export function pathPolygons(d) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  const out = [];
  let [x, y, sx, sy, cmd, i] = [0, 0, 0, 0, '', 0];
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const at = () => [num() + (rel ? x : 0), num() + (rel ? y : 0)];
    switch (cmd.toUpperCase()) {
      case 'M':
        [x, y] = at();
        [sx, sy] = [x, y];
        out.push([[x, y]]);
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        [x, y] = at();
        out.at(-1).push([x, y]);
        break;
      case 'H':
        x = num() + (rel ? x : 0);
        out.at(-1).push([x, y]);
        break;
      case 'V':
        y = num() + (rel ? y : 0);
        out.at(-1).push([x, y]);
        break;
      case 'C': {
        const [a, b, c] = [at(), at(), at()];
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const u = 1 - t;
          out.at(-1).push([0, 1].map((j) => u * u * u * [x, y][j] + 3 * u * u * t * a[j] + 3 * u * t * t * b[j] + t * t * t * c[j]));
        }
        [x, y] = c;
        break;
      }
      case 'Z':
        [x, y] = [sx, sy];
        break;
      default:
        throw new Error(`path command ${cmd}`);
    }
  }
  return out;
}

/** Outlines of a PhyloPic drawing, y up. */
export function svgPolygons(svg) {
  const [, tx, ty, sx, sy] = svg.match(/translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+),([-\d.]+)\)/).map(Number);
  return [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].flatMap((m) => pathPolygons(m[1])).map((p) => p.map(([x, y]) => [tx + sx * x, -(ty + sy * y)]));
}

/** Centred on the grid, longest side between the margins, turned by `turn` degrees and mirrored if wanted. */
export function fit(polygons, { turn = 0, mirror = false, margin = MARGIN } = {}) {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const p = polygons.map((q) => q.map(([x, y]) => [(x * c - y * s) * (mirror ? -1 : 1), x * s + y * c]));
  const [xs, ys] = [0, 1].map((k) => p.flat().map((v) => v[k])).map((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
  const k = (GRID - 2 * margin) / Math.max(xs[1] - xs[0], ys[1] - ys[0]);
  return p.map((q) => q.map(([x, y]) => [(x - (xs[0] + xs[1]) / 2) * k + GRID / 2, (y - (ys[0] + ys[1]) / 2) * k + GRID / 2]));
}

/** Pixels inside the polygons, non-zero winding. */
export function fill(polygons, n = GRID) {
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) {
    const hits = [];
    for (const p of polygons)
      for (let i = 0; i < p.length; i++) {
        const [a, b] = [p[i], p[(i + 1) % p.length]];
        if (a[1] <= y + 0.5 !== b[1] <= y + 0.5) hits.push([a[0] + ((y + 0.5 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]);
      }
    hits.sort((a, b) => a[0] - b[0]);
    let w = 0;
    for (let i = 0; i + 1 < hits.length; i++) {
      w += hits[i][1];
      if (w) out.fill(1, y * n + Math.max(0, Math.round(hits[i][0])), y * n + Math.min(n, Math.max(0, Math.round(hits[i + 1][0]))));
    }
  }
  return out;
}

/** Distance of every pixel to the closest one where `on` is set. */
export function distances(on, n = GRID) {
  const f = Float64Array.from(on, (v) => (v ? 0 : 1e12));
  const line = (get, set) => {
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    let k = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s;
      do {
        const r = v[k];
        s = (get(q) + q * q - get(r) - r * r) / (2 * q - 2 * r);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    const out = new Float64Array(n);
    for (let q = 0, j = 0; q < n; q++) {
      while (z[j + 1] < q) j++;
      out[q] = (q - v[j]) ** 2 + get(v[j]);
    }
    for (let q = 0; q < n; q++) set(q, out[q]);
  };
  for (let x = 0; x < n; x++) line((q) => f[q * n + x], (q, v) => (f[q * n + x] = v));
  for (let y = 0; y < n; y++) line((q) => f[y * n + q], (q, v) => (f[y * n + q] = v));
  return f.map(Math.sqrt);
}

/** One pixel wide middle of a shape (Zhang and Suen). */
function skeleton(mask, n) {
  const m = Uint8Array.from(mask);
  const ring = [n, n + 1, 1, 1 - n, -n, -n - 1, -1, n - 1];
  for (let changed = true; changed; ) {
    changed = false;
    for (const phase of [0, 1]) {
      const drop = [];
      for (let y = 1; y < n - 1; y++)
        for (let x = 1; x < n - 1; x++) {
          const i = y * n + x;
          if (!m[i]) continue;
          const p = ring.map((o) => m[i + o]);
          const count = p.reduce((a, b) => a + b, 0);
          if (count < 2 || count > 6 || p.reduce((a, v, k) => a + (!v && p[(k + 1) % 8] ? 1 : 0), 0) !== 1) continue;
          if (phase ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue;
          drop.push(i);
        }
      for (const i of drop) m[i] = 0;
      changed ||= drop.length > 0;
    }
  }
  return m;
}

const length = (p) => p.reduce((s, v, i) => (i ? s + Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) : 0), 0);

/** Branches of a skeleton, longest runs first, each at least `least` long. */
function branches(m, n, least) {
  const free = new Set();
  m.forEach((v, i) => v && free.add(i));
  const ring = [1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1];
  const near = (i) => ring.map((o) => i + o).filter((j) => free.has(j));
  const out = [];
  while (free.size) {
    // The two ends furthest apart of the piece that holds the first pixel left.
    const walk = (from) => {
      const back = new Map([[from, -1]]);
      const queue = [from];
      for (const i of queue) for (const j of near(i)) if (!back.has(j)) back.set(j, i), queue.push(j);
      return [queue.at(-1), back];
    };
    const [a, whole] = walk(free.values().next().value);
    const [b, back] = walk(a);
    const run = [];
    for (let i = b; i >= 0; i = back.get(i)) run.push([(i % n) + 0.5, Math.floor(i / n) + 0.5]);
    if (length(run) < least) for (const i of whole.keys()) free.delete(i);
    else {
      out.push(run);
      for (const [x, y] of run) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) free.delete(Math.floor(y + dy) * n + Math.floor(x + dx));
    }
  }
  return out;
}

/** Closed curves where a field crosses zero, positive inside. */
function contours(f, n) {
  const next = new Map();
  const key = (a, b) => a * 4 + (b === a + 1 ? 0 : 1);
  const at = (a, b) => {
    const t = f[a] / (f[a] - f[b]);
    return [(a % n) + 0.5 + t * ((b % n) - (a % n)), Math.floor(a / n) + 0.5 + t * (Math.floor(b / n) - Math.floor(a / n))];
  };
  const point = new Map();
  const edge = (a, b) => {
    const [p, q] = a < b ? [a, b] : [b, a];
    const k = key(p, q);
    if (!point.has(k)) point.set(k, at(p, q));
    return k;
  };
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const c = [y * n + x, y * n + x + 1, (y + 1) * n + x + 1, (y + 1) * n + x];
      const inside = c.map((i) => f[i] > 0);
      const outs = [];
      const ins = [];
      for (let k = 0; k < 4; k++) {
        const l = (k + 1) % 4;
        if (inside[k] && !inside[l]) outs.push(edge(c[k], c[l]));
        if (!inside[k] && inside[l]) ins.push(edge(c[k], c[l]));
      }
      outs.forEach((o, k) => next.set(o, ins[k]));
    }
  const out = [];
  while (next.size) {
    const first = next.keys().next().value;
    const loop = [];
    for (let k = first; next.has(k); ) {
      loop.push(point.get(k));
      const to = next.get(k);
      next.delete(k);
      k = to;
    }
    out.push(loop);
  }
  return out;
}

function blur(f, n, sigma) {
  const r = Math.ceil(sigma * 3);
  const w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = w.reduce((a, b) => a + b);
  const pass = (src, step, other) => {
    const out = new Float64Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += w[k + r] * src[j * other + Math.min(n - 1, Math.max(0, i + k)) * step];
        out[j * other + i * step] = s / sum;
      }
    return out;
  };
  return pass(pass(f, 1, n), n, 1);
}

/** Points `step` apart along a line. */
export function resample(p, step) {
  const total = length(p);
  const count = Math.max(1, Math.round(total / step));
  const out = [p[0]];
  let [i, done] = [1, 0];
  for (let k = 1; k < count; k++) {
    const want = (total * k) / count;
    for (;;) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (done + l >= want) {
        const t = (want - done) / l;
        out.push([p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])]);
        break;
      }
      done += l;
      i++;
    }
  }
  out.push(p.at(-1));
  return out;
}

/** A closed line as open ones, parted at its sharpest corners and wherever a tube would get longer than `longest`. */
function part(loop, { corner, longest, gap }) {
  const step = 4;
  const p = resample([...loop, loop[0]], step).slice(0, -1);
  const n = p.length;
  const reach = 6;
  const turn = p.map((v, i) => {
    const [a, b] = [p[(i - reach + n) % n], p[(i + reach) % n]];
    const [u, w] = [Math.atan2(v[1] - a[1], v[0] - a[0]), Math.atan2(b[1] - v[1], b[0] - v[0])];
    return Math.abs(Math.atan2(Math.sin(w - u), Math.cos(w - u))) * (180 / Math.PI);
  });
  const cuts = [];
  const far = (i, d) => cuts.every((c) => Math.min((i - c + n) % n, (c - i + n) % n) * step >= d);
  for (const i of turn.map((_, i) => i).sort((a, b) => turn[b] - turn[a])) if (turn[i] > corner && far(i, 90)) cuts.push(i);
  if (!cuts.length) cuts.push(turn.indexOf(Math.max(...turn)));
  cuts.sort((a, b) => a - b);
  const all = [];
  cuts.forEach((c, k) => {
    const run = (((k + 1 < cuts.length ? cuts[k + 1] : cuts[0] + n) - c) + n - 1) % n + 1;
    const pieces = Math.max(1, Math.ceil((run * step) / longest));
    for (let j = 0; j < pieces; j++) all.push([c + (run * j) / pieces, c + (run * (j + 1)) / pieces]);
  });
  const trim = gap / 2 / step;
  return all.map(([a, b]) => Array.from({ length: Math.max(2, Math.round(b - a - 2 * trim) + 1) }, (_, i) => p[Math.round(a + trim + i) % n]));
}

/** The outline as tubes: wide parts as a double line, parts thinner than `thin` as one along their middle. */
export function trace(polygons, { thin = 13, smooth = 5, corner = 62, longest = 760, gap = 15, least = 70, spur = 42 } = {}) {
  const n = GRID;
  const mask = fill(polygons, n);
  const inside = distances(mask.map((v) => 1 - v), n);
  const core = distances(inside.map((d) => (d > thin ? 1 : 0)), n);
  const wide = core.map((d) => (d <= thin ? 1 : 0));
  const grown = distances(wide, n);
  const field = blur(distances(wide.map((v) => 1 - v), n).map((d, i) => Math.min(20, d) - Math.min(20, grown[i])), n, smooth);
  const loops = contours(field, n).filter((l) => length(l) > least * 2);
  const slim = skeleton(mask.map((v, i) => (v && grown[i] > 2 ? 1 : 0)), n);
  const lines = branches(slim, n, spur).map((l) => {
    const p = resample(l, 4);
    // Off the outline it grows from.
    const clear = ([x, y]) => grown[Math.floor(y) * n + Math.floor(x)] > gap * 0.6;
    while (p.length > 2 && !clear(p[0])) p.shift();
    while (p.length > 2 && !clear(p.at(-1))) p.pop();
    return soften(p, 6);
  });
  return [...loops.flatMap((l) => part(l, { corner, longest, gap })), ...lines.filter((l) => length(l) > spur * 0.7)];
}

const soften = (p, times) => {
  let q = p;
  for (let k = 0; k < times; k++) q = q.map((v, i) => (i && i < q.length - 1 ? [0, 1].map((c) => (q[i - 1][c] + 2 * v[c] + q[i + 1][c]) / 4) : v));
  return q;
};

/** Points on a spline through control points. */
export function spline(p, per = 8) {
  if (p.length < 3) return p;
  const out = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [p[i - 1] ?? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]], p[i], p[i + 1], p[i + 2] ?? [2 * p.at(-1)[0] - p.at(-2)[0], 2 * p.at(-1)[1] - p.at(-2)[1]]];
    for (let k = 1; k <= per; k++) {
      const t = k / per;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  return out;
}

/** Fewest evenly spaced control points whose spline stays within `slack` of the line. */
export function thinOut(line, slack = 1.6) {
  const p = resample(line, 4);
  const long = length(p);
  for (let n = 1; ; n += Math.ceil(n / 12)) {
    const few = resample(p, long / n);
    if (n * 5 > long) return few.map((v) => v.map(Math.round));
    const s = spline(few, 8);
    const off = ([x, y]) => {
      let best = Infinity;
      for (let k = 1; k < s.length; k++) {
        const [a, b] = [s[k - 1], s[k]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
      }
      return best;
    };
    if (p.every((v) => off(v) <= slack)) return few.map((v) => v.map(Math.round));
  }
}
