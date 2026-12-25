/** Harbour tug, fourteen metres: high bow, tyres all round, a lit wheelhouse and a funnel. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern, lifebuoy, people, rail } from '../parts.mjs';
import { above, ahead, all, behind, box, field, join, plane, prism, ring, rod, sheet, slab, within } from '../sdf.mjs';
import { hull } from './hull.mjs';

export function tug(quick = 1) {
  const c = new Craft('tug', [5.2, 8.4, 14.6], { h: 0.0155, quick, deep: 0.9 });
  const stern = field((x, y, z) => `-6.7 - ${z} - 0.18 * (${y} - 0.5) + 0.11 * ${x} * ${x}`, 0.9);
  const lines = hull({
    plan: [[-7, 1.85], [-5, 2.2], [1, 2.3], [4, 1.85], [6, 0.8], [6.9, 0.06]],
    sheer: [[-7, 1.35], [-1, 1.2], [3.5, 1.75], [7, 2.75]],
    keel: [[-7, -0.6], [7, -1.4]],
    section: [[0, 0.7], [0.45, 0.93], [1, 1], [1.8, 1.08]],
    depth: 2.2, rake: 0.75, ends: [stern], slope: 0.8,
  });
  const well = all([lines.skin.grow(-0.09), stern.grow(-0.09), lines.under(0.72).not()]);
  const ports = join([-5.6, -4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2].map((z) => box(9, 0.09, 0.42, 0.04).at(0, 0, z))).and(lines.under(0.66).not()).cut(lines.under(0.54).not());
  const plates = [...[-5, -3, -1, 1, 3, 5].map((z) => plane(0, 0, 1, z)), lines.under(1.0)];
  c.solid('hull', lines.body.score(plates, 0.004, 0.005, 0.002).cut(well, 0.01).cut(ports, 0.01), { tone: (x, y, z) => 0.45 + ((Math.floor(z / 2 + 0.5 + 9) * 3) % 4) * 0.05 });
  c.solid('iron', all([lines.skin.grow(-0.06), stern.grow(-0.06), lines.under(0.72)]).and(lines.under(0.8).not()), { h: 1.4, last: 2 });
  c.solid('trim', join([lines.belt(0.28, 0.5, 0.11, 0.05), lines.belt(-0.04, 0.03, 0.05, 0.015)]), { last: 3 });
  c.solid('rust', lines.belt(1.5, 1.56, 0.03, 0.01), { h: 1.2, last: 0 });

  // Deckhouse, wheelhouse, funnel.
  const house = slab('y', [[-1.45, -3.0], [1.45, -3.0], [1.45, 2.2], [1.05, 3.2], [-1.05, 3.2], [-1.45, 2.2]], 2.6, 0.12, 0.05).at(0, 1.8, 0);
  const roofY = 3.1;
  const portholes = join([-2.2, -1.0, 0.2, 1.4].map((z) => rod('x', 0.16, 4).at(0, 2.35, z))).cut(within(1));
  const doorway = prism('x', [[-0.72, 0.8], [-0.72, 2.72], [-0.08, 2.72], [-0.08, 0.8]], 0.09).cut(within(1));
  c.solid('cream', house.score([doorway, plane(0, 1, 0, 1.4).and(within(3)), plane(0, 0, 1, 1.0), plane(0, 0, 1, -1.6)], 0.006, 0.02, 0.003).cut(portholes, 0.01));
  c.solid('glass', house.grow(-0.03).shell(0.045).and(portholes.grow(0.02)), { h: 1.2, last: 3 });
  c.solid('cabin', box(2.5, 1.0, 5).at(0, 2.3, 0).and(portholes.grow(0.05)).cut(within(1.18)), { h: 1.3, last: 1 });
  c.solid('steel', sheet(portholes, 0.022).and(house.grow(0.022).shell(0.05)), { h: 0.7, last: 1 });
  c.solid('iron', join([box(3.2, 0.09, 6.5, 0.02).at(0, roofY + 0.03, 0.1), box(3.3, 0.05, 6.6, 0.01).at(0, roofY + 0.05, 0.1)]), { h: 1.2, last: 3 });

  // The wheelhouse front leans forward, as tugs' do.
  const wheel = prism('x', [[-0.55, roofY, 0], [-0.5, 5.3, 0.1], [2.62, 5.3, 0.1], [2.2, roofY, 0]], 0).and(within(1.28), 0.08).and(prism('y', [[-1.28, -0.6], [1.28, -0.6], [1.28, 1.7], [0.82, 2.7], [-0.82, 2.7], [-1.28, 1.7]], 0.06));
  const glazing = join([
    prism('x', [[-0.32, 4.12], [-0.32, 5.0], [0.42, 5.0], [0.42, 4.12]], 0.06).cut(within(0.9)),
    prism('x', [[0.62, 4.12], [0.62, 5.0], [1.5, 5.0], [1.5, 4.12]], 0.06).cut(within(0.9)),
    prism('z', [[-0.72, 4.12], [-0.06, 4.12], [-0.06, 5.02], [-0.72, 5.02]], 0.05).mirror().and(ahead(2)),
    box(1.0, 0.9, 1.1, 0.05).turn('y', 24.7).at(1.24, 4.57, 2.05).cut(box(0.86, 9, 9).at(0, 4, 2.4)).cut(behind(1.72)).mirror(),
    prism('z', [[-0.8, 4.2], [0.8, 4.2], [0.8, 4.95], [-0.8, 4.95]], 0.06).and(behind(-0.3)),
  ]);
  const cabin = wheel.grow(-0.06).and(above(3.2));
  c.solid('cream', wheel.score([plane(0, 1, 0, 3.95)], 0.005, 0.012).cut(cabin).cut(glazing, 0.01));
  c.solid('glass', wheel.grow(-0.02).shell(0.045).and(glazing.grow(0.02)), { h: 1.2, last: 3 });
  c.solid('wood', sheet(glazing, 0.024).and(wheel.grow(0.012).shell(0.05)), { h: 0.8, last: 1, tone: () => 0.4 });
  c.solid('iron', join([box(2.95, 0.07, 3.8, 0.03).at(0, 5.36, 1.1), box(2.7, 0.08, 3.4, 0.03).at(0, 5.42, 1.05)]), { last: 3 });
  c.solid('cabin', box(0.5, 0.03, 0.5, 0.01).at(0, 5.24, 0.9), { last: 2 });
  c.solid('cloth', join([box(2.3, 0.9, 0.5, 0.05).at(0, 3.65, 2.0), box(0.5, 0.6, 0.5, 0.08).at(0.5, 3.6, 0.1)]), { h: 1.3, last: 1 });
  c.solid('dash', box(1.4, 0.25, 0.02).turn('x', 40).at(0, 4.18, 1.86), { last: 1 });
  people(c, [[-0.3, 3.18, 1.3]], { stand: true, capped: true, hand: [0.2, 0.2, 0.36], last: 2 });
  c.room([-1.2, 3.2, -0.5], [1.2, 5.25, 2.3]).lamp('cabin', [0, 4.9, 0.9], [0, -1, 0], { r: 0.4 });

  const funnel = slab('y', [[-0.5, -2.5], [0.5, -2.5], [0.62, -1.7], [0.4, -1.0], [-0.4, -1.0], [-0.62, -1.7]], 2.4, 0.16, 0.06).at(0, roofY + 1.2, 0);
  c.solid('paint', funnel.score([plane(0, 1, 0, 4.9), plane(0, 1, 0, 3.6)], 0.006, 0.012), { last: 3 });
  c.solid('paint2', funnel.grow(0.012).and(box(3, 0.44, 4).at(0, 4.62, -1.7)), { last: 2 });
  c.form('iron', move(spin(lathe([[0, 0.2], [0.13, 0.2], [0.13, 0.62], [0.17, 0.62], [0.17, 0], [0, 0]].reverse().map(([r, z]) => [r, z]), 18), 'x', -90), 0.16, 5.4, -1.8), { last: 2 });
  c.form('rust', move(spin(lathe([[0.0, 0.1], [0.08, 0.1], [0.08, 0.5], [0.1, 0.5], [0.1, 0]].reverse(), 14), 'x', -90), -0.2, 5.45, -1.55), { last: 1 });

  // Mast with its lights, radar, aerials, stays.
  const mast = [tube([[0, 5.4, -0.2], [0, 8.1, -0.55]], [0.06, 0.035], 8), tube([[-0.75, 7.0, -0.42], [0.75, 7.0, -0.42]], 0.025, 6), tube([[0.5, 5.4, 0.2], [0, 6.9, -0.4]], 0.028, 6), tube([[-0.5, 5.4, 0.2], [0, 6.9, -0.4]], 0.028, 6), tube([[0.6, 5.4, -0.3], [0.62, 7.6, -0.6]], [0.012, 0.003], 5)];
  for (const s of [-1, 1]) mast.push(tube([[0.72 * s, 7, -0.42], [2.0 * s, 1.5, -4.6]], 0.008, 4), tube([[0, 7.9, -0.52], [0.9 * s, 2.3, 5.2]], 0.008, 4));
  c.form('iron', merge(mast), { last: 2 });
  c.solid('cream', join([box(1.1, 0.1, 0.14, 0.04).turn('y', 25).at(0, 6.4, -0.02), rod('y', 0.1, 0.2, 0.03).at(0, 6.26, -0.02)]), { h: 0.8, last: 1 });
  lantern(c, 0, 8.15, -0.55, { r: 0.09, kind: 'mast' });
  lantern(c, 0, 7.45, -0.3, { r: 0.08, kind: 'mast' });
  lantern(c, 0.7, 7.14, -0.42, { r: 0.07, coat: 'tail', kind: 'port' });
  lantern(c, -0.7, 7.14, -0.42, { r: 0.07, coat: 'glow', kind: 'starboard' });
  lantern(c, 1.62, 2.85, 0.5, { r: 0.07, kind: 'deck' });
  lantern(c, -1.62, 2.85, -2.4, { r: 0.07, kind: 'deck' });
  const flood = (x, y, z, d) => {
    c.form('trim', move(aim(lathe([[0, -0.16], [0.1, -0.14], [0.15, 0], [0.15, 0.05], [0.13, 0.05], [0.12, 0], [0, -0.03]], 20), d), x, y, z), { last: 1 });
    c.form('head', move(aim(lathe([[0.125, 0.014], [0, 0.04]], 18), d), x, y, z), { last: 3 });
    c.form('iron', tube([[x, y - 0.3, z], [x, y - 0.12, z]], 0.025, 6), { last: 1 });
  };
  flood(-0.7, 5.76, 2.3, [-0.25, -0.35, 1]);
  c.lamp('search', [-0.72, 5.74, 2.4], [-0.25, -0.35, 1], { r: 0.13 });
  flood(0.7, 5.76, -0.4, [0.1, -0.8, -1]);
  c.lamp('work', [0.7, 5.7, -0.52], [0.1, -0.8, -1], { r: 0.13 });

  // Deck gear: winch, towing bitts, hatch, anchor windlass, coils, rails, buoys, tyres.
  c.solid('iron', join([rod('x', 0.34, 0.9, 0.02).at(0, 1.15, -3.95), rod('x', 0.5, 0.05, 0.01).at(0.47, 1.15, -3.95).mirror(), box(0.14, 0.7, 0.8, 0.02).at(0.62, 0.95, -3.95).mirror(), rod('y', 0.13, 1.0, 0.03).at(0.34, 1.1, -5.1).mirror(), rod('x', 0.09, 1.2, 0.03).at(0, 1.35, -5.1), box(0.8, 0.5, 0.6, 0.04).at(0, 1.5, 4.5), rod('x', 0.2, 1.1, 0.02).at(0, 1.75, 4.5), rod('y', 0.09, 0.6, 0.02).at(0.5, 2.0, 5.3).mirror()]), { last: 2 });
  const rope = Array.from({ length: 150 }, (_, i) => [((i * 0.0119) % 1.6 < 0.8 ? (i * 0.0119) % 0.8 : 0.8 - ((i * 0.0119) % 0.8)) - 0.4, 1.15 + Math.cos(i * 0.72) * 0.37, -3.95 + Math.sin(i * 0.72) * 0.37]);
  c.form('rope', tube(rope, 0.022, 5), { last: 1 });
  c.form('rope', tube([[0, 1.5, -4.1], [0.1, 1.42, -5.0], [0.4, 0.75, -6.2], [0.9, 0.7, -5.9], [1.1, 0.69, -5.4]], 0.024, 6), { last: 1 });
  c.solid('rust', join([box(0.9, 0.28, 0.9, 0.03).at(-0.9, 0.8, -5.4), box(0.5, 0.5, 0.4, 0.03).at(1.3, 0.95, -3.1)]), { last: 1 });
  c.form('iron', move(rail([[1.5, roofY + 0.08, 2.0], [1.5, roofY + 0.08, -2.95], [-1.5, roofY + 0.08, -2.95], [-1.5, roofY + 0.08, 2.0]], 0.9), 0, 0, 0), { last: 1 });
  c.form('iron', merge([0.28, -0.0].map((dx) => tube([[1.52, 0.7, -2.6 + dx], [1.56, 3.2, -2.6 + dx]], 0.018, 5)).concat(Array.from({ length: 8 }, (_, i) => tube([[1.53, 0.9 + i * 0.29, -2.6], [1.53, 0.9 + i * 0.29, -2.32]], 0.012, 5)))), { last: 1 });
  for (const [x, y, z] of [[1.55, 3.62, -0.6], [-1.55, 3.62, -1.4], [1.33, 3.6, 0.5]]) c.form('amber', move(lifebuoy(0.36), x, y, z), { last: 2, tone: () => 0 });
  for (const z of [-6.1, -4.9, -3.7, -2.5, -1.3, -0.1, 1.1, 2.3, 3.4, 4.4]) for (const s of [-1, 1]) {
    const x = s * (lines.plan(z) * 0.99 + 0.19);
    const y = lines.sheer(z) - 0.95;
    const slant = (Math.atan2(lines.plan(z + 0.3) - lines.plan(z - 0.3), 0.6) * 180) / Math.PI;
    c.form('rubber', move(spin(fender(0.42, 0.24), 'y', slant * s), x, y, z), { last: 3 });
    c.form('rope', tube([[x - s * 0.02, y + 0.4, z], [x - s * 0.18, y + 0.98, z]], 0.012, 4), { last: 0 });
  }
  // Bow pudding.
  c.solid('rubber', join([ring('y', 1.0, 0.24).at(0, 2.05, 5.45).and(ahead(5.2)), ring('y', 1.05, 0.2).at(0, 1.65, 5.2).and(ahead(5.0))], 0.06), { h: 1.2, last: 3 });
  people(c, [[-1.7, 0.63, 3.2, 70]], { stand: true, last: 2 });

  c.decal(ART.tugName, [3, 3.62, 1.26], [-1, 0, 0], 0.8, 0.29, { both: true, last: 2 });
  c.decal(ART.tugStern, [0, 0.42, -9], [0, 0, 1], 1.2, 0.43, { last: 2, on: lines.body });
  c.decal(ART.draught, [4, 0.35, 5.0], [-1, 0, 0], 0.14, 0.98, { both: true, last: 1, on: lines.body });
  return c;
}
