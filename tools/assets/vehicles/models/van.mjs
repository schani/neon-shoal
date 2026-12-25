/** Refrigerated delivery van, six metres, on four lift jets under its sills, with two thrusters low at the back. */
import { ART } from '../art.mjs';
import { move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { jet, people, seat, wheel } from '../parts.mjs';
import { above, ahead, behind, box, curve, field, join, limb, plane, prism, ring, rod, sheet, slab, within } from '../sdf.mjs';

export function van(quick = 1) {
  const c = new Craft('van', [2.5, 2.75, 6.2], { h: 0.006, quick });
  const plan = curve([[-3, 0.985], [-2.6, 1.0], [1.5, 1.0], [2.5, 0.95], [3, 0.86]], 0.25);
  const lean = curve([[0.3, -0.05], [0.5, 0], [1.25, 0], [2.35, -0.13]], 0.08);
  const side = field((x, y, z) => `abs(${x}) - ${plan(z)} - ${lean(y)}`, 0.97);
  const bow = field((x, y, z) => `${z} - 2.98 + 0.09 * ${x} * ${x}`, 0.97);
  const crown = field((x, y) => `${y} - 2.335 + 0.045 * ${x} * ${x}`, 0.98);
  const outline = [[-2.98, 0.42, 0.06], [-2.94, 2.42, 0.02], [1.2, 2.42, 0.5], [1.52, 2.26, 0.3], [2.32, 1.28, 0.22], [2.93, 1.08, 0.16], [3.02, 0.6, 0.12], [2.9, 0.33, 0.08], [-2.9, 0.3, 0.05]];
  const shell = prism('x', outline).and(side, 0.055).and(crown, 0.07).and(bow, 0.05);

  const inside = shell.grow(-0.05).and(ahead(0.42)).and(above(0.6)).cut(prism('x', [[2.15, 0.4], [2.15, 1.05], [2.4, 1.12], [3.2, 1.0], [3.2, 0.4]]));
  const door = [[0.62, 0.4], [0.62, 2.2], [1.36, 2.2], [2.12, 1.3], [2.12, 0.95], [1.9, 0.78], [1.84, 0.4]];
  const doorPane = prism('x', [[0.74, 1.32], [0.74, 2.02], [1.36, 2.02], [1.94, 1.32]], 0.05).cut(within(0.6));
  const shield = prism('z', [[-0.86, 1.36], [0.86, 1.36], [0.76, 2.1], [-0.76, 2.1]], 0.07).and(ahead(1.45));
  const hatch = prism('z', [[-0.78, 1.5], [-0.12, 1.5], [-0.12, 2.0], [-0.74, 2.0]], 0.05).mirror().and(behind(-2.7));
  const openings = join([doorPane, shield, hatch]);
  const axles = [1.98, -1.9];
  // Fairings closed over the wheels, which come out through a slot below; between them the lift jets, each in a notch of the sill.
  const pods = join(axles.map((z) => prism('x', [[z - 0.62, 0.46], [z - 0.48, 0.17], [z + 0.44, 0.17], [z + 0.58, 0.28], [z + 0.64, 0.46]], 0.08).and(side.grow(0.026), 0.03).cut(within(0.5))));
  const covers = join(axles.map((z) => prism('x', [[z - 0.42, 0.05], [z - 0.42, 0.52], [z - 0.26, 0.76], [z + 0.26, 0.76], [z + 0.42, 0.52], [z + 0.42, 0.05]], 0.1))).cut(within(0.5));
  const wells = join(axles.map((z) => box(0.22, 0.6, 0.58, 0.03).at(0.78, 0.41, z))).mirror();
  const lifts = [[0.76, 1.03], [0.76, -0.98]];
  const nooks = join(lifts.map(([, z]) => prism('x', [[z - 0.29, 0.1], [z - 0.24, 0.45], [z + 0.36, 0.45], [z + 0.29, 0.1]], 0.05))).cut(within(0.5));

  const slide = prism('x', [[-1.02, 0.42], [-1.02, 2.18], [0.52, 2.18], [0.52, 0.42]], 0.05).cut(within(0.6));
  const back = [box(0.0001, 9, 9).grow(0.0001), prism('z', [[-0.9, 0.5], [0.9, 0.5], [0.8, 2.22], [-0.8, 2.22]], 0.06).and(behind(-2.5))];
  const bonnet = prism('y', [[-0.8, 2.36], [0.8, 2.36], [0.74, 2.9], [-0.74, 2.9]], 0.05).and(above(0.8));
  const seams = [covers, prism('x', door, 0.05).cut(within(0.6)), slide, back[1], back[0].and(behind(-2.8)), bonnet, plane(0, 0, 1, 0.45).and(above(0.42))];
  const gutters = join([-2.55, -2.1, -1.65, -1.2, -0.75, -0.3, 0.15].map((z) => box(3, 0.9, 0.05, 0.02).at(0, 1.72, z).and(side.grow(0.004)).cut(side.grow(-0.008)).cut(within(0.6))));
  const track = box(3, 0.035, 2.2, 0.01).at(0, 1.3, -1.75).cut(within(0.6)).and(side.grow(0.01)).cut(side.grow(-0.014));

  const face = box(1.62, 0.2, 0.3, 0.03).at(0, 0.8, 3.0);
  const mouth = box(1.1, 0.15, 0.4, 0.03).at(0, 0.47, 2.98);
  let body = shell.fuse(0.022, pods).score(seams, 0.005, 0.016, 0.003).cut(track).cut(gutters, 0.004);
  body = body.cut(inside).cut(openings, 0.006).cut(join([wells, nooks]), 0.008).cut(join([face, mouth]), 0.008);
  const doorShape = prism('x', door, 0.05);
  c.solid('paint', body, { tone: (x, y, z) => (Math.abs(x) > 0.6 && doorShape.f(0, y, z) < 0 ? 0.62 : slide.f(1, y, z) < 0 ? (x > 0 ? 0.4 : 0.52) : z < -2.85 ? (x > 0 ? 0.6 : 0.42) : 0.5) });
  c.solid('glass', shell.grow(-0.008).shell(0.022).and(openings.grow(0.012)), { h: 1.5, last: 3 });
  c.solid('trim', sheet(openings, 0.013).and(shell.grow(0.007).shell(0.022), 0.002), { h: 0.9, last: 1 });

  // Cladding, bumpers, kick plates.
  const belt = side.grow(0.014).shell(0.03).and(prism('x', [[-0.72, 0.2], [0.68, 0.2], [0.66, 0.46], [-0.66, 0.46]], 0.03), 0.006).cut(within(0.6));
  const strip = side.grow(0.012).shell(0.022).and(box(3, 0.06, 5.3, 0.02).at(0, 0.98, -0.2), 0.004).cut(within(0.6));
  const bumper = bow.grow(0.07).shell(0.09).and(box(1.9, 0.19, 1, 0.04).at(0, 0.49, 2.8), 0.02).and(side.grow(0.03), 0.04).cut(mouth, 0.01);
  const step = box(1.86, 0.1, 0.32, 0.02).at(0, 0.42, -3.04);
  c.solid('trim', join([belt, strip, bumper, step]), { last: 2 });
  c.solid('steel', box(1.6, 0.012, 0.24, 0.003).at(0, 0.476, -3.05), { last: 1 });
  c.decal(ART.hazard, [0, 0.42, -3.6], [0, 0, 1], 0.8, 0.085, { last: 1 });

  // Lamps.
  c.solid('trim', box(1.6, 0.19, 0.03, 0.004).at(0, 0.8, 2.83), { h: 1.2, last: 2 });
  c.solid('iron', box(0.86, 0.014, 0.05, 0.003).repeat('y', 0.03, 6).at(0, 0.8, 2.875), { h: 0.8, last: 1 });
  c.solid('chrome', box(0.27, 0.17, 0.07, 0.01).cut(box(0.24, 0.14, 0.2, 0.008).at(0, 0, 0.06)).at(0.6, 0.8, 2.87).mirror(), { h: 0.8, last: 1 });
  c.solid('head', box(0.236, 0.136, 0.03, 0.012).at(0.6, 0.8, 2.885).mirror(), { h: 0.9, last: 3 });
  c.solid('amber', box(0.05, 0.16, 0.05, 0.01).at(0.77, 0.8, 2.875).mirror(), { h: 0.9, last: 2 });
  const cluster = (y, h, coat) => c.solid(coat, box(0.1, h, 0.06, 0.012).at(0.9, y, -2.985).mirror(), { h: 0.9, last: 3 });
  cluster(1.06, 0.2, 'tail');
  cluster(0.88, 0.12, 'amber');
  cluster(0.76, 0.1, 'head');
  c.solid('iron', join([box(0.13, 0.5, 0.04, 0.012).at(0.9, 0.94, -2.97)]).mirror(), { last: 1 });
  c.solid('amber', box(0.12, 0.03, 0.04, 0.01).at(0.3, 2.33, 1.42).mirror(), { h: 0.8, last: 2 });
  c.solid('void', box(1.08, 0.14, 0.03).at(0, 0.47, 2.8), { last: 1 });
  c.solid('iron', box(1.1, 0.012, 0.03, 0.003).repeat('y', 0.034, 4).at(0, 0.47, 2.9), { h: 0.7, last: 0 });

  // Lift jets, turned a little aft, each on a trunnion between two arms, and thrusters.
  for (const [x, z] of lifts) {
    jet(c, x, 0.07, z - 0.07, 0.205, 0.45, { down: 20 });
    c.solid('steel', join([rod('x', 0.06, 0.52, 0.01).at(x - 0.02, 0.28, z + 0.02), ...[-0.235, 0.235].map((d) => limb([x - 0.02 + d, 0.28, z + 0.02], [x - 0.02 + d, 0.5, z + 0.15], 0.028, 0.038)), limb([x + 0.13, 0.24, z - 0.19], [x + 0.08, 0.5, z - 0.21], 0.015)]).mirror(), { h: 0.7, last: 2 });
  }
  c.solid('void', sheet(nooks, 0.012).and(side.grow(-0.02)).and(above(0.3)).cut(within(0.48)), { last: 2 });
  const nacelle = slab('z', [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.13], [0.09, 0.2], [-0.17, 0.2]], 1.15, 0.05, 0.03).at(0.72, 0.5, -2.62).mirror();
  c.solid('paint2', nacelle.cut(rod('z', 0.125, 0.6).at(0.72, 0.5, -3.2).mirror(), 0.006), { last: 2 });
  jet(c, 0.72, 0.5, -3.22, 0.13, 0.4);

  // Roof: refrigeration unit with two fans, marker lamps, rack, cable.
  c.solid('cream', box(1.42, 0.3, 0.78, 0.07).at(0, 2.47, 0.72).cut(join([rod('y', 0.24, 0.2).at(0.34, 2.63, 0.7).mirror(), box(1.2, 0.14, 0.1, 0.02).at(0, 2.48, 1.12)]), 0.008).score([plane(0, 1, 0, 2.4)], 0.003, 0.008), { last: 2 });
  c.solid('void', join([rod('y', 0.235, 0.03).at(0.34, 2.54, 0.7).mirror(), box(1.18, 0.12, 0.03).at(0, 2.48, 1.07)]), { last: 1 });
  c.solid('iron', join([box(1.2, 0.01, 0.02, 0.002).repeat('y', 0.026, 5).at(0, 2.48, 1.1), ring('y', 0.09, 0.005).at(0.34, 2.615, 0.7).mirror(), ring('y', 0.16, 0.005).at(0.34, 2.615, 0.7).mirror(), box(0.48, 0.008, 0.012).at(0.34, 2.612, 0.7).mirror(), box(0.012, 0.008, 0.48).at(0.34, 2.612, 0.7).mirror()]), { h: 0.7, last: 0 });
  const rack = [];
  for (const s of [-1, 1]) {
    rack.push(tube([[0.72 * s, 2.42, 0.1], [0.72 * s, 2.44, -2.75]], 0.016, 6));
    for (const z of [-0.1, -1.0, -1.9, -2.7]) rack.push(tube([[0.72 * s, 2.28, z], [0.72 * s, 2.43, z]], 0.012, 5));
  }
  for (let i = 0; i < 7; i++) rack.push(tube([[-0.72, 2.43, -0.1 - i * 0.43], [0.72, 2.43, -0.1 - i * 0.43]], 0.012, 5));
  // Ladder at the back.
  for (const x of [0.34, 0.66]) rack.push(tube([[x, 0.62, -3.05], [x, 2.36, -3.0], [x, 2.44, -2.8]], 0.014, 6));
  for (let i = 0; i < 6; i++) rack.push(tube([[0.34, 0.72 + i * 0.3, -3.045 + i * 0.008], [0.66, 0.72 + i * 0.3, -3.045 + i * 0.008]], 0.01, 5));
  c.form('iron', merge(rack), { last: 1 });
  c.solid('wood', box(0.36, 0.05, 2.3, 0.004).at(-0.2, 2.475, -1.5), { last: 1 });
  c.form('trim', tube([[-0.5, 2.36, 0.4], [-0.62, 2.33, 0.1], [-0.7, 2.31, -0.8], [-0.66, 2.3, -2.6]], 0.018, 6), { last: 0 });
  c.form('iron', tube([[0.6, 2.3, 1.2], [0.62, 2.95, 0.95]], [0.007, 0.002], 6), { last: 0 });

  for (const z of axles) wheel(c, 0.78, 0.24, z, 0.24, 0.15);
  c.solid('void', sheet(wells, 0.012).and(above(0.19)), { h: 1.5, last: 2 });
  // Navigation lights on the front fairings.
  c.solid('strobe', box(0.03, 0.032, 0.12, 0.01).at(plan(2.45) + lean(0.36) + 0.024, 0.36, 2.45).mirror(), { h: 0.7, tone: () => 1 });
  c.lamp('marker', [0.95, 0.36, 2.45], [1, 0, 0.3], { r: 0.02, colour: [1, 0.02, 0.01] }).lamp('marker', [-0.95, 0.36, 2.45], [-1, 0, 0.3], { r: 0.02, colour: [0.02, 1, 0.3] });
  c.solid('iron', join([box(0.1, 0.1, 5.2, 0.012).at(0.44, 0.27, -0.1).mirror(), box(1.5, 0.06, 0.12, 0.012).at(0, 0.27, 0.5), box(1.5, 0.06, 0.12, 0.012).at(0, 0.27, -0.55), rod('z', 0.05, 2.6, 0.01).at(0.1, 0.25, -0.8), box(0.3, 0.12, 0.8, 0.03).at(-0.02, 0.26, -2.0)]), { last: 1 });

  // Cab.
  c.solid('cloth', join([seat(0.52).at(-0.45, 0.98, 1.0), seat(0.9).at(0.38, 0.98, 1.0), box(1.7, 0.03, 1.8).at(0, 0.64, 1.3), box(1.7, 0.3, 0.5, 0.1).at(0, 1.2, 2.05), box(1.7, 1.6, 0.03).at(0, 1.5, 0.47)]), { h: 1.8, last: 1 });
  c.solid('dash', join([box(0.4, 0.09, 0.01).turn('x', 30).at(-0.45, 1.36, 1.83), box(0.26, 0.15, 0.01).turn('x', 26).at(0.05, 1.32, 1.82)]), { h: 1, last: 1 });
  c.solid('trim', ring('z', 0.19, 0.015).turn('x', 40).at(-0.45, 1.33, 1.62), { last: 1 });
  people(c, [[-0.45, 1.06, 0.98]], { capped: true, hand: [0.14, 0.24, 0.32] });

  c.solid('trim', join([limb([0.98, 1.36, 1.9], [1.13, 1.42, 1.94], 0.014), limb([0.98, 1.6, 1.8], [1.13, 1.56, 1.94], 0.014), box(0.17, 0.32, 0.09, 0.03).at(1.17, 1.5, 1.95)], 0.01).mirror(), { last: 1 });
  c.solid('trim', join([box(0.03, 0.034, 0.18, 0.008).at(1.0, 1.12, 0.78).mirror(), box(0.03, 0.18, 0.034, 0.008).at(1.0, 1.05, 0.38).mirror(), box(0.16, 0.03, 0.03, 0.008).at(-0.12, 1.12, -2.99)]), { h: 0.8, last: 0 });
  for (const x of [-0.4, 0.34]) c.form('iron', tube([[x, 1.3, 2.33], [x + 0.36, 1.46, 2.22], [x + 0.52, 1.56, 2.14]], 0.007, 5), { last: 0 });

  c.decal(ART.vanSide, [1.6, 1.74, -1.42], [-1, 0, 0], 2.3, 0.76, { both: true, last: 3 });
  c.decal(ART.vanBack, [-0.44, 1.24, -3.6], [0, 0, 1], 0.66, 0.235, { last: 2 });
  c.decal(ART.hot, [1.6, 0.74, -2.6], [-1, 0, 0], 0.26, 0.12, { both: true });
  c.decal(ART.noStep, [0.3, 2.9, 1.25], [0, -1, 0], 0.26, 0.08, { up: [0, 0, 1], last: 0 });
  c.decal(ART.jack, [1.6, 0.42, 0.9], [-1, 0, 0], 0.18, 0.055, { both: true, last: 0 });
  c.decal(ART.plateD, [0, 0.62, 3.5], [0, 0, -1], 0.44, 0.13);
  c.decal(ART.plateD, [-0.44, 0.72, -3.6], [0, 0, 1], 0.44, 0.13);
  c.lamp('head', [0.6, 0.8, 2.94], [0.03, -0.12, 1], { both: true, r: 0.07 });
  c.lamp('tail', [0.9, 1.06, -3.03], [0, 0, -1], { both: true, r: 0.07 });
  c.lamp('marker', [0.3, 2.36, 1.44], [0, 1, 0], { both: true, r: 0.05 });
  c.room([-0.85, 0.6, 0.42], [0.85, 2.2, 2.3]);
  return c;
}
