/** Boat hulls: lofted between plan, sheer and keel lines. The waterline is y = 0, the bow points to +z. */
import { all, curve, field } from '../sdf.mjs';

/**
 * `plan`: half beam along z, `sheer` and `keel`: height along z, `section`: share of the beam from keel (0) to `depth`
 * above it (1), `rake`: how far the bow leans forward over that height, `ends`: fields closing bow and stern.
 */
export function hull({ plan, sheer, keel, section, depth, rake = 0, ends = [], slope = 0.8 }) {
  const [p, s, k, q] = [curve(plan, 0.6), curve(sheer, 1), curve(keel, 0.8), curve(section, 0.05)];
  const t = (y, z) => `((${y} - ${k(z)}) * ${1 / depth})`;
  const skin = field((x, y, z) => `abs(${x}) - ${p(rake ? `(${z} + ${rake} * (1.0 - min(1.0, ${t(y, z)})))` : z)} * ${q(t(y, z))}`, slope);
  const top = field((_x, y, z) => `${y} - ${s(z)}`, 0.97);
  const bottom = field((_x, y, z) => `${k(z)} - ${y}`, 0.95);
  return {
    skin,
    sheer: s,
    plan: p,
    /** Half beam at a height. */
    wide: (y, z) => {
      const up = (y - k(z)) / depth;
      return p(z + rake * (1 - Math.min(1, up))) * q(up);
    },
    body: all([skin, ...ends]).and(bottom, 0.04).and(top, 0.02),
    /** Below / above a line `d` under the sheer. */
    under: (d) => field((_x, y, z) => `${y} - ${s(z)} + ${d}`, 0.97),
    over: (d) => field((_x, y, z) => `${s(z)} - ${d} - ${y}`, 0.97),
    /** Belt around the hull between `a` and `b` metres under the sheer, standing out by `out`. */
    belt: (a, b, out, r = 0.01) => all([skin, ...ends]).grow(out).shell(out + 0.05).and(field((_x, y, z) => `abs(${y} - ${s(z)} + ${(a + b) / 2}) - ${(b - a) / 2}`, 0.97), r),
  };
}
