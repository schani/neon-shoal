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

/** Source geometry of a recipe entry in its final frame, metres. */
export function place(raw, e) {
  const g = readGltf(join(raw, e.source, `${e.source}.gltf`), e.parts);
  const parts = g.parts.filter((s) => !e.drop?.test(g.materials[s.material].name));
  if (!parts.length) throw new Error(`${e.name}: no parts match`);
  if (e.turn) turn(parts, e.turn);
  shift(parts, origin(e, bounds(parts)), e.scale ?? 1);
  return { materials: g.materials, parts };
}
