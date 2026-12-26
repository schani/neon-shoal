// What an animal has besides its skin: eyes, whiskers, a collar.
import { BONE } from './models.mjs';
import { add, cross, dot, sub, unit } from './shape.mjs';

/** What a vertex belongs to; fur.ts has the same list. */
export const Part = { skin: 0, eye: 1, whisker: 2, collar: 3, metal: 4 };

/** Vertices of one piece as they are collected, and its triangles. */
export class Piece {
  constructor(part) {
    Object.assign(this, { part, pos: [], nrm: [], uv: [], bone: [], weight: [], flow: [], hair: [], ao: [], tris: [] });
  }
  get count() {
    return this.hair.length;
  }
  /** `bones`: pairs of bone and share. */
  put(pos, nrm, uv, bones, { flow = [0, 0, 0], hair = 0, ao = 1 } = {}) {
    this.pos.push(...pos);
    this.nrm.push(...nrm);
    this.uv.push(...uv);
    for (let k = 0; k < 4; k++) {
      this.bone.push(bones[k]?.[0] ?? 0);
      this.weight.push(bones[k]?.[1] ?? 0);
    }
    this.flow.push(...flow);
    this.hair.push(hair);
    this.ao.push(ao);
    return this.count - 1;
  }
  /** Rows of `across` + 1 vertices each, starting with vertex `first`, become faces. */
  sheet(first, rows, across) {
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < across; k++) {
        const a = first + r * (across + 1) + k;
        const b = a + across + 1;
        this.tris.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
}

const HEAD = [[BONE.head, 1]];
const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

/** The front of both eyeballs, sitting in their sockets. The picture shows where on the ball one is, seen along its axis. */
export function eyes({ eyes: { at, r, rim, out } }, bvh, [rings, around]) {
  const piece = new Piece(Part.eye);
  for (const s of [1, -1]) {
    const axis = unit([s * out, 0.04, 1]);
    const side = unit(cross([0, 1, 0], axis));
    const up = cross(axis, side);
    const [x, y, z] = at;
    const edge = [];
    for (let k = 0; k < 16; k++) {
      const [c, n] = [Math.cos((k * Math.PI) / 8) * rim, Math.sin((k * Math.PI) / 8) * rim * 0.8];
      const from = add(add([s * x, y, z + 0.1], side, c), up, n);
      const hit = Math.min(...bvh.cast(from, [0, 0, -1], 0.13).map(([l]) => l));
      if (hit < 0.13) edge.push(from[2] - hit);
    }
    const level = edge.reduce((a, v) => a + v, 0) / edge.length;
    const middle = add([s * x, y, level], axis, 0.0006 - Math.sqrt(r * r - rim * rim));
    const first = piece.count;
    for (let i = 0; i <= rings; i++)
      for (let k = 0; k <= around; k++) {
        const [lat, lon] = [(i / rings) * 1.35, (k / around) * Math.PI * 2];
        const [u, v] = [Math.sin(lat) * Math.cos(lon), Math.sin(lat) * Math.sin(lon)];
        const n = add(add(axis.map((c) => c * Math.cos(lat)), side, u), up, v);
        // The upper lid shades it.
        piece.put(add(middle, n, r), n, [0.5 + u / 2, 0.5 + v / 2], HEAD, { ao: 1 - 0.75 * Math.min(1, Math.max(0, v * 1.3) ** 2 + (Math.hypot(u, v) * 0.75) ** 4) });
      }
    piece.sheet(first, rings, around);
  }
  return piece;
}

/** Lines that the shader makes as wide as they are, or as a pixel: x of the picture tells the side, y how far out, `hair` the width. */
export function whiskers({ whiskers: { from, long }, eyes: { at } }, bvh, random) {
  const piece = new Piece(Part.whisker);
  const one = (start, ahead, long, s) => {
    const inward = [-s, 0, 0];
    const hit = Math.min(...bvh.cast(add(start, inward, -0.05), inward, 0.12).map(([l]) => l));
    if (!(hit < 0.12)) return;
    let p = add(add(start, inward, hit - 0.05), inward, 0.0015);
    let d = unit(ahead);
    const first = piece.count;
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      for (const side of [0, 1]) piece.put(p, unit([d[1], 1, 0.3]), [side, i / steps], HEAD, { flow: d, hair: 0.00042 * (1 - 0.75 * (i / steps)) });
      p = add(p, d, long / steps);
      d = unit(add(d, [0, -0.06, -0.035]));
    }
    piece.sheet(first, steps, 1);
  };
  for (const s of [1, -1]) {
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 4; k++) {
        const wild = () => (random() - 0.5) * 0.14;
        one([s * from[0], from[1] - row * long * 0.055, from[2] - (k + row * 0.4) * long * 0.06], [s, 0.3 - row * 0.2 + wild(), 0.1 - 0.16 * k + wild()], long * (0.72 + 0.09 * k + 0.12 * random()), s);
      }
    for (let k = 0; k < 2; k++) one([s * (at[0] + 0.001 + k * 0.004), at[1] + 0.02, from[2] - 0.015], [s * (0.35 + k * 0.3), 0.9, 0.25], long * 0.5, s);
  }
  return piece;
}

/** Bones of a place on the skin: those around it, the nearer the more. */
function bonesNear(body, p, reach) {
  const sum = new Map();
  for (let i = 0; i < body.count; i++) {
    const share = Math.exp(-((body.pos[i * 3] - p[0]) ** 2 + (body.pos[i * 3 + 1] - p[1]) ** 2 + (body.pos[i * 3 + 2] - p[2]) ** 2) / reach ** 2);
    if (share > 1e-4) for (let c = i * 4; c < i * 4 + 4; c++) sum.set(body.bone[c], (sum.get(body.bone[c]) ?? 0) + body.weight[c] * share);
  }
  const most = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const all = most.reduce((a, [, w]) => a + w, 0);
  return most.map(([b, w]) => [b, w / all]);
}

/** A band around the neck, on the bones of the skin it lies on. The picture runs around it and across. */
export function collar(model, body, bvh) {
  const piece = new Piece(Part.collar);
  const [, , , neck, head] = model.spine;
  const { t, wide, thick, deep } = model.collar;
  const axis = unit(sub(head, neck));
  const middle = lerp(neck, head, t);
  const side = [1, 0, 0];
  const up = unit(cross(side, axis));
  const AROUND = 40;
  const dirs = Array.from({ length: AROUND }, (_, k) => add(side.map((v) => v * Math.cos((k / AROUND) * Math.PI * 2)), up, Math.sin((k / AROUND) * Math.PI * 2)));
  const far = dirs.map((d) => Math.max(...[-0.4, 0, 0.4].map((o) => Math.max(0, ...bvh.cast(add(middle, axis, o * wide), d, 0.22).map(([l]) => l)))));
  const round = far.map((_, k) => [-2, -1, 0, 1, 2].reduce((s, o) => s + far[(k + o + AROUND) % AROUND] * [0.1, 0.2, 0.4, 0.2, 0.1][o + 2], 0));
  const bones = dirs.map((d, k) => bonesNear(body, add(middle, d, round[k]), 0.02));
  // Out of the skin, over its edge, along the outside, and back.
  const across = [[-0.5, -1.5, 0, -1], [-0.5, 0.7, 0.05, -1], [-0.42, 1, 0.1, 0], [0.42, 1, 0.9, 0], [0.5, 0.7, 0.95, 1], [0.5, -1.5, 1, 1]];
  for (const [along, out, v, lean] of across)
    for (let k = 0; k <= AROUND; k++) {
      const d = dirs[k % AROUND];
      const p = add(add(middle, axis, along * wide), d, round[k % AROUND] + (out > 0 ? deep : 0) + out * thick);
      piece.put(p, unit(add(d, axis, lean)), [k / AROUND, v], bones[k % AROUND], { flow: unit(cross(axis, d)), ao: out < 0 ? 0.3 : 1 });
    }
  piece.sheet(0, across.length - 1, AROUND);
  // Seen from outside.
  const [a, b, c] = piece.tris.slice(30, 33).map((v) => piece.pos.slice(v * 3, v * 3 + 3));
  if (dot(cross(sub(b, a), sub(c, a)), sub(a, middle)) < 0) for (let i = 0; i < piece.tris.length; i += 3) [piece.tris[i], piece.tris[i + 1]] = [piece.tris[i + 1], piece.tris[i]];
  return piece;
}
