/** Harbour rowing boat, just under four metres: four planks a side, thwarts, a pair of oars. */
import { lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { ahead, behind, below, box, field, join, rod } from '../sdf.mjs';
import { hull } from './hull.mjs';

const upright = (m) => spin(m, 'x', -90);

export function rowboat(quick = 1) {
  const c = new Craft('rowboat', [1.6, 0.9, 4], { h: 0.0075, quick, deep: 0.3 });
  const bow = field((_x, y, z) => `${z} - 1.86 - 0.34 * (${y} - 0.3)`, 0.94);
  const stern = field((_x, y, z) => `-1.86 - ${z} - 0.16 * (${y} - 0.3)`, 0.98);
  const lines = hull({
    plan: [[-1.95, 0.5], [-1.1, 0.66], [0, 0.71], [0.9, 0.58], [1.55, 0.32], [2, 0.05]],
    sheer: [[-1.95, 0.46], [-0.7, 0.36], [0.5, 0.38], [1.3, 0.47], [2, 0.62]],
    keel: [[-1.95, -0.03], [-1, -0.13], [0.9, -0.13], [1.7, 0], [2, 0.16]],
    section: [[0, 0.46], [0.25, 0.7], [0.6, 0.92], [1, 1.02]],
    depth: 0.5, ends: [bow, stern], slope: 0.85,
  });
  const strakes = [0.11, 0.22, 0.33].map((d) => lines.under(d));
  const open = lines.body.grow(-0.026).add(lines.skin.grow(-0.026).and(ahead(-1.82)).and(behind(1.84)).and(lines.under(0.05).not())).cut(below(0.085));
  const planks = lines.body.score(strakes, 0.004, 0.009, 0.002).cut(open, 0.004);
  const tone = (_x, y, z) => 0.35 + (Math.floor((y - lines.sheer(z)) / 0.11 + 40) % 3) * 0.13;
  c.solid('wood', planks.and(lines.under(0.11)), { tone }).solid('paint', planks.and(lines.over(0.11)), { tone: () => 0.5 });
  c.solid('wood', join([
    lines.belt(-0.02, 0.03, 0.02, 0.008), box(0.06, 0.06, 1.1, 0.01).at(0, 0.03, -1.35).and(below(0.05)),
    ...[[-1.55, 0.3, 0.5], [-0.35, 0.29, 0.22], [0.75, 0.31, 0.2]].map(([z, y, l]) => box(1.6, 0.028, l, 0.006).at(0, y, z).and(lines.skin.grow(-0.012))),
    box(0.5, 0.03, 0.4, 0.006).at(0, 0.44, 1.6).and(lines.skin.grow(-0.012)),
  ]), { last: 2, tone: () => 0.65 });
  // Bottom boards and ribs.
  c.solid('wood', join([...[-0.36, -0.12, 0.12, 0.36].map((x) => box(0.21, 0.022, 2.7, 0.005).at(x, 0.105, -0.2)), ...[-1.2, -0.8, 0, 0.35, 1.15].map((z) => lines.skin.grow(-0.02).shell(0.022).and(field((_x, _y, w) => `abs(${w} - ${z}) - 0.018`, 1)).and(lines.under(0.03)).cut(below(0.085)))]).and(lines.skin.grow(-0.018)), { last: 1, tone: (x) => 0.3 + ((Math.floor(x / 0.24 + 20) * 7) % 5) * 0.1 });

  for (const s of [-1, 1]) {
    // Oars, laid along the thwarts, and what holds them when they are used.
    c.form('wood', tube([[s * 0.2, 0.35, -1.35], [s * 0.3, 0.345, 0.95]], 0.021, 7), { last: 1, tone: () => 0.85 });
    c.solid('wood', box(0.13, 0.016, 0.56, 0.006).turn('y', s * 2.5).at(s * 0.312, 0.345, 1.18), { last: 1, tone: () => 0.85 });
    c.solid('iron', join([rod('y', 0.012, 0.12, 0.003).at(s * 0.7, 0.42, -0.02), box(0.05, 0.02, 0.1, 0.005).at(s * 0.7, 0.375, 0.02)]), { last: 0 });
  }
  const coil = Array.from({ length: 40 }, (_, i) => [Math.cos(i * 0.55) * (0.12 - (i % 12) * 0.003), 0.462 + i * 0.0012, 1.52 + Math.sin(i * 0.55) * (0.12 - (i % 12) * 0.003)]);
  c.form('rope', tube(coil, 0.01, 5), { last: 0 });
  c.solid('iron', rod('y', 0.018, 0.1, 0.005).at(0, 0.5, 1.72), { last: 1 });
  c.form('iron', move(upright(lathe([[0, 0], [0.1, 0], [0.13, 0.2], [0.125, 0.2], [0.095, 0.012], [0, 0.012]], 18)), -0.28, 0.12, -0.95), { last: 1 });
  return c;
}
