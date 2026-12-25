/** Advertising airship, sixty metres: patched envelope over its gores, screens on trusses, a lit gondola, four ducted engines. */
import { ART } from '../art.mjs';
import { aim, lathe, move, spin, surface, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { fan, lantern, people } from '../parts.mjs';
import { ahead, box, curve, field, join, limb, plane, prism, sheet, within } from '../sdf.mjs';

const [HALF, R, GORES] = [30, 8.2, 20];

export function airship(quick = 1) {
  const c = new Craft('airship', [22, 9.5, 61], { h: 0.05, quick, deep: 14.5 });
  // Fuller ahead than behind.
  const radius = (z) => {
    const t = z > 6 ? (z - 6) / (HALF - 6) : (6 - z) / (HALF + 6);
    return R * (1 - Math.min(1, t) ** (z > 6 ? 2.3 : 1.9)) ** 0.62;
  };
  const point = (u, v) => {
    // Rings crowd towards the ends, where the outline turns fastest.
    const z = -HALF + 2 * HALF * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, v))));
    const a = u * 2 * Math.PI;
    const puff = Math.abs(Math.sin((a * GORES) / 2)) * 0.012 + Math.abs(Math.sin(((z + HALF) / 60) * Math.PI * 9)) * 0.006;
    const r = radius(z) * (0.984 + puff);
    return [-Math.cos(a) * r, Math.sin(a) * r, z];
  };
  c.form('envelope', surface(point, GORES * 8, 108), { last: 3, tone: (x, y, z) => ((Math.floor((Math.atan2(y, x) / (2 * Math.PI)) * GORES + 40) * 7 + Math.floor(((z + HALF) / 60) * 9) * 3) % 11) / 11 });
  const battens = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * 2 * Math.PI;
    return tube([22.5, 25, 27, 28.6, 29.7].map((z) => [Math.cos(a) * (radius(z) + 0.05), Math.sin(a) * (radius(z) + 0.05), z]), 0.07, 5);
  });
  c.form('iron', merge([...battens, move(lathe([[1.5, -0.5], [1.55, -0.3], [1.1, 0.3], [0.35, 0.55], [0.3, 1.0], [0, 1.05]], 20), 0, 0, 29.6)]), { last: 2 });

  // Fins with rudders, braced by wires.
  const chord = curve([[7, 0.42], [11, 0.2]], 0.3);
  const fin = prism('x', [[-28.6, 3.0], [-28.8, 11.0, 0.8], [-25.4, 11.3, 0.8], [-18.5, 5.6]], 0).and(field((x, y) => `abs(${x}) - ${chord(y)} * 0.7`), 0.12);
  const parts = fin.score([field((_x, y, z) => `${z} + 26.6 - 0.05 * ${y}`), plane(0, 1, 0, 7.2), plane(0, 1, 0, 9.2)], 0.03, 0.08);
  for (const a of [45, 135, 225, 315]) c.solid('envelope', parts.turn('z', a), { h: 1.7, last: 3, tone: () => 0.2 });
  const wires = [45, 135, 225, 315].flatMap((d) => {
    const a = (d * Math.PI) / 180;
    const at = (r, z, t = 0) => [-Math.sin(a + t) * r, Math.cos(a + t) * r, z];
    return [tube([at(10.4, -24.5), at(radius(-19), -19, 0.6)], 0.02, 4), tube([at(10.4, -24.5), at(radius(-19), -19, -0.6)], 0.02, 4)];
  });
  c.form('iron', merge(wires), { last: 1 });

  // Gondola.
  const y0 = -8.35;
  const pod = prism('x', [[-6.4, y0 + 0.6, 0.2], [-5.6, y0 - 2.1, 0.5], [6.0, y0 - 2.3, 0.6], [8.2, y0 - 1.1, 0.7], [7.6, y0 + 0.8, 0.2]], 0).and(within(1.55), 0.3);
  const eyes = join([
    ...Array.from({ length: 8 }, (_, i) => prism('x', [[-4.7 + i * 1.25, y0 - 1.5], [-4.7 + i * 1.25, y0 - 0.55], [-3.75 + i * 1.25, y0 - 0.55], [-3.75 + i * 1.25, y0 - 1.5]], 0.12)),
    prism('x', [[5.5, y0 - 1.75], [5.5, y0 - 0.45], [7.0, y0 - 0.45], [7.35, y0 - 1.05], [6.4, y0 - 1.75]], 0.12),
  ]).cut(within(0.8)).add(prism('z', [[-1.1, y0 - 1.6], [-0.08, y0 - 1.6], [-0.08, y0 - 0.3], [-1.1, y0 - 0.3]], 0.12).mirror().and(ahead(6)));
  c.solid('paint2', pod.score([-3, 0, 3, 5.2].map((z) => plane(0, 0, 1, z)), 0.012, 0.03).cut(pod.grow(-0.1)).cut(eyes, 0.02), { h: 0.55, last: 3 });
  c.solid('glass', pod.grow(-0.05).shell(0.02).and(eyes.grow(0.03)), { h: 0.7, last: 2 });
  c.solid('trim', sheet(eyes, 0.045).and(pod.grow(0.02).shell(0.09)), { h: 0.5, last: 1 });
  c.solid('cabin', box(0.4, 0.05, 10, 0.02).at(0, y0 - 0.2, 0).add(box(0.6, 0.05, 0.6, 0.02).at(0, y0 - 0.2, 6)), { h: 0.6, last: 2 });
  c.solid('cloth', join([box(2.6, 0.1, 11.5).at(0, y0 - 2.0, 0), box(2.2, 0.8, 0.6, 0.1).at(0, y0 - 1.65, 6.4)]), { last: 1 });
  people(c, [[-0.5, y0 - 1.95, 5.6], [0.6, y0 - 1.95, 5.5], [0.9, y0 - 1.95, 0.4, 90], [-0.9, y0 - 1.95, -2.7, -80]], { stand: true, capped: true, last: 1 });
  c.lamp('cabin', [0, y0 - 0.6, 2], [0, -1, 0], { r: 1 });
  c.solid('iron', join([-4, 0, 4].flatMap((z) => [limb([1.4, y0 - 0.2, z], [2.6, y0 + 1.2, z - 0.8], 0.06), limb([1.4, y0 - 0.2, z], [2.6, y0 + 1.2, z + 0.8], 0.06)])).mirror(), { h: 0.7, last: 2 });

  // Screens: 21 × 7.5 m a side, tilted down towards the streets, on a truss with catwalk and cables.
  const [sw, sh, sx, sy, sz] = [21, 7.5, 9.25, -2.6, 1.5];
  const tilt = 14;
  const place = (m, s) => move(spin(spin(m, 'x', tilt), 'y', 90 * s), sx * s, sy, sz);
  const frame = [];
  for (const y of [-0.5, 0.5]) frame.push(tube([[-sw / 2 - 0.2, y * (sh + 0.5), 0], [sw / 2 + 0.2, y * (sh + 0.5), 0]], 0.13, 6), tube([[-sw / 2, y * (sh + 0.1), -0.9], [sw / 2, y * (sh + 0.1), -0.9]], 0.08, 6));
  for (let i = 0; i <= 14; i++) {
    const x = -sw / 2 + (i / 14) * sw;
    frame.push(tube([[x, -sh / 2 - 0.1, -0.9], [x, sh / 2 + 0.1, -0.9]], 0.05, 5));
    if (i) frame.push(tube([[x - sw / 14, i % 2 ? -sh / 2 : sh / 2, -0.9], [x, i % 2 ? sh / 2 : -sh / 2, -0.9]], 0.035, 4));
    for (const y of [-0.5, 0.5]) frame.push(tube([[x, y * (sh + 0.1), -0.9], [x, y * (sh + 0.4), 0]], 0.04, 4));
  }
  for (const x of [-9, -4.5, 0, 4.5, 9]) frame.push(tube([[x, sh / 2, -0.9], [x, sh / 2 + 0.4, -2.6]], 0.07, 5), tube([[x, -sh / 2, -0.9], [x, -sh / 2 + 1.2, -4.2]], 0.07, 5));
  const back = surface((u, v) => [(0.5 - u) * sw, (v - 0.5) * sh, -0.35], 14, 5);
  const screen = surface((u, v) => [(u - 0.5) * sw, (v - 0.5) * sh, 0], 28, 10);
  const rim = merge([[0, sh / 2 + 0.12, sw + 0.5, 0.24], [0, -sh / 2 - 0.12, sw + 0.5, 0.24]].map(([x, y, w]) => surface((u, v) => [x + (u - 0.5) * w, y + (v - 0.5) * 0.24, 0.05], 1, 1)));
  for (const s of [-1, 1]) {
    c.form('screen', place(screen, s), { last: 3 });
    c.form('trim', place(back, s), { last: 3 });
    c.form('trim', place(rim, s), { last: 3 });
    c.form('iron', place(merge(frame), s), { last: 2 });
    c.lamp('screen', [sx * s, sy, sz], [Math.cos((tilt * Math.PI) / 180) * s, -Math.sin((tilt * Math.PI) / 180), 0], { r: sh / 2, wide: sw });
  }

  // Engines on outriggers, turned forward.
  for (const [x, y, z] of [[7.4, -8.0, 14.5], [7.4, -8.0, -13.5]]) {
    const one = { pieces: [], lamp() {}, form(coat, m, o) { this.pieces.push([coat, m, o]); } };
    fan(one, 0, 0, 0, 1.5, 1.1, { coat: 'paint2', both: false });
    for (const [coat, m, o] of one.pieces) c.form(coat, move(spin(m, 'x', 90), x, y, z), { ...o, both: true });
    c.form('iron', merge([tube([[x - 1.2, y + 0.8, z], [4.4, -5.6, z + 0.6]], 0.14, 7), tube([[x - 1.2, y + 0.8, z], [4.4, -5.6, z - 0.9]], 0.14, 7), tube([[x, y + 1.6, z], [6.0, -4.6, z]], 0.09, 6)]), { both: true, last: 2 });
    c.lamp('jet', [x, y, z - 0.8], [0, 0, -1], { both: true, r: 1 });
  }

  // Aerials, drop lines, lamps.
  const spikes = [];
  for (const [x, z, l] of [[0.3, 8, 3.6], [-0.4, 6.6, 2.6], [0.6, 4.5, 4.4], [-0.6, -5.6, 3.2], [0.2, -6.2, 5.0], [0.9, 2.4, 2.2]]) spikes.push(tube([[x, y0 - 2.1, z], [x, y0 - 2.1 - l, z]], [0.04, 0.012], 5), tube([[x - 0.4, y0 - 2.1 - l * 0.6, z], [x + 0.4, y0 - 2.1 - l * 0.6, z]], 0.012, 4));
  for (const z of [-24, -16, 12, 22]) spikes.push(tube([[0, radius(z) * 0.99, z], [0, radius(z) + 1.6, z - 0.2]], [0.05, 0.015], 5));
  c.form('iron', merge(spikes), { last: 1 });
  c.form('rope', merge([tube([[0, -2, 29.8], [0.4, -8, 29.2], [0.2, -13.5, 28.2]], 0.03, 5), tube([[-1, -7.2, -20], [-1.3, -13, -20.6]], 0.03, 5)]), { last: 1 });
  const flood = (x, y, z, d) => {
    c.form('trim', move(aim(lathe([[0, -0.42], [0.26, -0.38], [0.38, 0], [0.38, 0.12], [0.33, 0.12], [0.31, 0], [0, -0.08]], 22), d), x, y, z), { both: true, last: 2 });
    c.form('head', move(aim(lathe([[0.32, 0.04], [0, 0.1]], 20), d), x, y, z), { both: true, last: 3 });
    c.lamp('beam', [x, y, z], d, { both: true, r: 0.33 });
  };
  flood(1.1, y0 - 2.6, 6.6, [0.3, -1, 0.7]);
  flood(1.1, y0 - 2.5, -4.6, [0.25, -1, -0.5]);
  for (const [x, y, z, coat, kind] of [[0, R + 0.15, 6, 'beacon', 'beacon'], [0, -R - 2.55, 2, 'beacon', 'beacon'], [0, 0.4, -30.3, 'head', 'stern']]) {
    c.form(coat, move(spin(lathe([[0, -0.16], [0.14, -0.14], [0.16, 0.05], [0, 0.18]], 14), 'x', -90), x, y, z), { last: 3 });
    c.lamp(kind, [x, y, z], [0, Math.sign(y) || 1, 0], { r: 0.16 });
  }
  lantern(c, -10.4, -7.6, 1.5, { r: 0.16, coat: 'tail', kind: 'port' });
  lantern(c, 10.4, -7.6, 1.5, { r: 0.16, coat: 'glow', kind: 'starboard' });
  // Lettering on the cloth.
  const skin = field((x, y, z) => `(sqrt(${x} * ${x} + ${y} * ${y} + 0.0001) - ${curve(Array.from({ length: 25 }, (_, i) => [-29 + i * 2.4, radius(-29 + i * 2.4) * 0.993]), 0.6)(z)}) * 0.8`);
  c.decal(ART.shipCode, [14, 4.2, -15.5], [-1, -0.45, 0], 7.5, 3, { both: true, last: 3, on: skin, lift: 0.04 });
  c.decal(ART.shipName, [14, 5.2, 9], [-1, -0.55, 0], 14, 2, { both: true, last: 3, on: skin, lift: 0.04 });
  return c;
}
