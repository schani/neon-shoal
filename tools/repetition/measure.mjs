/**
 * How much a façade repeats itself or another one, from rectified pictures. Pure functions, for the browser and for tests.
 * A strip is a façade seen straight on: `data` holds luminance 0..1, row 0 at the top, `scale` pixels to the metre.
 */

/** Contrast (standard deviation of log luminance) below which there is nothing to repeat: concrete, noise, stains. */
const FLOOR = 0.2;
/** Highest likeness that passes. `twins` is the share of pieces with a near double. */
export const LIMITS = { storeys: 0.4, bays: 0.4, beside: 0.45, others: 0.4, twins: 0.1 };
/** Square metres that have to agree in two façades before it counts in full: small pieces are alike by chance. Next door it is about all that the narrowest house shows. */
const FAIR = { others: 80, beside: 45 };
/** Storey height, metres. */
export const STOREY = 3.4;

const blur = (src, w, h, sigma) => {
  // Three box passes come close enough to a Gaussian.
  let a = src;
  const r = Math.max(1, Math.round(sigma * 1.2));
  const pass = (from, n, m, step, jump) => {
    const to = new Float32Array(from.length);
    for (let j = 0; j < m; j++) {
      const o = j * jump;
      let sum = 0;
      let count = 0;
      for (let i = 0; i < Math.min(r, n); i++) (sum += from[o + i * step]), count++;
      for (let i = 0; i < n; i++) {
        if (i + r < n) (sum += from[o + (i + r) * step]), count++;
        if (i - r - 1 >= 0) (sum -= from[o + (i - r - 1) * step]), count--;
        to[o + i * step] = sum / count;
      }
    }
    return to;
  };
  for (let k = 0; k < 3; k++) a = pass(pass(a, w, h, 1, w), h, w, w, 1);
  return a;
};

/** Shrink to `scale` pixels a metre by averaging. */
export function shrink({ data, width, height, scale }, to) {
  const k = scale / to;
  if (k <= 1.01) return { data, width, height, scale };
  const [w, h] = [Math.max(1, Math.floor(width / k)), Math.max(1, Math.floor(height / k))];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let [sum, n] = [0, 0];
      for (let j = Math.floor(y * k); j < Math.min(height, (y + 1) * k); j++) for (let i = Math.floor(x * k); i < Math.min(width, (x + 1) * k); i++) (sum += data[j * width + i]), n++;
      out[y * w + x] = sum / Math.max(1, n);
    }
  return { data: out, width: w, height: h, scale: to };
}

/**
 * What is left of a strip once light, paint and floor lines are taken away: openings, balconies and things hung on the wall, as
 * departures from their surroundings, up to 1 being the usual contrast thereabouts, so that shade does not count as calm.
 * The floor lines go because real buildings share them.
 */
export function prepare(strip, scale = 8) {
  const s = shrink(strip, scale);
  const { width: w, height: h } = s;
  const log = Float32Array.from(s.data, (v) => Math.log(Math.max(0, v) + 0.02));
  const around = blur(log, w, h, 2 * s.scale);
  const d = blur(log.map((v, i) => v - around[i]), w, h, 0.15 * s.scale);
  for (let y = 0; y < h; y++) {
    let mean = 0;
    for (let x = 0; x < w; x++) mean += d[y * w + x] / w;
    for (let x = 0; x < w; x++) d[y * w + x] -= mean;
  }
  // What runs up past a whole storey: piers, risers, streaks of dirt. Its own shape repeats nothing.
  const half = Math.round((STOREY * s.scale) / 2);
  for (let x = 0; x < w; x++) {
    const sum = new Float64Array(h + 1);
    for (let y = 0; y < h; y++) sum[y + 1] = sum[y] + d[y * w + x];
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, Math.min(y - half, h - 2 * half));
      const b = Math.min(h, a + 2 * half);
      d[y * w + x] -= (sum[b] - sum[a]) / (b - a);
    }
  }
  const power = blur(d.map((v) => v * v), w, h, 2.5 * s.scale);
  // A few glaring or black spots must not decide everything.
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] / Math.sqrt(power[i] + FLOOR * FLOOR) / 2) * 2;
  return { data: d, width: w, height: h, scale: s.scale };
}

/** Likeness -1..1 of a part of `a` and the same-sized part of `b`; plain areas score near 0. */
function alike(a, ax, ay, b, bx, by, w, h) {
  let [sa, sb, aa, bb, ab] = [0, 0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    let i = (ay + y) * a.width + ax;
    let j = (by + y) * b.width + bx;
    for (let x = 0; x < w; x++, i++, j++) {
      const [p, q] = [a.data[i], b.data[j]];
      sa += p;
      sb += q;
      aa += p * p;
      bb += q * q;
      ab += p * q;
    }
  }
  const n = w * h;
  const [va, vb] = [aa / n - (sa / n) ** 2, bb / n - (sb / n) ** 2];
  return (ab / n - (sa / n) * (sb / n)) / (Math.sqrt(Math.max(0, va * vb)) + 0.08);
}

/** Likeness of `a` and `b` moved by dx, dy pixels, where they overlap. 0 where that is less than `least` of the smaller one. Less than `fair` square metres count for less. */
function shifted(a, b, dx, dy, least, fair = 0) {
  const [x0, y0] = [Math.max(0, dx), Math.max(0, dy)];
  const [x1, y1] = [Math.min(a.width, b.width + dx), Math.min(a.height, b.height + dy)];
  const [w, h] = [x1 - x0, y1 - y0];
  if (w <= 0 || h <= 0 || w * h < least * Math.min(a.width * a.height, b.width * b.height)) return 0;
  return alike(a, x0, y0, b, x0 - dx, y0 - dy, w, h) * Math.min(1, Math.sqrt((w * h) / (a.scale * a.scale * fair)));
}

const best = (list) => list.reduce((a, b) => (b.score > a.score ? b : a), { score: 0, dx: 0, dy: 0 });

/** A façade against itself, moved by whole storeys and by anything wider than a pier. `p` from `prepare`. */
export function itself(p) {
  const floor = STOREY * p.scale;
  const floors = Math.floor(p.height / floor);
  const near = [-2, -1, 0, 1, 2];
  const storeys = [];
  for (let n = 1; n <= Math.max(1, Math.min(floors - 2, 8)); n++) for (const i of near) for (const j of near) storeys.push({ dx: i, dy: Math.round(n * floor) + j, score: shifted(p, p, i, Math.round(n * floor) + j, 0.3) });
  const bays = [];
  for (let dx = Math.round(1.1 * p.scale); dx < p.width * 0.65; dx++) for (const j of [-1, 0, 1]) bays.push({ dx, dy: j, score: shifted(p, p, dx, j, 0.3) });
  return { storeys: best(storeys), bays: best(bays) };
}

/** Two façades at every offset that lines up their floors. */
export function each(a, b, fair = 0) {
  const [p, q] = [a, b].map((s) => shrink(s, 4));
  const floor = STOREY * p.scale;
  const out = [];
  for (let n = -Math.floor(q.height / floor); n <= Math.floor(p.height / floor); n++)
    for (let dx = -q.width; dx <= p.width; dx++) {
      const dy = Math.round(n * floor);
      out.push({ dx, dy, score: shifted(p, q, dx, dy, 0.3, fair) });
    }
  const top = best(out);
  const k = a.scale / p.scale;
  return { score: top.score, dx: Math.round(top.dx * k), dy: Math.round(top.dy * k) };
}

const strip = (s, width, height, at) => {
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = at(x, y);
  return { ...s, width, height, data };
};
const mirrored = (s) => strip(s, s.width, s.height, (x, y) => s.data[y * s.width + s.width - 1 - x]);

/** Likeness of two prepared houses next to each other, either way round. */
const beside = (a, b) => Math.max(...[b, mirrored(b)].map((q) => each(a, q, FAIR.beside).score));

/** A strip `up` rows from its foot, over and over from left to right. */
const level = (o, x, up) => o.data[Math.max(0, o.height - up) * o.width + (x % o.width)];
/** Metres above the street between which another shop is seen, or no more than its sign. */
const SHOP = [0, STOREY];
const SIGN = [2.3, STOREY];
/** `s` with its walls half as bright, and that part of `o` in place of its own. */
const altered = (s, o, [from, to]) => {
  const wall = Float32Array.from(s.data).sort()[s.data.length >> 1] * 0.6;
  return strip(s, s.width, s.height, (x, y) => {
    const up = (s.height - y) / s.scale;
    const v = s.data[y * s.width + x];
    return up > from && up <= to ? level(o, x, s.height - y) : v > wall ? v / 2 : v;
  });
};

/** Sorts of copies. `o` is another house, for what is not copied. The first four must be noticed, hardly ever with an exception. */
const COPIES = {
  'as it is': (s) => s,
  'repainted, another sign': (s, o) => altered(s, o, SIGN),
  mirrored,
  'a storey higher': (s, o) => {
    const more = Math.round(STOREY * s.scale);
    return strip(s, s.width, s.height + more, (x, y) => (y < more ? o.data[y * o.width + (x % o.width)] : s.data[(y - more) * s.width + x]));
  },
  'repainted, another shop': (s, o) => altered(s, o, SHOP),
  'half of it': (s, o) => strip(s, s.width, s.height, (x, y) => (x < s.width >> 1 ? s.data[y * s.width + x + (s.width >> 1)] : level(o, x, s.height - y))),
};

const houses = (strips) => strips.filter((s) => s.kind === 'street');
/** For every sort of copy, how many of a district's houses would be noticed next to theirs, and whether that is enough. */
export function noticed(strips) {
  const all = houses(strips);
  return Object.entries(COPIES).map(([sort, copy], i) => {
    const seen = all.filter((s, k) => beside(prepare(s), prepare(copy(s, all[(k + 5) % all.length]))) > LIMITS.beside).length;
    return { sort, all: all.length, seen, pass: i > 3 || seen >= all.length * 0.9 };
  });
}

/** How many pairs of houses from two districts, which share nothing, would be taken for copies, and whether that is few enough. */
export function mistaken(a, b) {
  const [p, q] = [a, b].map((strips) => houses(strips).map((s) => prepare(s)));
  const all = p.length * q.length;
  const taken = p.flatMap((v) => q.filter((w) => beside(v, w) > LIMITS.beside)).length;
  return { all, taken, pass: taken <= all / 72 };
}

/**
 * Pieces a storey tall and a room wide that turn up again elsewhere: the share of them with a near double, and the two that are
 * most alike. This is what somebody spots who looks for five seconds.
 */
export function doubles(p, others = [], limit = 0.8) {
  const s = shrink(p, 5);
  const [w, h] = [Math.min(s.width, Math.round(4.2 * s.scale)), Math.round(2.9 * s.scale)];
  const floor = STOREY * s.scale;
  const all = [s, ...others.map((o) => shrink(o, 5))];
  let [pieces, twins] = [0, 0];
  let top = null;
  for (let n = 0; (n + 1) * floor <= s.height; n++)
    for (let x = 0; x + w <= s.width; x += Math.round(w / 3)) {
      const y = Math.round(s.height - (n + 1) * floor);
      if (alike(s, x, y, s, x, y, w, h) < 0.75) continue;
      pieces++;
      let mine = { score: 0 };
      all.forEach((o, k) => {
        for (let m = 0; (m + 1) * floor <= o.height; m++)
          for (const j of [-1, 0, 1]) {
            const v = Math.round(o.height - (m + 1) * floor) + j;
            if (v < 0 || v + h > o.height) continue;
            for (let u = 0; u + w <= o.width; u++) {
              if (!k && Math.abs(u - x) < w * 0.7 && Math.abs(v - y) < h * 0.7) continue;
              const score = alike(s, x, y, o, u, v, w, h);
              if (score > mine.score) mine = { score, other: k - 1, a: [x, y, w, h].map((q) => q / s.scale), b: [u, v, w, h].map((q) => q / s.scale) };
            }
          }
      });
      if (mine.score > limit) twins++;
      if (!top || mine.score > top.score) top = mine;
    }
  return { share: pieces ? twins / pieces : 0, pieces, top };
}

/**
 * A district's strips compared, each with itself and with all others. Houses of the street stand next to each other in the list.
 * One row per strip: the highest likeness of each sort, where the most alike pieces are, and which limits it broke,
 * `leeway` times as wide: drawings without texture are more alike than pictures.
 */
export function judge(strips, leeway = 1) {
  const p = strips.map((s) => prepare(s));
  const street = (i) => strips[i]?.kind === 'street';
  const top = strips.map(() => ({ beside: 0, others: 0 }));
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) {
      const next = j === i + 1 && street(i) && street(j);
      const score = next ? beside(p[i], p[j]) : each(p[i], p[j], FAIR.others).score;
      const key = next ? 'beside' : 'others';
      for (const k of [i, j]) top[k][key] = Math.max(top[k][key], score);
    }
  return strips.map((s, i) => {
    const own = itself(p[i]);
    const next = [i - 1, i + 1].filter((k) => street(i) && street(k));
    const twin = doubles(p[i], next.map((k) => p[k]));
    if (twin.top?.other >= 0) twin.top.other = next[twin.top.other];
    const row = { name: s.name, wide: s.width / s.scale, storeys: own.storeys.score, bays: own.bays.score, ...top[i], twins: twin.share, twin: twin.top };
    const why = Object.keys(LIMITS).filter((k) => row[k] > LIMITS[k] * leeway);
    return { ...row, why, pass: !why.length };
  });
}
