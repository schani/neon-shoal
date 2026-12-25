/** Water taxi, nine metres: a yellow launch with a glazed cabin, wet varnish and a tired diesel. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern, lifebuoy, people, rail } from '../parts.mjs';
import { above, ahead, all, behind, box, field, join, plane, prism, ring, rod, sheet, within } from '../sdf.mjs';
import { hull } from './hull.mjs';

export function waterTaxi(quick = 1) {
  const c = new Craft('waterTaxi', [3.0, 3.3, 9.3], { h: 0.0095, quick, deep: 0.6 });
  const stern = field((x, y, z) => `-4.4 - ${z} + 0.12 * (${y} - 0.4) + 0.06 * ${x} * ${x}`, 0.95);
  const lines = hull({
    plan: [[-4.6, 1.16], [-1, 1.3], [1.8, 1.16], [3.4, 0.62], [4.5, 0.04]],
    sheer: [[-4.6, 0.82], [-0.5, 0.8], [2.6, 0.98], [4.5, 1.36]],
    keel: [[-4.6, -0.25], [4.5, -0.75]],
    section: [[0, 0.55], [0.4, 0.88], [1, 1], [1.6, 1.06]],
    depth: 1.35, rake: 0.7, ends: [stern], slope: 0.8,
  });
  const aft = lines.skin.grow(-0.08).and(stern.grow(-0.1)).and(above(0.3)).and(behind(-2.75));
  const well = lines.skin.grow(-0.07).and(lines.under(0.05).not());
  c.solid('hull', lines.body.score([lines.under(0.34)], 0.004, 0.006, 0.002).cut(aft, 0.02).cut(well), { tone: () => 0.9 });
  c.solid('wood', join([lines.belt(-0.05, 0.03, 0.035, 0.012), lines.belt(0.3, 0.38, 0.03, 0.012)]), { last: 2, tone: () => 0.25 });
  // Laid deck forward and beside the cabin.
  c.solid('wood', all([lines.skin.grow(-0.06), lines.under(0.05), lines.under(0.1).not(), ahead(-2.8)]).score([-0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((x) => plane(1, 0, 0, x)), 0.003, 0.006, 0.001), { last: 2, tone: () => 0.55 });
  c.solid('wood', box(2.1, 0.04, 1.6).at(0, 0.32, -3.55).and(lines.skin.grow(-0.06)), { last: 2, tone: () => 0.4 });

  // Cabin: tumblehome sides, raked screen in three panes, long roof with a brow.
  const side = field((x, y, z) => `abs(${x}) - 1.0 + 0.12 * (${y} - 0.9) + 0.008 * (${z} + 0.6) * (${z} + 0.6)`, 0.98);
  const cabin = prism('x', [[-2.8, 0.7], [-2.72, 2.42, 0.06], [1.25, 2.42, 0.08], [1.98, 1.4, 0.05], [2.2, 0.7]], 0).and(side, 0.05);
  const inside = cabin.grow(-0.05).and(above(0.42)).add(box(1.7, 0.6, 4.6).at(0, 0.62, -0.4));
  const windows = join([
    ...[-2.1, -1.2, -0.3].map((z) => prism('x', [[z - 0.38, 1.38], [z - 0.38, 2.16], [z + 0.38, 2.16], [z + 0.38, 1.38]], 0.09)),
    prism('x', [[0.2, 1.38], [0.2, 2.16], [1.2, 2.16], [1.72, 1.38]], 0.08),
  ]).cut(within(0.5)).add(prism('z', [[-0.8, 1.48], [-0.05, 1.48], [-0.05, 2.18], [-0.72, 2.18]], 0.05).mirror().and(ahead(1.1)), prism('z', [[-0.36, 0.6], [0.36, 0.6], [0.36, 2.2], [-0.36, 2.2]], 0.06).and(behind(-2.4)));
  c.solid('cream', cabin.score([plane(0, 1, 0, 1.28)], 0.004, 0.01).cut(inside).cut(windows, 0.008));
  c.solid('glass', cabin.grow(-0.012).shell(0.03).and(windows.grow(0.014)).cut(behind(-2.5)), { h: 1.3, last: 3 });
  c.solid('wood', sheet(windows, 0.026).and(cabin.grow(0.012).shell(0.04)), { h: 0.8, last: 1, tone: () => 0.3 });
  c.solid('cream', prism('x', [[-3.5, 2.42, 0.03], [-3.5, 2.5, 0.03], [-0.5, 2.56], [1.55, 2.5, 0.03], [1.55, 2.42, 0.03]], 0).and(field((x, y, z) => `abs(${x}) - 1.02 + 0.004 * (${z} + 1.0) * (${z} + 1.0)`), 0.03), { last: 3, tone: () => 0.6 });
  c.solid('cabin', box(0.3, 0.03, 2.4, 0.01).at(0, 2.36, -0.9), { last: 2 });
  c.room([-0.9, 0.4, -2.7], [0.9, 2.4, 1.9]).lamp('cabin', [0, 2.2, -0.9], [0, -1, 0], { r: 0.5 });
  c.solid('wood', join([box(0.42, 0.06, 3.6, 0.015).at(0.68, 0.9, -0.9).mirror(), box(0.06, 0.42, 3.6, 0.015).at(0.86, 1.14, -0.9).mirror(), box(1.5, 0.5, 0.3, 0.04).at(0, 1.24, 1.5)]), { last: 1, tone: () => 0.35 });
  c.solid('dash', box(0.5, 0.1, 0.014).turn('x', 40).at(0.4, 1.52, 1.36), { last: 1 });
  c.solid('trim', ring('z', 0.21, 0.016).turn('x', 25).at(0.4, 1.42, 1.16), { last: 1 });
  people(c, [[0.4, 0.46, 0.72]], { stand: true, capped: true, hand: [0.16, 0.12, 0.36], last: 2 });
  people(c, [[0.66, 1.0, -0.6, -90], [0.66, 1.0, -1.9, -90], [-0.66, 1.0, -1.3, 90]], { last: 2 });

  // Roof: sign box, lifebuoy, lights, horn; aft an engine box and an awning rail.
  c.solid('trim', box(1.3, 0.05, 0.24, 0.01).at(0, 2.57, 0.9), { last: 2 });
  c.solid('cream', box(1.24, 0.24, 0.16, 0.03).at(0, 2.7, 0.9), { last: 3 });
  c.picture(ART.taxiRoof, 'sign', (m) => move(m, 0, 2.7, 0.983), 0.72, 0.2, { last: 3 });
  c.picture(ART.taxiRoof, 'sign', (m) => move(spin(m, 'y', 180), 0, 2.7, 0.817), 0.72, 0.2, { last: 3 });
  c.lamp('sign', [0, 2.8, 0.9], [0, 1, 0], { r: 0.3, colour: [1, 0.72, 0.4] });
  c.form('amber', move(spin(lifebuoy(0.34), 'z', 90), 0.45, 2.6, -1.3), { last: 2, tone: () => 0 });
  c.form('iron', merge([tube([[0, 2.5, -0.1], [0, 3.35, -0.2]], 0.02, 6), tube([[-0.5, 2.5, -0.5], [-0.52, 3.5, -0.62]], [0.008, 0.002], 5), tube([[0.96, 0.8, -3.4], [0.96, 2.44, -3.4]], 0.02, 6), tube([[-0.96, 0.8, -3.4], [-0.96, 2.44, -3.4]], 0.02, 6)]), { last: 1 });
  lantern(c, 0, 3.4, -0.2, { r: 0.06, kind: 'mast' });
  lantern(c, 0.94, 2.62, 0.7, { r: 0.05, coat: 'tail', kind: 'port' });
  lantern(c, -0.94, 2.62, 0.7, { r: 0.05, coat: 'glow', kind: 'starboard' });
  c.form('trim', move(aim(lathe([[0, -0.1], [0.07, -0.09], [0.1, 0], [0.1, 0.04], [0.088, 0.04], [0.08, 0], [0, -0.02]], 18), [0, -0.2, 1]), 0.62, 2.62, 1.4), { last: 1 });
  c.form('head', move(aim(lathe([[0.084, 0.012], [0, 0.03]], 16), [0, -0.2, 1]), 0.62, 2.62, 1.4), { last: 3 });
  c.lamp('search', [0.62, 2.61, 1.46], [0, -0.2, 1], { r: 0.09 });
  c.solid('wood', box(1.1, 0.42, 0.8, 0.03).at(0, 0.53, -3.3).score([plane(1, 0, 0, 0), plane(0, 1, 0, 0.68)], 0.004, 0.01), { last: 1, tone: () => 0.3 });
  c.form('rust', move(spin(lathe([[0, 0], [0.05, 0], [0.05, 0.1], [0.04, 0.1], [0.04, 0.02], [0, 0.02]], 14), 'y', 180), -0.5, 0.2, -4.46), { last: 0 });
  c.form('steel', merge([rail([[0.9, 0.96, 2.4], [0.55, 1.12, 3.4], [0.1, 1.3, 4.15]], 0.42, { rows: 2, gap: 0.6, r: 0.011 })]), { both: true, last: 1 });
  c.solid('iron', join([rod('y', 0.05, 0.2, 0.01).at(0.12, 1.2, 3.5).mirror(), rod('x', 0.025, 0.4, 0.01).at(0, 1.26, 3.5), rod('y', 0.04, 0.2, 0.01).at(0.95, 0.88, -4.1).mirror(), rod('x', 0.02, 0.2, 0.01).at(0.95, 0.94, -4.1).mirror()]), { last: 1 });
  for (const z of [-3.6, -2.1, -0.6, 0.9, 2.2]) for (const s of [-1, 1]) {
    const x = s * (lines.plan(z) + 0.1);
    c.form('rubber', move(spin(fender(0.26, 0.17), 'y', ((Math.atan2(lines.plan(z + 0.3) - lines.plan(z - 0.3), 0.6) * 180) / Math.PI) * s), x, 0.28, z), { last: 2 });
    c.form('rope', tube([[x, 0.52, z], [x - s * 0.07, lines.sheer(z) + 0.03, z]], 0.009, 4), { last: 0 });
  }
  c.decal(ART.check, [2, 1.14, -0.6], [-1, 0, 0], 2.9, 0.17, { both: true, last: 2, on: cabin });
  c.decal(ART.taxiBoat, [2.4, 0.62, 1.0], [-1, 0, 0], 1.7, 0.29, { both: true, last: 2, on: lines.body });
  c.decal(ART.sampanName, [0, 0.52, -6], [0, 0, 1], 0.8, 0.17, { last: 1, on: lines.body });
  return c;
}
