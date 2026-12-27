// Hard things worn on the head or carried, as parts for `machine` in chrome.mjs. Those of others: public/assets/people/LICENSES.md.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Region } from './bodies.mjs';
import { dot, hull, solids, sorted, turned } from './chrome.mjs';
import { glb, materials } from './glb.mjs';
import { pixels } from './pix.mjs';
import { BONES } from './rig.mjs';
import { cross, unit } from './shell.mjs';

const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** Rings of as many points each, joined; closed at the ends. */
function lofted(rings) {
  const out = [];
  for (let k = 1; k < rings.length; k++)
    rings[k].forEach((_, i) => {
      const j = (i + 1) % rings[k].length;
      const [a, b, c, d] = [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]];
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    });
  for (const [ring, way] of [[rings[0], -1], [rings.at(-1), 1]]) for (let i = 2; i < ring.length; i++) out.push(...ring[0], ...(way > 0 ? [...ring[i - 1], ...ring[i]] : [...ring[i], ...ring[i - 1]]));
  return Float64Array.from(out);
}
/** A band along `path`, `[out, up]` by corners of its section; `away(p)`: which way is out. */
function band(path, section, away) {
  return lofted(path.map((p, i) => {
    const t = unit(add(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)], -1));
    const o = away(p);
    const out = unit(add(o, t, -(o[0] * t[0] + o[1] * t[1] + o[2] * t[2])));
    const up = cross(t, out);
    return section.map(([x, y]) => add(add(p, out, x), up, y));
  }));
}
/** A box with its edges cut off. */
const chip = ([x, y, z], [w, h, d], cut) =>
  Float64Array.from(hull([-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].flatMap((c) => [[cut, 0, 0], [0, cut, 0], [0, 0, cut]].map((off) => [x + a * (w - cut + off[0]), y + b * (h - cut + off[1]), z + c * (d - cut + off[2])]))))).flat(2));
/** Sections of bands: with rounded edges on the outside, or nothing but a front and a back. */
const spar = (w, h) => [[w, -h], [w, h], [-w, 0]];
const oblong = (w, h, cut) => [[w, -h + cut], [w, h - cut], [w - cut, h], [-w, h], [-w, -h], [w - cut, -h]];

/** Of a head, in metres from between the eyes: how far bridge and temples lie, where the bone is seen from there, and round its axis how far the forehead is from it, every 20 degrees, then neck and skull from 60 on. */
const HEADS = {
  m: { front: 0.05, side: 0.089, back: -0.05, bone: [0, 0.099, 0.086], brow: [0.109, 0.106, 0.095], neck: [0.088, 0.082, 0.071, 0.071, 0.073, 0.072, 0.074], skull: [0.089, 0.088, 0.085, 0.086, 0.089, 0.09, 0.091], size: 1 },
  f: { front: 0.041, side: 0.083, back: -0.052, bone: [0, 0.09, 0.0855], brow: [0.109, 0.106, 0.092], neck: [0.077, 0.066, 0.061, 0.058, 0.055, 0.055, 0.056], skull: [0.084, 0.084, 0.079, 0.078, 0.079, 0.08, 0.081], size: 0.94 },
};
const AXIS = -0.085;
const round = (p) => unit([p[0], 0, p[2] - AXIS]);
/** Straps from the cheeks round the neck and over the ears. */
function straps(put, { neck, skull }, [x, y, z], level) {
  const n = [20, 10, 5, 4][level];
  for (const [radii, height] of [[neck, (t) => y - 0.002 + 0.006 * t], [skull, (t) => y + 0.035 + 0.115 * Math.sin((Math.min(1, t * 1.7) * Math.PI) / 2)]]) {
    const path = range(n * 2 + 1, (i) => {
      const a = (i / n - 1) * 120;
      const t = 1 - Math.abs(a) / 120;
      const at = t * 6;
      const k = Math.min(5, Math.floor(at));
      const r = radii[k] + (radii[k + 1] - radii[k]) * (at - k);
      const w = ((180 - a) * Math.PI) / 180;
      const p = [Math.sin(w) * r, height(t), AXIS + Math.cos(w) * r];
      const near = Math.max(0, 1 - t * 7);
      return [p[0] + (Math.sign(p[0]) * x - p[0]) * near, p[1] + (y - p[1]) * near, p[2] + (z - p[2]) * near];
    });
    put('Head', Region.rubber, band(path, level > 1 ? spar(0.0016, 0.007) : oblong(0.0014, 0.0065, 0.0006), round), true);
  }
}

/** A band round the head, from `front` metres up to `rear` behind, `half` as high; from so many degrees on, if it is held by something in front. */
function girdle(put, { brow, skull }, front, rear, half, level, from = 0) {
  const n = [24, 12, 7, 5][level];
  const radii = [...brow, ...skull];
  const path = range(n * 2 + 1, (i) => {
    const a = (i / n - 1) * (180 - from);
    const [turn, at] = [180 - Math.abs(a), (180 - Math.abs(a)) / 20];
    const k = Math.min(radii.length - 2, Math.floor(at));
    const r = radii[k] + (radii[k + 1] - radii[k]) * (at - k) + 0.0015;
    const w = Math.sign(a || 1) * (turn * Math.PI) / 180;
    return [Math.sin(w) * r, front + (rear - front) * Math.min(1, Math.max(0, (turn - 40) / 80)), AXIS + Math.cos(w) * r];
  });
  put('Head', Region.rubber, band(path, level > 1 ? spar(0.0018, half) : oblong(0.0016, half, 0.0007), round), true);
}

/** Dark glass from temple to temple under a bar with a line of light. */
function visor(put, { front, side, back }, raw, level) {
  const n = [22, 11, 5, 3][level];
  const ends = [5, 3, 1, 1][level];
  const wrap = (a, more = 0) => {
    const w = (a * Math.PI) / 2;
    return [(side + more) * Math.sign(a) * Math.abs(Math.sin(w)) ** 0.86, back + (front + more - back) * Math.max(0, Math.cos(w)) ** 0.62];
  };
  const top = (a) => 0.0175 - 0.007 * a * a;
  const low = (a) => -0.029 + 0.019 * Math.abs(a) ** 1.7 + 0.013 * Math.exp(-((a / 0.12) ** 2));
  put('Head', Region.lens, lofted(range(n * 2 + 1, (i) => {
    const a = (i / n - 1) * 0.985;
    const down = [5, 3, 1, 1][level];
    const outer = range(down + 1, (k) => {
      const t = k / down;
      const [x, z] = wrap(a, 0.0035 * Math.sin(Math.PI * t) - 0.004 * t);
      return [x, top(a) + (low(a) - top(a)) * t, z];
    });
    const [x0, z0] = wrap(a, -0.0025);
    const [x1, z1] = wrap(a, -0.0065);
    return [...outer, [x1, low(a) + 0.0006, z1], [x0, top(a), z0]];
  })));
  const temple = (s) => range(ends, (i) => [s * (side + 0.0015 - 0.002 * ((i + 1) / ends)), 0.0105 - 0.006 * ((i + 1) / ends) ** 2, back - ((i + 0.6) / (ends - 0.4)) * (back + 0.118)]);
  const bar = [...temple(-1).reverse(), ...range(n * 2 + 1, (i) => {
    const a = i / n - 1;
    const [x, z] = wrap(a, 0.0015);
    return [x, top(a) + 0.0005, z];
  }), ...temple(1)];
  put('Head', Region.shell, band(bar, level > 1 ? spar(0.003, 0.0046) : oblong(0.0028, 0.0042, 0.0012), round));
  put('Head', Region.glow, band(range(n * 2 + 1, (i) => {
    const a = (i / n - 1) * 0.72;
    const [x, z] = wrap(a, 0.0043);
    return [x, top(a) - 0.0022, z];
  }), level > 1 ? spar(0.002, 0.0024) : oblong(0.0009 + level * 0.0003, 0.0011 + level * 0.0005, 0.0003), round));
  if (level > 1) return;
  for (const s of [-1, 1]) {
    put('Head', Region.alloy, chip([s * (side + 0.0045), 0.0085, -0.07], [0.0042, 0.0085, 0.019], 0.0018));
    put('Head', Region.steel, turned([s * (side + 0.008), 0.0085, -0.06], [s * (side + 0.02), 0.0085, -0.06], [[0, 0.0045], [0.0012, 0.0045], [0.0017, 0.0038], [0.0017, 0.0014], [0.0006, 0.0012], [0.0006, 0]], 12));
  }
}

/** A lens before the right eye, held by an arm from a pod over the ear. */
function monocle(put, { front, side }, raw, level) {
  const n = [28, 16, 8, 6][level];
  const eye = [-0.032, 0.001, front - 0.002];
  const ahead = add(eye, [-0.12, 0, 1]);
  put('Head', Region.alloy, turned(eye, ahead, [[0, 0.0168], [-0.002, 0.0175], [-0.002, 0.0198], [0.004, 0.0204], [0.0075, 0.0196], [0.0075, 0.018], [0.006, 0.0172]], n));
  put('Head', Region.glow, turned(eye, ahead, [[0.0058, 0.0174], [0.0066, 0.0171], [0.0066, 0.0158], [0.0054, 0.0156 - level * 0.001]], n));
  put('Head', Region.lens, turned(eye, ahead, [[0.0045, 0.0162], [0.0062, 0.012], [0.007, 0.006], [0.0072, 0]], n));
  const arm = [[-0.0505, 0.006, front + 0.001], [-0.062, 0.01, front - 0.008], [-side * 0.9, 0.013, front - 0.035], [-side - 0.003, 0.014, -0.03], [-side - 0.004, 0.013, -0.06]];
  put('Head', Region.steel, band(arm, level > 1 ? spar(0.0018, 0.0034) : oblong(0.0016, 0.0032, 0.0008), round));
  put('Head', Region.shell, chip([-side - 0.005, 0.011, -0.075], [0.0052, 0.0115, 0.024], 0.0026));
  if (level > 1) return;
  put('Head', Region.steel, turned([-side - 0.0095, 0.011, -0.064], [-side - 0.02, 0.011, -0.064], [[0, 0.0055], [0.0015, 0.0055], [0.002, 0.0045], [0.002, 0.0015], [0.0006, 0.0012], [0.0006, 0]], 14));
}

/** Middle and normal of a triangle. */
const middle = ([a, b, c]) => [add(add(a, b), c).map((v) => v / 3), unit(cross(add(b, a, -1), add(c, a, -1)))];
/** Like `sorted`, but every triangle on its own. */
function each(tris, region) {
  const lists = new Map();
  for (let i = 0; i < tris.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => Array.from(tris.subarray(i + k, i + k + 3)));
    const r = region(...middle([a, b, c]));
    (lists.get(r) ?? lists.set(r, []).get(r)).push(...a, ...b, ...c);
  }
  return [...lists].map(([r, list]) => ({ region: r, tris: Float64Array.from(list) }));
}
/** A disc of `region` round a point of the model, facing `way`. */
const disc = (put, { size, bone }, region, at, way, radius, sides) => {
  const o = add(at.map((v) => v * size), bone, -1);
  put('Head', region, turned(o, add(o, way), [[0, radius], [0.0005, 0]], sides), true);
};
/** What the pictures of a model show in the middle of a triangle: { color, rough }, from 0 to 1. */
const seen = new Map();
function shown(file) {
  if (seen.has(file)) return seen.get(file);
  const dir = mkdtempSync(join(tmpdir(), 'gadget-'));
  const maps = Object.fromEntries(Object.entries(materials(file, dir)).map(([k, m]) => [k, ['color', 'rough'].map((c) => m[c] && pixels(m[c], 512))]));
  rmSync(dir, { recursive: true });
  const at = ({ size, data }, uv) => {
    const [x, y] = uv.map((v) => Math.floor((v - Math.floor(v)) * size));
    return [0, 1, 2].map((c) => data[(y * size + x) * 4 + c] / 255);
  };
  seen.set(file, (material, uv) => { const [color, rough] = maps[material]; return { color: color ? at(color, uv) : [1, 1, 1], rough: rough ? at(rough, uv)[1] : 1 }; });
  return seen.get(file);
}
/** The parts of a model fitted to the man's head. `regions`: what its materials are here, or how to tell by place and normal of a triangle, or those and size of a smooth face, or what its pictures show there, undefined for what is left out like all that `keep` refuses. */
function model(put, whole, { size, bone }, raw, name, regions, keep = () => true) {
  const file = join(raw, 'scout', `${name}.glb`);
  for (const { material, tris, uv } of glb(file)) {
    const region = regions[material] ?? regions['*'];
    if (region === undefined) continue;
    const lists = new Map();
    for (let i = 0; i < tris.length; i += 9) {
      const t = [0, 3, 6].map((k) => [tris[i + k], tris[i + k + 1], tris[i + k + 2]]);
      if (!t.every(keep)) continue;
      const kind = region.length > 3 ? region(...middle(t), 0, shown(file)(material, [0, 1].map((k) => (uv[(i / 3) * 2 + k] + uv[(i / 3) * 2 + 2 + k] + uv[(i / 3) * 2 + 4 + k]) / 3))) : -1;
      if (kind === undefined) continue;
      (lists.get(kind) ?? lists.set(kind, []).get(kind)).push(...t.flatMap((p) => add(p.map((v) => v * size), bone, -1)));
    }
    if (region.length > 3) whole('Head', [...lists].map(([r, list]) => ({ region: r, tris: Float64Array.from(list) })));
    else for (const out of lists.values()) {
      const list = Float64Array.from(out);
      if (typeof region === 'function') whole('Head', (region.length < 3 ? each : sorted)(list, region));
      else put('Head', region, list);
    }
  }
}
const { shell, alloy, rubber, lens, steel, glow } = Region;
/** Two square filters before the mouth. */
function respirator(put, head, raw, level, whole) {
  model(put, whole, head, raw, 'respirator_a', { plastic_dark: shell, painted: shell, painted_yellow: alloy, plastic_light: rubber, cloth: steel, glass: alloy, rubber }, ([, , z]) => z > 0.045);
  const [x, y, z] = add([0, 0.0315 * head.size, 0.1705 * head.size], head.bone, -1);
  put('Head', glow, turned([x, y, z], [x, y, z + 1], [[-0.001, 0.0118], [0.0008, 0.0118], [0.0008, 0.0104 - level * 0.0015], [-0.001, 0.0104 - level * 0.0015]], [24, 14, 8, 6][level]), true);
  straps(put, head, [0.055 * head.size, -0.075, -0.01], level);
}
/** A half mask with two round cartridges. */
const rebreather = (put, head, raw, level, whole) => model(put, whole, head, raw, 'respirator_b', { plastic_dark: shell, metal: rubber, rubber: steel });

/** Box goggles on a wide strap. */
function goggles(put, head, raw, level, whole) {
  model(put, whole, head, raw, 'goggles_a', { '*': (p, n) => (n[2] > 0.93 && p[2] > 0.028 * head.size ? lens : rubber) });
  girdle(put, head, 0.004, 0.035, 0.011, level, 55);
}
/** Four tubes that glow towards the eyes, on a band round the forehead. */
function nightvision(put, head, raw, level, whole) {
  const sides = [18, 12, 7, 5][level];
  model(put, whole, head, raw, 'nightvision_b', { '*': (p, n, area) => (n[2] > 0.85 && area > 0.00012 ? lens : area > 0.0002 ? shell : steel) });
  for (const s of [-1, 1]) disc(put, head, glow, [s * 0.0205, 0.0975, 0.1205], [0, -0.17, -1], 0.014, sides);
  girdle(put, head, 0.05, 0.05, 0.012, level);
  put('Head', steel, chip([0, 0.054, head.brow[0] + AXIS + 0.004], [0.017, 0.017, 0.006], 0.002), true);
}
/** Ear cups with a ring of light, and a microphone before the mouth. */
function headset(put, head, raw, level, whole) {
  const { size, bone } = head;
  model(put, whole, head, raw, 'headset_boom', { '*': (p, n, area) => (Math.abs(p[0]) < 0.094 * size || p[1] > 0.045 ? rubber : p[2] > -0.03 || area < 0.0003 ? steel : shell) });
  for (const s of [-1, 1]) {
    const [x, y, z] = add([s * 0.1185 * size, 0.062 * size, 0], bone, -1);
    put('Head', glow, turned([x, y, z], [x + s, y, z], [[-0.002, 0.0135], [0.001, 0.0135], [0.001, 0.0118 - level * 0.001], [-0.002, 0.0118 - level * 0.001]], [22, 14, 8, 6][level]), true);
  }
}
/** A hard hat with a lamp. */
function lightbar(put, head, raw, level, whole) {
  model(put, whole, head, raw, 'hardhat_lamp', { '*': (p) => (p[2] > 0.042 && Math.abs(p[0] - 0.008) < 0.024 && p[1] > 0.045 ? steel : shell) });
  disc(put, head, glow, [0.001, 0.194, 0.168], [0, 0.1, 1], 0.0165, [20, 14, 8, 6][level]);
}

/** A line of light over the front of a helmet, `radii` from its middle every 10 degrees, from one angle to another. */
function streak(put, { size, bone }, radii, y, from, to, half, level) {
  const n = Math.max(2, [10, 6, 4, 3][level]);
  put('Head', glow, band(range(n + 1, (i) => {
    const a = from + ((to - from) * i) / n;
    const k = Math.min(radii.length - 2, Math.floor(Math.abs(a) / 10));
    const r = radii[k] + (radii[k + 1] - radii[k]) * (Math.abs(a) / 10 - k);
    return add([Math.sin((a * Math.PI) / 180) * r, y, Math.cos((a * Math.PI) / 180) * r].map((v) => v * size), bone, -1);
  }), level > 1 ? spar(0.0022, half * 1.3) : oblong(0.0014, half, 0.0005), round), true);
}
/** A closed helmet that is all black mirror, on a rubber rim. */
const dome = (put, head, raw, level, whole) => model(put, whole, head, raw, 'helmet_dome', { '*': (p, n, area, { rough }) => (rough < 0.12 ? lens : rough < 0.38 ? alloy : rubber) });
/** A rider's helmet with a dark visor and light over it. */
function racer(put, head, raw, level, whole) {
  model(put, whole, head, raw, 'helmet_moto', { '*': (p, n, area, { color, rough }) => (p[1] > 0.01 && n[0] * p[0] + n[1] * (p[1] - 0.11) + n[2] * (p[2] - 0.01) < 0 ? undefined : level < 2 && color[0] > color[1] + 0.3 ? alloy : rough < 0.12 ? lens : shell) });
  for (const s of [-1, 1]) streak(put, head, [0.163, 0.161, 0.158, 0.152, 0.1435, 0.135, 0.129, 0.126], 0.184, s * 10, s * 62, 0.0018, level);
}
/** A gang's or a guard's: a slab with lit slits before the eyes, and hoses down the neck. */
function barred(put, head, raw, level, whole) {
  model(put, whole, head, raw, 'helmet_visor', { '*': (p, n, area, { color }) => (level < 2 && Math.max(...color) > 0.42 ? steel : p[1] < 0.03 ? rubber : p[2] > 0.09 && p[1] < 0.15 ? lens : shell) }, ([x, y]) => y > -0.045 && Math.abs(x) < 0.15);
  for (const s of [-1, 1]) for (const [y, radii] of [[0.106, [0.206, 0.174, 0.15, 0.136, 0.128]], [0.09, [0.197, 0.167, 0.144, 0.131, 0.123]]]) streak(put, head, radii, y, s * 5, s * 30, 0.0016, level);
}
/** Shades that are one lit slit. */
const slits = (put, head, raw, level, whole) => model(put, whole, head, raw, 'glasses_slit', { aiStandardSurface1: shell, aiStandardSurface2: glow });

/** A machine let into the skin, which it follows; made for a head of each sex. */
const implant = (name) => (put, { sex, eyes }, raw, level, whole) => {
  const list = glb(join(raw, 'scout', `implant_${name}_${sex}.glb`));
  const corners = list.flatMap(({ tris, bones }) => bones.map((b, i) => ({ at: tris.slice(i * 3, i * 3 + 3), bones: b })));
  const known = new Map();
  const weigh = (p) => {
    const key = p.map((v) => v.toFixed(4)).join();
    if (!known.has(key)) known.set(key, corners.reduce((best, c) => { const d = Math.hypot(...c.at.map((v, k) => v - p[k])); return d < best[0] ? [d, c.bones] : best; }, [1]).at(-1));
    return known.get(key);
  };
  whole('Head', list.map(({ material, tris }) => ({ region: { shell, alloy, lens, glow }[material] ?? rubber, tris: tris.map((v, i) => v - eyes[i % 3]) })), weigh);
};

export const HEADGEAR = {
  visor, monocle, respirator, rebreather, goggles, nightvision, headset, lightbar, dome, racer, barred, slits,
  temple: implant('temple'), jaw: implant('jaw'), throat: implant('throat'), nape: implant('nape'), optic: implant('monocle'),
};
/** How many triangles these keep of models, by level. */
const COUNTS = { respirator: [3600, 1100, 260, 80], rebreather: [3000, 900, 220, 70], goggles: [2200, 700, 180, 60], nightvision: [4200, 1300, 300, 90], headset: [3400, 1100, 280, 80], lightbar: [3200, 2200, 500, 120], dome: [2200, 1000, 320, 110], racer: [3200, 1300, 600, 240], barred: [5200, 1700, 420, 130], slits: [332, 200, 90, 40], temple: [1700, 500, 110, 24], jaw: [2400, 700, 160, 36], throat: [1700, 500, 110, 24], nape: [1700, 500, 110, 24], optic: [3200, 1000, 240, 60] };
/** Helmets as they look from afar: `n` faces round and half as many up, laid over what lies outermost, seen from a point inside. */
function netted(parts, n, at) {
  const met = (turn, rise) => {
    const way = [Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)];
    let far = 0;
    let region;
    for (const p of parts) for (let i = 0; i < p.tris.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => [0, 1, 2].map((d) => p.tris[i + k + d] - at[d]));
      const [u, v] = [add(b, a, -1), add(c, a, -1)];
      const h = cross(way, v);
      const det = dot(u, h);
      if (Math.abs(det) < 1e-12) continue;
      const q = cross(a.map((x) => -x), u);
      const [s, t, d] = [-dot(a, h) / det, dot(way, q) / det, dot(v, q) / det];
      if (s >= 0 && t >= 0 && s + t <= 1 && d > far) [far, region] = [d, p.region];
    }
    return region === undefined ? null : { p: add(at, way.map((v) => v * far)), region };
  };
  const [turn, rise] = [(i) => (i / n) * 2 * Math.PI, (k) => -0.75 + (k / (n / 2)) * (0.75 + Math.PI / 2)];
  const lists = new Map();
  for (let k = 0; k < n / 2; k++) for (let i = 0; i < n; i++) {
    const [face, a, b, c, d] = [[i + 0.5, k + 0.5], [i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]].map(([x, y]) => met(turn(x), rise(Math.min(y, n / 2 - 0.02))));
    if (!face || !a || !b || !c || !d) continue;
    (lists.get(face.region) ?? lists.set(face.region, []).get(face.region)).push(...a.p, ...b.p, ...c.p, ...a.p, ...c.p, ...d.p);
  }
  return [...lists].map(([region, tris]) => ({ ...parts[0], region, tris: Float64Array.from(tris), firm: true }));
}
const NETS = { racer: [22, 12], barred: [20, 12] };
/** Something on a head of either sex, `eyes`: a point between them, in four levels for `machine`. */
export const headgear = (name, sex, raw, eyes) =>
  range(4, (level) => {
    const { parts, put, whole } = solids();
    HEADGEAR[name]((bone, region, tris, firm = !COUNTS[name]) => put(bone, region, tris, firm), { ...HEADS[sex], sex, eyes }, raw, level, whole);
    const n = NETS[name]?.[level - 2];
    const all = n ? [...parts.filter((p) => p.firm), ...netted(parts.filter((p) => !p.firm), n, [0, 0.03, -0.09])] : parts;
    for (const p of all) p.tris = p.tris.map((v, i) => v + eyes[i % 3]);
    return { parts: all, count: COUNTS[name]?.[level] ?? 0 };
  });

/** A tube of light round the pole of an umbrella, by the measures of wardrobe.mjs. */
export const beam = () =>
  range(4, (level) => {
    const { parts, put } = solids();
    const n = [10, 8, 5, 3][level];
    const pole = BONES.length;
    put(pole, Region.glow, turned([0, 0.075, 0], [0, 1, 0], [[0, 0.0078], [0.47, 0.0078]], n), true);
    if (level < 2) for (const y of [0.066, 0.545]) put(pole, Region.alloy, turned([0, y, 0], [0, y + 1, 0], [[0, 0.0055], [0, 0.0092], [0.0012, 0.0102], [0.0098, 0.0102], [0.011, 0.0092], [0.011, 0.0055]], n), true);
    return { parts, count: 0 };
  });
