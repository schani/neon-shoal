/** Harbour sampan, seven and a half metres: planks, a canvas roof on hoops, a long-tailed motor, a stern deck to steer from. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern } from '../parts.mjs';
import { ahead, behind, below, box, field, join, plane, rod } from '../sdf.mjs';
import { hull } from './hull.mjs';

export function sampan(quick = 1) {
  const c = new Craft('sampan', [2.4, 2.3, 7.7], { h: 0.0085, quick, deep: 0.5 });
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
  c.solid('wood', lines.body.score(strakes, 0.004, 0.01, 0.002).cut(open, 0.006), { tone: (x, y, z) => 0.35 + (Math.floor((y - lines.sheer(z)) / 0.14 + 40) % 3) * 0.14 });
  c.solid('wood', join([lines.belt(-0.03, 0.05, 0.03, 0.012), box(1.4, 0.05, 0.62, 0.01).at(0, 0.66, 3.0).and(lines.skin.grow(-0.01)), box(1.6, 0.05, 0.9, 0.01).at(0, 0.58, -3.0).and(lines.skin.grow(-0.01))]), { tone: () => 0.6 });
  // Bottom boards and thwarts.
  const boards = join([-0.66, -0.4, -0.14, 0.12, 0.38, 0.64].map((x) => box(0.24, 0.03, 5.6, 0.006).at(x, 0.12, -0.1))).and(lines.skin.grow(-0.03));
  c.solid('wood', join([boards, ...[1.55, -2.5].map((z) => box(1.9, 0.04, 0.26, 0.008).at(0, 0.36, z).and(lines.skin.grow(-0.02)))]), { last: 2, tone: (x) => 0.3 + ((Math.floor(x / 0.26 + 20) * 7) % 5) * 0.12 });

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
  const crate = box(0.52, 0.34, 0.4, 0.008).cut(join([box(0.46, 0.4, 0.34).at(0, 0.06, 0), box(0.6, 0.03, 0.5).at(0, 0.03, 0), box(0.6, 0.03, 0.5).at(0, -0.09, 0)]));
  c.solid('wood', join([crate.at(-0.42, 0.32, 0.72), crate.turn('y', 8).at(-0.38, 0.68, 0.7), crate.turn('y', 90).at(0.5, 0.32, 0.5), box(0.5, 0.06, 1.4, 0.01).at(0.5, 0.42, -1.2)]), { last: 1, tone: () => 0.75 });
  c.solid('cloth', box(0.46, 0.12, 1.3, 0.05).at(0.5, 0.5, -1.2), { h: 1.3, last: 1, tone: () => 0.2 });
  // Rice in sacks, tied at the neck.
  const sack = join([box(0.66, 0.24, 0.42, 0.11), box(0.1, 0.09, 0.12, 0.03).at(0.35, 0.03, 0), box(0.07, 0.15, 0.2, 0.03).at(0.41, 0.03, 0)], 0.05).score([plane(0.5, 0, 0.86, 0.11), plane(0.86, 0.1, -0.5, 0.14), plane(0.8, 0, 0.6, -0.16), plane(0.97, 0, 0.24, 0.26), plane(0.94, 0, -0.34, 0.27)], 0.012, 0.012, 0.01);
  c.solid('rope', join([sack.turn('y', 80).at(0.4, 0.26, 1.98), sack.turn('y', -14).at(-0.26, 0.26, 2.08), sack.turn('y', 30).at(0.04, 0.46, 2.0)]), { h: 1.1, last: 2, tone: () => 0.5 });
  c.form('iron', move(spin(lathe([[0, 0], [0.13, 0.01], [0.16, 0.1], [0.165, 0.1], [0.15, 0.02], [0, 0.03]], 20), 'x', -90), -0.45, 0.4, -0.7), { last: 0 });
  c.form('cream', move(spin(lathe([[0, 0], [0.12, 0], [0.13, 0.02], [0.13, 0.3], [0.11, 0.32], [0, 0.32]], 20), 'x', -90), 0.52, 0.42, -2.1), { last: 1 });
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

  lantern(c, 0.05, 1.18, 0.35, { r: 0.075, kind: 'lantern' });
  lantern(c, 0, 1.12, -1.25, { r: 0.06, kind: 'lantern' });
  c.form('iron', tube([[-0.34, 0.7, 3.2], [-0.34, 1.5, 3.2]], 0.013, 5), { last: 1 });
  lantern(c, -0.34, 1.56, 3.2, { r: 0.05, kind: 'mast' });
  c.decal(ART.sampanName, [1.8, 0.42, 2.55], [-1, 0, 0], 0.7, 0.15, { both: true, last: 2, on: lines.body });
  return c;
}
