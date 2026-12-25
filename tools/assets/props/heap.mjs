/** Copies of a few things piled up: in a 0.4 × 0.3 m mound, or each at its own [x, y, z, yaw, tilt, scale], degrees. */
import { MeshoptSimplifier as sim } from 'meshoptimizer';

await sim.ready;
const TAU = Math.PI * 2;

export function heap({ parts }, e) {
  const { n, each, r, parts: names, at: spots } = e.heap;
  if (spots) {
    const light = parts.map((s) => reduced(s, s.position, each));
    return spots.flatMap(([x, y, z, yaw, tilt, scale]) => light.map((s) => moved(s, [x, y, z], (yaw / 360) * TAU, (tilt / 360) * TAU, scale)));
  }
  const kinds = names ? names.map((s) => parts.filter((p) => p.name.endsWith(s))) : [parts];
  const items = kinds.map((list) => list.map((s) => centred(s, each)));
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let i = 0; i < n; i++) {
    // Layers of a mound, each smaller and higher than the last.
    const t = i / n;
    const tier = t < 0.55 ? 0 : t < 0.86 ? 1 : 2;
    const shrink = [1, 0.68, 0.32][tier];
    const a = i * 2.39996;
    const k = Math.sqrt(((i % Math.ceil(n * 0.5)) + 0.5) / (n * 0.5));
    const at = [Math.cos(a) * k * 0.17 * shrink, r * (0.95 + tier * 1.35) + (rnd() - 0.5) * r * 0.3, Math.sin(a) * k * 0.125 * shrink];
    const [q, w] = [rnd() * TAU, (rnd() - 0.5) * 2.4];
    for (const s of items[i % items.length]) out.push(moved(s, at, q, w, 0.9 + rnd() * 0.2));
  }
  return out;
}

function centred(s, triangles) {
  const c = [0, 1, 2].map((k) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = k; i < s.position.length; i += 3) [lo, hi] = [Math.min(lo, s.position[i]), Math.max(hi, s.position[i])];
    return (lo + hi) / 2;
  });
  return reduced(s, s.position.map((v, i) => v - c[i % 3]), triangles);
}

function reduced(s, position, triangles) {
  const [index] = sim.simplify(Uint32Array.from(s.index), position, 3, triangles * 3, 1, []);
  return { ...s, position, index };
}

function moved(s, at, yaw, tilt, scale) {
  const [cy, sy, ct, st] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt)];
  const turn = (v, add, k) => {
    const o = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i + 1] * ct - v[i + 2] * st;
      const z = v[i + 1] * st + v[i + 2] * ct;
      o[i] = (v[i] * cy + z * sy) * k + add[0];
      o[i + 1] = y * k + add[1];
      o[i + 2] = (z * cy - v[i] * sy) * k + add[2];
    }
    return o;
  };
  return { ...s, position: turn(s.position, at, scale), normal: turn(s.normal, [0, 0, 0], 1) };
}
