#!/usr/bin/env node
/**
 * Twelve cards for Mat.leaf, arranged from scanned leaves and photographed: clumps, grasses, single fronds, creepers.
 *   node tools/assets/leaves/build.mjs <Poly Haven glTF folder> <ambientCG folder> <out> [layer…]
 * Needs shrub_01, nettle_plant, pachira_aquatica_01, searsia_lucida, anthurium_botany_01, fern_02, grass_medium_01, grass_medium_02
 * (2K glTF with their Alpha pictures) and Foliage001 (1K). Writes <layer>.c.webp (colour, opacity) and <layer>.m.webp
 * (normal x, normal y, occlusion, blossom, side by side; a little blossom is a shiny leaf), each with a small first tier.
 */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readGltf } from '../props/gltf.mjs';
import { decode, png, webp } from '../props/images.mjs';
import { Sheet } from '../props/raster.mjs';

const [PH, ACG, OUT, ...only] = process.argv.slice(2);
const N = 1024;
const tmp = mkdtempSync(join(tmpdir(), 'leaves-'));
const flat = (name, v) => {
  const f = join(tmp, `${name}.png`);
  png(f, Buffer.alloc(16 * 16 * 3, v), 16, 16);
  return f;
};
const [WHITE, SHINY, BLACK] = [flat('white', 255), flat('shiny', 60), flat('black', 0)];

const scan = (id, alpha = `${id}_Alpha.png`, color = `${id}_diff_2k.jpg`) => ({ color: join(PH, id, 'textures', color), alpha: join(PH, id, 'textures', alpha) });
/** The shrub was scanned against the light: bring its leaves down to those of the others. */
const shaded = ({ color, alpha }) => {
  const f = join(tmp, 'shaded.png');
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', color, '-vf', 'eq=saturation=0.8,colorchannelmixer=rr=0.52:gg=0.6:bb=0.72', f]);
  return { color: f, alpha };
};
const SHRUB = shaded(scan('shrub_01'));
const NETTLE = scan('nettle_plant');
const PACHIRA = scan('pachira_aquatica_01', 'pachira_aquatica_01_leaves_alpha.png', 'pachira_aquatica_01_leaves_diff_2k.jpg');
const ANTHURIUM = scan('anthurium_botany_01');
const FERN = scan('fern_02');
const SEARSIA = scan('searsia_lucida');
const BLADE = { color: join(ACG, 'Foliage001_1K-JPG_Color.jpg'), alpha: join(ACG, 'Foliage001_1K-JPG_Opacity.jpg') };

/** Leaves in the pictures: foot, tip and half width, in units of `of` across. */
const cut = (files, of, foot, tip, half) => {
  const l = { foot: foot.map((v) => v / of), tip: tip.map((v) => v / of), half: half / of };
  return { ...l, files: { color: files.color, alpha: alone(files.alpha, l) } };
};
let cuts = 0;
/** Opacity of just this leaf: whatever hangs together with its middle. */
function alone(file, { foot, tip }) {
  const T = 1024;
  const a = decode(file, T, T, 1);
  const out = Buffer.alloc(T * T);
  const todo = [];
  for (const t of [0.35, 0.5, 0.65]) todo.push(Math.round((foot[1] + (tip[1] - foot[1]) * t) * T) * T + Math.round((foot[0] + (tip[0] - foot[0]) * t) * T));
  while (todo.length) {
    const o = todo.pop();
    if (o < 0 || o >= T * T || out[o] || a[o] < 90) continue;
    out[o] = a[o];
    todo.push(o - 1, o + 1, o - T, o + T);
  }
  const f = join(tmp, `cut${cuts++}.png`);
  png(f, out, T, T);
  return f;
}
const HEART = [cut(SHRUB, 480, [283, 172], [278, 8], 65), cut(SHRUB, 480, [175, 365], [165, 196], 63), cut(SHRUB, 480, [394, 342], [412, 188], 54), cut(SHRUB, 480, [396, 158], [388, 63], 36)];
const YELLOW = [cut(SHRUB, 480, [78, 420], [68, 283], 56)];
const LOBED = [cut(NETTLE, 644, [318, 545], [307, 400], 70), cut(NETTLE, 644, [148, 238], [18, 262], 60), cut(NETTLE, 644, [118, 98], [12, 98], 62), cut(NETTLE, 644, [132, 408], [14, 408], 54), cut(NETTLE, 644, [516, 545], [622, 552], 58)];
const HAND = [cut(PACHIRA, 480, [128, 228], [128, 18], 112), cut(PACHIRA, 480, [332, 222], [332, 18], 102), cut(PACHIRA, 480, [128, 470], [128, 216], 112), cut(PACHIRA, 480, [332, 432], [332, 212], 102)];
const BROAD = [cut(ANTHURIUM, 480, [58, 426], [348, 420], 88), cut(ANTHURIUM, 480, [345, 262], [40, 306], 58), cut(ANTHURIUM, 480, [436, 462], [398, 202], 46)];
const FROND = [cut(FERN, 480, [68, 440], [87, 50], 34), cut(FERN, 480, [190, 362], [182, 10], 32), cut(FERN, 480, [368, 410], [376, 48], 34)];
const STRAP = [cut(BLADE, 644, [38, 586], [52, 58], 24), cut(BLADE, 644, [107, 586], [108, 36], 14), cut(BLADE, 644, [230, 580], [224, 58], 14), cut(BLADE, 644, [476, 586], [498, 70], 20)];
const OVAL = [cut(SEARSIA, 700, [118, 262], [30, 150], 36), cut(SEARSIA, 700, [212, 274], [134, 168], 32), cut(SEARSIA, 700, [346, 174], [258, 262], 32), cut(SEARSIA, 700, [200, 162], [308, 100], 27), cut(SEARSIA, 700, [364, 138], [400, 20], 27)];
const STEM = cut(SHRUB, 480, [300, 470], [470, 470], 5);

const add = (a, b, t = 1) => a.map((v, i) => v + b[i] * t);
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** x right, y up, z towards the camera; the card is the unit square. */
class Bed {
  parts = new Map();
  constructor(seed) {
    this.seed = seed * 7919 + 13;
  }
  rnd = (a = 0, b = 1) => a + (b - a) * ((this.seed = (this.seed * 48271) % 2147483647) / 2147483647);
  pick = (list) => list[Math.floor(this.rnd() * list.length)];
  part(files, blossom) {
    const k = `${files.color}|${files.alpha}|${blossom}`;
    if (!this.parts.has(k)) this.parts.set(k, { files, blossom, position: [], normal: [], uv: [], index: [] });
    return this.parts.get(k);
  }

  /** One leaf from its foot along `dir`, facing `face`, folded along the midrib and bending by `droop` towards `pull`. */
  leaf(kind, foot, dir, face, length, { wide = 1, droop = 0.3, pull = [0, -1, 0], fold = 0.25, blossom = false } = {}) {
    const p = this.part(kind.files, blossom);
    const [du, dv] = [kind.tip[0] - kind.foot[0], kind.tip[1] - kind.foot[1]];
    const l = Math.hypot(du, dv);
    const across = [-dv / l, du / l];
    const half = (kind.half / l) * length * wide;
    const rows = 5;
    let at = foot;
    let d = norm(dir);
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const side = norm(cross(d, face));
      const n = cross(side, d);
      const base = p.position.length / 3;
      for (const s of [-1, 0, 1]) {
        p.position.push(...add(add(at, side, s * half), n, s ? 0 : -fold * half));
        p.normal.push(...norm(add(n, side, s * fold * 1.6)));
        p.uv.push(kind.foot[0] + du * t - across[0] * s * kind.half, kind.foot[1] + dv * t - across[1] * s * kind.half);
      }
      if (i) for (const k of [0, 1]) p.index.push(base + k - 3, base + k - 2, base + k + 1, base + k - 3, base + k + 1, base + k);
      d = norm(add(d, pull, droop / rows));
      at = add(at, d, length / rows);
    }
  }

  stem(path, r) {
    for (let i = 0; i + 1 < path.length; i++) {
      const d = add(path[i + 1], path[i], -1);
      this.leaf(STEM, path[i], d, [0, 0, 1], Math.hypot(...d) * 1.02, { wide: (r / (STEM.half / Math.hypot(STEM.tip[0] - STEM.foot[0], STEM.tip[1] - STEM.foot[1]))) / Math.hypot(...d), droop: 0, fold: -0.8 });
    }
  }

  /** Whole scanned plants: base at (x, y), `tall` high. */
  plant(id, name, x, y, tall, { turn = 0, z = 0 } = {}) {
    const g = readGltf(join(PH, id, `${id}.gltf`), new RegExp(`^${name}$`));
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const s of g.parts) s.position.forEach((v, i) => ((lo[i % 3] = Math.min(lo[i % 3], v)), (hi[i % 3] = Math.max(hi[i % 3], v))));
    const k = tall / (hi[1] - lo[1]);
    const [c, sn] = [Math.cos(turn), Math.sin(turn)];
    for (const s of g.parts) {
      const m = g.materials[s.material];
      const p = this.part({ color: join(PH, id, m.color), alpha: /bark|trunk/.test(m.name) ? null : join(PH, id, 'textures', `${id}_Alpha.png`) }, false);
      const base = p.position.length / 3;
      for (let i = 0; i < s.position.length; i += 3) {
        const [a, b, d] = [s.position[i] - (lo[0] + hi[0]) / 2, s.position[i + 1] - lo[1], s.position[i + 2] - (lo[2] + hi[2]) / 2];
        p.position.push((a * c + d * sn) * k + x, b * k + y, (d * c - a * sn) * k + z);
        p.normal.push(s.normal[i] * c + s.normal[i + 2] * sn, s.normal[i + 1], s.normal[i + 2] * c - s.normal[i] * sn);
      }
      for (const v of s.uv) p.uv.push(v);
      for (const v of s.index) p.index.push(base + v);
    }
  }

  draw() {
    const view = { center: [0.5, 0.5, 0], right: [1, 0, 0], up: [0, 1, 0], half: [0.5, 0.5] };
    const parts = [...this.parts.values()];
    const main = new Sheet(N);
    main.draw(parts.map((p) => ({ ...p, material: { files: p.files } })), view, 0, 0, N, N);
    main.bleed(24);
    const flowers = new Sheet(N);
    if (parts.some((p) => p.blossom)) flowers.draw(parts.map((p) => ({ ...p, material: { files: { color: p.blossom === 'shiny' ? SHINY : p.blossom ? WHITE : BLACK, alpha: p.files.alpha } } })), view, 0, 0, N, N);
    return { main, flowers };
  }
}

/** Leaves over the front of a ball, the lower and inner ones first, so that depth darkens the middle. */
function mound(b, kinds, count, size, { rim = 0.4, flat = 0.55, cy = 0.5, droop = 0.35, old = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = b.rnd(0, Math.PI * 2);
    const r = Math.sqrt(b.rnd()) * rim;
    const z = Math.sqrt(Math.max(0, 1 - (r / rim) ** 2)) * flat * b.rnd(0.25, 1);
    const out = norm([Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6 + 0.12, z * 0.55]);
    const l = size * b.rnd(0.65, 1.25);
    const dir = norm(add(out, [b.rnd(-0.6, 0.6), b.rnd(-0.5, 0.5), 0]));
    const face = norm(add([0, 0.35, 0.9], out, 0.6 * b.rnd()));
    b.leaf(b.rnd() < old ? b.pick(YELLOW) : b.pick(kinds), [0.5 + Math.cos(a) * r - dir[0] * l * 0.5, cy + Math.sin(a) * r * 1.02 - dir[1] * l * 0.5, z], dir, face, l, { droop: b.rnd(0, droop) });
  }
}

/** Creepers as seen upside down: they grow from the bottom edge, and everything heavy points up. */
function creeper(b, kinds, strands, size, { gap = 0.42, blossom = null, old = 0.04 } = {}) {
  for (let i = 0; i < strands; i++) {
    const x0 = 0.1 + (0.8 * (i + 0.5)) / strands + b.rnd(-0.05, 0.05);
    const long = b.rnd(0.55, 0.97);
    const [w, f, z] = [b.rnd(0.01, 0.035), b.rnd(4, 9), b.rnd(-0.1, 0.1)];
    const at = (t) => [x0 + w * Math.sin(t * f + i) + (0.5 - x0) * 0.12 * t, t * long, z];
    const n = Math.round(long / (size * gap));
    b.stem(Array.from({ length: 13 }, (_, k) => at(k / 12)), 0.0035);
    for (let k = 0; k < n; k++) {
      const t = (k + b.rnd(0.1, 0.9)) / n;
      const side = k % 2 ? 1 : -1;
      const flower = blossom !== null && b.rnd() < blossom * (0.35 + t);
      const l = size * b.rnd(0.6, 1.2) * (1 - 0.35 * t) * (flower ? 0.62 : 1);
      for (let q = 0; q < (flower ? 5 : 1); q++) {
        const spin = flower ? q * 1.26 + k : 0;
        const dir = flower ? [Math.cos(spin), Math.sin(spin), 0.35] : [side * b.rnd(0.35, 1), b.rnd(0.2, 1), b.rnd(-0.1, 0.5)];
        const foot = add(at(t), [flower ? side * 0.02 : 0, 0, flower ? 0.1 : b.rnd(0, 0.06)]);
        b.leaf(b.rnd() < old && !flower ? b.pick(YELLOW) : b.pick(kinds), foot, dir, norm([side * b.rnd(0, 0.5), -0.25, 1]), l, { droop: b.rnd(0.2, 0.7), pull: [0, 1, 0], blossom: flower });
      }
    }
  }
}

/** The same leaves another shade: hue in degrees, towards blue above 0. */
const shades = new Map();
const shade = (leaf, hue, light) => {
  const k = `${leaf.files.color} ${hue} ${light}`;
  if (!shades.has(k)) {
    const f = join(tmp, `shade${shades.size}.png`);
    spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', leaf.files.color, '-vf', `hue=h=${hue},colorchannelmixer=rr=${light}:gg=${light}:bb=${light}`, f]);
    shades.set(k, f);
  }
  return { ...leaf, files: { ...leaf.files, color: shades.get(k) } };
};

/**
 * Loose spray of a creeper as seen upside down: shoots with leaves of their own size and shade on both sides, and between them the
 * wall. Several of these lie over one another, so a card has no outline and covers less than half of its square.
 */
function spray(b, kinds, size) {
  const FRESH = [[-10, 0.72], [-6, 0.86], [0, 1], [5, 1.1], [10, 1.25], [12, 1.4]].map(([hue, light]) => kinds.map((k) => shade(k, hue, light)));
  const UNDER = kinds.map((k) => shade(k, -8, 0.5));
  const OLD = [shade(YELLOW[0], 0, 0.8), shade(YELLOW[0], -14, 0.62)];
  const leaf = (at, dir, l, under) => {
    const old = b.rnd() < 0.05;
    const face = norm([b.rnd(-0.75, 0.75), b.rnd(-0.6, 0.35), 1]);
    b.leaf(old ? b.pick(OLD) : under ? b.pick(UNDER) : b.pick(b.pick(FRESH)), at, dir, face, l, { droop: b.rnd(0.1, 0.6), pull: [0, 0.4, -1], blossom: !under && !old && b.rnd() < 0.07 ? 'shiny' : false });
  };
  for (const [n, z, under] of [[12, -0.3, true], [19, 0, false]])
    for (let i = 0; i < n; i++) {
      const [x0, y0] = [0.1 + (0.8 * (i + b.rnd())) / n, b.rnd(0.03, 0.5)];
      const long = Math.min(0.93 - y0, b.rnd(0.28, 0.62));
      const [lean, w, f] = [b.rnd(-0.3, 0.3), b.rnd(0.01, 0.03), b.rnd(8, 16)];
      const at = (t) => [Math.min(0.95, Math.max(0.05, x0 + lean * long * t + w * Math.sin(t * f * long + i))), y0 + long * t, z + 0.02 * (i % 3)];
      b.stem(Array.from({ length: 9 }, (_, k) => at(k / 8)), 0.0017);
      const count = Math.round(long / (size * 0.36));
      for (let k = 0; k < count; k++) {
        const t = (k + b.rnd(0.1, 0.9)) / count;
        const side = k % 2 ? 1 : -1;
        if (b.rnd() < 0.12) continue;
        leaf(add(at(t), [0, 0, b.rnd(0, 0.06)]), [side * b.rnd(0.25, 1), b.rnd(0.35, 1), b.rnd(-0.1, 0.4)], size * b.rnd(0.55, 1.25) * (1 - 0.4 * t), under);
      }
    }
}

/** Bush from the side: boughs fan out of the bottom edge, leafless there, dark inside and behind, light at their ends. */
function shrub(b, kinds, size) {
  const TONES = [0.2, 0.3, 0.42, 0.56, 0.72, 0.9].map((light, i) => kinds.map((k) => shade(k, 20 - 2.5 * i, light)));
  for (const [n, z, tone, reach] of [[13, -0.3, 0, 0.86], [15, 0, 1.2, 0.94], [11, 0.25, 2.2, 0.72]])
    for (let i = 0; i < n; i++) {
      const a = ((i + b.rnd(0.2, 0.8)) / n - 0.5) * 2.5;
      const long = reach * b.rnd(0.7, 1) * (1 - 0.32 * Math.abs(a / 1.25) ** 2);
      const [w, f] = [b.rnd(0.01, 0.03), b.rnd(4, 8)];
      const at = (t) => [0.5 + a * 0.08 + Math.sin(a) * long * 0.62 * t ** 0.85 + w * Math.sin(t * f + i), 0.01 + long * (Math.cos(a) * t + 0.28 * Math.abs(Math.sin(a)) * t * t), z + 0.02 * (i % 3)];
      b.stem(Array.from({ length: 9 }, (_, k) => at(k / 8)), 0.0028);
      const count = Math.round((long * 0.8) / (size * 0.24));
      for (let k = 0; k < count; k++) {
        const t = 0.2 + (0.8 * (k + b.rnd(0.1, 0.9))) / count;
        const [p, q] = [at(t), at(t - 0.05)];
        const [ux, uy] = norm([p[0] - q[0], p[1] - q[1]]);
        const side = (k % 2 ? 1 : -1) * b.rnd(0.35, 1.3) * (1.15 - t);
        const light = Math.max(0, Math.min(5, Math.floor(tone + 2.4 * t * t + b.rnd(-0.4, 1.3))));
        b.leaf(b.pick(TONES[light]), add(p, [0, 0, b.rnd(0, 0.08)]), [ux - uy * side, uy + ux * side, b.rnd(-0.2, 0.5)], norm([b.rnd(-0.7, 0.7), b.rnd(-0.2, 0.8), 1]), size * b.rnd(0.65, 1.2) * (1.1 - 0.35 * t), { droop: b.rnd(0, 0.5) });
      }
    }
}

/** One leaf rising from the bottom edge, leaflets on both sides of the midrib. */
function palm(b) {
  const at = (t) => [0.5 + 0.012 * Math.sin(t * 5), 0.01 + 0.9 * t, 0];
  const n = 62;
  for (let i = 0; i < n; i++) {
    const t = 0.1 + (0.9 * i) / n;
    const l = 0.47 * Math.sin(Math.PI * Math.min(1, 0.16 + 0.8 * t)) ** 0.7;
    for (const s of [-1, 1]) {
      const rise = 0.42 + 0.8 * t ** 2 + b.rnd(-0.12, 0.12);
      b.leaf(b.pick(STRAP), add(at(t), [0, 0, 0.004 * i]), [s, rise, b.rnd(-0.15, 0.2)], norm([-s * 0.35, 0.1, 1]), l * b.rnd(0.85, 1.05), { droop: b.rnd(0.05, 0.35), wide: 0.85, fold: 0.5 });
    }
  }
  b.stem(Array.from({ length: 13 }, (_, k) => at(k / 12)), 0.009);
}

const CARDS = [
  (b) => mound(b, HAND, 90, 0.23, { rim: 0.39 }),
  (b) => shrub(b, OVAL, 0.068),
  (b) => spray(b, HEART, 0.088),
  (b) => {
    for (let i = 0; i < 9; i++) b.plant('grass_medium_01', `grass_medium_01_${['mid_b', 'mid_c', 'tall_b', 'mid_a', 'tall_c', 'large_b', 'mid_b', 'tall_a', 'large_c'][i]}_LOD0`, 0.16 + (0.68 * i) / 8, -0.02, [0.55, 0.62, 0.95, 0.6, 0.85, 0.42, 0.62, 0.9, 0.4][i], { turn: b.rnd(0, 6), z: b.rnd(-0.2, 0.2) });
  },
  (b) => {
    for (let i = 0; i < 30; i++) {
      const x = b.rnd(-1, 1);
      b.leaf(b.pick(STRAP), [0.5 + x * 0.16, -0.01, b.rnd(-0.1, 0.1)], [x * 0.5 + b.rnd(-0.1, 0.1), 1, b.rnd(-0.2, 0.3)], norm([-x, 0.2, 1]), b.rnd(0.6, 1.02), { droop: b.rnd(0.1, 0.9), pull: [Math.sign(x) * 0.8, -0.5, 0], wide: b.rnd(0.8, 1.3) });
    }
  },
  (b) => {
    for (let i = 0; i < 7; i++) b.plant('grass_medium_02', `grass_medium_02_${'cdbedcb'[i]}`, 0.2 + 0.1 * i, -0.01, b.rnd(0.55, 0.92), { turn: b.rnd(0, 6), z: b.rnd(-0.2, 0.2) });
  },
  (b) => b.leaf(FROND[0], [0.5, 0, 0], [0, 1, 0], [0, 0, 1], 1, { droop: 0, wide: 1.9, fold: 0.3 }),
  palm,
  (b) => b.leaf(BROAD[0], [0.5, 0, 0], [0, 1, 0], [0, 0, 1], 1, { droop: 0, wide: 1.25, fold: 0.35 }),
  (b) => creeper(b, HEART, 9, 0.105, { gap: 0.36, old: 0 }),
  (b) => creeper(b, LOBED, 10, 0.1, { gap: 0.33, old: 0 }),
  (b) => creeper(b, HEART, 9, 0.095, { gap: 0.36, blossom: 0.75, old: 0 }),
];

mkdirSync(OUT, { recursive: true });
const shrink = (data, w, h, planes, k) => {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', planes === 1 ? 'gray' : 'rgba', '-s', `${w}x${h}`, '-i', '-', '-vf', `scale=${w / k}:${h / k}:flags=area`, '-f', 'rawvideo', '-pix_fmt', planes === 1 ? 'gray' : 'rgba', '-'], { input: data, maxBuffer: 1 << 28 });
  return r.stdout;
};
CARDS.forEach((compose, i) => {
  if (only.length && !only.includes(String(i))) return;
  const b = new Bed(i + 1);
  compose(b);
  const { main, flowers } = b.draw();
  const color = Buffer.alloc(N * N * 4);
  const mask = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = y * N + x;
      main.color.copy(color, o * 4, o * 3, o * 3 + 3);
      color[o * 4 + 3] = main.alpha[o];
      [main.normal[o * 3], main.normal[o * 3 + 1], main.arm[o * 3], flowers.color[o * 3]].forEach((v, k) => (mask[y * N * 4 + k * N + x] = v));
    }
  const kb = [
    webp(join(OUT, `${i}.c.webp`), color, N, N, 78),
    webp(join(OUT, `${i}.c.s.webp`), shrink(color, N, N, 4, 4), N / 4, N / 4, 72),
    webp(join(OUT, `${i}.m.webp`), shrink(mask, N * 4, N, 1, 2), N * 2, N / 2, 70),
  ].map((v) => Math.round(v / 1024));
  console.log(i, `${kb.join(' + ')} KB`);
});
