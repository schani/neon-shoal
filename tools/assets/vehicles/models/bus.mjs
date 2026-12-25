/** Twelve-metre city bus on lift skirts with jets between them, lit from inside, people on their way home. */
import { ART } from '../art.mjs';
import { move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { jet, people, seat } from '../parts.mjs';
import { above, behind, below, box, curve, field, join, limb, plane, prism, ring, rod, sheet, within } from '../sdf.mjs';

export function bus(quick = 1) {
  const c = new Craft('bus', [2.9, 3.5, 12.2], { h: 0.0105, quick });
  const lean = curve([[0.3, -0.05], [0.6, 0], [1.4, 0], [3.0, -0.09]], 0.1);
  const side = field((x, y, z) => `abs(${x}) - 1.25 - ${lean(y)} + 0.0012 * ${z} * ${z}`, 0.98);
  const crown = field((x, y) => `${y} - 3.02 + 0.04 * ${x} * ${x}`, 0.98);
  const bow = field((x, y, z) => `${z} - 6.0 + 0.07 * ${x} * ${x}`, 0.98);
  const outline = [[-5.98, 0.5, 0.1], [-5.92, 3.12, 0.14], [5.55, 3.12, 0.3], [5.92, 2.1, 0.4], [6.04, 0.6, 0.12], [5.86, 0.36, 0.08], [-5.8, 0.36, 0.08]];
  const shell = prism('x', outline).and(side, 0.1).and(crown, 0.12).and(bow, 0.08);
  const inside = shell.grow(-0.055).and(above(0.72));
  // Six long panes a side, two doors on the left, one great windscreen.
  const long = Array.from({ length: 6 }, (_, i) => -4.9 + i * 1.52);
  const panes = join(long.map((z) => prism('x', [[z - 0.7, 1.42], [z + 0.7, 1.42], [z + 0.7, 2.5], [z - 0.7, 2.5]], 0.07)));
  const cabPane = prism('x', [[4.24, 1.3], [5.2, 1.3], [5.2, 1.6], [5.2, 2.5], [4.24, 2.5]], 0.07).and(plane(-1, 0, 0, 0));
  const doorPanes = join([4.45, 5.0].map((z) => prism('x', [[z - 0.22, 0.86], [z + 0.22, 0.86], [z + 0.22, 2.5], [z - 0.22, 2.5]], 0.05))).and(plane(1, 0, 0, 0));
  const shield = prism('z', [[-1.08, 1.22], [1.08, 1.22], [1.03, 2.42], [-1.03, 2.42]], 0.12).cut(behind(4));
  const rear = prism('z', [[-0.9, 1.75], [0.9, 1.75], [0.86, 2.5], [-0.86, 2.5]], 0.1).and(behind(-4));
  const openings = join([panes.cut(within(0.8)), cabPane.cut(within(0.8)), doorPanes.cut(within(0.8)), shield, rear]);
  const face = box(2.0, 0.24, 0.4, 0.05).at(0, 0.82, 6.0);
  const stern = box(2.1, 0.26, 0.4, 0.04).at(0, 1.1, -6.08);
  const signs = join([box(1.8, 0.27, 0.5, 0.03).at(0, 2.66, 5.93), box(1.0, 0.24, 0.24, 0.02).at(-1.2, 2.72, 3.5)]);
  const doorway = prism('x', [[4.18, 0.5], [4.18, 2.62], [5.28, 2.62], [5.28, 0.5]], 0.04).and(plane(1, 0, 0, 0)).cut(within(0.8));
  const hatches = join([-4.6, -3.1, -1.6, -0.1, 1.4, 2.9].map((z) => prism('x', [[z - 0.68, 0.62], [z - 0.68, 1.12], [z + 0.68, 1.12], [z + 0.68, 0.62]], 0.03))).cut(within(0.8));
  const seams = [doorway, hatches, plane(0, 1, 0, 1.22), box(9, 0.0002, 11).at(0, 2.66, -0.5).grow(0.0002), ...[-5.7, -4.14, -2.62, -1.1, 0.42, 1.94, 3.46].map((z) => plane(0, 0, 1, z).and(above(2.66))), prism('z', [[-0.95, 0.62], [0.95, 0.62], [0.95, 1.62], [-0.95, 1.62]], 0.05).and(behind(-5))];
  const engine = join([box(1.5, 0.06, 0.4, 0.012).repeat('y', 0.09, 3).at(0, 1.42, -6)]);
  const body = shell.score(seams, 0.006, 0.016, 0.003).cut(inside).cut(openings, 0.008).cut(join([face, stern, signs, engine]), 0.008);
  const tone = (x, y, z) => (hatches.f(x, y, z) < 0 ? 0.35 + ((Math.floor((z + 20) / 1.5) * 37) % 10) * 0.035 : 0.5);
  c.solid('paint', body.and(below(1.22)), { tone });
  c.solid('paint2', body.and(above(1.2201)));
  c.solid('glass', shell.grow(-0.01).shell(0.036).and(openings.grow(0.014)), { h: 1.5, last: 3 });
  c.solid('trim', sheet(openings, 0.02).and(shell.grow(0.009).shell(0.032), 0.003), { h: 0.8, last: 2 });
  c.solid('trim', join([side.grow(0.014).shell(0.03).and(box(4, 0.07, 11.4, 0.02).at(0, 0.56, 0), 0.006).cut(within(0.8)), bow.grow(0.06).shell(0.09).and(box(2.3, 0.2, 2, 0.05).at(0, 0.5, 5.4), 0.02).and(side.grow(0.02), 0.05), box(2.3, 0.2, 0.1, 0.03).at(0, 0.52, -6.0)]), { last: 2 });

  // Lift skirts: three long units a side in a frame below the floor, and three jets a side, turned a little aft.
  const lifts = [-4.1, -1.2, 1.7].flatMap((z) => [[0.66, z]]);
  c.solid('iron', join([...lifts.map(([x, z]) => sheet(box(0.86, 0.34, 2.0, 0.06), 0.02).and(below(0.1)).at(x, 0.26, z).mirror()), box(2.3, 0.08, 11.4, 0.02).at(0, 0.42, -0.1), box(0.3, 0.2, 9, 0.04).at(0, 0.3, -0.8)]), { last: 2 });
  c.solid('steel', join(lifts.map(([x, z]) => box(0.82, 0.11, 0.014, 0.003).turn('x', 26).repeat('z', 0.12, 16).at(x, 0.28, z).mirror())), { h: 0.7, last: 1 });
  c.solid('glow', join(lifts.map(([x, z]) => box(0.8, 0.04, 1.9).at(x, 0.36, z).mirror())), { last: 3 });
  for (const z of [-2.65, 0.25, 3.2]) {
    jet(c, 0.92, 0.02, z - 0.06, 0.24, 0.46, { down: 20 });
    c.solid('steel', join([rod('x', 0.07, 0.62, 0.01).at(0.92, 0.26, z + 0.03), ...[0.64, 1.2].map((x) => limb([x, 0.26, z + 0.03], [x, 0.5, z + 0.16], 0.034, 0.045))]).mirror(), { h: 0.7, last: 2 });
  }
  jet(c, 0.84, 0.78, -6.02, 0.17, 0.4);

  // Inside: floor, ceiling lights, seats two and two, poles, people.
  c.solid('cloth', join([box(2.3, 0.05, 11.4).at(0, 0.75, -0.1), box(0.05, 1.5, 0.9).at(-0.35, 1.6, 4.5), box(1.1, 0.6, 0.3, 0.06).at(-0.6, 1.2, 5.45)]), { h: 1.6, last: 2 });
  c.solid('cream', shell.grow(-0.06).shell(0.04).and(above(2.56)).and(behind(5)), { h: 1.4, last: 2 });
  c.solid('cabin', box(0.16, 0.03, 9.4, 0.01).at(0.5, 2.86, -0.7).mirror(), { h: 1.4, last: 3 });
  const rows = Array.from({ length: 9 }, (_, i) => -5.1 + i * 0.92);
  const places = rows.flatMap((z) => [-0.94, -0.47, 0.47, 0.94].map((x) => [x, 1.2, z]));
  c.solid('cloth', seat(0.44), { h: 1.4, last: 2, copies: places, tone: () => 0.95 });
  people(c, [3, 6, 8, 12, 13, 17, 21, 24, 26, 31, 34].map((i) => [places[i][0], 1.28, places[i][2] - 0.02]), { last: 2 });
  people(c, [[0.05, 0.78, 3.5, 90], [-0.1, 0.78, 2.2, -70], [0.15, 0.78, -1.5, 100]], { stand: true, last: 2 });
  people(c, [[-0.72, 1.32, 4.85]], { capped: true, last: 1 });
  c.solid('cloth', seat(0.52).at(-0.72, 1.24, 4.86), { h: 1.2, last: 1 });
  c.solid('trim', ring('z', 0.24, 0.018).turn('x', 60).at(-0.72, 1.52, 5.28), { last: 1 });
  c.solid('dash', box(0.6, 0.12, 0.014).turn('x', 30).at(-0.72, 1.56, 5.5), { last: 1 });
  const poles = [];
  for (const z of [-3.9, -2.05, -0.2, 1.65, 3.4]) for (const x of [-0.24, 0.24]) poles.push(tube([[x, 0.78, z], [x, 2.84, z]], 0.018, 6));
  for (const x of [-0.24, 0.24]) poles.push(tube([[x, 2.56, -5], [x, 2.56, 3.6]], 0.014, 5));
  c.form('amber', merge(poles), { last: 1 });

  // Roof: air conditioning, hatches, cable duct, aerials.
  c.solid('cream', join([box(1.6, 0.26, 2.3, 0.08).at(0, 3.12, -3.4), box(1.4, 0.2, 1.4, 0.07).at(0, 3.1, 1.2)]).cut(join([-4.0, -3.4, -2.8].map((z) => rod('y', 0.22, 0.12).at(0, 3.25, z))), 0.01).score([plane(0, 0, 1, -3.7), plane(0, 0, 1, -3.1)], 0.004, 0.01), { last: 2 });
  c.solid('iron', join([...[-4.0, -3.4, -2.8].flatMap((z) => [0.07, 0.14, 0.2].map((r) => ring('y', r, 0.006).at(0, 3.24, z))), box(0.44, 0.01, 0.014).at(0, 3.238, -4.0), box(0.44, 0.01, 0.014).at(0, 3.238, -3.4), box(0.44, 0.01, 0.014).at(0, 3.238, -2.8), box(0.7, 0.06, 0.7, 0.02).at(0, 3.02, -0.8), box(0.7, 0.06, 0.7, 0.02).at(0, 3.02, 3.4)]), { h: 0.7, last: 1 });
  c.form('trim', tube([[0.6, 3.02, -5.4], [0.62, 3.03, -1], [0.6, 3.03, 4.2]], 0.03, 6), { last: 1 });
  c.form('iron', tube([[0.5, 3.0, 4.6], [0.5, 3.7, 4.4]], [0.01, 0.003], 6), { last: 0 });

  // Lamps and signs.
  const lens = (x, w, h, coat, y, z) => c.solid(coat, box(w, h, 0.05, 0.014).at(x, y, z).mirror(), { h: 0.8, last: 3 });
  c.solid('trim', join([box(1.96, 0.22, 0.03).at(0, 0.82, 5.78), box(2.06, 0.24, 0.03).at(0, 1.1, -5.86)]), { last: 2 });
  lens(0.78, 0.2, 0.13, 'head', 0.82, 5.83);
  lens(0.54, 0.16, 0.13, 'head', 0.82, 5.83);
  lens(0.92, 0.06, 0.13, 'amber', 0.82, 5.82);
  lens(0.86, 0.26, 0.15, 'tail', 1.1, -5.9);
  lens(0.6, 0.18, 0.15, 'amber', 1.1, -5.9);
  lens(0.42, 0.12, 0.15, 'head', 1.1, -5.9);
  c.solid('amber', join([-0.7, 0, 0.7].map((x) => box(0.14, 0.04, 0.05, 0.014).at(x, 2.93, 5.62))), { h: 0.8, last: 2 });
  c.solid('tail', box(0.3, 0.04, 0.05, 0.014).at(0.6, 2.88, -5.94).mirror(), { h: 0.8, last: 2 });
  c.solid('void', join([box(1.78, 0.25, 0.04).at(0, 2.66, 5.7), box(0.04, 0.22, 0.98).at(-1.09, 2.72, 3.5), box(1.5, 0.3, 0.04).at(0, 1.42, -5.81)]), { last: 2 });
  c.picture(ART.busFront, 'sign', (m) => move(m, 0, 2.66, 5.72), 1.74, 0.22, { last: 3 });
  c.picture(ART.busSide, 'sign', (m) => move(spin(m, 'y', -90), -1.105, 2.72, 3.5), 0.92, 0.2, { last: 2 });
  c.lamp('head', [0.72, 0.82, 5.9], [0.02, -0.12, 1], { both: true, r: 0.08 });
  c.lamp('tail', [0.86, 1.1, -5.95], [0, 0, -1], { both: true, r: 0.09 });
  for (const x of [-0.7, 0, 0.7]) c.lamp('marker', [x, 2.96, 5.64], [0, 1, 0], { r: 0.05 });
  c.lamp('marker', [0.6, 2.91, -5.97], [0, 0, -1], { both: true, r: 0.05, colour: [1, 0.02, 0.01] });
  c.room([-1.2, 0.72, -5.9], [1.2, 3.02, 5.95]).lamp('cabin', [0, 2.3, 2.6], [0, -1, 0], { r: 0.8 });
  c.lamp('cabin', [0, 2.3, -2.6], [0, -1, 0], { r: 0.8 });

  // Mirrors like antennae, wipers, handles.
  c.solid('trim', join([limb([1.05, 2.62, 5.75], [1.32, 2.6, 6.12], 0.02), limb([1.32, 2.6, 6.12], [1.34, 2.4, 6.14], 0.02), box(0.2, 0.4, 0.1, 0.03).at(1.33, 2.16, 6.13)], 0.012).mirror(), { h: 0.8, last: 1 });
  for (const x of [-0.75, 0.2]) c.form('iron', tube([[x, 1.16, 6.02], [x + 0.5, 1.5, 6.0], [x + 0.62, 1.95, 5.9]], 0.01, 5), { last: 0 });
  c.decal(ART.busName, [1.8, 1.04, -0.9], [-1, 0, 0], 2.7, 0.39, { both: true, last: 3 });
  c.decal(ART.busNumber, [1.8, 2.76, -5.0], [-1, 0, 0], 0.4, 0.22, { both: true, last: 2 });
  c.decal(ART.busNumber, [0, 3.6, 0.1], [0, -1, 0], 1.3, 0.72, { up: [0, 0, 1], last: 2 });
  c.decal(ART.plateD, [0, 0.52, 6.6], [0, 0, -1], 0.44, 0.13);
  c.decal(ART.plateD, [0, 0.72, -6.6], [0, 0, 1], 0.44, 0.13);
  c.decal(ART.hot, [0.5, 0.86, -6.6], [0, 0, 1], 0.24, 0.11);
  c.decal(ART.noStep, [0, 3.6, -1.9], [0, -1, 0], 0.5, 0.15, { up: [0, 0, 1], last: 1 });
  return c;
}
