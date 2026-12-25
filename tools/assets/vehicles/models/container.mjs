/** A twenty-foot freight container, long side along z, its bottom centre at the origin. */
import { ART } from '../art.mjs';
import { bar, move, spin, tube } from '../forms.mjs';
import { merge } from '../mesh.mjs';
import { box, field, join } from '../sdf.mjs';

export const BOX = [2.438, 2.591, 6.058];
const [W, H, L] = BOX;
/** Height of a trapezoid corrugation along `v`, 0..1. */
const wave = (v, pitch) => `min(1.0, max(0.0, (abs(${v} - ${pitch} * floor(${v} / ${pitch} + 0.5)) - ${pitch * 0.17}) * ${1 / (pitch * 0.16)}))`;

/** Adds containers at places [x, y, z, yaw]; `mark` names their lettering. */
export function containers(c, places, mark, { h = 2.2 } = {}) {
  const wall = field((x, y, z) => `max(max(abs(${x}) - ${W / 2 - 0.018} + 0.034 * ${wave(z, 0.278)}, abs(${z}) - ${L / 2 - 0.02} + 0.03 * ${wave(x, 0.25)}), abs(${y} - ${H / 2}) - ${H / 2 - 0.03} + 0.018 * ${wave(z, 0.4)})`, 0.7);
  const doors = box(W - 0.2, H - 0.28, 0.05, 0.004).at(0, H / 2, -L / 2 + 0.035);
  const post = box(0.13, H - 0.01, 0.13, 0.012).at(W / 2 - 0.065, H / 2, L / 2 - 0.065).mirror().double();
  const beam = join([box(0.1, 0.13, L - 0.1, 0.012).at(W / 2 - 0.05, 0.085, 0).mirror(), box(0.07, 0.07, L - 0.1, 0.01).at(W / 2 - 0.035, H - 0.05, 0).mirror(), box(W - 0.1, 0.12, 0.09, 0.01).at(0, 0.08, L / 2 - 0.045).double(), box(W - 0.1, 0.09, 0.09, 0.01).at(0, H - 0.055, L / 2 - 0.045).double()]);
  const shoe = box(0.17, 0.12, 0.18, 0.01).cut(join([box(0.4, 0.05, 0.07, 0.02), box(0.06, 0.05, 0.4, 0.02), box(0.06, 0.4, 0.09, 0.02)]));
  const shoes = join([shoe.at(W / 2 - 0.083, 0.06, L / 2 - 0.09), shoe.at(W / 2 - 0.083, H - 0.06, L / 2 - 0.09)]).mirror().double();
  const seam = box(0.012, H - 0.3, 0.1).at(0, H / 2, -L / 2);
  c.solid('container', join([wall, doors.cut(seam), post, beam]), { h, copies: places, tone: (x, _y, z) => tint(places, x, z) });
  c.solid('container', shoes, { h: h * 0.8, last: 1, copies: places, tone: (x, _y, z) => tint(places, x, z) });
  const gear = [];
  for (const x of [-0.95, -0.38, 0.38, 0.95]) {
    gear.push(tube([[x, 0.12, -L / 2 - 0.015], [x, H - 0.12, -L / 2 - 0.015]], 0.017, 6));
    gear.push(move(bar(0.05, 0.035, 0.34, 0.006), 0, 0, 0));
    gear[gear.length - 1] = move(spin(gear[gear.length - 1], 'y', 90), x + 0.13, 0.95, -L / 2 - 0.035);
    for (const y of [0.18, 0.8, 1.7, H - 0.2]) gear.push(move(bar(0.1, 0.07, 0.05, 0.006), x, y, -L / 2 - 0.01));
  }
  for (const [x, y, z, yaw = 0] of places) {
    const put = (m) => move(spin(m, 'y', yaw), x, y, z);
    c.form('steel', put(merge(gear)), { last: 1 });
    const name = ART[mark];
    for (const s of [-1, 1]) {
      c.picture(name, 'decal', (m) => put(move(spin(m, 'y', 90 * s), s * (W / 2 - 0.012), 1.5, 0.3)), 3.1, 1.2, { last: 2 });
      c.picture(ART.boxCode, 'decal', (m) => put(move(spin(m, 'y', 90 * s), s * (W / 2 - 0.012), 2.12, -2.2 * s)), 0.9, 0.36, { last: 1 });
    }
    c.picture(ART.boxCode, 'decal', (m) => put(move(spin(m, 'y', 180), -0.62, 2.1, -L / 2 + 0.008)), 0.8, 0.32, { last: 1 });
  }
}
/** Each container's own number, 0..1, which picks its colour. */
const tint = (places, x, z) => {
  let [best, near] = [0, Infinity];
  places.forEach((p, i) => {
    const d = Math.hypot(p[0] - x, p[2] - z);
    if (d < near) [best, near] = [i, d];
  });
  const p = places[best];
  return p[4] ?? 0.5;
};
