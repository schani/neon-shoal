// node implants.mjs <raw people> <cache> <out> [name,…]   What is set into heads: a lens for an eye, plates at temple and jaw, a port in the nape, with small lit rings.
// They follow the skin of the bodies of body.mjs and reach a little under it; written as <out>/<name>_<m|f>/….glb with weights of the skin beneath.
import { mkdirSync } from 'node:fs';
import { BONES, INDEX } from '../people/rig.mjs';
import { dress } from '../people/shell.mjs';
import { body } from './body.mjs';
import { add, cross, dot, Ground, Kit, laid, mix, range, unit } from './parts.mjs';
import { normals } from './view.mjs';

/** Metres a plate reaches under the skin, for no two heads are the same. */
const SINK = 0.0045;
/** From the left eye: the jaw below the ear and beside the mouth, up and ahead. */
const JAW = { m: [[-0.083, -0.064], [-0.101, 0.0]], f: [[-0.072, -0.056], [-0.09, 0.0]] };

class Head {
  constructor(b) {
    const { pos, tris, bone, weight } = b.clothed;
    const own = new Set(BONES.flatMap(([n], i) => (/Head|MJaw|Neck|Eye|Clavicle|Spine2/.test(n) ? [i] : [])));
    // Halves of a head meet at its middle with corners of their own.
    const [at, of] = [new Map(), []];
    for (let v = 0; v < pos.length / 3; v++) {
      const key = pos.slice(v * 3, v * 3 + 3).map((c) => c.toFixed(4)).join();
      of.push(at.get(key) ?? at.set(key, v).get(key));
    }
    const nrm = normals(pos, tris.map((v) => of[v]));
    // The skin is the piece with most of the head: no collars, rings or teeth.
    const one = Int32Array.from(of);
    const root = (v) => {
      while (one[v] !== v) v = one[v] = one[one[v]];
      return v;
    };
    const mine = [];
    for (let i = 0; i < tris.length; i += 3) if (own.has(bone[tris[i] * 4])) mine.push(tris[i], tris[i + 1], tris[i + 2]);
    for (let i = 0; i < mine.length; i += 3) for (const k of [1, 2]) one[root(of[mine[i + k]])] = root(of[mine[i]]);
    const sizes = new Map();
    for (const v of mine) if (BONES[bone[v * 4]][0] === 'Head') sizes.set(root(of[v]), (sizes.get(root(of[v])) ?? 0) + 1);
    const [[big]] = [...sizes].sort((a, b) => b[1] - a[1]);
    this.kept = mine.filter((v) => root(of[v]) === big);
    this.ground = new Ground(this.kept.flatMap((v) => pos.slice(v * 3, v * 3 + 3)), this.kept.flatMap((v) => Array.from(nrm.slice(of[v] * 3, of[v] * 3 + 3))));
    this.body = { pos, tris, bone, weight };
    this.sex = b.sex;
    this.at = (n) => b.bind[INDEX.get(n)].slice(0, 3);
  }
  /** Weights of the skin beneath, for `Kit.write`. */
  skin = (pos) => {
    const [bone, weight] = [[], []];
    for (const w of dress(pos, [], this.body, this.kept, 0)) {
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((s, [, v]) => s + v, 0);
      for (let k = 0; k < 4; k++) bone.push(top[k]?.[0] ?? 0), weight.push((top[k]?.[1] ?? 0) / sum);
    }
    return { bone, weight };
  };
  /** A sheet held before the head at `o`, looked at along `-d`: gives the skin behind `[x, y]` on it. `level`: past where the skin ends under clothes it goes on level. */
  sheet(o, d, up, level = false) {
    const z = unit(d);
    const x = unit(cross(up, z));
    const y = cross(z, x);
    const cast = (a, b) => this.ground.hit(add(add(add(o, x, a), y, b), z, 0.06), z.map((v) => -v), 0.14);
    const middle = cast(0, 0);
    const spot = (a, b) => {
      const h = cast(a, b);
      if (h && (!level || Math.abs(dot(add(h.p, middle.p, -1), z)) < 0.022)) return h;
      return { p: add(add(middle.p, x, a), y, b), n: middle.n };
    };
    const on = (a, b) => {
      const h = spot(a, b);
      const near = [[0.005, 0], [-0.005, 0], [0, 0.005], [0, -0.005]].map(([p, q]) => spot(a + p, b + q).n);
      return { p: h.p, n: unit(add(near.reduce((s, n) => add(s, n), h.n), z, 1.5)) };
    };
    return { x, y, z, on };
  }
}

/** Half `w` by half `h` with corners of radius `r`, by `n` points. */
const rounded = (w, h, r, n = 48) => range(n, (i) => {
  const a = (i / n) * Math.PI * 2;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const e = 2 / (2 + 10 * (1 - r / Math.min(w, h)));
  return [Math.sign(c) * Math.abs(c) ** e * w, Math.sign(s) * Math.abs(s) ** e * h];
});
/** A plate of an outline that lies on the skin, `high` metres thick, its edge broken. */
function plate(kit, material, sheet, outline, high, { at = [0, 0], turn = 0, bow = 0, holes = [] } = {}) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const wide = Math.max(...outline.map((p) => Math.abs(p[0])));
  const tall = Math.max(...outline.map((p) => Math.abs(p[1])));
  const spine = ([x, y]) => (wide > tall ? [Math.max(-(wide - tall), Math.min(wide - tall, x)), 0] : [0, Math.max(-(tall - wide), Math.min(tall - wide, y))]);
  const inset = (p, by) => {
    const m = spine(p);
    const d = [p[0] - m[0], p[1] - m[1]];
    const l = Math.hypot(...d);
    return [m[0] + d[0] * Math.max(0, 1 - by / l), m[1] + d[1] * Math.max(0, 1 - by / l)];
  };
  const small = Math.min(wide, tall);
  const rings = [[0, -SINK], [0, high - 0.0006], [0.0002, high - 0.00025], [0.0007, high], ...[0.25, 0.5, 0.75, 1].map((t) => [0.0007 + (small - 0.0007) * t, high + bow * Math.sin((t * Math.PI) / 2)])];
  const [pos, uv, tris] = [[], [], []];
  const n = outline.length;
  for (const [by, up] of rings) for (const p of outline) {
    const q = inset(p, by);
    const spot = [at[0] + q[0] * c - q[1] * s, at[1] + q[0] * s + q[1] * c];
    const { p: o, n: out } = sheet.on(...spot);
    pos.push(add(o, out, up));
    uv.push(spot);
  }
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) {
    const [a, b, j] = [(k - 1) * n, k * n, (i + 1) % n];
    tris.push(a + i, a + j, b + j, a + i, b + j, b + i);
  }
  kit.put(material, { pos, uv, tris, crease: 0.55 });
  for (const h of holes) h({ on: (x, y) => {
    const { p, n: out } = sheet.on(at[0] + x * c - y * s, at[1] + x * s + y * c);
    return { p: add(p, out, high + bow), n: out };
  } });
}
/** A line cut into a plate along points of it. */
const groove = (points, width = 0.00035) => (kit) => ({ on }) => {
  const line = points.map(([x, y]) => on(x, y));
  kit.band('rubber', laid(line, 0.0016, 1), [[-0.0003, -width], [0.00008, -width], [0.00008, width], [-0.0003, width]]);
};
/** A socket with a ring of light round it. */
const port = (x, y, r, { lit = 1, high = 0.0012, own = 0 } = {}) => (kit) => ({ on }) => {
  const { p, n } = on(x, y);
  const to = add(p, n);
  const sides = r > 0.004 ? 28 : 18;
  kit.turn('alloy', p, to, [[-0.0005, r * 1.32], [high * 0.7, r * 1.3], [high, r * 1.18], [high, r * 1.04], [high * 0.55, r * 1.02]], sides);
  kit.turn(lit ? 'glow' : 'dead', p, to, [[high * 0.5, r * 1.03], [high * 0.72, r * 0.98], [high * 0.72, r * 0.86], [high * 0.5, r * 0.82]], sides, { color: [lit, 0.2, own, 1] });
  kit.turn('alloy', p, to, [[high * 0.4, r * 0.83], [high * 0.8, r * 0.8], [high * 0.8, r * 0.7], [0.0003, r * 0.66]], sides);
  kit.turn('lens', p, to, [[0.0003, r * 0.67], [0.0003, 0]], sides);
};
const screw = (x, y, r = 0.0013) => (kit) => ({ on }) => {
  const { p, n } = on(x, y);
  kit.turn('alloy', p, add(p, n), [[-0.0002, r], [0.0003, r], [0.0005, r * 0.8], [0.0005, r * 0.5], [0, r * 0.45], [0, 0]], 8);
};

/** Something round about an axis, with as many points in each ring as the first, which may lie on the skin. */
function shell(kit, material, rings, crease) {
  const n = rings[0].length;
  const pos = rings.flat();
  const tris = [];
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) {
    const [a, b, j] = [(k - 1) * n, k * n, (i + 1) % n];
    tris.push(a + i, a + j, b + j, a + i, b + j, b + i);
  }
  kit.put(material, { pos, uv: rings.flatMap((r, k) => r.map((_, i) => [(i / n) * 0.1, k * 0.002])), tris, crease });
}

/** In place of the right eye: a mount in the bone round it, and an objective. */
function monocle(kit, head) {
  const eye = head.at('REye');
  const size = head.sex === 'm' ? 1 : 0.94;
  const axis = unit([-0.1, -0.03, 1]);
  const sheet = head.sheet(eye, axis, [0, 1, 0]);
  const { x, y, z } = sheet;
  const N = 56;
  const dirs = range(N, (i) => [Math.cos((i / N) * Math.PI * 2), Math.sin((i / N) * Math.PI * 2)]);
  const rim = ([c, s], by) => [(0.0265 * size - by) * c - 0.0012, (0.0225 * size - by) * s * (s > 0 ? 0.96 : 1) + 0.0005];
  const skin = (by, up) => dirs.map((d) => {
    const { p, n } = sheet.on(...rim(d, by));
    return add(p, n, up);
  });
  // How far before the eye the objective begins: clear of brow and cheek.
  const top = Math.max(...skin(0.004, 0).map((p) => dot(add(p, eye, -1), z)));
  const ring = (r, out) => dirs.map(([c, s]) => add(add(add(eye, x, c * r), y, s * r), z, out));
  const base = Math.max(0.0135, top + 0.001);
  shell(kit, 'alloy', [skin(0, -SINK), skin(0, 0.0009), skin(0.0004, 0.0014), skin(0.0038, 0.0017), skin(0.0046, 0.0012)], 0.55);
  shell(kit, 'shell', [skin(0.0045, -0.001), skin(0.0045, 0.0019), skin(0.0055, 0.0026), ring(0.0172 * size, base - 0.0012), ring(0.0166 * size, base)], 0.5);
  const barrel = [[0.0162, 0], [0.0162, 0.0012], [0.0158, 0.0016], [0.0158, 0.0052], [0.0162, 0.0056], [0.0162, 0.0066], [0.0154, 0.0074], [0.0139, 0.0074], [0.0133, 0.0066]];
  const [o, to] = [add(eye, z, base), add(eye, z, base + 1)];
  kit.turn('shell', o, to, barrel.map(([r, t]) => [t, r * size]), N, { crease: 0.75 });
  // A grip, and a scale on the ring that turns.
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const d = add(x.map((v) => v * Math.cos(a)), y, Math.sin(a));
    kit.box('rubber', add(add(o, d, 0.0159 * size), z, 0.0034), [cross(z, d), z, d], [0.00065, 0.0015, 0.0005], 0.0002);
  }
  kit.turn('glow', o, to, [[0.0064, 0.0134 * size], [0.0068, 0.0132 * size], [0.0066, 0.0125 * size], [0.006, 0.0124 * size]], N, { color: [1, 0.15, 0.3, 1] });
  kit.turn('rubber', o, to, [[0.0062, 0.0125 * size], [0.0036, 0.0098 * size]], N);
  kit.turn('alloy', o, to, [[0.0037, 0.0099 * size], [0.0041, 0.0096 * size], [0.0041, 0.0089 * size], [0.0034, 0.0087 * size]], N);
  kit.turn('lens', o, to, [[0.0035, 0.0088 * size], [0.0046, 0.0066 * size], [0.0053, 0.0036 * size], [0.0055, 0]], N, { crease: 0.2 });
  for (const a of [0.55, 2.45, 3.75, 5.7]) {
    const { p, n } = sheet.on(...rim([Math.cos(a), Math.sin(a)], 0.0022));
    kit.turn('shell', add(p, n, 0.0016), add(p, n), [[-0.0002, 0.0012], [0.0003, 0.0012], [0.0005, 0.0009], [0.0005, 0.0005], [0, 0.0004], [0, 0]], 8);
  }
  // A second, small eye at its side, and the lead that goes under the skin at the temple.
  const side = [-0.0205 * size, 0.0155 * size];
  const o2 = add(add(add(eye, x, side[0]), y, side[1]), z, base - 0.0075);
  kit.turn('shell', o2, add(o2, z), [[-0.004, 0.0043], [0.0058, 0.004], [0.0064, 0.0035], [0.0064, 0.0029], [0.005, 0.0026]], 20);
  kit.turn('lens', o2, add(o2, z), [[0.0051, 0.0027], [0.0056, 0.0014], [0.0057, 0]], 20, { crease: 0.2 });
  const lead = laid([[-0.0235, 0.004, base - 0.0085], [-0.0285, 0.0052, base - 0.0105], [-0.034, 0.0065, null], [-0.0405, 0.0075, null], [-0.046, 0.0075, null]].map(([a, b, t]) => {
    if (t !== null) return { p: add(add(add(eye, x, a * size), y, b), z, t), n: z };
    const { p, n } = sheet.on(a * size, b);
    return { p: add(p, n, a < -0.043 ? -0.002 : 0.0011), n };
  }), 0.0025, 3);
  kit.band('rubber', lead, range(7, (i) => [Math.cos((i / 7) * Math.PI * 2) * 0.0013, Math.sin((i / 7) * Math.PI * 2) * 0.0013]));
}

/** At the left temple, between the eye and the ear: a plate with two rings of light. */
function temple(kit, head) {
  const eye = head.at('LEye');
  const k = head.sex === 'm' ? 1 : 0.94;
  const sheet = head.sheet(add(eye, [0.038, 0.017 * k, -0.034 * k]), [1, 0.08, 0.34], [0, 1, 0]);
  const put = (list) => list.map((f) => f(kit));
  plate(kit, 'alloy', sheet, rounded(0.0185 * k, 0.0098 * k, 0.0062), 0.0011, { turn: 0.16 });
  plate(kit, 'shell', sheet, rounded(0.0168 * k, 0.0082 * k, 0.005), 0.0021, { turn: 0.16, bow: 0.0004, holes: put([
    port(-0.0082 * k, 0.0004, 0.0036, { own: 0.1 }), port(0.0015 * k, 0.0022, 0.0021, { own: 0.6, high: 0.0009 }),
    screw(0.0125 * k, 0.0045 * k), screw(0.0132 * k, -0.0042 * k), screw(-0.0135 * k, -0.0048 * k),
    groove(range(9, (i) => [(-0.002 + i * 0.0016) * k, (-0.0028 - (i > 4 ? (i - 4) * 0.0004 : 0)) * k])),
    groove(range(5, (i) => [0.0072 * k, (-0.0015 + i * 0.0019) * k])),
  ]) });
  // Two thin leads to behind the ear, under the hair.
  for (const s of [-1, 1]) {
    const line = range(12, (i) => {
      const t = i / 11;
      const { p, n } = sheet.on((0.0165 + 0.017 * t) * k, (0.003 + s * 0.0017 + 0.0045 * t * t + s * 0.0014 * t) * k);
      return { p: add(p, n, 0.0007 - 0.0022 * Math.max(0, t - 0.8) * 5), n };
    });
    kit.band(s < 0 ? 'rubber' : 'cable', laid(line, 0.002, 2), range(6, (i) => [Math.cos((i / 6) * Math.PI * 2) * 0.00085, Math.sin((i / 6) * Math.PI * 2) * 0.00085]));
  }
}

/** Along the left side of the jaw: three plates with gaps, a socket below the ear, a slit of light. */
function jaw(kit, head) {
  const eye = head.at('LEye');
  const [[y0, z0], [y1, z1]] = JAW[head.sex];
  const [a, b] = [[y0, z0], [y1, z1]].map(([y, z]) => [eye[0] + 0.02, eye[1] + y, eye[2] + z]);
  const way = unit(add(b, a, -1));
  const long = Math.hypot(...add(b, a, -1));
  const sheet = head.sheet(mix(a, b, 0.5), [1, -0.12, 0.42], cross(unit([1, -0.12, 0.42]), way));
  const s = Math.sign(dot(sheet.x, way)) || 1;
  const put = (list) => list.map((f) => f(kit));
  const at = (t) => [s * (t - 0.5) * long, 0];
  plate(kit, 'alloy', sheet, rounded(long * 0.215, 0.0094, 0.0058), 0.0018, { at: at(0.06), bow: 0.0003, holes: put([
    port(-s * long * 0.03, 0.0004, 0.0042, { own: 0.3 }), screw(s * long * 0.135, 0.0046), screw(s * long * 0.135, -0.0046), screw(-s * long * 0.165, -0.0042),
  ]) });
  plate(kit, 'shell', sheet, rounded(long * 0.21, 0.0078, 0.0035), 0.0016, { at: at(0.53), bow: 0.0004, holes: put([
    groove(range(8, (i) => [(i / 7 - 0.5) * long * 0.32, -0.0043])), screw(-long * 0.16, 0.0035, 0.0011), screw(long * 0.16, 0.0035, 0.0011),
    (k) => ({ on }) => {
      const line = laid(range(9, (i) => on((i / 8 - 0.5) * long * 0.27, 0.0006)), 0.002, 1);
      k.band('rubber', line, [[-0.0003, -0.0013], [0.0002, -0.0013], [0.0002, 0.0013], [-0.0003, 0.0013]]);
      k.band('glow', line.slice(1, -1), [[-0.0002, -0.0005], [0.0004, -0.0004], [0.0004, 0.0004], [-0.0002, 0.0005]], { color: () => [0.8, 0.2, 0.7, 1] });
    },
  ]) });
  plate(kit, 'alloy', sheet, rounded(long * 0.13, 0.0062, 0.0035), 0.0014, { at: at(0.93), bow: 0.0003, holes: put([port(0, 0, 0.0017, { own: 0.9, high: 0.0008 }), screw(s * long * 0.085, 0), screw(-s * long * 0.085, 0)]) });
}

/** A socket for a plug as thick as a thumb. */
function socket(kit, sheet) {
  const put = (list) => list.map((f) => f(kit));
  plate(kit, 'alloy', sheet, rounded(0.0148, 0.0205, 0.0125), 0.0013, {});
  plate(kit, 'shell', sheet, rounded(0.0132, 0.0188, 0.0112), 0.0023, { bow: 0.0003, holes: put([
    screw(0, 0.0158), screw(0.0085, -0.0135), screw(-0.0085, -0.0135), port(0, -0.0142, 0.0016, { own: 0.8, high: 0.0008 }),
  ]) });
  const { p, n } = sheet.on(0, 0.0012);
  const [a, b] = [add(p, n, 0.0028), add(p, n, 1)];
  kit.turn('alloy', a, b, [[-0.001, 0.0108], [0.0012, 0.0106], [0.0018, 0.0099], [0.0018, 0.0091], [0.0011, 0.009]], 36);
  kit.turn('glow', a, b, [[0.001, 0.0091], [0.0014, 0.0088], [0.0014, 0.0081], [0.001, 0.0079]], 36, { color: [0.9, 0.2, 0.4, 1] });
  kit.turn('alloy', a, b, [[0.0009, 0.008], [0.0016, 0.0077], [0.0016, 0.0067], [0.0002, 0.0064]], 36);
  kit.turn('rubber', a, b, [[0.0002, 0.0065], [0.0002, 0]], 36);
  for (let i = 0; i < 7; i++) {
    const w = (i / 6) * Math.PI * 2;
    const q = add(add(a, sheet.x, i === 6 ? 0 : Math.cos(w) * 0.0042), sheet.y, i === 6 ? 0 : Math.sin(w) * 0.0042);
    kit.turn('alloy', q, add(q, n), [[0, 0.0008], [0.0008, 0.0008], [0.0011, 0.0004], [0.0011, 0]], 8);
  }
}

/** In the nape under the hair, for bare necks. */
const nape = (kit, head) => {
  const [neck, skull] = [head.at('Neck'), head.at('Head')];
  socket(kit, head.sheet([0, mix(neck, skull, head.sex === 'm' ? 0.75 : 0.6)[1], neck[2] - 0.05], [0, 0.1, -1], [0, 1, 0], true));
};
/** At the right side of the neck, below the ear. */
const throat = (kit, head) => {
  const eye = head.at('REye');
  const [y, z] = head.sex === 'm' ? [-0.103, -0.088] : [-0.098, -0.098];
  socket(kit, head.sheet([-0.055, eye[1] + y, eye[2] + z], [-1, 0.05, -0.2], [0.1, 1, 0.25], true));
};

const matte = (r, g, b, roughnessFactor, metallicFactor = 0) => ({ pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], roughnessFactor, metallicFactor } });
const LOOKS = { alloy: matte(0.46, 0.45, 0.44, 0.34, 1), shell: matte(0.04, 0.041, 0.045, 0.36), rubber: matte(0.02, 0.02, 0.02, 0.6), lens: matte(0.01, 0.012, 0.016, 0.06), cable: matte(0.3, 0.03, 0.02, 0.45), dead: matte(0.4, 0.4, 0.36, 0.45), glow: { ...matte(0.6, 0.8, 0.8, 0.4), emissiveFactor: [0.4, 0.9, 1] } };
const THINGS = { implant_monocle: monocle, implant_temple: temple, implant_jaw: jaw, implant_nape: nape, implant_throat: throat };
const [raw, cache, out, only = Object.keys(THINGS).join()] = process.argv.slice(2);
for (const sex of ['m', 'f']) {
  const head = new Head(await body(raw, cache, sex));
  for (const thing of only.split(',')) {
    const kit = new Kit();
    THINGS[thing](kit, head);
    const name = `${thing}_${sex}`;
    mkdirSync(`${out}/${name}`, { recursive: true });
    kit.write(`${out}/${name}/${name}.glb`, name, LOOKS, head.skin);
    console.log(name, [...kit.parts].map(([m, p]) => `${m} ${p.tris.length / 3}`).join(', '));
  }
}
