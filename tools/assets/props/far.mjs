/** Far levels drawn by hand, for things whose grilles and fins turn into noise when simplified. */
import { middle, PALETTE, surface } from './kit.mjs';
import { material } from './materials.mjs';

/**
 * Boxes as parts for build.mjs: [skin, x0, y0, z0, x1, y1, z1, sides], sides among l r t b f (front, +z) k (back).
 * A skin is { material, tile: metres per picture, at: the spot of the picture in the middle of a side }; the shorter edge of a side runs along u.
 */
function boxes(list) {
  return list.map(([skin, x0, y0, z0, x1, y1, z1, sides]) => {
    const out = { position: [], normal: [], uv: [], index: [], material: skin.material };
    const faces = { l: [0, x0, -1], r: [0, x1, 1], b: [1, y0, -1], t: [1, y1, 1], k: [2, z0, -1], f: [2, z1, 1] };
    const [lo, hi] = [[x0, y0, z0], [x1, y1, z1]];
    for (const s of sides) {
      const [axis, level, sign] = faces[s];
      const [a, b] = [0, 1, 2].filter((k) => k !== axis).sort((p, q) => hi[p] - lo[p] - (hi[q] - lo[q]));
      const first = out.position.length / 3;
      for (const [i, j] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        const p = [0, 0, 0];
        p[axis] = level;
        p[a] = (lo[a] + hi[a]) / 2 + i * (hi[a] - lo[a]);
        p[b] = (lo[b] + hi[b]) / 2 + j * (hi[b] - lo[b]);
        out.position.push(...p);
        out.normal.push(...[0, 1, 2].map((k) => (k === axis ? sign : 0)));
        out.uv.push(skin.at[0] + (i * (hi[a] - lo[a])) / skin.tile, skin.at[1] - (j * (hi[b] - lo[b])) / skin.tile);
      }
      const outward = ((b - a + 3) % 3 === 1) === sign > 0;
      out.index.push(...(outward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => first + k));
    }
    return out;
  });
}

const airCon = (raw, e, { materials }) => {
  const m = material(raw, e.source, materials.find((q) => /_01$/.test(q.name)));
  const skin = (tile, u, v) => ({ material: m, tile, at: [u, v] });
  const [steel, fan, black, hose] = [skin(2.2, 0.75, 0.51), skin(2.8, 0.635, 0.87), skin(2.2, 0.07, 0.34), skin(2.2, 0.764, 0.86)];
  const shell = [
    [steel, -0.36, -0.02, 0.12, 0.355, 0.46, 0.322, 'lrtb'], [steel, 0.145, -0.02, 0.12, 0.355, 0.46, 0.322, 'f'], [fan, -0.345, 0, 0.12, 0.145, 0.44, 0.322, 'f'],
    [steel, -0.36, 0.44, 0.12, 0.145, 0.46, 0.322, 'f'], [steel, -0.36, -0.02, 0.12, 0.145, 0, 0.322, 'f'], [steel, -0.36, 0, 0.12, -0.345, 0.44, 0.322, 'f'],
  ];
  const feet = [-0.27, 0.25].map((x) => [black, x - 0.02, -0.08, 0, x + 0.02, -0.02, 0.33, 'lrbf']);
  return [
    { error: 0.015, parts: boxes([...shell, ...feet, [hose, 0.045, -0.46, 0.02, 0.065, -0.02, 0.04, 'lrf']]) },
    { error: 0.05, parts: boxes([...shell.slice(0, 3), ...feet]) },
  ];
};

/** By model: levels { error, parts } that stand in for the coarsest ones. */
export const FAR = {
  ac_unit: airCon,
  ac_unit_rusty: airCon,
  ac_condenser(raw) {
    const skin = (name, tile, at = [0.5, 0.5]) => ({ material: surface(raw, name), tile, at });
    const [paint, dark, fins] = [skin('paint', 0.9), skin('dark', 0.7), skin('palette', Infinity, middle(Object.keys(PALETTE).indexOf('grey')))];
    const posts = [[-0.5, -0.5], [-0.5, 0.43], [0.43, -0.5], [0.43, 0.43]].map(([x, z]) => [paint, x, 0.17, z, x + 0.07, 0.92, z + 0.07, 'lrfk']);
    const rim = [[-0.5, -0.5, 0.5, -0.36], [-0.5, 0.36, 0.5, 0.5], [-0.5, -0.36, -0.36, 0.36], [0.36, -0.36, 0.5, 0.36]].map(([x0, z0, x1, z1]) => [paint, x0, 0.92, z0, x1, 1.06, z1, 't']);
    const box = [[paint, -0.5, 0.92, -0.5, 0.5, 1.06, 0.5, 'lrfk'], [paint, -0.5, 0.1, -0.5, 0.5, 0.17, 0.5, 'lrfk'], [fins, -0.45, 0.17, -0.45, 0.45, 0.92, 0.45, 'lrfk'], [paint, 0.12, 0.17, 0.45, 0.43, 0.92, 0.48, 'lf'], ...rim];
    const top = [[paint, -0.36, 0.92, -0.36, 0.36, 1.12, 0.36, 'lrfk'], [dark, -0.36, 0.92, -0.36, 0.36, 1.12, 0.36, 't']];
    const feet = [-0.46, 0.36].map((x) => [dark, x, 0, -0.42, x + 0.1, 0.1, 0.42, 'lrfk']);
    return [{ error: 0.018, parts: boxes([...box, ...posts, ...top, ...feet]) }, { error: 0.06, parts: boxes([...box, top[1]]) }];
  },
};
