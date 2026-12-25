/** Two unmanned craft about a metre across: a parcel carrier with six arms, and a shrouded watcher with a camera eye. */
import { ART } from '../art.mjs';
import { bar, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { above, ball, below, box, join, limb, plane, ring, rod, sheet } from '../sdf.mjs';

/** Two-bladed rotor seen as the disc it sweeps. */
function rotor(c, x, y, z, r) {
  const disc = spin(lathe([[r, 0], [r * 0.1, 0]], 32), 'x', -90);
  for (let i = 0; i < disc.position.length / 3; i++) [disc.uv[i * 2], disc.uv[i * 2 + 1]] = [disc.position[i * 3] / r, disc.position[i * 3 + 2] / r];
  const under = { ...disc, normal: disc.normal.map((v) => -v), index: disc.index.map((_, i, a) => a[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) };
  c.form('spin', move(disc, x, y, z), { last: 2 });
  c.form('spin', move(under, x, y - 0.0005, z), { last: 2 });
}

export function courier(quick = 1) {
  const c = new Craft('courier', [1.25, 0.72, 1.25], { h: 0.0021, quick });
  const top = 0.52;
  c.solid('trim', join([box(0.2, 0.012, 0.26, 0.004).at(0, top + 0.035, 0), box(0.2, 0.012, 0.26, 0.004).at(0, top - 0.035, 0), box(0.1, 0.05, 0.2, 0.012).at(0, top, 0)]), { last: 3 });
  c.solid('paint', join([box(0.13, 0.07, 0.22, 0.03).at(0, top + 0.07, 0), ball(0.055, 1, 0.5, 1).at(0, top + 0.115, -0.05)], 0.02).score([plane(0, 1, 0, top + 0.065)], 0.0015, 0.004, 0.001), { last: 3 });
  c.solid('cloth', join([box(0.08, 0.05, 0.17, 0.008).at(0, top - 0.068, 0)]), { last: 1, tone: () => 0.1 });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * 2 * Math.PI;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const [ax, az] = [x * 0.46, z * 0.46];
    c.form('trim', tube([[x * 0.09, top, z * 0.09], [ax, top + 0.015, az]], 0.0115, 8), { last: 2 });
    c.form('steel', move(spin(lathe([[0, -0.03], [0.016, -0.03], [0.019, -0.02], [0.019, 0.012], [0.012, 0.02], [0.005, 0.034], [0, 0.034]], 18), 'x', -90), ax, top + 0.036, az), { last: 1 });
    c.form('iron', move(spin(bar(0.03, 0.02, 0.05, 0.003), 'y', (a * 180) / Math.PI), ax * 0.24, top, az * 0.24), { last: 0 });
    c.form('rubber', tube([[x * 0.12, top + 0.014, z * 0.12], [x * 0.3, top + 0.026, z * 0.3], [ax * 0.95, top + 0.024, az * 0.95]], 0.0028, 4), { last: 0 });
    rotor(c, ax, top + 0.072, az, 0.19);
    c.form(z > 0 ? 'head' : 'tail', move(spin(lathe([[0, 0], [0.009, 0], [0.009, 0.008], [0, 0.012]], 10), 'x', 90), ax, top - 0.004, az), { last: 3 });
  }
  // Skids, load, straps, camera.
  for (const s of [-1, 1]) c.form('trim', merge([tube([[0.08 * s, top - 0.03, 0.09], [0.25 * s, 0.05, 0.13]], 0.007, 6), tube([[0.08 * s, top - 0.03, -0.09], [0.25 * s, 0.05, -0.13]], 0.007, 6), tube([[0.255 * s, 0.045, 0.27], [0.255 * s, 0.035, 0.22], [0.255 * s, 0.035, -0.22], [0.255 * s, 0.045, -0.27]], 0.009, 6)]), { last: 2 });
  c.solid('wood', box(0.3, 0.22, 0.36, 0.006).at(0, 0.25, 0), { last: 3, tone: () => 1 });
  c.solid('trim', join([box(0.307, 0.227, 0.022, 0.003).at(0, 0.25, 0.09), box(0.307, 0.227, 0.022, 0.003).at(0, 0.25, -0.09), box(0.1, 0.05, 0.24, 0.008).at(0, 0.385, 0)]), { last: 1 });
  c.solid('iron', join([ball(0.032).at(0, 0.43, 0.15), box(0.02, 0.05, 0.02, 0.003).at(0, 0.465, 0.145)], 0.004), { last: 1 });
  c.form('glass', move(lathe([[0.014, 0], [0.01, 0.004], [0, 0.006]], 12), 0, 0.428, 0.178), { last: 0 });
  c.solid('beacon', rod('y', 0.014, 0.02, 0.005).at(0, top + 0.15, -0.05), { last: 3 });
  c.form('iron', tube([[0.04, top + 0.1, -0.08], [0.045, top + 0.26, -0.1]], [0.003, 0.0015], 5), { last: 0 });
  c.picture(ART.parcel, 'decal', (m) => move(spin(m, 'y', 90), 0.1512, 0.25, 0.0), 0.15, 0.1, { last: 1 });
  c.decal(ART.droneCode, [0.3, top + 0.075, 0], [-1, 0, 0], 0.1, 0.035, { both: true, lift: 0.0006 });
  c.lamp('beacon', [0, top + 0.17, -0.05], [0, 1, 0], { r: 0.015 });
  c.lamp('search', [0, 0.42, 0.18], [0, -0.7, 0.7], { r: 0.02 });
  return c;
}

export function watcher(quick = 1) {
  const c = new Craft('watcher', [0.95, 0.42, 0.95], { h: 0.0018, quick });
  const y = 0.2;
  const at = [[0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25]];
  const ducts = join(at.map(([x, z]) => rod('y', 0.205, 0.07, 0.018).at(x, y, z)), 0.03);
  const core = join([box(0.17, 0.09, 0.4, 0.04).at(0, y + 0.01, 0), limb([0, y + 0.03, -0.12], [0, y + 0.035, 0.12], 0.055)], 0.03);
  const bores = join(at.map(([x, z]) => rod('y', 0.18, 0.4).at(x, y, z)));
  c.solid('paint', ducts.fuse(0.03, core).score([plane(1, 0, 0, 0.09), plane(-1, 0, 0, 0.09), plane(0, 0, 1, 0).and(above(y + 0.04)), plane(0, 1, 0, y + 0.002)], 0.0012, 0.004, 0.0008).cut(bores, 0.004), { last: 3 });
  c.solid('trim', join([...at.map(([x, z]) => ring('y', 0.207, 0.005).at(x, y, z)), box(0.13, 0.02, 0.3, 0.008).at(0, y - 0.05, 0)]), { last: 1 });
  for (const [x, z] of at) {
    c.form('trim', merge([0, 1, 2].map((k) => tube([[Math.cos(k * 2.094) * 0.182, -0.018, Math.sin(k * 2.094) * 0.182], [0, -0.018, 0]], 0.0045, 5)).map((m) => move(m, x, y, z))), { last: 1 });
    c.form('steel', move(spin(lathe([[0, -0.026], [0.02, -0.026], [0.022, 0.006], [0.012, 0.02], [0, 0.024]], 18), 'x', -90), x, y, z), { last: 1 });
    rotor(c, x, y + 0.016, z, 0.176);
  }
  // Eye under the nose.
  c.solid('iron', join([ball(0.058).at(0, y - 0.09, 0.13), sheet(box(0.11, 0.1, 0.05, 0.02), 0.004).and(below(0.0)).at(0, y - 0.06, 0.13)], 0.006).cut(rod('z', 0.028, 0.1).at(0, y - 0.095, 0.2)), { last: 2 });
  c.form('head', move(lathe([[0.026, 0], [0.018, 0.006], [0, 0.009]], 16), 0, y - 0.095, 0.165), { last: 2 });
  c.solid('strobe', box(0.024, 0.014, 0.06, 0.005).at(0.045, y + 0.09, -0.04).mirror(), { last: 3 });
  c.solid('tail', box(0.08, 0.012, 0.01, 0.003).at(0, y + 0.02, -0.2), { last: 3 });
  c.form('iron', tube([[0.02, y + 0.08, -0.12], [0.024, y + 0.24, -0.15]], [0.003, 0.0012], 5), { last: 0 });
  c.decal(ART.policeSide, [0, y + 0.3, 0.09], [0, -1, 0], 0.13, 0.027, { up: [0, 0, 1], lift: 0.0006, last: 1 });
  c.lamp('search', [0, y - 0.1, 0.18], [0, -0.6, 0.8], { r: 0.03 });
  c.lamp('strobe', [0.045, y + 0.1, -0.04], [0, 1, 0], { both: true, r: 0.02 });
  return c;
}
