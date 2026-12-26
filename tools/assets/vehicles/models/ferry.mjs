/** Double-ended harbour ferry: green hull, two cream decks with open sides, benches, people, a lit cabin. Twenty-six metres. */
import { ART } from '../art.mjs';
import { move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern, lifebuoy, people, rail } from '../parts.mjs';
import { above, ahead, all, below, box, field, join, plane, prism, rod, sheet, within } from '../sdf.mjs';
import { hull } from './hull.mjs';

export function ferry(quick = 1) {
  const c = new Craft('ferry', [8.6, 11.2, 26.6], { h: 0.024, quick, deep: 0.9, between: true });
  const lines = hull({
    plan: [[-1, 3.95], [6, 3.85], [10.5, 2.7], [12.9, 0.7], [13.1, 0.3]],
    sheer: [[-1, 1.45], [7, 1.5], [13, 1.95]],
    keel: [[-1, -1.2], [13, -1.2]],
    section: [[0, 0.75], [0.4, 0.92], [1, 1], [1.8, 1.05]],
    depth: 2.2, rake: 0.8, slope: 0.8,
  });
  const body = lines.body.double();
  const deckY = 1.36;
  c.solid('hull', body.score([-8, -4, 0, 4, 8].map((z) => plane(0, 0, 1, z)), 0.006, 0.007, 0.002).cut(lines.skin.grow(-0.1).and(lines.under(0.06).not()).double()), { last: 3, tone: (_x, _y, z) => 0.45 + (Math.floor(z / 4 + 9) % 2) * 0.08 });
  c.solid('trim', join([lines.belt(0.1, 0.34, 0.14, 0.05).double(), lines.belt(0.75, 0.87, 0.08, 0.03).double()]), { last: 3 });
  c.solid('wood', all([lines.skin.grow(-0.08), lines.under(0.05), lines.under(0.12).not()]).double().score(Array.from({ length: 23 }, (_, i) => plane(1, 0, 0, -3.3 + i * 0.3)), 0.005, 0.01, 0), { h: 1.4, last: 2, tone: () => 0.5 });

  // Lower deck: a long house with a row of open windows; upper deck: posts, balustrade, roof.
  const ends = (l, w) => prism('y', [[-w, -l + 1.1], [-w * 0.72, -l], [w * 0.72, -l], [w, -l + 1.1], [w, l - 1.1], [w * 0.72, l], [-w * 0.72, l], [-w, l - 1.1]], 0.2);
  const low = ends(9.2, 3.45);
  const [f1, f2, f3] = [deckY, 3.95, 6.45];
  const pitch = 1.32;
  const bays = Array.from({ length: 12 }, (_, i) => (i - 5.5) * pitch);
  const lowWall = low.shell(0.09).and(above(f1 - 0.1)).and(below(f2 - 0.02));
  const lowHoles = join([join(bays.map((z) => prism('x', [[z - 0.52, f1 + 1.0], [z - 0.52, f1 + 2.12], [z + 0.52, f1 + 2.12], [z + 0.52, f1 + 1.0]], 0.09))).cut(within(1.8)), prism('z', [[-1.3, f1 - 0.2], [1.3, f1 - 0.2], [1.3, f1 + 2.1], [-1.3, f1 + 2.1]], 0.1).cut(field((_x, _y, z) => `abs(${z}) - 6.0`))]);
  c.solid('cream', lowWall.score([plane(0, 1, 0, f1 + 0.82)], 0.008, 0.02, 0.004).cut(lowHoles, 0.012), { last: 3 });
  c.solid('wood', sheet(lowHoles, 0.035).and(low.grow(0.02).shell(0.13)).and(above(f1)), { h: 0.9, last: 2, tone: () => 0.3 });
  const up = ends(10.2, 3.7);
  c.solid('cream', join([up.and(above(f2 - 0.05)).and(below(f2 + 0.09)), up.grow(0.05).and(above(f2 + 0.02)).and(below(f2 + 0.1))]).cut(box(1.2, 1, 2.6).at(0, f2, 4).double()), { last: 3, tone: () => 0.7 });
  const upWall = up.grow(-0.12).shell(0.07).and(above(f2)).and(below(f3));
  const upHoles = join([join(bays.concat([-6.5 * pitch, 6.5 * pitch]).map((z) => prism('x', [[z - 0.57, f2 + 0.98], [z - 0.57, f2 + 2.2], [z + 0.57, f2 + 2.2], [z + 0.57, f2 + 0.98]], 0.07))).cut(within(1.8)), join([-2, -0.67, 0.67, 2].map((x) => prism('z', [[x - 0.55, f2 + 0.98], [x + 0.55, f2 + 0.98], [x + 0.55, f2 + 2.2], [x - 0.55, f2 + 2.2]], 0.07))).cut(field((_x, _y, z) => `abs(${z}) - 7.0`))]);
  c.solid('cream', upWall.score([plane(0, 1, 0, f2 + 0.84), plane(0, 1, 0, f2 + 0.42)], 0.008, 0.02, 0.004).cut(upHoles, 0.012), { last: 3 });
  c.solid('wood', sheet(upHoles, 0.03).and(up.grow(-0.09).shell(0.13)), { h: 0.9, last: 2, tone: () => 0.3 });
  // Roof with a fascia board and gutters, streaked by rain.
  const roof = ends(11.2, 4.05);
  c.solid('cream', join([roof.and(above(f3 - 0.02)).and(field((x, y) => `${y} - ${f3 + 0.28} + 0.012 * ${x} * ${x}`)), roof.grow(0.03).shell(0.09).and(above(f3 - 0.16)).and(below(f3 + 0.12))], 0.02), { last: 3, tone: () => 0.62 });
  // Lights along both ceilings, floors, benches with backs that swing over, people.
  c.solid('cabin', join([-1.7, 1.7].flatMap((x) => [box(0.14, 0.05, 1.0, 0.015).repeat('z', 2.1, 8).at(x, f2 - 0.09, 0), box(0.14, 0.05, 1.0, 0.015).repeat('z', 2.1, 9).at(x, f3 - 0.06, 0)])), { h: 0.9, last: 3 });
  const bench = join([box(2.3, 0.05, 0.42, 0.015).at(0, 0.43, 0), box(2.3, 0.4, 0.04, 0.012).turn('x', -8).at(0, 0.72, -0.23), box(0.06, 0.43, 0.38, 0.01).at(1.05, 0.21, 0).mirror(), box(0.05, 0.5, 0.05, 0.01).at(1.05, 0.66, -0.2).mirror()]);
  const rows = Array.from({ length: 13 }, (_, i) => (i - 6) * 1.22);
  c.solid('wood', bench, { h: 0.55, last: 2, copies: [f1, f2 + 0.09].flatMap((y) => rows.flatMap((z) => [[-1.9, y, z], [1.9, y, z]])), tone: () => 0.38 });
  const seated = Array.from({ length: 34 }, (_, i) => {
    const k = (i * 37) % 104;
    const [deck, row, seat] = [k % 2, (k >> 1) % 13, (k * 5) % 8];
    return [(seat < 4 ? -2.75 : 1.05) + (seat % 4) * 0.56, (deck ? f2 + 0.09 : f1) + 0.52, rows[row] + 0.02];
  });
  people(c, seated, { last: 2 });
  people(c, [[-3.15, f2 + 0.09, 3.3, -90], [3.15, f2 + 0.09, -1.2, 90], [3.15, f2 + 0.09, 6.2, 80], [0.4, f1 + 0.02, 9.9, 10], [-0.9, f1 + 0.02, -10.2, 170], [0.2, f2 + 0.09, 8.6, 0], [-1.4, f2 + 0.09, 8.8, -15]], { stand: true, hand: [0.2, 0.05, 0.25], last: 2 });
  c.room([-3.5, f1, -10.1], [3.5, f3, 10.1]);
  for (const z of [-5, 0, 5]) c.lamp('cabin', [0, f1 + 2.2, z], [0, -1, 0], { r: 1.2 });
  for (const z of [-5, 0, 5]) c.lamp('cabin', [0, f2 + 2.2, z], [0, -1, 0], { r: 1.2 });
  c.solid('cream', join([box(2.4, 2.4, 3.2, 0.06).at(0, f1 + 1.25, 0), box(1.4, 2.4, 2.4, 0.06).at(0, f2 + 1.25, 0)]), { h: 1.4, last: 2, tone: () => 0.4 });

  // On the roof: a wheelhouse at each end, funnel, rafts, cowls, tank.
  const house = prism('y', [[-1.35, -1.2], [1.35, -1.2], [1.35, 0.7], [0.85, 1.25], [-0.85, 1.25], [-1.35, 0.7]], 0.05).and(above(f3)).and(below(f3 + 2.25), 0.04).at(0, 0, 7.6);
  const eyes = join([
    ...[-0.4, 0.4].map((dz) => prism('x', [[7.3 + dz - 0.33, f3 + 1.1], [7.3 + dz - 0.33, f3 + 1.95], [7.3 + dz + 0.33, f3 + 1.95], [7.3 + dz + 0.33, f3 + 1.1]], 0.06).cut(within(1))),
    prism('z', [[-0.74, f3 + 1.1], [-0.06, f3 + 1.1], [-0.06, f3 + 1.95], [-0.74, f3 + 1.95]], 0.05).mirror().and(ahead(8.3)),
    prism('x', [[8.42, f3 + 1.12], [8.42, f3 + 1.93], [8.73, f3 + 1.93], [8.73, f3 + 1.12]], 0.05).cut(within(0.9)),
  ]);
  c.solid('cream', house.score([plane(0, 1, 0, f3 + 0.95)], 0.008, 0.016).cut(house.grow(-0.07).and(above(f3 + 0.2))).cut(eyes, 0.01).double(), { h: 0.8, last: 3 });
  c.solid('glass', house.grow(-0.025).shell(0.055).and(eyes.grow(0.02)).double(), { h: 1, last: 3 });
  c.solid('wood', sheet(eyes, 0.028).and(house.grow(0.014).shell(0.06)).double(), { h: 0.7, last: 1, tone: () => 0.3 });
  c.solid('iron', box(3.1, 0.09, 2.9, 0.04).at(0, f3 + 2.28, 7.62).double(), { last: 3 });
  c.solid('cabin', box(0.4, 0.04, 0.4, 0.01).at(0, f3 + 2.16, 7.4).double(), { h: 0.8, last: 2 });
  c.solid('cloth', box(2.1, 0.75, 0.4, 0.05).at(0, f3 + 0.62, 8.35).double(), { last: 1 });
  people(c, [[0.35, f3 + 0.24, 7.7]], { stand: true, capped: true, hand: [0.2, 0.2, 0.36], last: 2 });
  c.lamp('cabin', [0, f3 + 1.9, 7.6], [0, -1, 0], { r: 0.4 });
  const funnel = prism('y', [[-0.7, -1.4], [0.7, -1.4], [0.9, -0.3], [0.9, 0.3], [0.7, 1.4], [-0.7, 1.4], [-0.9, 0.3], [-0.9, -0.3]], 0.35).and(above(f3)).and(below(f3 + 2.9), 0.1);
  c.solid('paint', funnel.score([plane(0, 1, 0, f3 + 0.9), plane(0, 1, 0, f3 + 1.9)], 0.008, 0.016).cut(rod('y', 0.34, 1).at(0, f3 + 3, 0.6).double(), 0.02), { last: 3 });
  c.solid('paint2', funnel.grow(0.016).and(box(9, 0.62, 9).at(0, f3 + 2.36, 0)), { last: 3 });
  c.solid('cream', join([rod('z', 0.34, 1.3, 0.1).at(2.5, f3 + 0.62, 3.4), rod('z', 0.34, 1.3, 0.1).at(2.5, f3 + 0.62, -3.4), rod('z', 0.34, 1.3, 0.1).at(-2.5, f3 + 0.62, 3.4), rod('z', 0.34, 1.3, 0.1).at(-2.5, f3 + 0.62, -3.4)]), { h: 0.8, last: 2, tone: () => 0.9 });
  c.solid('iron', join([box(0.8, 0.12, 0.1, 0.02).at(2.5, f3 + 0.26, 3).mirror().double(), box(0.8, 0.12, 0.1, 0.02).at(2.5, f3 + 0.26, 3.8).mirror().double(), box(1.5, 0.7, 2.0, 0.08).at(0, f3 + 0.5, 3.4), box(1.2, 0.9, 1.3, 0.05).at(0, f3 + 0.6, -3.6)]), { last: 2 });
  const cowls = join([rod('y', 0.16, 1.0, 0.02).at(1.9, f3 + 0.7, 1.2), rod('y', 0.16, 1.0, 0.02).at(1.9, f3 + 0.7, -1.2), rod('z', 0.24, 0.4, 0.1).at(1.9, f3 + 1.25, 1.34), rod('z', 0.24, 0.4, 0.1).at(1.9, f3 + 1.25, -1.34)], 0.06).mirror();
  c.solid('cream', cowls.cut(join([rod('z', 0.2, 0.3).at(1.9, f3 + 1.25, 1.5), rod('z', 0.2, 0.3).at(1.9, f3 + 1.25, -1.5)]).mirror()), { h: 0.8, last: 2, tone: () => 0.5 });

  // Rails, buoys, fenders, masts, stays.
  c.form('iron', merge([rail([[3.1, deckY + 0.1, 9.3], [2.2, deckY + 0.2, 11.2], [0.9, deckY + 0.45, 12.5], [-0.9, deckY + 0.45, 12.5], [-2.2, deckY + 0.2, 11.2], [-3.1, deckY + 0.1, 9.3]], 1.0, { gap: 0.9 }), spin(rail([[3.1, deckY + 0.1, 9.3], [2.2, deckY + 0.2, 11.2], [0.9, deckY + 0.45, 12.5], [-0.9, deckY + 0.45, 12.5], [-2.2, deckY + 0.2, 11.2], [-3.1, deckY + 0.1, 9.3]], 1.0, { gap: 0.9 }), 'y', 180), rail([[3.7, f3 + 0.12, 5.6], [3.7, f3 + 0.12, -5.6], [-3.7, f3 + 0.12, -5.6], [-3.7, f3 + 0.12, 5.6], [3.7, f3 + 0.12, 5.6]], 0.8, { rows: 2, gap: 1.6 })]), { last: 1 });
  for (const z of [-6.6, -2.6, 1.3, 5.3]) for (const s of [-1, 1]) c.form('amber', move(lifebuoy(0.38), s * 3.68, f2 + 0.52, z + 0.66), { last: 2, tone: () => 0 });
  for (const z of [-9, -7, -5, -3, -1, 1, 3, 5, 7, 9]) for (const s of [-1, 1]) {
    const x = s * (lines.plan(Math.abs(z)) + 0.24);
    const slant = (Math.atan2(lines.plan(Math.abs(z + 0.3)) - lines.plan(Math.abs(z - 0.3)), 0.6) * 180) / Math.PI;
    c.form('rubber', move(spin(fender(0.46, 0.26), 'y', slant * s), x, 0.7, z), { last: 3 });
    c.form('rope', tube([[x, 1.12, z], [x - s * 0.2, 1.6, z]], 0.014, 4), { last: 0 });
  }
  const masts = [];
  for (const s of [-1, 1]) {
    masts.push(tube([[0, f3 + 2.3, 6.9 * s], [0, f3 + 4.6, 6.6 * s]], [0.05, 0.03], 7), tube([[-0.8, f3 + 3.7, 6.72 * s], [0.8, f3 + 3.7, 6.72 * s]], 0.02, 5), tube([[0, f3 + 4.5, 6.6 * s], [0, f3 + 2.9, 1.2 * s]], 0.009, 4), tube([[1.0, f3 + 2.3, 7.4 * s], [1.02, f3 + 4.2, 7.2 * s]], [0.01, 0.003], 5));
    lantern(c, 0, f3 + 4.66, 6.6 * s, { r: 0.09, kind: 'mast' });
    lantern(c, -1.62, f3 + 1.4, 8.0 * s, { r: 0.09, coat: s > 0 ? 'glow' : 'tail', kind: s > 0 ? 'starboard' : 'port' });
    lantern(c, 1.62, f3 + 1.4, 8.0 * s, { r: 0.09, coat: s > 0 ? 'tail' : 'glow', kind: s > 0 ? 'port' : 'starboard' });
  }
  c.form('iron', merge(masts), { last: 2 });
  for (const s of [-1, 1]) {
    const way = (m) => (s > 0 ? m : spin(m, 'y', 180));
    c.solid('trim', box(2.3, 0.34, 0.1, 0.02).at(0, f3 - 0.36, 10.22 * s), { h: 0.8, last: 2 });
    c.picture(ART.ferryLit, 'sign', (m) => way(move(m, 0, f3 - 0.36, 10.275)), 2.2, 0.29, { last: 3 });
    c.picture(ART.ferryName, 'decal', (m) => move(spin(m, 'y', 90 * s), 3.74 * s, f2 + 0.42, -0.02), 3.2, 0.5, { last: 3 });
  }
  c.decal(ART.ferryLine, [5, f1 + 0.42, 0], [-1, 0, 0], 6.4, 0.62, { both: true, last: 2, on: low });
  c.decal(ART.ferryName, [5, 0.98, 9.0], [-1, 0, 0], 2.0, 0.31, { both: true, last: 1, on: body });
  c.decal(ART.draught, [4, 0.45, 11.3], [-1, 0, 0], 0.15, 1.05, { both: true, last: 1, on: body });
  return c;
}
