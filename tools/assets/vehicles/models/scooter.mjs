/** A courier's scooter on its way: the one that stands parked in the streets, with lamps that shine. */
import { finish } from '../../props/shapes.mjs';
import { scooter as parked } from '../../props/vehicles.mjs';
import { ART } from '../art.mjs';
import { aim, lathe, move, spin } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { box, join, rod } from '../sdf.mjs';

const COATS = { lacquer: 'paint', carrier: 'paint2', rubber: 'rubber', zinc: 'steel', steel: 'iron', dark: 'trim', '#chrome': 'chrome', '#black': 'trim', '#white': 'cream', beam: 'head', glass: 'glass', '#red': 'tail', '#amber': 'amber' };

/** Corners that share place and normal become one, so that it can be thinned. */
function weld({ position, normal, index }) {
  const seen = new Map();
  const [p, n] = [[], []];
  const at = Array.from({ length: position.length / 3 }, (_, i) => {
    const key = [...position.subarray(i * 3, i * 3 + 3), ...normal.subarray(i * 3, i * 3 + 3)].map((v, c) => Math.round(v * (c < 3 ? 2e4 : 50))).join();
    if (!seen.has(key)) {
      seen.set(key, p.length / 3);
      p.push(...position.subarray(i * 3, i * 3 + 3));
      n.push(...normal.subarray(i * 3, i * 3 + 3));
    }
    return seen.get(key);
  });
  return { position: Float32Array.from(p), normal: Float32Array.from(n), uv: new Float32Array((p.length / 3) * 2), index: Uint32Array.from(index, (i) => at[i]) };
}
/** Without the stand, which is up. */
const stands = ([, y, z]) => y < 0.245 && z > -0.17 && z < -0.09;
const riding = (s) => ({ ...s, i: s.i.filter((_, k) => ![0, 1, 2].every((c) => { const v = s.i[k - (k % 3) + c] * 3; return stands([s.p[v], s.p[v + 1], s.p[v + 2]]); })) });

export function scooter(quick = 1) {
  const c = new Craft('scooter', [0.7, 1.3, 1.8], { h: 0.004, quick, deep: 0.1 });
  // What fills it, unseen: dirt and shade gather against this.
  c.solid('void', join([
    box(0.39, 0.3, 0.37, 0.03).at(0, 0.965, -0.68), box(0.3, 0.2, 0.56, 0.08).at(0, 0.57, -0.44), box(0.22, 0.05, 0.46, 0.02).at(0, 0.76, -0.34), box(0.34, 0.5, 0.03, 0.01).turn('x', 13).at(0, 0.6, 0.345), box(0.31, 0.05, 0.36, 0.02).at(0, 0.285, 0.1),
    ...[0.63, -0.57].map((z) => rod('x', 0.2, 0.06, 0.01).at(0, 0.225, z)),
  ]), { last: 0 });
  parked().forEach(([matter, shape, crease], i) => {
    // The second piece of lacquer is what is printed on it.
    if (i !== 1) c.form(COATS[matter], weld(finish(matter === 'dark' ? riding(shape) : shape, 1, crease)), { last: 3, whole: 1 });
  });
  const back = (m) => spin(m, 'y', 180);
  c.picture(ART.plateB, 'decal', (m) => move(back(m), 0, 0.485, -0.9375), 0.2, 0.06, { last: 1 });
  c.picture(ART.parcel, 'decal', (m) => move(back(m), 0, 0.94, -0.8875), 0.3, 0.2, { last: 2 });
  for (const s of [-1, 1]) c.picture(ART.parcel, 'decal', (m) => move(spin(m, 'y', s * 90), s * 0.2125, 0.94, -0.68), 0.3, 0.2, { last: 2 });
  c.form('head', move(aim(lathe([[0.066, 0.001], [0, 0.012]], 24), [0, -0.07, 1]), 0, 0.965, 0.497), { last: 3 });
  c.lamp('head', [0, 0.965, 0.519], [0, -0.12, 1], { r: 0.06 });
  c.lamp('tail', [0, 0.68, -0.9], [0, 0, -1], { r: 0.05 });
  return c;
}
