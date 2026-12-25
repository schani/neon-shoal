/** Things several vehicles share: wheels, seats, people, thrusters, rotors, rails, fenders. */
import { bolt, lathe, move, spin, tube } from './forms.mjs';
import { merge } from './mesh.mjs';
import { ball, below, box, join, limb } from './sdf.mjs';

/** Tyre and rim facing +x, drawn up into the body in flight. */
export function wheel(c, x, y, z, r, w, both = true) {
  const t = w / 2;
  const tyre = spin(lathe([[r * 0.66, -t * 0.9], [r * 0.9, -t], [r * 0.985, -t * 0.72], [r, -t * 0.3], [r, t * 0.3], [r * 0.985, t * 0.72], [r * 0.9, t], [r * 0.66, t * 0.9]], 40), 'y', 90);
  const rim = spin(lathe([[r * 0.67, -t * 0.9], [r * 0.67, t * 0.95], [r * 0.63, t * 0.95], [r * 0.6, t * 0.5], [r * 0.3, t * 0.25], [r * 0.26, t * 0.6], [r * 0.12, t * 0.66], [0, t * 0.66]], 32), 'y', 90);
  c.form('rubber', move(tyre, x, y, z), { both, last: 2, gear: true });
  c.form('steel', move(rim, x, y, z), { both, last: 2, gear: true });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.2832;
    c.form('iron', move(spin(bolt(0.014, 0.012), 'y', 90), x + t * 0.3, y + Math.cos(a) * r * 0.2, z + Math.sin(a) * r * 0.2), { both, last: 0, gear: true });
  }
}

/** Seat facing +z with its cushion at y = 0. */
export const seat = (w = 0.5) =>
  join([
    box(w, 0.13, 0.5, 0.05),
    box(w * 0.96, 0.62, 0.13, 0.05).turn('x', -14).at(0, 0.34, -0.29),
    box(w * 0.5, 0.17, 0.09, 0.035).turn('x', -10).at(0, 0.73, -0.39),
  ], 0.02);

/** `hand` and `grip`: where the right and the left hand are, [out, up, ahead]. */
const upper = (hand, grip) => [
  limb([0, 0.05, -0.02], [0, 0.34, -0.1], 0.135, 0.15),
  limb([-0.17, 0.42, -0.1], [0.17, 0.42, -0.1], 0.072),
  limb([0, 0.44, -0.1], [0, 0.53, -0.08], 0.075, 0.06),
  ...[[-1, hand], [1, grip]].flatMap(([s, [x, y, z]]) => {
    const elbow = y > 0.5 ? [0.3 * s, 0.5, 0.04] : [0.26 * s, 0.16, 0.0];
    return [limb([0.2 * s, 0.41, -0.1], elbow, 0.055, 0.045), limb(elbow, [x * s, y, z], 0.045, 0.036)];
  }),
];
const skull = join([
  ball(0.092, 0.84, 1, 1.03).at(0, 0.682, -0.06),
  ball(0.062, 0.92, 1.05, 1.1).at(0, 0.61, -0.022),
  limb([-0.03, 0.679, 0.022], [0.03, 0.679, 0.022], 0.0145),
  ball(0.021).at(0.041, 0.637, 0.006).mirror(),
  ball(0.0165).at(0, 0.571, 0.027),
], 0.018).cut(ball(0.0135, 1.35, 0.9, 1).at(0.031, 0.659, 0.045).mirror(), 0.007);
const face = join([
  skull,
  limb([0, 0.67, 0.032], [0, 0.637, 0.053], 0.0055, 0.0085),
  ball(0.0065).at(0.0095, 0.633, 0.043).mirror(),
  limb([-0.015, 0.6075, 0.0375], [0.015, 0.6075, 0.0375], 0.0065),
  limb([-0.011, 0.596, 0.0355], [0.011, 0.596, 0.0355], 0.006),
  ball(0.0115).at(0.031, 0.659, 0.0265).mirror(),
], 0.006);
const head = (hand, grip) => join([face, limb([0, 0.6, -0.06], [0, 0.52, -0.08], 0.052), ball(0.017, 0.5, 1.5, 0.95).at(0.077, 0.652, -0.055).mirror(), ball(0.036).at(-hand[0], hand[1], hand[2] + 0.03), ball(0.036).at(grip[0], grip[1], grip[2] + 0.03)], 0.012);
const cap = join([ball(0.105, 0.86, 0.75, 1).at(0, 0.71, -0.05).cut(below(0.7)), box(0.15, 0.012, 0.09, 0.005).at(0, 0.705, 0.065)], 0.01);
const hair = ball(0.104, 0.86, 1.1, 1.02).at(0, 0.675, -0.062).cut(box(0.3, 0.2, 0.2, 0.03).at(0, 0.6, 0.075)).cut(below(0.6));

/** People sitting (hips at the origin) or standing (feet at the origin), facing +z, at places [x, y, z, yaw]. */
export function people(c, places, { stand = false, capped = false, hand = stand ? [0.24, -0.02, 0.05] : [0.12, 0.06, 0.25], grip = hand, last = 1 } = {}) {
  const legs = stand
    ? [-1, 1].flatMap((s) => [limb([0.09 * s, 0, 0], [0.1 * s, -0.44, 0.02], 0.085, 0.06), limb([0.1 * s, -0.44, 0.02], [0.1 * s, -0.86, -0.02], 0.06, 0.045), box(0.09, 0.07, 0.25, 0.03).at(0.1 * s, -0.89, 0.04)])
    : [-1, 1].flatMap((s) => [limb([0.09 * s, 0.02, 0], [0.11 * s, 0.06, 0.42], 0.085, 0.065), limb([0.11 * s, 0.06, 0.42], [0.11 * s, -0.36, 0.46], 0.06, 0.045), box(0.09, 0.07, 0.24, 0.03).at(0.11 * s, -0.4, 0.52)]);
  const lift = stand ? 0.925 : 0;
  const copies = places.map(([x, y, z, yaw = 0]) => [x, y + lift, z, yaw]);
  const tone = (_x, _y, _z, i) => (Math.abs(Math.sin(places[i][0] * 12.9 + places[i][2] * 7.3 + i)) * 43.7) % 1;
  const h = Math.max(0.45, 0.008 / (c.h / c.quick));
  c.solid('cloth', join([...upper(hand, grip), ...legs], 0.05), { h: h * 1.4, last, blunt: 2, copies, tone });
  c.solid('skin', head(hand, grip), { h, last, blunt: 2, copies, tone });
  c.solid('cloth', capped ? cap : hair, { h, last, blunt: 2, copies, tone: () => (capped ? 0.5 : 0) });
}

/** Nozzle blowing towards −z: outer radius `r`, body `l` long. */
export function jet(c, x, y, z, r, l, { both = true, coat = 'iron', down } = {}) {
  const i = r * 0.8;
  const put = (m) => move(down === undefined ? m : spin(m, 'x', down - 90), x, y, z);
  const shell = lathe([[0, l * 0.5], [i * 0.94, l * 0.5], [i, l * 0.2], [i, 0], [r * 0.93, 0], [r, l * 0.06], [r * 1.02, l * 0.3], [r * 0.9, l]], 28);
  c.form(coat, put(shell), { both, last: 3 });
  c.form('glow', put(move(spin(lathe([[i * 0.9, 0], [0, 0.004]], 20), 'y', 180), 0, 0, l * 0.47)), { both, last: 3 });
  const vanes = [0, 1, 2, 3].map((k) => {
    const a = (k / 4) * Math.PI;
    return tube([[Math.cos(a) * i, Math.sin(a) * i, l * 0.26], [-Math.cos(a) * i, -Math.sin(a) * i, l * 0.26]], r * 0.03, 5);
  });
  c.form('steel', put(merge(vanes)), { both, last: 0 });
  const t = ((down ?? 90) * Math.PI) / 180;
  c.lamp(down === undefined ? 'jet' : 'lift', [x, y, z], [0, -Math.cos(t), -Math.sin(t)], { both, r: i });
}

/** Ducted rotor blowing down, centre of the duct at x, y, z. The blades are a disc, blurred by the shader. */
export function fan(c, x, y, z, r, h, { both = true, coat = 'paint', bars = 5 } = {}) {
  const up = (m) => spin(m, 'x', -90);
  const duct = lathe([[r, h * 0.42], [r * 0.97, h * 0.15], [r * 0.98, -h * 0.5], [r * 1.03, -h * 0.5], [r * 1.09, -h * 0.35], [r * 1.12, h * 0.1], [r * 1.1, h * 0.42], [r * 1.05, h * 0.5], [r, h * 0.42]], 56);
  c.form(coat, move(up(duct), x, y, z), { both, last: 3 });
  const lip = lathe([[r * 1.115, h * 0.02], [r * 1.135, h * 0.02], [r * 1.135, h * 0.12], [r * 1.115, h * 0.12]], 56);
  c.form('steel', move(up(lip), x, y, z), { both, last: 1 });
  const disc = up(lathe([[r * 0.96, 0], [r * 0.16, 0]], 48));
  for (let i = 0; i < disc.position.length / 3; i++) {
    const [a, b] = [disc.position[i * 3], disc.position[i * 3 + 2]];
    disc.uv[i * 2] = a / r;
    disc.uv[i * 2 + 1] = b / r;
  }
  c.form('spin', move(disc, x, y, z), { both, last: 2 });
  const back = { ...disc, normal: disc.normal.map((v) => -v), index: disc.index.map((_, i, a) => a[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) };
  c.form('spin', move(back, x, y - 0.002, z), { both, last: 2 });
  c.form('iron', move(up(lathe([[0, -h * 0.4], [r * 0.12, -h * 0.4], [r * 0.17, -h * 0.2], [r * 0.17, h * 0.12], [r * 0.1, h * 0.3], [0, h * 0.34]], 24)), x, y, z), { both, last: 2 });
  const spokes = Array.from({ length: bars }, (_, k) => {
    const a = (k / bars) * 2 * Math.PI + 0.3;
    return tube([[Math.cos(a) * r * 0.1, -h * 0.3, Math.sin(a) * r * 0.1], [Math.cos(a) * r, -h * 0.3, Math.sin(a) * r]], r * 0.022, 6);
  });
  c.form('steel', move(merge(spokes), x, y, z), { both, last: 1 });
  const guard = [0.4, 0.65, 0.88].map((k) => {
    const pts = Array.from({ length: 33 }, (_, i) => [Math.cos((i / 32) * 2 * Math.PI) * r * k, h * 0.36, Math.sin((i / 32) * 2 * Math.PI) * r * k]);
    return tube(pts, r * 0.008, 4);
  });
  const cross = [0, 1, 2].map((k) => {
    const a = (k / 3) * Math.PI;
    return tube([[Math.cos(a) * r, h * 0.36, Math.sin(a) * r], [-Math.cos(a) * r, h * 0.36, -Math.sin(a) * r]], r * 0.01, 4);
  });
  c.form('iron', move(merge([...guard, ...cross]), x, y, z), { both, last: 0 });
  const heat = up(lathe([[r * 0.9, -h * 0.42], [r * 0.93, -h * 0.42], [r * 0.93, -h * 0.38], [r * 0.9, -h * 0.38], [r * 0.9, -h * 0.42]], 40));
  c.form('glow', move(heat, x, y, z), { both, last: 2 });
  c.lamp('lift', [x, y - h * 0.5, z], [0, -1, 0], { both, r: r * 0.8 });
}

/** Handrail along points on the deck: `rows` wires `h` high, posts about every `gap` metres. */
export function rail(points, h = 0.95, { rows = 3, gap = 1.1, r = 0.014 } = {}) {
  const parts = [];
  for (let k = 1; k <= rows; k++) parts.push(tube(points.map(([x, y, z]) => [x, y + (h * k) / rows, z]), k === rows ? r * 1.35 : r * 0.7, k === rows ? 6 : 4));
  points.slice(1).forEach((b, i) => {
    const a = points[i];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const p = [0, 1, 2].map((c) => a[c] + ((b[c] - a[c]) * k) / n);
      parts.push(tube([p, [p[0], p[1] + h, p[2]]], r, 5));
    }
  });
  return merge(parts);
}

/** Old tyre hung over the side, its axle along x. */
export const fender = (r = 0.32, w = 0.2) => {
  const t = w / 2;
  return spin(lathe([[r * 0.55, t * 0.8], [r * 0.52, 0], [r * 0.55, -t * 0.8], [r * 0.85, -t], [r * 0.97, -t * 0.7], [r, 0], [r * 0.97, t * 0.7], [r * 0.85, t], [r * 0.55, t * 0.8]], 22), 'y', 90);
};

/** Ring buoy facing +x. */
export const lifebuoy = (r = 0.36) => spin(lathe(Array.from({ length: 11 }, (_, i) => [r * 0.78 + Math.cos((i / 10) * 2 * Math.PI + Math.PI) * r * 0.2, -Math.sin((i / 10) * 2 * Math.PI + Math.PI) * r * 0.2]), 24), 'y', 90);

/** Ship's lantern on a bracket: cage in brass, light inside. */
export function lantern(c, x, y, z, { r = 0.07, coat = 'head', kind = 'lantern', both = false } = {}) {
  const up = (m) => move(spin(m, 'x', -90), x, y, z);
  c.form(coat, up(lathe([[0, -r], [r * 0.7, -r], [r * 0.75, r * 0.9], [0, r * 0.9]], 14)), { both, last: 3 });
  c.form('iron', up(lathe([[0, r * 0.9], [r * 1.1, r * 0.9], [r * 0.9, r * 1.4], [0, r * 1.7]], 14)), { both, last: 1 });
  c.form('iron', up(lathe([[0, -r * 1.3], [r, -r * 1.3], [r, -r], [0, -r]], 14)), { both, last: 1 });
  c.form('iron', move(merge([0, 1, 2, 3].map((k) => tube([[Math.cos(k * 1.571) * r * 0.9, -r, Math.sin(k * 1.571) * r * 0.9], [Math.cos(k * 1.571) * r * 0.9, r, Math.sin(k * 1.571) * r * 0.9]], r * 0.07, 4))), x, y, z), { both, last: 0 });
  c.lamp(kind, [x, y, z], [0, 0, 1], { both, r });
}
