/** Cargo lifter: a cab on a box girder, four ducted rotors on booms, a freight container slung underneath. Ten metres. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fan, jet, people, rail, seat } from '../parts.mjs';
import { above, ahead, below, box, join, limb, plane, prism, ring, rod, sheet, slab, within } from '../sdf.mjs';
import { containers } from './container.mjs';

export function lifter(quick = 1) {
  const c = new Craft('lifter', [6.4, 4.3, 10.4], { h: 0.0095, quick });
  // Girder: a box with a walkway on top and lightening holes in its webs.
  const girder = box(1.0, 0.62, 6.7, 0.03).at(0, 3.15, -0.75).cut(join([-3.3, -2.3, -1.3, -0.3, 0.7, 1.7].map((z) => rod('x', 0.2, 3, 0).at(0, 3.12, z))).cut(within(0.38)), 0.012).score([-2.8, -1.8, -0.8, 0.2, 1.2].map((z) => plane(0, 0, 1, z)), 0.004, 0.01, 0.002);
  const flanges = join([box(1.24, 0.05, 6.7, 0.01).at(0, 2.83, -0.75), box(1.24, 0.05, 6.7, 0.01).at(0, 3.47, -0.75), box(1.18, 0.6, 0.05, 0.008).repeat('z', 1, 6).at(0, 3.15, -0.8)]);
  c.solid('paint', girder.add(flanges), { last: 3 });

  // Cab: faceted glasshouse with a heavy brow.
  const outline = [[2.35, 1.95, 0.12], [2.3, 3.75, 0.1], [3.7, 3.82, 0.14], [4.35, 3.25, 0.1], [4.72, 2.35, 0.08], [4.45, 1.78, 0.12], [3.0, 1.62, 0.1]];
  const cab = prism('x', outline).and(within(0.98).fuse(0, box(0, 0, 0).at(0, -99, 0)), 0.09).and(prism('z', [[-1, 1.4], [1, 1.4], [0.98, 3.0], [0.84, 4], [-0.84, 4], [-0.98, 3.0]]), 0.06);
  const inside = cab.grow(-0.06).and(ahead(2.5)).and(above(2.05));
  const panes = join([
    prism('x', [[2.75, 2.75], [2.75, 3.5], [3.62, 3.55], [4.02, 3.2], [4.18, 2.78]], 0.05).cut(within(0.6)),
    prism('x', [[3.2, 2.0], [3.05, 2.55], [4.25, 2.55], [4.32, 2.3], [4.14, 1.98]], 0.05).cut(within(0.6)),
    prism('z', [[-0.8, 2.52], [-0.05, 2.52], [-0.05, 3.42], [-0.7, 3.42]], 0.05).mirror().and(ahead(3.8)),
    prism('z', [[-0.78, 1.98], [0.78, 1.98], [0.78, 2.38], [-0.78, 2.38]], 0.05).and(ahead(4.2)),
  ]);
  const door = prism('x', [[2.62, 1.86], [2.62, 3.62], [3.66, 3.66], [3.05, 2.55], [3.1, 1.86]], 0.05).cut(within(0.6));
  c.solid('paint', cab.score([door, plane(0, 1, 0, 1.9), plane(0, 0, 1, 2.55)], 0.005, 0.014, 0.003).cut(inside).cut(panes, 0.008), { h: 0.8, tone: (x, y, z) => (Math.abs(x) > 0.6 && door.f(1, y, z) < 0 ? 0.62 : 0.5) });
  c.solid('glass', cab.grow(-0.01).shell(0.028).and(panes.grow(0.014)), { h: 1.2, last: 3 });
  c.solid('trim', sheet(panes, 0.015).and(cab.grow(0.004).shell(0.022)), { h: 0.8, last: 1 });
  c.solid('paint2', join([slab('x', [[3.62, 3.86], [3.74, 3.92], [4.52, 3.4], [4.46, 3.3]], 1.6, 0.02, 0.01), box(1.5, 0.12, 0.2, 0.03).at(0, 1.72, 4.42)]), { last: 2 });
  c.solid('cloth', join([seat(0.52).at(0, 2.42, 3.15), box(1.7, 0.04, 1.7).at(0, 2.08, 3.3), box(0.5, 0.34, 0.4, 0.06).at(0, 2.5, 4.02), box(0.24, 0.5, 0.7, 0.04).at(0.62, 2.35, 3.2).mirror(), box(1.7, 1.5, 0.04).at(0, 2.8, 2.56)]), { h: 1.1, last: 1 });
  c.solid('dash', join([box(0.42, 0.2, 0.012).turn('x', 34).at(0, 2.73, 3.86), box(0.16, 0.012, 0.44).at(0.62, 2.62, 3.3).mirror(), box(0.3, 0.16, 0.012).turn('x', -30).at(0.3, 3.5, 3.6)]), { h: 0.7, last: 1 });
  people(c, [[0, 2.5, 3.13]], { capped: true, hand: [0.3, 0.12, 0.28] });

  // Engine deck behind the cab: two turbines, tanks, exhaust stacks.
  const housing = slab('x', [[-3.6, 3.5], [-3.5, 4.12], [-1.5, 4.2], [-1.05, 3.9], [-1.0, 3.5]], 1.5, 0.08, 0.05).cut(within(0.06).and(above(3.75)), 0.02).score([plane(0, 0, 1, -2.9), plane(0, 0, 1, -2.1), plane(0, 1, 0, 3.72)], 0.004, 0.012, 0.003);
  const louvres = box(3, 0.34, 0.5, 0.02).at(0, 3.84, -1.72).cut(within(0.68));
  c.solid('paint2', housing.cut(louvres, 0.006).cut(rod('z', 0.21, 0.6).at(0.38, 3.85, -3.7).mirror(), 0.01));
  c.solid('iron', box(0.03, 0.02, 0.5, 0.003).turn('z', 35).repeat('y', 0.05, 7).at(0.72, 3.84, -1.72).mirror().add(box(1.42, 0.36, 0.48).at(0, 3.84, -1.72).and(within(0.67))), { h: 0.7, last: 1 });
  jet(c, 0.38, 3.85, -3.92, 0.21, 0.6);
  c.solid('steel', rod('z', 0.26, 1.5, 0.08).at(0.34, 3.76, 0.35).mirror().score([plane(0, 0, 1, 0.75), plane(0, 0, 1, -0.05)], 0.008, 0.006), { h: 0.8, last: 2 });
  c.solid('iron', join([ring('z', 0.268, 0.016).at(0.34, 3.76, 0.0).mirror(), ring('z', 0.268, 0.016).at(0.34, 3.76, 0.7).mirror(), box(1.0, 0.08, 0.1, 0.01).at(0, 3.52, 0), box(1.0, 0.08, 0.1, 0.01).at(0, 3.52, 0.7)]), { h: 0.7, last: 1 });

  // Booms and rotors.
  const places = [[2.02, 3.12, 1.35], [2.02, 3.12, -2.95]];
  for (const [x, y, z] of places) {
    const arm = join([limb([0.5, y, z + 0.32], [0.95, y, z + 0.18], 0.085), limb([0.5, y, z - 0.32], [0.95, y, z - 0.18], 0.085), box(0.14, 0.34, 0.6, 0.03).at(0.52, y, z), box(0.12, 0.3, 0.5, 0.03).at(0.92, y, z)], 0.04);
    c.solid('paint2', arm.mirror(), { h: 0.8, last: 2 });
    fan(c, x, y, z, 1.0, 0.56, { coat: 'paint' });
    c.form('trim', tube([[0.55, y + 0.12, z + 0.05], [0.72, y + 0.2, z + 0.02], [0.93, y + 0.14, z]], 0.024, 6), { both: true, last: 0 });
    c.form('trim', tube([[0.55, y - 0.1, z - 0.08], [0.74, y - 0.18, z - 0.05], [0.93, y - 0.1, z - 0.04]], 0.018, 6), { both: true, last: 0 });
    c.solid('beacon', box(0.06, 0.07, 0.1, 0.02).at(x + 1.15, y + 0.02, z).mirror(), { h: 0.8, last: 3 });
    c.lamp('beacon', [x + 1.2, y + 0.02, z], [1, 0, 0], { both: true, r: 0.04 });
  }

  // Grapples holding the load, hydraulics, skids.
  const [zf, zb] = [2.0, -3.62];
  for (const z of [zf, zb]) {
    const claw = join([box(2.6, 0.14, 0.18, 0.02).at(0, 2.72, z), box(0.1, 0.34, 0.2, 0.02).at(1.27, 2.56, z).mirror(), box(0.16, 0.08, 0.2, 0.02).at(1.2, 2.42, z).mirror(), box(0.3, 0.2, 0.34, 0.03).at(0, 2.74, z)], 0.012);
    c.solid('paint2', claw, { h: 0.8, last: 2 });
    c.form('steel', tube([[0.32, 2.86, z + 0.1], [1.05, 2.8, z + 0.1]], 0.024, 8), { both: true, last: 1 });
    c.form('iron', tube([[0.32, 2.86, z + 0.1], [0.68, 2.83, z + 0.1]], 0.04, 8), { both: true, last: 1 });
  }
  containers(c, [[0, 0.02, -0.82, 0, 0.12]], 'boxA', { h: 1.5 });
  // Walkway, mast, lamps.
  c.form('iron', rail([[0.56, 3.5, 2.2], [0.56, 3.5, 0.95]], 0.5, { rows: 2, gap: 0.6 }), { both: true, last: 1 });
  c.form('iron', merge([tube([[0.5, 3.8, 2.6], [0.52, 4.85, 2.4]], [0.012, 0.003], 6), tube([[-0.6, 4.35, 2.66], [-0.3, 4.35, 2.66]], 0.008, 5)]), { last: 0 });
  c.form('iron', tube([[-0.45, 3.8, 2.7], [-0.45, 4.35, 2.66]], 0.022, 6), { last: 2 });
  c.solid('beacon', rod('y', 0.06, 0.1, 0.02).at(-0.45, 4.38, 2.66), { h: 0.7, last: 3 });
  c.lamp('beacon', [-0.45, 4.42, 2.66], [0, 1, 0], { r: 0.05 });
  c.room([-0.9, 2.05, 2.5], [0.9, 3.7, 4.5]);
  const flood = (x, y, z, d) => {
    c.form('trim', move(aim(lathe([[0, -0.12], [0.07, -0.11], [0.1, 0.0], [0.1, 0.04], [0.088, 0.04], [0.082, 0.0], [0, -0.02]], 20), d), x, y, z), { both: true, last: 1 });
    c.form('head', move(aim(lathe([[0.084, 0.012], [0, 0.03]], 18), d), x, y, z), { both: true, last: 3 });
  };
  flood(0.5, 1.72, 4.56, [0.05, -0.3, 1]);
  c.lamp('head', [0.5, 1.72, 4.64], [0.05, -0.3, 1], { both: true, r: 0.09 });
  flood(0.7, 3.98, 3.72, [0.1, -0.45, 1]);
  c.lamp('work', [0.7, 3.96, 3.8], [0.1, -0.45, 1], { both: true, r: 0.09 });
  flood(0.52, 2.72, 2.3, [0, -1, -0.35]);
  c.solid('tail', box(0.2, 0.09, 0.05, 0.012).at(0.52, 3.32, -4.12).mirror(), { h: 0.8, last: 3 });
  c.lamp('tail', [0.52, 3.32, -4.16], [0, 0, -1], { both: true, r: 0.06 });
  c.solid('amber', box(0.03, 0.05, 0.1, 0.01).at(0.64, 3.47, 0.7).mirror().add(box(0.03, 0.05, 0.1, 0.01).at(0.64, 3.47, -1.8).mirror()), { h: 0.7, last: 2 });
  c.decal(ART.liftName, [1.2, 3.14, -0.8], [-1, 0, 0], 2.2, 0.44, { both: true, last: 2, on: girder.add(flanges).add(box(1.02, 0.5, 2.4).at(0, 3.14, -0.8)) });
  c.decal(ART.liftMax, [1.6, 2.24, 2.72], [-1, 0, 0], 0.24, 0.075, { both: true });
  c.decal(ART.hot, [1.3, 3.96, -3.0], [-1, 0, 0], 0.42, 0.19, { both: true, last: 1 });
  c.decal(ART.hazard, [1.6, 1.98, 3.6], [-1, 0, 0], 0.8, 0.09, { both: true, last: 1 });
  c.decal(ART.hazard, [0, 1.72, 5.2], [0, 0, -1], 1.3, 0.1, { last: 2 });
  return c;
}
