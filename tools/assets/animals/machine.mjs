// What is built and not grown: a dog of metal, a leg of metal below the knee, a tag in an ear.
import { Bvh, occlusion } from '../people/bvh.mjs';
import { Part, Piece } from './extras.mjs';
import { BONE } from './models.mjs';
import { add, cross, dot, sub, unit } from './shape.mjs';

/** What a part is made of, as the picture tells the shader. */
const [RUBBER, GRAPHITE, PAINT, STEEL, GLASS] = [0, 0.25, 0.5, 0.75, 1];
const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const { cos, sin, PI, hypot } = Math;

/** Outlines of a cross-section, seen along the part: place, normal, and how much of an edge it is. */
const round = (sides) => Array.from({ length: sides + 1 }, (_, k) => [cos((k / sides) * 2 * PI), sin((k / sides) * 2 * PI)]).map((n) => ({ at: () => n, n, edge: 0 }));
/** A box with corners of radius `r`, in shares of its smaller half. */
const boxy = (r, steps) =>
  [...[[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) =>
    Array.from({ length: steps + 1 }, (_, k) => {
      const a = ((q + k / steps) * PI) / 2;
      const n = [cos(a), sin(a)];
      return { at: (w, h) => { const c = r * Math.min(w, h); return [(sx * (w - c) + n[0] * c) / w, (sy * (h - c) + n[1] * c) / h]; }, n, edge: k && k < steps ? 1 : 0.5 };
    }),
  )].flatMap((o, i, all) => (i === all.length - 1 ? [o, all[0]] : [o]));

/** Draws with fewer corners and fewer things the further it is seen from: `detail` 2 near by, 1, 0. */
class Works {
  constructor(detail) {
    this.detail = detail;
    this.metal = new Piece(Part.metal);
    this.light = new Piece(Part.collar);
  }

  /**
   * A skin over rings: { at, w, h, bones, edge? }, ahead along `axis`, `up` telling which way h goes. Rings that turn sharply against the next get an edge of their own.
   */
  skin(rings, outline, up, kind, { caps = true, piece = this.metal, along } = {}) {
    const frames = rings.map((r, i) => {
      const axis = along ?? unit(sub(rings[Math.min(i + 1, rings.length - 1)].at, rings[Math.max(i - 1, 0)].at));
      const side = unit(cross(up, axis));
      return { ...r, axis, side, top: cross(axis, side) };
    });
    const point = ({ at, w, h, side, top }, o) => { const [x, y] = o.at(w, h); return add(add(at, side, x * w), top, y * h); };
    // Outwards and ahead, square to the way from one ring to the next.
    const lean = (a, b, o) => { const [out, on] = [dot(sub(b.at, a.at), a.axis), o.n[0] ** 2 * (a.w - b.w) + o.n[1] ** 2 * (a.h - b.h)]; const l = hypot(out, on) || 1; return [out / l, on / l]; };
    for (let i = 0; i + 1 < frames.length; i++) {
      const [a, b] = [frames[i], frames[i + 1]];
      const first = piece.count;
      for (const [f, other] of [[a, frames[i - 1] && [frames[i - 1], a]], [b, frames[i + 2] && [b, frames[i + 2]]]])
        for (const o of outline) {
          let [out, on] = lean(a, b, o);
          const next = other && lean(...other, o);
          if (next && out * next[0] + on * next[1] > 0.88) [out, on] = [out + next[0], on + next[1]];
          const n = unit(add(add(add([0, 0, 0], f.side, o.n[0] * out), f.top, o.n[1] * out), f.axis, on));
          piece.put(point(f, o), n, [kind, Math.max(f.edge ?? 0, o.edge * 0.5)], f.bones, { flow: f.axis });
        }
      for (let k = 0; k + 1 < outline.length; k++) { const [p, q] = [first + k, first + k + outline.length]; piece.tris.push(p, p + 1, q, p + 1, q + 1, q); }
    }
    if (!caps) return;
    for (const [f, s] of [[frames[0], -1], [frames.at(-1), 1]]) {
      const n = f.axis.map((v) => v * s);
      const middle = piece.put(f.at, n, [kind, 0], f.bones, { flow: f.side });
      const rim = outline.map((o) => piece.put(point(f, o), n, [kind, 0.4], f.bones, { flow: f.side }));
      for (let k = 0; k + 1 < rim.length; k++) piece.tris.push(middle, ...(s < 0 ? [rim[k + 1], rim[k]] : [rim[k], rim[k + 1]]));
    }
  }

  /** A box along a line, with all its edges taken off by `cut` metres. */
  block(a, b, w, h, up, bone, kind, { cut = 0.004, r = 0.4, taper = 1, ...more } = {}) {
    const bones = [[bone, 1]];
    const axis = unit(sub(b, a));
    const at = (p, s, d, edge) => ({ at: add(p, axis, d), w: w * s - (edge ? cut : 0), h: h * s - (edge ? cut : 0), bones, edge });
    this.skin([at(a, 1, 0, 1), at(a, 1, cut, 0), at(b, taper, -cut, 0), at(b, taper, 0, 1)], boxy(r, [1, 2, 3][this.detail]), up, kind, more);
  }

  /** A wheel, drum or lens: middle, axis, radius, half its thickness. */
  disc(at, axis, r, half, bone, kind, { cut = 0.003, dish = 0, ...more } = {}) {
    const bones = [[bone, 1]];
    const ring = (d, w, edge = 0) => ({ at: add(at, axis, d), w, h: w, bones, edge });
    const up = Math.abs(axis[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0];
    const rings = [ring(-half, r - cut, 1), ring(-half + cut, r), ring(half - cut, r), ring(half, r - cut, 1)];
    if (dish && this.detail) rings.push(ring(half, r * 0.72, 1), ring(half - dish, r * 0.66));
    this.skin(rings, round([8, 14, 24][this.detail]), up, kind, { ...more, along: axis });
  }

  /** A pipe or cable through points, each { at, r, bones }. */
  pipe(points, kind, sides = 8, more = {}) {
    const list = points.map(({ at, r, bones }) => ({ at, w: r, h: r, bones }));
    const way = unit(sub(points.at(-1).at, points[0].at));
    this.skin(list, round([4, 6, sides][this.detail]), Math.abs(way[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0], kind, more);
  }

  /** A smooth cable from a to b by way of c. */
  cable(a, c, b, r, bones) {
    if (this.detail < 2) return;
    const n = 8;
    this.pipe(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return { at: lerp(lerp(a, c, t), lerp(c, b, t), t), r, bones: bones(t) }; }), RUBBER, 6);
  }

  bolts(places, axis, bone, r = 0.0045) {
    if (this.detail === 2) for (const at of places) this.disc(at, axis, r, 0.003, bone, STEEL, { cut: 0.001 });
  }

  /** A strip that shines. */
  lamp(a, b, w, h, up, bone) {
    this.block(a, b, w, h, up, bone, 0.5, { cut: 0.001, r: 0.6, piece: this.light });
  }

  finish() {
    const { metal, light } = this;
    for (let i = 1; i < light.uv.length; i += 2) light.uv[i] = 0.5;
    metal.ao = [...occlusion(new Bvh(metal.pos, metal.tris), metal.pos, metal.nrm)];
    return [metal, light];
  }
}

/** Thigh or upper arm and what turns it. */
function upper(w, [hip, knee], bone, girdle, s, k) {
  const out = [s, 0, 0];
  const axis = unit(sub(knee, hip));
  const across = unit(cross(axis, out));
  w.disc(add(hip, out, -0.012 * k), out, 0.05 * k, 0.03 * k, girdle, GRAPHITE);
  w.disc(add(hip, out, 0.034 * k), out, 0.046 * k, 0.014 * k, bone, PAINT, { dish: 0.006 * k });
  w.bolts([0, 1, 2, 3, 4, 5].map((i) => add(add(add(hip, out, 0.047 * k), [0, 1, 0], sin(i * 1.047) * 0.038 * k), [0, 0, 1], cos(i * 1.047) * 0.038 * k)), out, bone, 0.0035 * k);
  // The shell stands off the bone in it.
  const mid = (t, o = 0, a = 0) => add(add(lerp(hip, knee, t), out, 0.018 * k * (1 - t) + o), across, a);
  w.block(mid(0.14), mid(0.8), 0.021 * k, 0.034 * k, across, bone, PAINT, { taper: 0.72, r: 0.55, cut: 0.006 * k });
  w.pipe([{ at: mid(0.7), r: 0.014 * k, bones: [[bone, 1]] }, { at: knee, r: 0.014 * k, bones: [[bone, 1]] }], STEEL, 12);
  if (w.detail) {
    w.pipe([{ at: mid(0.2, 0, -0.04 * k), r: 0.0085 * k, bones: [[bone, 1]] }, { at: mid(0.62, 0, -0.033 * k), r: 0.0085 * k, bones: [[bone, 1]] }], GRAPHITE, 10);
    w.pipe([{ at: mid(0.6, 0, -0.0335 * k), r: 0.0045 * k, bones: [[bone, 1]] }, { at: mid(0.98, 0, -0.018 * k), r: 0.0045 * k, bones: [[bone, 1]] }], STEEL, 8);
  }
  w.bolts([mid(0.26, 0.021 * k, 0.012 * k), mid(0.62, 0.017 * k, 0.008 * k)], out, bone, 0.004 * k);
}

/** From the knee down to a sole of rubber: joints knee, hock, toes and their tip, on three bones. */
function lower(w, [knee, hock, toes, tip], bone, s, k) {
  const out = [s, 0, 0];
  w.disc(knee, out, 0.03 * k, 0.026 * k, bone, GRAPHITE);
  w.disc(add(knee, out, 0.027 * k), out, 0.021 * k, 0.004 * k, bone, STEEL, { dish: 0.003 * k });
  const across = unit(cross(unit(sub(hock, knee)), out));
  const shin = (t, a = 0) => add(lerp(knee, hock, t), across, a);
  w.block(shin(0.1), shin(0.72), 0.0165 * k, 0.024 * k, across, bone, PAINT, { taper: 0.7, r: 0.6, cut: 0.005 * k });
  w.pipe([{ at: shin(0.6), r: 0.0115 * k, bones: [[bone, 1]] }, { at: hock, r: 0.0105 * k, bones: [[bone, 1]] }], STEEL, 12);
  if (w.detail) w.pipe([{ at: shin(0.15, -0.028 * k), r: 0.005 * k, bones: [[bone, 1]] }, { at: shin(0.55, -0.0235 * k), r: 0.005 * k, bones: [[bone, 1]] }, { at: shin(0.551, -0.0235 * k), r: 0.0028 * k, bones: [[bone, 1]] }, { at: shin(0.97, -0.012 * k), r: 0.0028 * k, bones: [[bone, 1]] }], GRAPHITE, 8);
  // Ankle, and the blade below it.
  w.disc(hock, out, 0.0175 * k, 0.018 * k, bone + 1, GRAPHITE);
  w.bolts([add(hock, out, 0.018 * k)], out, bone + 1, 0.007 * k);
  const foot = unit(cross(unit(sub(toes, hock)), out));
  w.block(lerp(hock, toes, 0.05), lerp(hock, toes, 0.92), 0.0115 * k, 0.0135 * k, foot, bone + 1, GRAPHITE, { taper: 0.85, r: 0.6 });
  // The paw: a rocker of rubber with a toe cap.
  const floor = 0.001;
  const [heel, front] = [[toes[0], 0, toes[2] - 0.022 * k], [tip[0], 0, tip[2] + 0.002 * k]];
  const ring = (t, y, wide, high) => ({ at: [...lerp(heel, front, t).map((v, i) => (i === 1 ? floor + y * k : v))], w: wide * k, h: high * k, bones: [[bone + 2, 1]] });
  w.skin([ring(0, 0.016, 0.012, 0.008), ring(0.12, 0.014, 0.02, 0.013), ring(0.45, 0.0135, 0.025, 0.0135), ring(0.8, 0.012, 0.024, 0.012), ring(0.95, 0.01, 0.018, 0.009), ring(1, 0.009, 0.01, 0.005)], boxy(0.8, [1, 2, 3][w.detail]), [0, 1, 0], RUBBER);
  w.disc(toes, out, 0.0145 * k, 0.0165 * k, bone + 2, STEEL);
}

/** A dog that somebody built: hull, legs, a head full of lenses. */
export function machine({ spine, fore, hind, tail, ears }, detail) {
  const w = new Works(detail);
  const [, , , neck, head] = spine;
  const UP = [0, 1, 0];
  const ring = (z, y, wide, high, bones, edge = 0) => ({ at: [0, y, z], w: wide, h: high, bones, edge });
  const [P, L, C] = [BONE.pelvis, BONE.loin, BONE.chest].map((b) => [[b, 1]]);
  const hull = boxy(0.45, [1, 2, 4][detail]);
  // Hind and fore hull in paint over a dark frame, bellows between them.
  w.skin([ring(-0.315, 0.505, 0.05, 0.035, P, 1), ring(-0.307, 0.505, 0.062, 0.045, P), ring(-0.27, 0.503, 0.083, 0.062, P), ring(-0.15, 0.503, 0.088, 0.066, P), ring(-0.14, 0.503, 0.082, 0.06, P, 1)], hull, UP, PAINT);
  w.skin([ring(0.02, 0.503, 0.084, 0.064, C, 1), ring(0.03, 0.503, 0.092, 0.072, C), ring(0.16, 0.503, 0.095, 0.078, C), ring(0.27, 0.506, 0.08, 0.066, C), ring(0.318, 0.512, 0.058, 0.046, C), ring(0.326, 0.512, 0.05, 0.038, C, 1)], hull, UP, PAINT);
  const ribs = [6, 12, 36][detail];
  const between = (t) => (t < 0.5 ? [[BONE.pelvis, 1 - 2 * t], [BONE.loin, 2 * t]] : [[BONE.loin, 2 - 2 * t], [BONE.chest, 2 * t - 1]]);
  w.skin(Array.from({ length: ribs + 1 }, (_, i) => { const t = i / ribs; const r = detail === 2 ? 0.004 * cos(i * PI * 0.5) : 0; return ring(-0.145 + 0.17 * t, 0.503, 0.072 + r, 0.052 + r, between(t)); }), hull, UP, RUBBER, { caps: false });
  // Plates, a rail and a grip on its back; battery below.
  w.block([0, 0.576, 0.04], [0, 0.584, 0.24], 0.05, 0.008, UP, BONE.chest, GRAPHITE, { cut: 0.003 });
  w.block([0, 0.566, -0.27], [0, 0.569, -0.16], 0.046, 0.007, UP, BONE.pelvis, GRAPHITE, { cut: 0.003 });
  w.block([0, 0.428, 0.05], [0, 0.434, 0.25], 0.055, 0.014, UP, BONE.chest, GRAPHITE, { cut: 0.004 });
  if (detail) for (const s of [1, -1]) {
    w.pipe([[0.045, 0.58, 0.06], [0.047, 0.606, 0.075], [0.047, 0.61, 0.09], [0.045, 0.612, 0.19], [0.045, 0.608, 0.205], [0.044, 0.582, 0.22]].map(([x, y, z]) => ({ at: [s * x, y, z], r: 0.0055, bones: C })), STEEL, 8);
    w.lamp([s * 0.0935, 0.53, 0.08], [s * 0.0935, 0.53, 0.18], 0.003, 0.004, UP, BONE.chest);
    w.bolts([[0.052, 0.04], [0.146, 0.05], [0.052, -0.04], [0.146, -0.045]].map(([z, y]) => [s * 0.092, 0.503 + y, z]), [s, 0, 0], BONE.chest);
    w.bolts([[-0.165, 0.035], [-0.165, -0.035]].map(([z, y]) => [s * 0.085, 0.503 + y, z]), [s, 0, 0], BONE.pelvis);
    w.cable([s * 0.076, 0.54, 0.05], [s * 0.1, 0.47, -0.05], [s * 0.074, 0.525, -0.16], 0.0055, between2);
    w.cable([s * 0.074, 0.47, 0.05], [s * 0.088, 0.44, -0.06], [s * 0.072, 0.47, -0.16], 0.004, between2);
  }
  for (const [i, s] of [[0, 1], [1, -1]]) {
    upper(w, fore[i], BONE.armL + i * 4, BONE.chest, s, 1);
    lower(w, fore[i].slice(1), BONE.forearmL + i * 4, s, 1);
    upper(w, hind[i], BONE.thighL + i * 4, BONE.pelvis, s, 1.06);
    lower(w, hind[i].slice(1), BONE.shinL + i * 4, s, 1.04);
  }
  // Neck of ribbed hose, with cables around it.
  const n = [2, 6, 24][detail];
  const way = (t) => (t < 0.25 ? [[BONE.chest, 1 - 2 * t], [BONE.neck, 2 * t]] : t > 0.75 ? [[BONE.neck, 2 - 2 * t], [BONE.head, 2 * t - 1]] : [[BONE.neck, 1]]);
  const [n0, n1] = [add(neck, [0, -0.012, 0.03]), add(head, [0, -0.006, 0.008])];
  w.pipe(Array.from({ length: n + 1 }, (_, i) => ({ at: lerp(n0, n1, i / n), r: 0.032 + (detail === 2 ? 0.003 * cos(i * PI * 0.5) : 0), bones: way(i / n) })), RUBBER, 16);
  for (const s of [1, -1]) w.cable(add(n0, [s * 0.036, -0.005, -0.004]), add(lerp(n0, n1, 0.5), [s * 0.056, -0.03, 0.02]), add(n1, [s * 0.034, -0.004, 0]), 0.004, way);
  // The head: a wedge, a dark face, lenses, a line of light.
  const H = BONE.head;
  const f = (z, y, wide, high, edge = 0) => ({ at: [0, head[1] + y, head[2] + z], w: wide, h: high, bones: [[H, 1]], edge });
  const skull = boxy(0.4, [1, 2, 4][detail]);
  w.skin([f(-0.045, 0.012, 0.036, 0.028, 1), f(-0.038, 0.012, 0.044, 0.036), f(0.02, 0.01, 0.055, 0.046), f(0.075, 0.002, 0.052, 0.041), f(0.12, -0.006, 0.043, 0.031), f(0.126, -0.006, 0.039, 0.027, 1)], skull, UP, PAINT);
  w.skin([f(0.12, -0.006, 0.035, 0.0235), f(0.15, -0.01, 0.03, 0.02), f(0.168, -0.012, 0.024, 0.016), f(0.172, -0.012, 0.02, 0.012, 1)], skull, UP, GRAPHITE);
  w.block([0, head[1] - 0.045, head[2] + 0.0], [0, head[1] - 0.036, head[2] + 0.125], 0.03, 0.009, UP, H, GRAPHITE, { cut: 0.003 });
  const ahead = unit([0, -0.06, 1]);
  w.disc([0, head[1] - 0.012, head[2] + 0.173], ahead, 0.0125, 0.006, H, STEEL);
  w.disc([0, head[1] - 0.012, head[2] + 0.1765], ahead, 0.0095, 0.005, H, GLASS, { cut: 0.0035 });
  for (const s of [1, -1]) {
    // Eyes to the sides of the wedge, lit around.
    const out = unit([s * 0.62, 0.12, 0.78]);
    const eye = [s * 0.0405, head[1] + 0.011, head[2] + 0.098];
    w.disc(eye, out, 0.0165, 0.007, H, GRAPHITE);
    w.disc(add(eye, out, 0.004), out, 0.0135, 0.0045, H, 0.5, { piece: w.light, cut: 0.001 });
    w.disc(add(eye, out, 0.006), out, 0.0112, 0.006, H, GLASS, { cut: 0.004 });
    // Fins that turn like ears.
    const [root, end] = ears[+(s < 0)];
    w.block(add(root, [0, -0.012, 0.004]), end, 0.0035, 0.015, [0, 0.35, 1], s > 0 ? BONE.earL : BONE.earR, GRAPHITE, { taper: 0.55, cut: 0.0015 });
    if (detail) w.disc([s * 0.05, root[1] - 0.012, root[2] + 0.002], [s, 0, 0], 0.012, 0.006, H, STEEL);
    w.bolts([[0.0, 0.03], [0.05, 0.026], [0.0, -0.02], [0.05, -0.02]].map(([z, y]) => [s * 0.0535, head[1] + 0.006 + y, head[2] + z]), [s, 0, 0], H, 0.0032);
  }
  // A tail of beads on a cable.
  const beads = [4, 9, 17][detail];
  const spot = (t) => { const i = Math.min(3, Math.floor(t * 4)); return [lerp(tail[i], tail[i + 1], t * 4 - i), i]; };
  w.pipe(Array.from({ length: beads + 1 }, (_, i) => { const [at, k] = spot(i / beads); return { at, r: 0.007, bones: [[BONE.tail1 + k, 1]] }; }), RUBBER, 8);
  if (detail) for (let i = 0; i < beads; i++) {
    const [[at, k], [next]] = [spot((i + 0.3) / beads), spot((i + 0.7) / beads)];
    w.disc(at, unit(sub(next, at)), 0.0135 - 0.0045 * (i / beads), 0.0055, BONE.tail1 + k, i % 4 === 3 ? STEEL : GRAPHITE, { cut: 0.002 });
  }
  const [end, last] = [tail[4], unit(sub(tail[4], tail[3]))];
  w.disc(end, last, 0.0085, 0.007, BONE.tail4, 0.5, { piece: w.light, cut: 0.003 });
  return w.finish();

  function between2(t) {
    return between(1 - t);
  }
}

/** A hind leg of metal from the knee down, and the sleeve it hangs from. */
export function prosthesis({ hind: [[hip, knee, ...rest]] }, body, bvh) {
  const w = new Works(2);
  const s = 1;
  const k = 1.12;
  const axis = unit(sub(knee, hip));
  const side = [1, 0, 0];
  const up = unit(cross(axis, side));
  const AROUND = 28;
  const dirs = Array.from({ length: AROUND }, (_, i) => add(side.map((v) => v * cos((i / AROUND) * 2 * PI)), up, sin((i / AROUND) * 2 * PI)));
  const rows = [[0.5, 0, 0.3], [0.5, 1, 1], [0.54, 1.3, 0], [0.8, 1.3, 0], [0.98, 1, 0], [1.03, 0.6, 1]];
  const skin = (t) => dirs.map((d) => { const from = add(hip, sub(knee, hip), Math.min(t, 0.8)); const hits = bvh.cast(from, d, 0.14).map(([l]) => l).filter((l) => l > 0.01); return Math.min(0.09, ...hits); });
  const first = w.metal.count;
  for (const [t, out, edge] of rows) {
    const far = skin(t);
    const shrink = t > 0.8 ? 1 - 1.3 * (t - 0.8) : 1;
    for (let i = 0; i <= AROUND; i++) {
      const d = dirs[i % AROUND];
      const smooth = [-2, -1, 0, 1, 2].reduce((sum, o) => sum + far[(i + o + AROUND) % AROUND] / 5, 0);
      const p = add(add(hip, sub(knee, hip), t), d, smooth * shrink + 0.004 * out);
      w.metal.put(p, unit(add(d, axis, t > 0.9 ? 0.5 : t < 0.52 && !edge ? 0 : t < 0.52 ? -0.6 : 0)), [GRAPHITE, edge * 0.8], [[BONE.thighL, 1]], { flow: axis });
    }
  }
  w.metal.sheet(first, rows.length - 1, AROUND);
  const at = (i) => w.metal.pos.slice(i * 3, i * 3 + 3);
  const [a, b, c] = w.metal.tris.slice(-3).map(at);
  if (dot(cross(sub(b, a), sub(c, a)), sub(a, lerp(hip, knee, 0.9))) < 0) for (let i = 0; i < w.metal.tris.length; i += 3) [w.metal.tris[i], w.metal.tris[i + 1]] = [w.metal.tris[i + 1], w.metal.tris[i]];
  // A strap with a light on it.
  const out = unit([1, 0.1, 0.15]);
  const wide = Math.min(...bvh.cast(lerp(hip, knee, 0.66), out, 0.14).map(([l]) => l).filter((l) => l > 0.01), 0.07);
  const lamp = add(lerp(hip, knee, 0.66), out, wide + 0.0085);
  w.lamp(add(lamp, axis, -0.016), add(lamp, axis, 0.016), 0.0035, 0.0035, up, BONE.thighL);
  lower(w, [knee, ...rest], BONE.shinL, s, k);
  return w.finish();
}

/** A tag clipped to the left ear, with a light in it. */
export function tag({ ears: [[root, end]] }, bvh) {
  const w = new Works(2);
  const at = lerp(root, end, 0.42);
  const back = unit([0.75, 0.05, -0.65]);
  const hits = bvh.cast(add(at, back, 0.05), back.map((v) => -v), 0.09).map(([l]) => l);
  const face = add(at, back, 0.05 - Math.min(...hits, 0.05));
  const up = unit(sub(end, root));
  const tall = unit(add(up, back, -dot(up, back)));
  const bone = BONE.earL;
  w.block(add(face, back, -0.004), add(face, back, 0.0022), 0.0052, 0.0072, tall, bone, PAINT, { cut: 0.0008, r: 0.35 });
  w.disc(add(add(face, back, 0.0024), tall, 0.0028), back, 0.0022, 0.0008, bone, 0.5, { piece: w.light, cut: 0.0004 });
  w.disc(add(add(face, back, 0.0022), tall, -0.003), back, 0.0016, 0.0008, bone, STEEL, { cut: 0.0003 });
  return w.finish();
}
