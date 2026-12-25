/** Cut, turn, scale and set the origin of a model's parts as its recipe says. */
import { join } from 'node:path';
import { readGltf } from './gltf.mjs';

export function bounds(parts) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { position: p } of parts)
    for (let i = 0; i < p.length; i++) {
      const c = i % 3;
      if (p[i] < lo[c]) lo[c] = p[i];
      if (p[i] > hi[c]) hi[c] = p[i];
    }
  return { lo, hi, size: lo.map((v, i) => hi[i] - v) };
}

export function turn(parts, [rx, ry, rz]) {
  const [a, b, c] = [rx, ry, rz].map((d) => (d * Math.PI) / 180);
  const rot = (v, i, j, t, k) => {
    const x = v[k + i];
    const y = v[k + j];
    v[k + i] = x * Math.cos(t) - y * Math.sin(t);
    v[k + j] = x * Math.sin(t) + y * Math.cos(t);
  };
  for (const s of parts)
    for (const v of [s.position, s.normal])
      for (let k = 0; k < v.length; k += 3) {
        if (a) rot(v, 1, 2, a, k);
        if (b) rot(v, 2, 0, b, k);
        if (c) rot(v, 0, 1, c, k);
      }
}

export function shift(parts, [x, y, z], scale = 1) {
  for (const { position: p } of parts)
    for (let k = 0; k < p.length; k += 3) {
      p[k] = (p[k] - x) * scale;
      p[k + 1] = (p[k + 1] - y) * scale;
      p[k + 2] = (p[k + 2] - z) * scale;
    }
}

/** Origin in the turned frame: explicit coordinates win, null leaves one to the mount. */
function origin(e, { lo, hi }) {
  const mid = lo.map((v, i) => (v + hi[i]) / 2);
  const auto = e.mount === 'wall' ? [mid[0], mid[1], lo[2]] : e.mount === 'ceiling' ? [mid[0], hi[1], mid[2]] : [mid[0], lo[1], mid[2]];
  return auto.map((v, i) => e.origin?.[i] ?? v);
}

/** Extent of the vertices next to the bounding plane at `end` (0 low, 1 high) of `axis`. */
function mouth(parts, axis, end) {
  const { lo, hi, size } = bounds(parts);
  const plane = end ? hi[axis] : lo[axis];
  const near = [];
  for (const { position: p } of parts) for (let k = 0; k < p.length; k += 3) if (Math.abs(p[k + axis] - plane) < Math.max(...size) * 0.012) near.push(p[k], p[k + 1], p[k + 2]);
  const b = bounds([{ position: near }]);
  return { ...b, mid: b.lo.map((v, i) => (v + b.hi[i]) / 2) };
}

/** Add a mirror image across the plane that touches the parts at their far end along `n`: two half bends make a whole one. */
function reflect(parts, n) {
  const l = Math.hypot(...n);
  const [a, b, c] = n.map((v) => v / l);
  let far = -Infinity;
  for (const { position: p } of parts) for (let k = 0; k < p.length; k += 3) far = Math.max(far, a * p[k] + b * p[k + 1] + c * p[k + 2]);
  const flip = (v, d) => {
    const o = Float32Array.from(v);
    for (let k = 0; k < o.length; k += 3) {
      const t = 2 * (a * v[k] + b * v[k + 1] + c * v[k + 2] - d);
      o[k] -= t * a;
      o[k + 1] -= t * b;
      o[k + 2] -= t * c;
    }
    return o;
  };
  return [...parts, ...parts.map((s) => ({ ...s, position: flip(s.position, far), normal: flip(s.normal, 0), index: s.index.map((_, i) => s.index[i - (i % 3) + [0, 2, 1][i % 3]]) }))];
}

/** Turn a bend so that one mouth, w × d like the straight piece, opens downwards at the origin and the other towards +x. Returns the arms along y and x. */
export function bend(parts, [w, d]) {
  let best = null;
  for (const rx of [0, 90, 180, 270])
    for (const ry of [0, 90, 180, 270])
      for (const rz of [0, 90, 180, 270]) {
        const copy = parts.map((s) => ({ position: Float32Array.from(s.position), normal: new Float32Array(0) }));
        turn(copy, [rx, ry, rz]);
        const low = mouth(copy, 1, 0);
        const out = mouth(copy, 0, 1);
        const off = Math.abs(low.size[0] - w) + Math.abs(low.size[2] - d) + Math.abs(out.size[1] - w) + Math.abs(out.size[2] - d) + Math.abs(low.mid[2] - out.mid[2]);
        if (!best || off < best.off - 1e-4) best = { off, turn: [rx, ry, rz] };
      }
  turn(parts, best.turn);
  const low = mouth(parts, 1, 0);
  shift(parts, [low.mid[0], low.lo[1], low.mid[2]]);
  const out = mouth(parts, 0, 1);
  return { off: best.off, arms: [out.mid[1], out.hi[0]] };
}

/** Source geometry of a recipe entry in its final frame, metres. */
export function place(raw, e) {
  const g = readGltf(join(raw, e.source, `${e.source}.gltf`), e.parts);
  let parts = g.parts.filter((s) => !e.drop?.test(g.materials[s.material].name));
  if (!parts.length) throw new Error(`${e.name}: no parts match`);
  for (const [name, by] of e.move ?? []) shift(parts.filter((s) => name.test(s.name)), by.map((v) => -v));
  if (e.mirror) parts = reflect(parts, e.mirror);
  if (e.turn) turn(parts, e.turn);
  if (e.bend) {
    const { off, arms } = bend(parts, e.bend);
    console.log(`${e.name}: mouths off by ${off.toFixed(3)}, arms ${arms.map((v) => v.toFixed(3))}`);
  } else shift(parts, origin(e, bounds(parts)), e.scale ?? 1);
  return { materials: g.materials, parts };
}
