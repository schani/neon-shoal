/** Lighter: a rusty flat steel barge with freight containers and a small wheelhouse aft. Thirty metres. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fender, lantern, lifebuoy, people, rail } from '../parts.mjs';
import { above, ahead, box, join, plane, prism, rod, sheet, within } from '../sdf.mjs';
import { containers } from './container.mjs';

export function barge(quick = 1) {
  const c = new Craft('barge', [9.6, 10.6, 30.4], { h: 0.027, quick, deep: 0.9 });
  const outline = [[-15, 1.75, 0.1], [15, 2.05, 0.12], [15.05, 1.3, 0.2], [13.4, -1.6, 0], [-13.6, -1.6, 0], [-15, 0.4, 0.2]];
  const shell = prism('x', outline).and(prism('z', [[-4.4, -1.6], [4.4, -1.6], [4.5, 0.4], [4.5, 9], [-4.5, 9], [-4.5, 0.4]], 0.15), 0.12).and(prism('y', [[-4.5, -15.2], [4.5, -15.2], [4.5, 13.6], [3.5, 15.2], [-3.5, 15.2], [-4.5, 13.6]], 0.6));
  const seams = [-12, -9, -6, -3, 0, 3, 6, 9, 12].map((z) => plane(0, 0, 1, z)).concat([plane(0, 1, 0, 1.0), plane(1, 0, 0, 0), plane(1, 0, 0, 2.2), plane(1, 0, 0, -2.2)]);
  c.solid('hull', shell.score(seams, 0.007, 0.008, 0.003).cut(prism('x', [[-14.6, 1.78], [14.6, 2.08], [14.6, 4], [-14.6, 4]]).and(within(4.3)), 0.02), { last: 3, tone: (_x, _y, z) => 0.3 + ((Math.floor(z / 3 + 0.5 + 9) * 7) % 5) * 0.06 });
  const deck = 1.72;
  c.solid('trim', join([box(0.3, 0.26, 27, 0.08).at(4.56, 1.42, -0.6).mirror(), box(0.24, 0.2, 27, 0.06).at(4.54, 0.7, -0.6).mirror(), box(8, 0.5, 0.3, 0.1).at(0, 1.5, 15.1)]), { last: 3 });
  // Hatch coaming, stowage rails, frames against shifting, bollards, winches.
  c.solid('rust', join([box(6.6, 0.34, 0.12, 0.02).at(0, deck + 0.14, 10.6), box(6.6, 0.34, 0.12, 0.02).at(0, deck + 0.14, -8.3), box(0.12, 0.34, 19, 0.02).at(3.24, deck + 0.14, 1.15).mirror(), box(0.14, 0.9, 0.2, 0.02).repeat('z', 3.16, 6).at(3.34, deck + 0.4, 1.15).mirror()], 0.02), { last: 3 });
  const bollard = join([rod('y', 0.17, 0.7, 0.03).at(0.3, 0.35, 0).mirror(), rod('y', 0.22, 0.07, 0.02).at(0.3, 0.68, 0).mirror(), box(1.2, 0.08, 0.5, 0.02)]);
  c.solid('iron', join([...[[-3.6, 12.6], [3.6, 12.6], [-3.7, -13.6], [3.7, -13.6], [-3.95, 4], [3.95, 4], [-3.95, -3], [3.95, -3]].map(([x, z]) => bollard.turn('y', Math.abs(z) < 9 ? 90 : 0).at(x, deck + 0.05, z)), rod('x', 0.42, 1.2, 0.03).at(0, deck + 0.62, 12.4), rod('x', 0.6, 0.07, 0.02).at(0.64, deck + 0.62, 12.4).mirror(), box(0.2, 0.9, 1.1, 0.03).at(0.86, deck + 0.4, 12.4).mirror(), box(0.8, 0.6, 0.7, 0.05).at(1.6, deck + 0.35, 12.5)]), { h: 0.8, last: 2 });
  const chain = Array.from({ length: 120 }, (_, i) => [((i * 0.0165) % 1.98) - 0.5 + (((i * 0.0165) % 1.98) > 1 ? 2 * (1 - ((i * 0.0165) % 1.98)) : 0), deck + 0.62 + Math.cos(i * 0.7) * 0.46, 12.4 + Math.sin(i * 0.7) * 0.46]);
  c.form('rope', tube(chain, 0.03, 5), { last: 1 });

  const [w, h, l] = [1.29, 2.62, 6.2];
  const stack = (list, mark) => containers(c, list.map(([i, j, k, tone]) => [(i - 0.5) * 2 * w, deck + 0.03 + j * h, 7.3 - k * l, 0, tone]), mark, { h: 0.62 });
  stack([[0, 0, 0, 0.1], [0, 1, 1, 0.12], [1, 0, 2, 0.08]], 'boxA');
  stack([[1, 0, 0, 0.3], [0, 0, 1, 0.34], [1, 2, 1, 0.31]], 'boxB');
  stack([[1, 0, 1, 0.55], [1, 1, 1, 0.8], [0, 0, 2, 0.58], [0, 1, 2, 0.78], [1, 1, 0, 0.95]], 'boxC');

  // Quarters and wheelhouse aft.
  const base = box(5.4, 2.5, 3.6, 0.07).at(0, deck + 1.25, -11);
  const upper = prism('x', [[-12.4, deck + 2.5], [-12.4, deck + 4.75], [-9.5, deck + 4.75], [-9.75, deck + 2.5]], 0.06).and(within(1.7), 0.06);
  const eyes = join([
    ...[-11.7, -10.75].map((z) => prism('x', [[z - 0.36, deck + 3.45], [z - 0.36, deck + 4.35], [z + 0.36, deck + 4.35], [z + 0.36, deck + 3.45]], 0.06).cut(within(1))),
    ...[-1.05, 0, 1.05].map((x) => prism('z', [[x - 0.46, deck + 3.45], [x + 0.46, deck + 3.45], [x + 0.46, deck + 4.35], [x - 0.46, deck + 4.35]], 0.06).and(ahead(-10.2))),
  ]);
  const ports = join([-12, -11, -10].map((z) => prism('x', [[z - 0.26, deck + 1.3], [z - 0.26, deck + 1.95], [z + 0.26, deck + 1.95], [z + 0.26, deck + 1.3]], 0.08))).cut(within(2));
  const doorway = prism('z', [[1.2, deck + 0.1], [2.0, deck + 0.1], [2.0, deck + 2.05], [1.2, deck + 2.05]], 0.08).and(ahead(-10));
  c.solid('cream', base.score([doorway], 0.008, 0.02).cut(ports, 0.012).add(upper.score([plane(0, 1, 0, deck + 3.3)], 0.008, 0.016).cut(upper.grow(-0.08).and(above(deck + 2.65))).cut(eyes, 0.012)), { h: 0.7, last: 3 });
  c.solid('glass', join([upper.grow(-0.03).shell(0.016).and(eyes.grow(0.025)), base.grow(-0.04).shell(0.016).and(ports.grow(0.025))]), { h: 0.9, last: 2 });
  c.solid('cabin', join([box(4.9, 1.0, 3.1).at(0, deck + 1.6, -11).and(ports.grow(0.1)).cut(within(2.4)), box(0.6, 0.04, 0.6, 0.01).at(0, deck + 4.66, -11)]), { last: 2 });
  c.solid('trim', join([sheet(eyes, 0.03).and(upper.grow(0.014).shell(0.07)), sheet(ports, 0.03).and(base.grow(0.02).shell(0.08))]), { h: 0.6, last: 1 });
  c.solid('iron', join([box(3.9, 0.1, 3.5, 0.04).at(0, deck + 4.82, -10.95), box(5.8, 0.09, 4.0, 0.03).at(0, deck + 2.52, -11)]), { last: 3 });
  people(c, [[0.4, deck + 2.66, -10.5]], { stand: true, capped: true, last: 2 });
  people(c, [[-3.7, deck, 9.2, 60], [3.4, deck, 11.6, -120]], { stand: true, capped: true, last: 2 });
  c.lamp('cabin', [0, deck + 4.4, -11], [0, -1, 0], { r: 0.4 });
  c.solid('paint', rod('y', 0.36, 1.9, 0.04).at(1.9, deck + 3.4, -12.3), { last: 3 });
  c.form('rust', move(spin(lathe([[0, 0], [0.11, 0], [0.11, 0.5], [0.09, 0.5], [0.09, 0.1], [0, 0.1]], 14), 'x', -90), 1.9, deck + 4.35, -12.3), { last: 2 });

  // Masts, flood lights over the load, rails, tyres.
  const iron = [rail([[2.6, deck + 2.56, -9.1], [2.6, deck + 2.56, -12.9], [-2.6, deck + 2.56, -12.9], [-2.6, deck + 2.56, -9.1]], 0.95), rail([[4.35, deck, -8.6], [4.35, deck, -14.4], [-4.35, deck, -14.4], [-4.35, deck, -8.6]], 1.0, { gap: 1.5 }), rail([[4.35, deck, 10.8], [4.35, deck + 0.1, 13.4], [3.4, deck + 0.2, 14.8], [-3.4, deck + 0.2, 14.8], [-4.35, deck + 0.1, 13.4], [-4.35, deck, 10.8]], 1.0, { gap: 1.5 }), tube([[0, deck + 4.8, -11.6], [0, deck + 8.2, -11.8]], [0.07, 0.035], 8), tube([[-0.9, deck + 6.6, -11.7], [0.9, deck + 6.6, -11.7]], 0.025, 6), tube([[-3.6, deck, 11.3], [-3.6, deck + 6.4, 11.3]], [0.08, 0.05], 8), tube([[-3.6, deck + 6.3, 11.3], [-2.9, deck + 6.5, 10.9]], 0.03, 6), tube([[1.3, deck + 4.8, -12], [1.32, deck + 7.4, -12.2]], [0.012, 0.003], 5)];
  c.form('iron', merge(iron), { last: 2 });
  const flood = (x, y, z, d, kind) => {
    c.form('trim', move(aim(lathe([[0, -0.16], [0.1, -0.14], [0.15, 0], [0.15, 0.05], [0.13, 0.05], [0.12, 0], [0, -0.03]], 20), d), x, y, z), { last: 1 });
    c.form('head', move(aim(lathe([[0.125, 0.014], [0, 0.04]], 18), d), x, y, z), { last: 3 });
    c.lamp(kind, [x + d[0] * 0.1, y + d[1] * 0.1, z + d[2] * 0.1], d, { r: 0.13 });
  };
  flood(-2.9, deck + 6.45, 10.85, [0.35, -0.75, -0.6], 'work');
  flood(0.8, deck + 5.05, -9.3, [0, -0.35, 1], 'work');
  lantern(c, 0, deck + 8.3, -11.8, { r: 0.1, kind: 'mast' });
  lantern(c, -3.6, deck + 6.5, 11.3, { r: 0.09, kind: 'mast' });
  lantern(c, -0.9, deck + 6.74, -11.7, { r: 0.08, coat: 'tail', kind: 'port' });
  lantern(c, 0.9, deck + 6.74, -11.7, { r: 0.08, coat: 'glow', kind: 'starboard' });
  lantern(c, 1.6, deck + 2.3, -9.1, { r: 0.08, kind: 'deck' });
  for (const [x, z] of [[2.72, -10.2], [-2.72, -11.6]]) c.form('amber', move(lifebuoy(0.38), x, deck + 1.1, z), { last: 2, tone: () => 0 });
  for (const z of [-12.5, -10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10, 12.5]) for (const s of [-1, 1]) {
    c.form('rubber', move(fender(0.5, 0.28), s * 4.72, 0.72, z), { last: 3 });
    c.form('rope', tube([[s * 4.76, 1.2, z], [s * 4.5, 1.85, z]], 0.016, 4), { last: 0 });
  }
  c.decal(ART.bargeName, [6, 1.02, 11.2], [-1, 0, 0], 2.6, 0.5, { both: true, last: 3, on: shell });
  c.decal(ART.bargeName, [0, 1.1, -17], [0, 0, 1], 3, 0.58, { last: 2, on: shell });
  c.decal(ART.hazard, [0, 1.72, 17], [0, 0, -1], 5, 0.26, { last: 2, on: shell });
  c.decal(ART.draught, [6, 0.4, 13.0], [-1, 0, 0], 0.17, 1.2, { both: true, last: 1, on: shell });
  return c;
}
