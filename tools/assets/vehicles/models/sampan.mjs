/** Harbour sampans, seven and a half metres: planks, a long-tailed motor, a stern deck to steer from. Four families live off them: one under canvas hoops, one shows visitors round, one carries freight, one cooks. */
import { ART } from '../art.mjs';
import { aim, bar, card, lathe, move, spin, surface, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern } from '../parts.mjs';
import { ahead, behind, below, box, field, join, plane, rod } from '../sdf.mjs';
import { hull } from './hull.mjs';

/** Mirror image of a sheet's front, for its back. */
const lining = (m) => ({ ...m, normal: m.normal.map((v) => -v), index: m.index.map((_, i, a) => a[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) });
const upright = (m) => spin(m, 'x', -90);
const crate = box(0.52, 0.34, 0.4, 0.008).cut(join([box(0.46, 0.4, 0.34).at(0, 0.06, 0), box(0.6, 0.03, 0.5).at(0, 0.03, 0), box(0.6, 0.03, 0.5).at(0, -0.09, 0)]));
const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Hull, boards, fenders and motor. `strake`: coat of the top plank, `mast`: side of the bow its lamp stands on. */
function boat(name, quick, { h = 0.0125, strake = 'wood', mast = -1 } = {}) {
  const c = new Craft(name, [2.4, 2.3, 7.7], { h, quick, deep: 0.5 });
  const bow = field((_x, y, z) => `${z} - 3.5 - 0.5 * (${y} - 0.4)`, 0.9);
  const stern = field((_x, y, z) => `-3.45 - ${z} - 0.35 * (${y} - 0.4)`, 0.93);
  const lines = hull({
    plan: [[-3.7, 0.62], [-2.4, 0.9], [0.4, 0.98], [2.4, 0.78], [3.75, 0.42]],
    sheer: [[-3.75, 0.92], [-1.8, 0.5], [0.8, 0.42], [2.6, 0.56], [3.75, 0.86]],
    keel: [[-3.75, 0.12], [-2.2, -0.3], [1.9, -0.3], [3.75, 0.24]],
    section: [[0, 0.78], [0.3, 0.9], [1, 1.02], [1.6, 1.08]],
    depth: 0.75, ends: [bow, stern], slope: 0.88,
  });
  const strakes = [0.14, 0.28, 0.42, 0.56].map((d) => lines.under(d));
  const open = lines.body.grow(-0.05).add(lines.skin.grow(-0.05).and(ahead(-3.35)).and(behind(3.4)).and(lines.under(0.1).not())).cut(below(0.1));
  const planks = lines.body.score(strakes, 0.004, 0.01, 0.002).cut(open, 0.006);
  const tone = (x, y, z) => 0.35 + (Math.floor((y - lines.sheer(z)) / 0.14 + 40) % 3) * 0.14;
  if (strake === 'wood') c.solid('wood', planks, { tone });
  else c.solid('wood', planks.and(lines.under(0.14)), { tone }).solid(strake, planks.and(lines.over(0.14)), { tone: () => 0.5 });
  c.solid('wood', join([lines.belt(-0.03, 0.05, 0.03, 0.012), box(1.4, 0.05, 0.62, 0.01).at(0, 0.66, 3.0).and(lines.skin.grow(-0.01)), box(1.6, 0.05, 0.9, 0.01).at(0, 0.58, -3.0).and(lines.skin.grow(-0.01))]), { tone: () => 0.6 });
  // Bottom boards and thwarts.
  const boards = join([-0.66, -0.4, -0.14, 0.12, 0.38, 0.64].map((x) => box(0.24, 0.03, 5.6, 0.006).at(x, 0.12, -0.1))).and(lines.skin.grow(-0.03));
  c.solid('wood', join([boards, ...[1.55, -2.5].map((z) => box(1.9, 0.04, 0.26, 0.008).at(0, 0.36, z).and(lines.skin.grow(-0.02)))]), { last: 2, tone: (x) => 0.3 + ((Math.floor(x / 0.26 + 20) * 7) % 5) * 0.12 });

  const coil = Array.from({ length: 60 }, (_, i) => [Math.cos(i * 0.55) * (0.2 - (i % 12) * 0.004), 0.7 + i * 0.0016, 3.02 + Math.sin(i * 0.55) * (0.2 - (i % 12) * 0.004)]);
  c.form('rope', tube(coil, 0.014, 5), { last: 0 });
  c.form('rope', tube([[0.36, 0.8, 3.35], [0.5, 0.3, 3.62], [0.52, -0.1, 3.7]], 0.014, 5), { last: 1 });
  c.solid('iron', join([rod('y', 0.035, 0.24, 0.01).at(0.28, 0.8, 3.25).mirror(), rod('x', 0.02, 0.7, 0.01).at(0, 0.86, 3.25)]), { last: 1 });
  for (const z of [-2.1, -0.5, 1.2]) for (const s of [-1, 1]) {
    const x = s * (lines.plan(z) + 0.07);
    c.form('rubber', move(fender(0.27, 0.15), x, 0.16, z), { last: 2 });
    c.form('rope', tube([[x, 0.42, z], [s * lines.plan(z) * 1.0, lines.sheer(z) + 0.03, z + 0.04]], 0.01, 4), { last: 0 });
  }

  // Long-tailed motor.
  c.solid('iron', join([box(0.3, 0.3, 0.42, 0.04).at(-0.05, 1.02, -3.42), rod('z', 0.09, 0.16, 0.02).at(-0.05, 1.08, -3.16), rod('y', 0.05, 0.4, 0.01).at(-0.05, 0.82, -3.4), box(0.2, 0.08, 0.2, 0.02).at(-0.05, 1.2, -3.44)], 0.015).score([plane(0, 1, 0, 1.06)], 0.004, 0.01), { last: 1 });
  c.form('steel', tube([[-0.05, 1.0, -3.6], [-0.05, 0.4, -4.3], [-0.05, -0.25, -5.0]], 0.024, 7), { last: 1 });
  c.form('steel', tube([[0.1, 1.14, -3.4], [0.3, 1.24, -2.95], [0.34, 1.26, -2.75]], 0.014, 6), { last: 0 });
  c.form('rust', tube([[-0.2, 1.05, -3.5], [-0.3, 1.1, -3.5], [-0.32, 1.45, -3.55]], 0.028, 7), { last: 1 });

  c.form('iron', tube([[0.34 * mast, 0.7, 3.2], [0.34 * mast, 1.5, 3.2]], 0.013, 5), { last: 1 });
  lantern(c, 0.34 * mast, 1.56, 3.2, { r: 0.05, kind: 'mast' });
  return { c, lines };
}

/** A ship's lamp that hangs from a hook at `y`. */
function hurricane(c, x, y, z, r = 0.075) {
  c.form('iron', tube([[x, y, z], [x, y - 0.1, z]], 0.005, 4), { last: 0 });
  lantern(c, x, y - 0.1 - r * 1.7, z, { r, kind: 'lantern' });
}

export function sampan(quick = 1) {
  const { c, lines } = boat('sampan', quick, { h: 0.0095 });

  // Canvas over hoops, sagging between them, laced down along the sides.
  const [z0, z1] = [-2.35, 1.15];
  const hoops = 5;
  const gap = (z1 - z0) / (hoops - 1);
  const sag = (z) => `0.03 * (1.0 - abs((${z} - ${z0}) * ${1 / gap} - floor((${z} - ${z0}) * ${1 / gap} + 0.5)) * 2.0)`;
  const arch = field((x, y, z) => `sqrt((${x} * ${1 / 0.94}) * (${x} * ${1 / 0.94}) + max(${y} - 0.62, 0.0) * max(${y} - 0.62, 0.0) * ${1 / 1.02}) - 0.97 - ${sag(z)} + 0.012 * abs(floor(${y} * 3.3) - ${y} * 3.3 + 0.5)`, 0.92);
  const roof = arch.shell(0.028).and(ahead(z0 - 0.12)).and(behind(z1 + 0.14)).cut(below(0.52));
  c.solid('canvas', roof, { h: 1.1, tone: (_x, _y, z) => 0.4 + (Math.floor((z - z0) / gap + 9) % 2) * 0.2 });
  // Its end flaps rolled up along the edge and tied.
  const hem = Array.from({ length: 29 }, (_, i) => (i / 28) * 1.06 * Math.PI - 0.03 * Math.PI).map((a) => [Math.cos(a) * 0.905, 0.62 + Math.sin(a) * 0.985, 0]);
  for (const z of [z0 - 0.11, z1 + 0.13]) {
    c.form('canvas', move(tube(hem, hem.map((_, i) => 0.046 + 0.008 * Math.sin(i * 1.9)), 8), 0, 0, z), { last: 3, tone: () => 0.35 });
    c.form('rope', merge([5, 10, 14, 18, 23].map((i) => move(aim(lathe([[0.05, -0.014], [0.061, 0], [0.05, 0.014]], 10), hem[i + 1].map((v, k) => v - hem[i - 1][k])), hem[i][0], hem[i][1], z))), { last: 1 });
  }
  const hoop = Array.from({ length: 17 }, (_, i) => (i / 16) * Math.PI).map((a) => [Math.cos(a) * 0.9, 0.62 + Math.sin(a) * 0.96, 0]);
  const frame = Array.from({ length: hoops }, (_, i) => move(tube([[0.9, 0.36, 0], ...hoop, [-0.9, 0.36, 0]], 0.016, 6), 0, 0, z0 + i * gap));
  for (const [x, y] of [[0, 1.575], [0.6, 1.33], [-0.6, 1.33]]) frame.push(tube([[x, y, z0 - 0.1], [x, y, z1 + 0.1]], 0.014, 5));
  c.form('wood', merge(frame), { last: 1 });
  const laces = Array.from({ length: 16 }, (_, i) => tube([[0.945, 0.54, z0 + 0.1 + i * 0.22], [0.965, 0.36, z0 + 0.14 + i * 0.22]], 0.005, 4));
  c.form('rope', merge(laces), { both: true, last: 0 });

  // Cargo and household.
  c.solid('wood', join([crate.at(-0.42, 0.32, 0.72), crate.turn('y', 8).at(-0.38, 0.68, 0.7), crate.turn('y', 90).at(0.5, 0.32, 0.5), box(0.5, 0.06, 1.4, 0.01).at(0.5, 0.42, -1.2)]), { last: 1, tone: () => 0.75 });
  c.solid('cloth', box(0.46, 0.12, 1.3, 0.05).at(0.5, 0.5, -1.2), { h: 1.3, last: 1, tone: () => 0.2 });
  // Rice in sacks, tied at the neck.
  const sack = join([box(0.66, 0.24, 0.42, 0.11), box(0.1, 0.09, 0.12, 0.03).at(0.35, 0.03, 0), box(0.07, 0.15, 0.2, 0.03).at(0.41, 0.03, 0)], 0.05).score([plane(0.5, 0, 0.86, 0.11), plane(0.86, 0.1, -0.5, 0.14), plane(0.8, 0, 0.6, -0.16), plane(0.97, 0, 0.24, 0.26), plane(0.94, 0, -0.34, 0.27)], 0.012, 0.012, 0.01);
  c.solid('rope', join([sack.turn('y', 80).at(0.4, 0.26, 1.98), sack.turn('y', -14).at(-0.26, 0.26, 2.08), sack.turn('y', 30).at(0.04, 0.46, 2.0)]), { h: 1.1, last: 2, tone: () => 0.5 });
  c.form('iron', move(upright(lathe([[0, 0], [0.13, 0.01], [0.16, 0.1], [0.165, 0.1], [0.15, 0.02], [0, 0.03]], 20)), -0.45, 0.4, -0.7), { last: 0 });
  c.form('cream', move(upright(lathe([[0, 0], [0.12, 0], [0.13, 0.02], [0.13, 0.3], [0.11, 0.32], [0, 0.32]], 20)), 0.52, 0.42, -2.1), { last: 1 });
  hurricane(c, 0.05, 1.41, 0.35);
  hurricane(c, 0, 1.32, -1.25, 0.06);
  c.decal(ART.sampanName, [1.8, 0.42, 2.55], [-1, 0, 0], 0.7, 0.15, { both: true, last: 2, on: lines.body });
  return c;
}

/** Shows visitors the harbour: a striped awning on posts, benches along the sides, paper lanterns under the eaves. */
export function tourSampan(quick = 1) {
  const { c, lines } = boat('tourSampan', quick, { strake: 'paint', mast: 1 });
  const [z0, z1, eaves, ridge, wide] = [-2.3, 1.3, 1.66, 1.96, 1.04];
  const stripes = 15;
  const step = (z1 - z0) / stripes;
  // Cloth between bars, slack in every bay.
  const bays = 3;
  const roof = (x, z) => {
    const t = ((z - z0) / (z1 - z0)) * bays;
    const slack = 1 - (2 * (t - Math.floor(Math.min(t, bays - 1e-6))) - 1) ** 2;
    const a = Math.abs(x) / wide;
    return ridge - (ridge - eaves) * a - 0.05 * slack * Math.sin(Math.PI * Math.min(1, a * 0.9 + 0.1));
  };
  for (const odd of [0, 1]) {
    const cloth = [];
    for (let i = odd; i < stripes; i += 2) {
      const from = z0 + i * step;
      for (const s of [-1, 1]) {
        const half = surface((u, v) => {
          const [x, z] = [wide * (s > 0 ? u : u - 1), from + step * (1 - v)];
          return [x, roof(x, z), z];
        }, 7, 2);
        // The valance ends in a tongue under every stripe and stirs.
        const tongue = surface((u, v) => {
          const z = s > 0 ? from + step * (1 - u) : from + step * u;
          const y = roof(wide, z);
          const drop = 0.11 + 0.07 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
          return [s * (wide + 0.012 + 0.025 * (1 - v) * Math.sin(z * 5 + s)), y - drop * (1 - v), z];
        }, 6, 2);
        cloth.push(half, lining(half), tongue, lining(tongue));
      }
    }
    c.form('canvas', merge(cloth), { last: 3, tone: () => (odd ? 0.06 : 1) });
  }
  const posts = [];
  for (const z of [z0 + 0.06, z0 + 1.23, z0 + 2.39, z1 - 0.06]) {
    for (const s of [-1, 1]) posts.push(tube([[s * 0.93, 0.4, z], [s * 0.96, eaves - 0.0, z]], 0.017, 6), tube([[s * 0.96, eaves - 0.01, z], [0, ridge - 0.015, z]], 0.013, 5));
  }
  posts.push(tube([[0, ridge - 0.02, z0], [0, ridge - 0.02, z1]], 0.014, 5));
  for (const s of [-1, 1]) posts.push(tube([[s * 0.965, eaves - 0.01, z0], [s * 0.965, eaves - 0.01, z1]], 0.014, 5), tube([[s * 0.95, 0.86, z0 + 0.06], [s * 0.95, 0.86, z1 - 0.06]], 0.013, 5));
  c.form('steel', merge(posts), { last: 2 });

  // Benches with cushions, a low table with tea on it, life jackets on the rail.
  c.solid('wood', join([box(0.36, 0.04, 2.9, 0.01).at(0.68, 0.46, -0.6).mirror(), ...[-1.9, -0.6, 0.7].map((z) => box(0.3, 0.32, 0.05, 0.01).at(0.68, 0.29, z).mirror()), box(0.36, 0.035, 0.8, 0.01).at(0, 0.5, -0.5), box(0.06, 0.36, 0.5, 0.01).at(0, 0.32, -0.5)]), { h: 1.2, last: 2, tone: () => 0.8 });
  c.solid('cloth', join([-1.72, -0.98, -0.24, 0.5].map((z) => box(0.34, 0.08, 0.7, 0.035).at(0.68, 0.52, z).mirror())), { h: 1.3, last: 2, tone: () => 0.43 });
  c.form('cream', merge([[0.05, -0.35], [-0.08, -0.62], [0.09, -0.72]].map(([x, z]) => move(upright(lathe([[0, 0], [0.025, 0], [0.036, 0.06], [0.03, 0.055], [0, 0.01]], 12)), x, 0.52, z))), { last: 0 });
  c.form('steel', move(upright(lathe([[0, 0], [0.07, 0], [0.09, 0.07], [0.06, 0.13], [0.02, 0.15], [0, 0.17]], 16)), -0.02, 0.52, -0.46), { last: 0 });
  const vest = box(0.08, 0.46, 0.34, 0.035).cut(box(0.2, 0.6, 0.014).at(0, -0.1, 0)).cut(rod('x', 0.075, 0.2).at(0, 0.24, 0), 0.02);
  const strap = join([box(0.09, 0.028, 0.35, 0.01).at(0, -0.02, 0), box(0.09, 0.028, 0.35, 0.01).at(0, -0.13, 0)]);
  const hung = (m) => join([m.at(0.99, 0.72, -1.5), m.turn('x', 9).at(0.99, 0.72, -0.35), m.turn('x', -6).at(-0.99, 0.72, 0.5), m.at(-0.99, 0.72, -1.1)]);
  c.solid('amber', hung(vest), { h: 1.1, last: 2, tone: () => 0 }).solid('trim', hung(strap), { last: 1 });

  // Paper lanterns in a row, two of them bright enough to matter.
  const paper = upright(lathe(Array.from({ length: 15 }, (_, i) => {
    const a = (i / 14) * Math.PI;
    return [Math.max(0.035, 0.115 * Math.sin(a) ** 0.7 * (i % 2 ? 1 : 0.955)), -0.12 * Math.cos(a)];
  }), 18));
  const cap = upright(merge([lathe([[0, 0.12], [0.045, 0.12], [0.045, 0.14], [0, 0.145]], 12), lathe([[0, -0.145], [0.045, -0.14], [0.045, -0.12], [0, -0.12]], 12), move(lathe([[0.012, -0.13], [0.002, 0]], 6), 0, 0, -0.14)]));
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const [x, y, z] = [s * (wide - 0.12), eaves - 0.2 - 0.02 * (i % 2), z0 + 0.36 + i * 0.72];
    c.form('tail', move(paper, x, y, z), { last: 3 });
    c.form('iron', merge([move(cap, x, y, z), tube([[x, y + 0.14, z], [x, eaves, z]], 0.003, 3)]), { last: 1 });
  }
  for (const [x, z] of [[-0.9, z0 + 0.72], [0.9, z1 - 0.72]]) c.lamp('lantern', [x, eaves - 0.2, z], [0, -1, 0], { r: 0.11, colour: [1, 0.16, 0.05] });
  c.decal(ART.sampanName, [1.8, 0.3, 2.45], [-1, 0, 0], 0.7, 0.15, { both: true, last: 2, on: lines.body });
  return c;
}

/** Carries whatever pays: a heap under a tarpaulin, roped down, drums aft and fish boxes ahead of it. */
export function freightSampan(quick = 1) {
  const { c, lines } = boat('freightSampan', quick, { strake: 'trim', mast: -1 });
  // What is under the sheet: [x, z, half width, half length, height].
  const load = [[-0.36, -1.0, 0.4, 0.5, 1.02], [0.36, -0.9, 0.36, 0.62, 0.88], [-0.3, 0.1, 0.42, 0.45, 0.8], [0.38, 0.28, 0.34, 0.4, 1.0], [0.02, -0.42, 0.3, 0.4, 1.16]];
  const heap = (x, z) => {
    let top = 0.44;
    for (const [a, b, w, l, h] of load) {
      const d = Math.max((Math.abs(x - a) - w) / 0.2, (Math.abs(z - b) - l) / 0.26, 0);
      top = Math.max(top, h - (h - 0.4) * smooth(0, 1, d) - 0.03 * smooth(0, 1, Math.hypot(x - a, z - b) * 1.6));
    }
    const fold = 0.016 * Math.sin(x * 11 + z * 5 + 2 * Math.sin(z * 3)) + 0.012 * Math.sin(z * 14 - x * 6 + 1.5 * Math.sin(x * 5));
    return top + fold;
  };
  const sheet = surface((u, v) => {
    const [a, b] = [2 * u - 1, 1 - 2 * v];
    const [x, z] = [a * 0.95, -0.4 + b * 1.4];
    const rim = Math.max(smooth(0.86, 1, Math.abs(a)), smooth(0.9, 1, Math.abs(b)));
    return [x * Math.min(1, (lines.plan(z) - 0.07) / 0.95) * (1 + 0.02 * Math.sin(z * 9)), heap(x, z) * (1 - rim) + (0.36 + 0.03 * Math.sin(z * 7 + x * 9)) * rim, z + 0.03 * Math.sin(x * 8)];
  }, 44, 60);
  c.form('canvas', sheet, { last: 3, tone: () => 0.62 });
  const over = (z, turn) => Array.from({ length: 23 }, (_, i) => {
    const x = -0.95 + (i / 22) * 1.9;
    return [x, Math.max(heap(x, z + turn * x), heap(x - 0.06, z + turn * x) - 0.01, heap(x + 0.06, z + turn * x) - 0.01) * (Math.abs(x) > 0.9 ? 0.85 : 1) + 0.014, z + turn * x];
  });
  c.form('rope', merge([[-1.45, 0.1], [-0.75, -0.25], [-0.3, 0.3], [0.4, -0.1]].map(([z, turn]) => tube(over(z, turn), 0.011, 5))), { last: 2 });

  // Oil drums aft, foam boxes with the catch and a net ahead, a boathook along the side.
  const drum = upright(lathe([[0, 0], [0.27, 0], [0.285, 0.02], [0.28, 0.04], [0.28, 0.27], [0.292, 0.285], [0.28, 0.3], [0.28, 0.55], [0.292, 0.565], [0.28, 0.58], [0.28, 0.81], [0.285, 0.83], [0.27, 0.85], [0.265, 0.83], [0, 0.83]], 26));
  c.form('paint2', move(drum, -0.36, 0.14, -2.12), { last: 3, tone: () => 0.3 });
  c.form('rust', move(drum, 0.32, 0.14, -2.16), { last: 3 });
  c.form('iron', merge([[-0.36, -2.24], [0.4, -2.04]].map(([x, z]) => move(upright(lathe([[0.03, 0], [0.03, 0.02], [0, 0.02]], 10)), x, 0.97, z))), { last: 0 });
  const box_ = box(0.6, 0.2, 0.4, 0.03).cut(box(0.52, 0.3, 0.32, 0.02).at(0, 0.09, 0));
  c.solid('cream', join([box_.turn('y', 4).at(0.42, 0.25, 1.2), box_.turn('y', -5).at(0.4, 0.46, 1.18), box_.turn('y', 87).at(-0.3, 0.25, 1.22)]), { h: 1.1, last: 2, tone: () => 1 });
  c.solid('steel', box(0.5, 0.04, 0.3, 0.015).at(0.4, 0.5, 1.18).add(box(0.3, 0.04, 0.5, 0.015).at(-0.3, 0.29, 1.22)), { last: 1, tone: () => 0.4 });
  const net = Array.from({ length: 120 }, (_, i) => {
    const a = i * 0.71;
    const r = 0.24 * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.37)));
    return [0.05 + Math.cos(a) * r, 0.7 + 0.13 * Math.abs(Math.sin(i * 0.93)), 2.82 + Math.sin(a) * r * 0.8];
  });
  c.form('rope', tube(net, 0.012, 4), { last: 1, tone: () => 0.2 });
  c.form('wood', tube([[-0.8, 0.62, 1.5], [-0.86, 0.6, -2.3]], 0.018, 6), { last: 1, tone: () => 0.9 });
  // One lamp on a pole amidships, to work by.
  c.form('iron', merge([tube([[0.86, 0.4, 0.86], [0.86, 1.86, 0.86], [0.8, 1.92, 0.86], [0.62, 1.92, 0.86]], 0.014, 6)]), { last: 2 });
  hurricane(c, 0.64, 1.92, 0.86, 0.09);
  c.decal(ART.sampanName, [1.8, 0.2, 2.2], [-1, 0, 0], 0.7, 0.15, { both: true, last: 2, on: lines.body });
  return c;
}

/** Cooks for the others: a hut of planks with an iron roof and a counter, an umbrella over the steamers. */
export function kitchenSampan(quick = 1) {
  const { c, lines } = boat('kitchenSampan', quick, { strake: 'paint2', mast: 1 });
  const [z0, z1, top] = [-2.2, -0.15, 1.72];
  // Planks upright, a hatch to either side with its flap propped open.
  const [foot, sill, lintel] = [0.36, 0.98, 1.54];
  const room = box(1.62, top - foot, z1 - z0).at(0, (top + foot) / 2, (z0 + z1) / 2);
  c.solids.push(room.cut(box(1.54, 2, z1 - z0 - 0.08).at(0, 1.1, (z0 + z1) / 2)).cut(box(3, lintel - sill, 1.12).at(0, (sill + lintel) / 2, -0.98)));
  const wide = 0.14;
  const plank = (i, x, z, across, gap) => {
    const tone = 0.1 + ((i * 11) % 7) * 0.1;
    const parts = gap ? [[foot, gap[0]], [gap[1], top]] : [[foot, top]];
    c.form('wood', merge(parts.filter(([a, b]) => b > a).map(([a, b]) => move(bar(across ? wide - 0.004 : 0.03, b - a, across ? 0.03 : wide - 0.004, 0.004), x, (a + b) / 2 - 0.004 * (i % 3), z))), { last: 3, whole: 3, tone: () => tone });
  };
  for (let i = 0; i < 14; i++) {
    const z = z0 + 0.11 + i * wide;
    for (const s of [-1, 1]) plank(i + (s > 0 ? 3 : 0), s * 0.79, z, false, Math.abs(z + 0.98) < 0.56 ? [sill, lintel] : null);
  }
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * wide;
    for (const z of [z0 + 0.02, z1 - 0.02]) plank(i + (z < -1 ? 5 : 1), x, z, true, Math.abs(x) < 0.3 ? [foot, 1.6] : null);
  }
  // Painted boards inside throw the light back.
  const boarded = [[z0 + 0.05, z1 - 0.05, foot, sill - 0.02], [z0 + 0.05, -1.54, sill - 0.02, top], [-0.42, z1 - 0.05, sill - 0.02, top]];
  c.form('cream', merge(boarded.map(([a, b, y0, y1]) => move(bar(0.01, y1 - y0, b - a, 0.002), 0.768, (y0 + y1) / 2, (a + b) / 2))), { both: true, last: 2, whole: 3, tone: () => 0.8 });
  const flap = [];
  for (const s of [-1, 1]) {
    const [hinge, out] = [[s * 0.82, 1.55], [s * 1.12, 1.74]];
    flap.push(move(spin(bar(0.36, 0.022, 1.12, 0.004), 'z', s * 32), (hinge[0] + out[0]) / 2, (hinge[1] + out[1]) / 2, -0.95));
    for (const z of [-1.4, -0.5]) flap.push(tube([[s * 0.82, 1.1, z], [s * 1.08, 1.7, z]], 0.009, 4));
  }
  c.form('wood', merge(flap), { last: 2, tone: () => 0.7 });
  c.solid('wood', join([box(0.36, 0.035, 1.16, 0.008).at(0.9, 0.96, -0.95).mirror(), box(1.5, 0.03, 0.4, 0.008).at(0, 0.8, -1.9)]), { last: 2, tone: () => 0.97 });
  // Corrugated iron, a sheet to either side, held down by a tyre.
  [['steel', 0, 0.8, 0], ['rust', 0.78, 1.66, 0.012], ['steel', 1.62, z1 - z0 + 0.4, 0.004]].forEach(([coat, from, to, lift], i) => {
    const iron = surface((u, v) => {
      const [x, z] = [(u - 0.5) * 1.96 + 0.03 * (i - 1), z1 + 0.22 - from - v * (to - from)];
      return [x, top + 0.17 + lift - 0.16 * Math.abs(x) + 0.012 * Math.sin((z / 0.076) * 2 * Math.PI), z];
    }, 6, Math.round((to - from) / 0.0127));
    c.form(coat, merge([iron, move(lining(iron), 0, -0.004, 0)]), { last: 2 });
  });
  const flat = surface((u, v) => [(u - 0.5) * 1.96, top + 0.17 - 0.08 * Math.abs(2 * u - 1) * 1.96, z1 + 0.22 - v * (z1 - z0 + 0.4)], 2, 1);
  c.form('rust', merge([flat, lining(flat)]), { first: 3, last: 3 });
  c.form('rubber', move(spin(fender(0.27, 0.15), 'z', 84), 0.3, top + 0.22, -1.55), { last: 2 });
  c.form('iron', merge([tube([[-0.5, top, -1.75], [-0.5, top + 0.5, -1.75]], 0.045, 9), move(upright(lathe([[0.09, 0], [0, 0.07]], 12)), -0.5, top + 0.53, -1.75)]), { last: 2 });

  // Umbrella on a pole ahead of the hut; steamers, a stock pot and bowls on a chest under it.
  const ribs = 8;
  for (const odd of [0, 1]) {
    const panes = Array.from({ length: ribs / 2 }, (_, i) => surface((u, v) => {
      const a = ((2 * i + odd + u) / ribs) * 2 * Math.PI;
      const r = 0.86 * (1 - 0.98 * v) * (1 - 0.05 * (1 - v) * Math.sin(u * Math.PI));
      return [Math.sin(a) * r, 2.02 - 0.34 * (1 - v) ** 1.6 - 0.03 * (1 - v) * Math.sin(u * Math.PI), 0.5 + Math.cos(a) * r];
    }, 4, 5));
    c.form('canvas', merge(panes.flatMap((m) => [m, lining(m)])), { last: 3, tone: () => (odd ? 0.05 : 1) });
  }
  c.form('steel', merge([tube([[0, 0.14, 0.5], [0, 2.05, 0.5]], 0.018, 7), ...Array.from({ length: ribs }, (_, i) => {
    const a = (i / ribs) * 2 * Math.PI;
    return tube([[0, 1.72, 0.5], [Math.sin(a) * 0.45, 1.88, 0.5 + Math.cos(a) * 0.45]], 0.005, 3);
  })]), { last: 1 });
  c.solid('wood', join([box(1.1, 0.5, 0.5, 0.012).at(0, 0.4, 1.02).score([plane(0, 1, 0, 0.4)], 0.005, 0.01), crate.at(-0.52, 0.31, 0.34)]), { h: 1.1, last: 2, tone: () => 0.55 });
  const steamer = upright(lathe([[0, 0], [0.19, 0], [0.2, 0.01], [0.2, 0.09], [0.19, 0.1], [0, 0.1]], 22));
  const lid = upright(lathe([[0.2, 0], [0.2, 0.02], [0.12, 0.055], [0.02, 0.07], [0.02, 0.1], [0, 0.1]], 22));
  c.form('rope', merge([...[0, 0.1, 0.2].map((y) => move(steamer, -0.3, 0.65 + y, 1.02)), move(lid, -0.3, 0.95, 1.02), move(steamer, 0.12, 0.65, 1.05)]), { last: 2, tone: () => 0.8 });
  c.form('steel', merge([move(upright(lathe([[0, 0], [0.15, 0], [0.16, 0.02], [0.16, 0.26], [0.17, 0.27], [0.15, 0.26], [0.15, 0.2], [0, 0.2]], 22)), 0.4, 0.65, 1.0), tube([[0.57, 0.86, 1.0], [0.6, 0.84, 1.0], [0.57, 0.8, 1.0]], 0.008, 4)]), { last: 2 });
  c.form('paint', move(upright(lathe([[0, 0], [0.14, 0], [0.15, 0.03], [0.15, 0.42], [0.1, 0.5], [0.05, 0.52], [0.05, 0.6], [0, 0.6]], 18)), 0.62, 0.14, 0.32), { last: 2, tone: () => 0.8 });
  c.form('cream', merge([0, 1, 2, 3].map((i) => move(upright(lathe([[0, 0], [0.03, 0], [0.065, 0.045], [0.06, 0.045], [0, 0.012]], 14)), 0.92, 0.98 + i * 0.016, -0.6))), { last: 0 });
  // Bottles on the shelf, ladles and a cloth hanging in the hatch.
  c.form('iron', merge([-1.3, -1.18, -0.72].map((z, i) => tube([[0.74, 1.5, z], [0.74, 1.2 - i * 0.03, z]], 0.006, 4))), { both: true, last: 0 });
  const rag = move(spin(card(0.34, 0.3), 'y', 90), 1.06, 0.84, -1.2);
  c.form('cream', merge([rag, lining(rag)]), { last: 1, tone: () => 0.6 });

  // A bare tube under the roof, a bulb under the umbrella.
  c.form('head', move(bar(0.035, 0.03, 0.95, 0.012), 0, top - 0.03, -0.95), { last: 3 });
  c.lamp('lantern', [0, top - 0.08, -0.95], [0, -1, 0], { r: 0.12, colour: [2.6, 3.6, 3.1] });
  c.form('head', move(upright(lathe([[0, -0.05], [0.03, -0.035], [0.035, 0], [0.015, 0.05], [0, 0.05]], 12)), 0.1, 1.6, 0.62), { last: 2 });
  c.form('iron', tube([[0.1, 1.65, 0.62], [0.03, 1.9, 0.52]], 0.004, 3), { last: 0 });
  c.lamp('lantern', [0.1, 1.6, 0.62], [0, -1, 0], { r: 0.05, colour: [2, 1.2, 0.55] });
  c.decal(ART.sampanName, [1.8, 0.3, 2.45], [-1, 0, 0], 0.7, 0.15, { both: true, last: 2, on: lines.body });
  return c;
}
