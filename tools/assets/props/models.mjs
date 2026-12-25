/** Models no scan covers. Metres, y up, front to +z; wall models have their back at z = 0, hanging ones their top at y = 0. */
import { dress, SCANS } from './kit.mjs';
import { around, box, cup, curve, grid, join, lathe, loft, mix, move, plate, rad, random, ring, rod, scale, spin, TAU, tube, warp } from './shapes.mjs';
import { bicycle, boat, scooter } from './vehicles.mjs';

export { SCANS };
const { cos, sin, PI, min, max, abs, sqrt } = Math;

/** Flat panel facing +z that shows the pixels [x, y, w, h] of a square picture. */
const panel = (x0, y0, x1, y1, z, [px, py, w, h], size = 1024) => grid(1, 1, (u, v) => [mix(x0, x1, u), mix(y0, y1, v), z, (px + u * w) / size, (py + (1 - v) * h) / size]);
/** Turned shape whose picture goes round once within the pixels [x, y, w, h]. */
const label = (profile, seg, [px, py, w, h], size = 1024) => {
  const s = lathe(profile, seg);
  const [lo, hi] = [profile[0][1], profile.at(-1)[1]];
  return { ...s, t: s.t.map((_, k) => (k % 2 ? (py + (1 - (s.p[(k >> 1) * 3 + 1] - lo) / (hi - lo)) * h) / size : (px + ((k >> 1) % (seg + 1)) / seg * w) / size)) };
};
/** Square plate of half width `half` at height y with a round hole. */
const holed = (half, r, y, seg = 40) => grid(seg, 2, (u, v) => {
  const [c, s] = [cos(-u * TAU), sin(-u * TAU)];
  const q = v === 0 ? r : mix(r, half / max(abs(c), abs(s)), v);
  return [c * q, y, s * q, c * q, s * q];
});
const bolt = (x, y, z, r = 0.006) => move(spin(rod(r, 0, r * 0.9, 6, r * 0.2), 90), x, y, z);
const arc = (r, a0, a1, n, at = (x, y) => [x, y, 0]) => Array.from({ length: n + 1 }, (_, k) => at(cos(rad(mix(a0, a1, k / n))) * r, sin(rad(mix(a0, a1, k / n))) * r));

const MODELS = {
  ac_condenser() {
    const fins = [];
    for (const side of [0, 90, 180, 270]) for (let k = 0; k < 15; k++) fins.push(spin(box(-0.42, -0.0025, 0, 0.42, 0.0025, 0.036, 0.002), 24));
    const louvres = fins.map((f, k) => spin(move(f, 0, 0.2 + (k % 15) * 0.048, 0.445), 0, Math.floor(k / 15) * 90));
    const blade = () => move(warp(box(-0.055, -0.004, 0.07, 0.075, 0.004, 0.35, 0.003), (x, y, z) => [x * (0.7 + z * 1.6), y + x * 0.35 * (1 - z), z]), 0, 1.02, 0);
    const guard = [0.09, 0.16, 0.23, 0.3, 0.37].map((r) => move(ring(r, 0.0035, 36, 5), 0, 1.115 + (0.37 - r) * 0.09, 0));
    return [
      ['paint', join(box(-0.5, 0.1, -0.5, 0.5, 0.17, 0.5, 0.012), around(4, () => join(box(-0.5, 0.92, 0.44, 0.5, 1.06, 0.5, 0.014), box(0.43, 0.15, 0.43, 0.495, 0.94, 0.495, 0.012))), holed(0.46, 0.4, 1.059), lathe([[0.4, 1.05], [0.42, 1.06], [0.415, 1.11], [0.405, 1.12], [0.395, 1.115], [0.39, 0.94]], 40))],
      ['paint', join(louvres, box(0.12, 0.2, 0.452, 0.42, 0.9, 0.482, 0.008))],
      ['dark', join(box(-0.44, 0.16, -0.44, 0.44, 0.93, 0.44, 0.01), around(4, blade), rod(0.07, 0.99, 1.08, 20, 0.02), box(-0.46, 0, -0.42, -0.36, 0.1, 0.42), box(0.36, 0, -0.42, 0.46, 0.1, 0.42))],
      ['zinc', join(guard, around(8, () => tube([[0.05, 1.143, 0], [0.24, 1.128, 0], [0.4, 1.11, 0]], 0.0035, 5)), [0.16, 0.38].flatMap((x) => [0.24, 0.86].map((y) => bolt(x, y, 0.482))), move(spin(box(-0.03, 0, -0.004, 0.03, 0.02, 0.004), 90), 0.27, 0.55, 0.49))],
      ['#copper', tube(curve([[0.2, 0.32, 0.47], [0.2, 0.32, 0.53], [0.2, 0.2, 0.55], [0.2, 0.02, 0.55]]), 0.011, 8)],
      ['rubber', tube(curve([[0.28, 0.3, 0.47], [0.28, 0.3, 0.54], [0.28, 0.16, 0.565], [0.29, 0.02, 0.56]]), 0.021, 8)],
      ['#white', move(box(-0.05, 0, 0, 0.05, 0.07, 0.002, 0.001), 0.27, 0.7, 0.482)],
    ];
  },

  meter_electric: () => meter(0, 0),
  meter_row() {
    const rows = [];
    for (const x of [-0.39, 0, 0.39]) for (const y of [0.22, -0.18]) rows.push(...meter(x, y, 0.02));
    const drops = [-0.39, 0, 0.39].flatMap((x) => [tube([[x, 0.37, 0.045], [x, 0.45, 0.045]], 0.013, 8), tube([[x, -0.03, 0.045], [x, 0.07, 0.045]], 0.013, 8), tube([[x, -0.33, 0.045], [x, -0.45, 0.045]], 0.013, 8)]);
    return [
      ['timber', box(-0.6, -0.4, 0, 0.6, 0.42, 0.02, 0.003)],
      ['zinc', join(drops, tube([[-0.6, 0.435, 0.05], [0.6, 0.435, 0.05]], 0.016, 8), [-0.5, 0.5].flatMap((x) => [-0.36, 0.38].map((y) => bolt(x, y, 0.02, 0.009))), tube([[-0.6, -0.43, 0.04], [0.6, -0.43, 0.04]], 0.013, 8))],
      ['dark', join([-0.2, 0.2].flatMap((x) => [0.22, -0.18].map((y) => box(x - 0.045, y - 0.08, 0.02, x + 0.045, y + 0.08, 0.075, 0.006))))],
      ['#black', join([-0.2, 0.2].flatMap((x) => [0.22, -0.18].map((y) => box(x - 0.012, y - 0.01, 0.07, x + 0.012, y + 0.03, 0.095, 0.004))))],
      ['#white', join([-0.2, 0.2].flatMap((x) => [0.22, -0.18].map((y) => box(x - 0.035, y - 0.065, 0.075, x + 0.035, y - 0.035, 0.0765, 0.0005))))],
      ...rows,
    ];
  },

  water_tank() {
    const wall = [];
    for (let k = 0; k <= 60; k++) wall.push([0.66 + 0.012 * (k % 10 < 5 ? 1 : -1) * (k % 5 === 0 ? 0 : 1), 0.78 + (k / 60) * 1.42]);
    const leg = (k) => join(box(0.42, 0, 0.42, 0.47, 0.76, 0.43), box(0.42, 0, 0.42, 0.43, 0.76, 0.47), box(0.39, 0, 0.39, 0.5, 0.012, 0.5));
    const brace = () => join(tube([[-0.43, 0.12, 0.44], [0.43, 0.66, 0.44]], 0.011, 6), tube([[0.43, 0.12, 0.45], [-0.43, 0.66, 0.45]], 0.011, 6), box(-0.45, 0.7, 0.42, 0.45, 0.75, 0.47));
    const ladder = join([-0.15, 0.15].map((x) => tube(curve([[x, 0.05, 0.72], [x, 2.2, 0.72], [x, 2.36, 0.62], [x, 2.34, 0.42]], 5), 0.012, 6)), Array.from({ length: 8 }, (_, k) => tube([[-0.15, 0.3 + k * 0.26, 0.72], [0.15, 0.3 + k * 0.26, 0.72]], 0.009, 6)));
    return [
      ['steel', join(lathe([[0, 0.76], [0.6, 0.76], [0.66, 0.78]], 40), lathe(wall, 40), lathe([[0.66, 2.2], [0.655, 2.235], [0.6, 2.27], [0.4, 2.33], [0.22, 2.36], [0.22, 2.4], [0, 2.4]], 40)), 35],
      ['zinc', join(around(4, leg), around(4, brace), ladder, rod(0.24, 2.4, 2.425, 28), tube([[-0.05, 2.43, 0], [-0.05, 2.47, 0], [0.05, 2.47, 0], [0.05, 2.43, 0]], 0.008, 6), box(-0.62, 0.74, -0.62, 0.62, 0.77, 0.62, 0.006))],
      ['zinc', join(tube(curve([[-0.5, 0.9, -0.42], [-0.62, 0.9, -0.54], [-0.64, 0.7, -0.56], [-0.64, 0, -0.56]], 5), 0.024, 10), tube(curve([[-0.3, 2.3, -0.35], [-0.5, 2.4, -0.58], [-0.55, 2.2, -0.62], [-0.55, 0, -0.62]], 6), 0.018, 8), move(rod(0.038, 0, 0.09, 12), -0.64, 0.42, -0.56))],
      ['#red', move(spin(ring(0.045, 0.008, 18, 6), 90), -0.64, 0.465, -0.5)],
      ['#blue', move(box(-0.18, 0, 0, 0.18, 0.1, 0.003, 0.001), 0, 1.72, 0.675)],
    ];
  },

  water_tank_wood() {
    const rnd = random(3);
    const [r, n, y0, y1] = [1.02, 32, 1.5, 3.4];
    const staves = around(n, () => {
      const [a, b, w] = [rnd() * 3, rnd() * 3, (r * PI) / n - 0.002];
      const s = warp(box(-w, y0 - rnd() * 0.03, r - 0.05, w, y1 + rnd() * 0.02, r, 0.007), (x, y, z) => [x * mix(1.04, 0.97, (y - y0) / (y1 - y0)), y, z * mix(1.04, 0.97, (y - y0) / (y1 - y0))]);
      return { ...s, t: s.t.map((t, k) => (k % 2 ? t + a : t + b)) };
    });
    const hoops = Array.from({ length: 9 }, (_, k) => {
      const t = (k / 8) ** 1.25;
      const y = mix(y0 + 0.08, y1 - 0.12, t);
      const q = r * mix(1.04, 0.97, (y - y0) / (y1 - y0)) + 0.004;
      return join(move(ring(q, 0.009, 48, 6), 0, y, 0), spin(move(box(-0.05, -0.016, 0, 0.05, 0.016, 0.03), 0, y, q), 0, k * 47));
    });
    const roof = around(14, () => {
      const [a, w] = [rnd() * 3, (1.26 * PI) / 14 + 0.01];
      const s = warp(box(-1, 0, 0, 1, 0.022, 1, 0.006), (x, y, z) => [x * mix(0.015, w, z), mix(4.2, 3.36, z) + y + (abs(x) < 0.5 ? 0 : -0.004), mix(0.02, 1.26, z) + rnd() * 0.001]);
      return { ...s, t: s.p.flatMap((_, k) => (k % 3 ? [] : [s.p[k] + a, s.p[k + 2]])) };
    });
    const cross = () => join(...[-1, 1].map((s) => move(spin(box(-0.92, -0.035, 0, 0.92, 0.035, 0.03, 0.005), 0, 0, s * 38), 0, 0.68, 0.785 + (s > 0 ? 0.032 : 0))));
    return [
      ['timber', staves],
      ['iron', join(hoops)],
      ['timber', roof, 25],
      ['wood', join(around(4, () => join(box(0.66, 0, 0.66, 0.78, 1.3, 0.78, 0.01), cross())), [-0.72, 0.72].map((x) => box(x - 0.06, 1.28, -1.05, x + 0.06, 1.42, 1.05, 0.01)), Array.from({ length: 9 }, (_, k) => box(-1.08, 1.42, -1.04 + k * 0.236, 1.08, 1.47, -0.88 + k * 0.236, 0.006)))],
      ['zinc', join(rod(0.05, 4.17, 4.24, 14), tube(curve([[0, 1.45, 0], [0, 1.1, 0], [0.1, 0.95, 0], [0.4, 0.93, 0], [0.5, 0.8, 0], [0.5, 0, 0]], 5), 0.045, 12), [-0.17, 0.17].map((x) => tube(curve([[x, 0.1, 1.17], [x, 3.4, 1.12], [x, 3.7, 0.95]], 6), 0.013, 6)), Array.from({ length: 13 }, (_, k) => tube([[-0.17, 0.35 + k * 0.255, 1.165 - k * 0.003], [0.17, 0.35 + k * 0.255, 1.165 - k * 0.003]], 0.01, 6)))],
    ];
  },

  satellite_dish() {
    const bowl = (back) => grid(36, 8, (u, v) => {
      const [r, a] = [v * 0.38, (back ? u : -u) * TAU];
      return [cos(a) * r, sin(a) * r * 1.06, r * r * 0.62 - (back ? 0.006 : 0), cos(a) * r, sin(a) * r];
    });
    const rim = tube(Array.from({ length: 40 }, (_, k) => [cos((k / 40) * TAU) * 0.38, sin((k / 40) * TAU) * 0.403, 0.0865]), 0.006, 6, { closed: true });
    const aim = (s) => move(spin(s, -28, 12), 0, 0.03, 0.27);
    return [
      ['paint', aim(join(bowl(false), bowl(true), rim))],
      ['zinc', join(aim(join(box(-0.05, -0.1, -0.06, 0.05, 0.1, -0.01, 0.006), tube([[0, -0.05, -0.02], [0, -0.41, 0.1], [0, -0.3, 0.42]], 0.011, 8), tube([[-0.3, -0.24, 0.1], [0, -0.09, 0.45]], 0.005, 5), tube([[0.3, -0.24, 0.1], [0, -0.09, 0.45]], 0.005, 5))),
        tube(curve([[0, -0.2, 0.01], [0, -0.2, 0.14], [0, -0.1, 0.2], [0, 0.08, 0.21]], 5), 0.02, 10), box(-0.06, -0.3, 0, 0.06, -0.1, 0.008, 0.002), [-0.04, 0.04].flatMap((x) => [-0.28, -0.12].map((y) => bolt(x, y, 0.008, 0.008))))],
      ['dark', aim(join(move(spin(rod(0.028, 0, 0.09, 14, 0.006), 72), 0, -0.13, 0.42), move(spin(rod(0.036, 0, 0.02, 14, 0.006), 72), 0, -0.125, 0.405)))],
      ['rubber', tube(curve([[0, -0.21, 0.6], [0.02, -0.33, 0.42], [0.03, -0.25, 0.22], [0.05, -0.32, 0.05], [0.05, -0.4, 0.012]], 6), 0.0045, 5)],
    ];
  },

  antenna_tv() {
    const y = 2.18;
    const rods = Array.from({ length: 11 }, (_, k) => {
      const [z, half] = [-0.42 + k * 0.088, k === 1 ? 0.3 : mix(0.27, 0.15, k / 10)];
      return join(tube([[-half, y + 0.014, z], [half, y + 0.014, z]], 0.004, 6), box(-0.012, y - 0.012, z - 0.008, 0.012, y + 0.02, z + 0.008, 0.002));
    });
    const back = [-0.14, -0.07, 0.07, 0.14].map((h) => tube([[-0.3, y + h, -0.46], [0.3, y + h, -0.46]], 0.004, 6));
    const vhf = [-0.35, 0, 0.35].map((z, k) => tube([[-0.6 + k * 0.07, 1.62, z], [0.6 - k * 0.07, 1.62, z]], 0.005, 6));
    return [
      ['zinc', join(rod(0.018, 0, 2.4, 10, 0.004), box(-0.009, y - 0.009, -0.48, 0.009, y + 0.009, 0.5, 0.002), rods, back, tube([[0, y - 0.15, -0.46], [0, y + 0.15, -0.46]], 0.005, 6), vhf, box(-0.009, 1.61, -0.4, 0.009, 1.63, 0.4, 0.002), box(-0.1, 0, -0.1, 0.1, 0.008, 0.1, 0.002), around(3, () => tube([[0.02, 0.5, 0], [0.24, 0.0, 0]], 0.008, 6)))],
      ['dark', join(box(-0.03, y - 0.05, -0.36, 0.03, y - 0.01, -0.3, 0.005), box(-0.03, 1.57, -0.03, 0.03, 1.64, 0.04, 0.006), move(box(-0.035, 0, 0.012, 0.035, 0.1, 0.05, 0.006), 0, 1.1, 0))],
      ['rubber', join(tube(curve([[0, y - 0.05, -0.33], [0.01, y - 0.2, -0.2], [0.02, 1.8, 0.02], [0.022, 1.2, 0.02]], 6), 0.004, 5), tube(curve([[0.022, 1.1, 0.03], [0.026, 0.6, 0.02], [0.022, 0.1, 0.02], [0.12, 0.01, 0.1]], 6), 0.004, 5))],
    ];
  },

  street_lamp_modern() {
    const mast = lathe([[0.085, 0.02], [0.085, 1.1], [0.07, 1.16], [0.045, 5.75], [0.04, 5.8]], 8);
    const arm = tube(curve([[0, 5.7, 0], [0, 6.0, 0.05], [0, 6.12, 0.3], [0, 6.15, 0.7], [0, 6.16, 1.05]], 6), (t) => mix(0.042, 0.03, t), 10);
    const head = (w, h, y) => loft([[0, y, 0.95, w * 0.3, h * 0.6, 3, 0], [0, y, 1.02, w * 0.8, h * 0.9, 4, 0], [0, y, 1.2, w, h, 5, 0], [0, y, 1.55, w, h * 0.8, 5, 0], [0, y, 1.64, w * 0.9, h * 0.5, 4, 0]], 24, 3);
    return [
      ['zinc', join(mast, arm, head(0.32, 0.1, 6.15), box(-0.16, 0, -0.16, 0.16, 0.025, 0.16, 0.006), box(-0.055, 0.45, 0.06, 0.055, 0.85, 0.088, 0.006)), 25],
      ['zinc', join([-0.12, 0.12].flatMap((x) => [-0.12, 0.12].map((z) => move(rod(0.016, 0.02, 0.06, 6, 0.003), x, 0, z))), bolt(0.03, 0.65, 0.088, 0.008), move(rod(0.03, 0, 0.05, 12), 0, 6.19, 1.12))],
      ['sodium', box(-0.13, 6.085, 1.1, 0.13, 6.108, 1.56, 0.01)],
      ['dark', join(box(-0.145, 6.09, 1.08, 0.145, 6.115, 1.58, 0.006), rod(0.1, 0.02, 0.05, 8))],
      ['#amber', move(box(-0.045, 0, 0, 0.045, 0.06, 0.002, 0.0005), 0, 1.5, 0.082)],
    ];
  },

  bulb_bare: () => [
    ['rubber', join(tube(curve([[0, 0, 0], [0.004, -0.15, 0.002], [0, -0.32, 0]], 5), 0.0035, 6), lathe([[0, -0.41], [0.02, -0.405], [0.021, -0.37], [0.016, -0.335], [0.006, -0.32], [0, -0.32]], 16), rod(0.04, -0.012, 0, 18, 0.004))],
    ['#brass', lathe([[0.0145, -0.42], [0.0145, -0.402]], 16)],
    ['bulb', lathe([[0, -0.5], [0.015, -0.4975], [0.026, -0.488], [0.0315, -0.473], [0.031, -0.459], [0.025, -0.443], [0.017, -0.428], [0.0135, -0.415]], 20), 80],
  ],

  lantern_paper: () => lantern(0.17, 0.42, 13, [0, 0, 1024, 512], 0.55),
  lantern_paper_long: () => lantern(0.14, 0.8, 22, [0, 512, 1024, 512], 0.22),

  vending_machine() {
    const parts = { screen: [], caps: [], cans: [] };
    const bottle = (k, x, y, tall) => {
      const cell = [(k % 8) * 128, 180 + Math.floor(k / 8) * 160, 128, 160];
      const h = tall ? 0.13 : 0.112;
      parts.screen.push(move(label([[0.032, tall ? 0.03 : 0.006], [0.033, tall ? 0.034 : 0.01], [0.033, h], [0.032, h + 0.004]], 12, cell), x, y, 0.3));
      if (tall) parts.caps.push(move(lathe([[0, 0], [0.03, 0], [0.032, 0.03]], 12), x, y, 0.3), move(lathe([[0.032, h + 0.004], [0.026, 0.165], [0.013, 0.185], [0.013, 0.2]], 12), x, y, 0.3));
      else parts.cans.push(move(lathe([[0.032, h + 0.004], [0.027, h + 0.01], [0.026, h + 0.006], [0, h + 0.006]], 12), x, y, 0.3), move(lathe([[0, 0], [0.027, 0], [0.032, 0.006]], 12), x, y, 0.3));
    };
    for (let k = 0; k < 8; k++) {
      const x = -0.385 + k * 0.11;
      bottle(k, x, 1.355, true);
      bottle(8 + k, x, 1.045, false);
    }
    const strips = [1.3, 0.99].map((y) => panel(-0.44, y, 0.44, y + 0.05, 0.352, [0, 500, 1024, 60]));
    return [
      ['paint', join(box(-0.5, 0.05, -0.375, 0.5, 1.83, 0.2, 0.012), box(-0.5, 0.05, 0.2, 0.5, 0.96, 0.365, 0.014), box(-0.5, 1.6, 0.2, 0.5, 1.83, 0.365, 0.014), box(-0.5, 0.94, 0.2, -0.455, 1.62, 0.365, 0.01), box(0.455, 0.94, 0.2, 0.5, 1.62, 0.365, 0.01))],
      ['screen', join(parts.screen, strips, panel(-0.455, 0.96, 0.455, 1.6, 0.215, [262, 566, 244, 244]), panel(-0.47, 1.635, 0.47, 1.8, 0.367, [0, 0, 1024, 180]), panel(-0.46, 0.4, 0.17, 0.92, 0.3665, [512, 560, 512, 422]), panel(0.2, 0.4, 0.45, 0.92, 0.3675, [0, 560, 256, 464]), panel(-0.28, 0.17, 0.28, 0.31, 0.352, [256, 840, 256, 100]))],
      ['#clear', join(parts.caps)],
      ['#chrome', join(parts.cans, [1.35, 1.04].map((y) => box(-0.455, y - 0.012, 0.22, 0.455, y, 0.35, 0.003)), box(0.4, 0.5, 0.366, 0.425, 0.53, 0.38, 0.003))],
      ['dark', join(box(-0.46, 0, -0.34, 0.46, 0.06, 0.33, 0.006), box(-0.31, 0.14, 0.352, 0.31, 0.155, 0.372, 0.004), box(-0.31, 0.325, 0.352, 0.31, 0.34, 0.376, 0.004), box(-0.31, 0.14, 0.352, -0.295, 0.34, 0.372, 0.004), box(0.295, 0.14, 0.352, 0.31, 0.34, 0.372, 0.004), Array.from({ length: 8 }, (_, k) => box(-0.42, 0.085 + k * 0.006 - 0.01, 0.364, 0.42, 0.0785 + k * 0.006, 0.368, 0.001)))],
      ['glass', grid(1, 1, (u, v) => [mix(-0.456, 0.456, u), mix(0.955, 1.605, v), 0.36, u, v])],
    ];
  },
  scooter,
  bicycle,
  boat,

  traffic_cone: () => [
    ['orange', join(lathe([[0.135, 0.03], [0.128, 0.05], [0.106, 0.19]], 28), lathe([[0.076, 0.38], [0.066, 0.443]], 28), lathe([[0.0525, 0.53], [0.032, 0.68], [0.026, 0.7], [0.02, 0.698], [0.02, 0.6]], 28), box(-0.19, 0, -0.19, 0.19, 0.035, 0.19, 0.01, 2))],
    ['foam', join(lathe([[0.106, 0.19], [0.076, 0.38]], 28), lathe([[0.066, 0.443], [0.0525, 0.53]], 28))],
    ['rubber', around(4, () => box(0.13, -0.001, 0.13, 0.18, 0.012, 0.18, 0.004))],
  ],

  bollard: () => [
    ['paint', join(lathe([[0.17, 0], [0.17, 0.03], [0.15, 0.045], [0.115, 0.07], [0.1, 0.12], [0.096, 0.36], [0.11, 0.43], [0.15, 0.475], [0.165, 0.51], [0.158, 0.55], [0.12, 0.585], [0.05, 0.6], [0, 0.6]], 32), tube([[-0.17, 0.3, 0], [0.17, 0.3, 0]], 0.022, 12)), 50],
    ['rust', around(6, () => move(rod(0.014, 0.028, 0.05, 6, 0.003), 0.145, 0, 0))],
  ],

  umbrella() {
    const canopy = (k, n = 8) => grid(6, 7, (u, v) => {
      const a = ((k + u) / n) * TAU;
      const sag = 1 - sin(u * PI) * 0.055 * v;
      const r = 0.5 * v * sag;
      return [cos(-a) * r, 0.8 - 0.2 * v ** 2.1 + (1 - sag) * 0.35 * v, sin(-a) * r, u, v];
    });
    const rib = (k, n = 8) => {
      const at = (v) => [cos((k / n) * TAU) * 0.5 * v, 0.796 - 0.2 * v ** 2.1, sin((k / n) * TAU) * 0.5 * v];
      return join(tube([0, 0.25, 0.5, 0.75, 1.01].map(at), 0.0018, 4), tube([[0, 0.52, 0], at(0.52)], 0.0016, 4), move(rod(0.004, -0.004, 0.006, 6, 0.001), ...at(1.01)));
    };
    return [
      ['glass', join(Array.from({ length: 8 }, (_, k) => canopy(k)))],
      ['#white', join(Array.from({ length: 8 }, (_, k) => rib(k)), rod(0.012, 0.51, 0.53, 10, 0.003), rod(0.01, 0.785, 0.8, 10, 0.003), rod(0.004, 0.8, 0.83, 8, 0.002))],
      ['steel', rod(0.0055, 0.03, 0.8, 8, 0.001)],
      ['paint', tube([[0, 0.05, 0], [0, -0.04, 0], ...arc(0.03, 180, 360, 8, (x, y) => [x + 0.03, y - 0.06, 0]), [0.06, -0.045, 0]], 0.011, 10)],
    ];
  },

  parasol() {
    const n = 8;
    const top = 2.42;
    const edge = (v) => top - 0.52 * v ** 1.25;
    const panelOf = (k) => join(grid(6, 6, (u, v) => {
      const a = -((k + u) / n) * TAU;
      const r = 1.2 * v * (1 - (1 - cos(PI / n)) * sin(u * PI) - 0.02 * sin(u * PI));
      return [cos(a) * r, edge(v) - 0.05 * sin(u * PI) * v, sin(a) * r, u * v * 0.95, v * 1.3];
    }), grid(8, 2, (u, v) => {
      const a = -((k + u) / n) * TAU;
      const r = 1.2 * (1 - (1 - cos(PI / n)) * sin(u * PI) - 0.02 * sin(u * PI)) + (1 - v) * 0.012 * sin(u * PI * 4);
      return [cos(a) * r, edge(1) - 0.05 * sin(u * PI) - (1 - v) * (0.13 + 0.035 * abs(sin(u * PI * 2))), sin(a) * r, u * 0.95, 1.3 + (1 - v) * 0.16];
    }));
    const rib = (k) => {
      const at = (v) => [cos((k / n) * TAU) * 1.2 * v, edge(v) - 0.014, sin((k / n) * TAU) * 1.2 * v];
      return join(tube([0, 0.3, 0.6, 1].map(at), 0.0075, 5), tube([[0, 1.8, 0], at(0.55)], 0.0065, 5));
    };
    return [
      ['canvas', join(Array.from({ length: n }, (_, k) => panelOf(k)), move(lathe([[0.16, 0.0], [0.09, 0.03], [0, 0.05]], 16), 0, top - 0.02, 0)), 30],
      ['bamboo', join(Array.from({ length: n }, (_, k) => rib(k)), rod(0.022, 0.05, 2.4, 12, 0.004), rod(0.045, 1.76, 1.83, 14, 0.008), rod(0.022, 2.4, 2.5, 10, 0.012))],
      ['concrete', join(lathe([[0, 0], [0.25, 0], [0.26, 0.015], [0.26, 0.07], [0.245, 0.09], [0.06, 0.11], [0, 0.11]], 32))],
      ['zinc', join(rod(0.032, 0.1, 0.34, 14, 0.004), tube([[0.03, 0.26, 0], [0.075, 0.26, 0]], 0.006, 6), box(0.07, 0.235, -0.004, 0.09, 0.285, 0.004, 0.003))],
    ];
  },

  cardboard_flat() {
    const rnd = random(11);
    const sheets = Array.from({ length: 9 }, (_, k) => {
      const [w, d, y, lift] = [0.36 + rnd() * 0.09, 0.27 + rnd() * 0.08, 0.004 + k * 0.0135, rnd() * 0.02];
      const top = (up) => grid(6, 4, (u, v) => {
        const [x, z] = [(up ? u : 1 - u) * 2 - 1, 1 - v * 2];
        return [x * w, y + up * 0.0075 + lift * x * x * (0.4 + 0.6 * z * z) + 0.003 * sin(x * 5 + k), z * d, x * w, z * d];
      });
      const side = tube(curve([[-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d]], 1, true).map(([x, , z]) => [x, y + 0.0038 + lift * (0.4 + 0.6), z]), 0.0036, 4, { closed: true });
      const flap = rnd() > 0.4 ? spin(move(box(-w * 0.94, 0, 0, w * 0.94, 0.005, 0.13, 0.001), 0, y + 0.004 + lift * 0.6, d), 0) : [];
      return spin(join(top(1), top(0), side, flap), 0, (rnd() - 0.5) * 11);
    });
    return [
      ['card', join(sheets), 25],
      ['rope', scaleRope(join(tube(curve([[-0.06, -0.001, -0.36], [-0.05, 0.142, -0.34], [-0.05, 0.146, 0], [-0.05, 0.142, 0.36], [-0.06, 0.004, 0.41]], 5), 0.0032, 5), tube(curve([[0.47, 0, 0.03], [0.44, 0.143, 0.02], [0, 0.148, 0.02], [-0.44, 0.143, 0.02], [-0.47, 0, 0.03]], 5), 0.0032, 5)))],
      ['#tape', join(box(0.1, 0.139, -0.24, 0.16, 0.1415, 0.24, 0.0005))],
    ];
  },

  styrofoam_box: () => [
    ['foam', join(box(-0.29, 0, -0.19, 0.29, 0.265, 0.19, 0.018, 2), box(-0.3, 0.25, -0.2, 0.3, 0.27, 0.2, 0.008), box(-0.3, 0.276, -0.2, 0.3, 0.32, 0.2, 0.014, 2), [-0.2, 0, 0.2].map((x) => box(x - 0.03, 0.03, 0.186, x + 0.03, 0.22, 0.197, 0.006)))],
    ['#tape', join(box(-0.03, 0.3195, -0.2008, 0.03, 0.3208, 0.2008, 0.0004), box(-0.03, 0.21, 0.1998, 0.03, 0.32, 0.2015, 0.0004), box(-0.03, 0.21, -0.2015, 0.03, 0.32, -0.1998, 0.0004))],
    ['#blue', box(0.09, 0.08, 0.1965, 0.25, 0.17, 0.1985, 0.0004)],
  ],

  pallet() {
    const rnd = random(5);
    const board = (...c) => {
      const [a, b] = [rnd() * 5, rnd() * 5];
      const long = c[3] - c[0] > c[5] - c[2];
      const s = warp(box(...c, 0.004), (x, y, z) => [x, y + 0.0015 * sin(x * 4 + a), z]);
      // Grain runs along the board.
      return { ...s, t: s.p.flatMap((_, k) => (k % 3 ? [] : long ? [s.p[k + 2] + s.p[k + 1] + a, s.p[k] + b] : [s.p[k] + s.p[k + 1] + a, s.p[k + 2] + b])) };
    };
    const wide = [0.145, 0.1, 0.145, 0.1, 0.145];
    let z = -0.4;
    const top = wide.map((w) => { const b = board(-0.6, 0.122, z, 0.6, 0.144, z + w); z += w + 0.0413; return b; });
    const rows = [[-0.4, -0.3], [-0.0725, 0.0725], [0.3, 0.4]];
    const cols = [[-0.6, -0.455], [-0.0725, 0.0725], [0.455, 0.6]];
    return [
      ['wood', join(top, cols.map(([a, b]) => board(a, 0.1, -0.4, b, 0.122, 0.4)), rows.map(([a, b]) => board(-0.6, 0, a, 0.6, 0.022, b)), rows.flatMap(([a, b]) => cols.map(([c, d]) => board(c, 0.022, a, d, 0.1, b))))],
      ['iron', join(cols.flatMap(([a, b]) => [-0.36, -0.12, 0, 0.12, 0.36].flatMap((q) => [mix(a, b, 0.25), mix(a, b, 0.75)].map((x) => move(rod(0.0045, 0, 0.0012, 6, 0.0003), x, 0.1435, q)))))],
    ];
  },

  stool_plastic() {
    const leg = () => loft([[0.147, 0, 0.147, 0.03, 0.03, 5, -90], [0.138, 0.18, 0.138, 0.036, 0.036, 5, -90], [0.123, 0.4, 0.123, 0.044, 0.044, 5, -90]], 12, 1);
    const skirt = () => plate([[-0.122, 0.44], [-0.126, 0.36], [-0.105, 0.365], [-0.06, 0.39], [0, 0.4], [0.06, 0.39], [0.105, 0.365], [0.126, 0.36], [0.122, 0.44]], 0.006, 0.0015);
    const hole = (seg) => grid(seg, 3, (u, v) => {
      // Square seat with a round finger hole.
      const a = -u * TAU;
      const [c, s] = [cos(a), sin(a)];
      const q = 0.137 / max(abs(c), abs(s)) ** 0.86;
      const r = mix(0.018, min(q, 0.172), v);
      return [c * r, 0.446 + (v > 0.9 ? 0 : -0.003), s * r, c * r, s * r];
    });
    return [['redPlastic', join(around(4, leg), around(4, () => move(skirt(), 0, 0, 0.134)), hole(40), loft([[0, 0.428, 0, 0.284, 0.284, 7, -90], [0, 0.44, 0, 0.286, 0.286, 7, -90], [0, 0.4445, 0, 0.27, 0.27, 7, -90]], 32, 1), around(4, () => tube([[-0.14, 0.17, 0.14], [0.14, 0.17, 0.14]], 0.007, 6)), around(4, () => box(-0.1, 0.4445, 0.1, 0.1, 0.4485, 0.106, 0.002))), 38]];
  },

  wok_burner() {
    const wok = lathe([[0, 0.675], [0.08, 0.677], [0.17, 0.7], [0.24, 0.745], [0.285, 0.795], [0.29, 0.8], [0.284, 0.802], [0.236, 0.752], [0.167, 0.708], [0.08, 0.685], [0, 0.683]], 40);
    const ear = () => tube([[0.27, 0.79, -0.05], ...arc(0.05, -90, 90, 6, (x, y) => [0.285 + x * 0.8, 0.8, y]), [0.27, 0.79, 0.05]], 0.007, 7);
    return [
      ['iron', join(wok, ear(), spin(ear(), 0, 180), move(ring(0.2, 0.014, 36, 8), 0, 0.66, 0), around(4, () => box(0.19, 0.6, -0.007, 0.24, 0.7, 0.007, 0.003))), 50],
      ['steel', join(around(4, () => join(box(0.2, 0, 0.2, 0.235, 0.6, 0.235, 0.006), box(-0.22, 0.13, 0.205, 0.22, 0.155, 0.23, 0.004), box(-0.22, 0.5, 0.21, 0.22, 0.6, 0.232, 0.004))), box(-0.22, 0.135, -0.22, 0.22, 0.145, 0.22, 0.002))],
      ['iron', join(lathe([[0, 0.52], [0.07, 0.52], [0.09, 0.545], [0.09, 0.575], [0.075, 0.59], [0, 0.6]], 28), around(16, () => move(rod(0.006, 0, 0.014, 6, 0.002), 0.055, 0.586, 0)), tube(curve([[0, 0.54, 0], [0, 0.45, 0.02], [0, 0.42, 0.16], [0, 0.42, 0.28]], 5), 0.016, 10))],
      ['#brass', join(move(spin(rod(0.014, 0, 0.05, 10), 90), 0, 0.42, 0.26), box(-0.03, 0.436, 0.27, 0.03, 0.446, 0.284, 0.003))],
      ['orange', tube(curve([[0, 0.42, 0.3], [0.02, 0.35, 0.34], [0.06, 0.1, 0.28], [0.12, 0.012, 0.2], [0.3, 0.012, 0.05]], 6), 0.009, 8)],
    ];
  },

  steamer() {
    const tier = (y) => join(move(cup(0.178, 0.178, 0.105, 0.008, 40), 0, y, 0), move(lathe([[0.178, 0], [0.183, 0.002], [0.183, 0.026], [0.178, 0.028]], 40), 0, y, 0), move(lathe([[0.178, 0.076], [0.183, 0.078], [0.183, 0.104], [0.178, 0.106]], 40), 0, y, 0), spin(move(box(-0.022, 0.002, 0.18, 0.022, 0.104, 0.186, 0.002), 0, y, 0), 0, y * 900));
    const dome = lathe([[0.183, 0.33], [0.184, 0.35], [0.165, 0.372], [0.12, 0.386], [0.06, 0.393], [0, 0.395]], 40);
    const weave = Array.from({ length: 9 }, (_, k) => {
      const x = -0.14 + k * 0.035;
      const w = sqrt(0.168 ** 2 - x * x);
      return [tube(curve([-1, -0.5, 0, 0.5, 1].map((q) => [x, 0.396 - 0.028 * ((x * x + (q * w) ** 2) / 0.0282), q * w]), 2), 0.0035, 4), tube(curve([-1, -0.5, 0, 0.5, 1].map((q) => [q * w, 0.3965 - 0.028 * ((x * x + (q * w) ** 2) / 0.0282), x]), 2), 0.0035, 4)];
    });
    return [
      ['bamboo', join(tier(0), tier(0.11), tier(0.22), dome, weave.flat(), tube(arc(0.045, 0, 180, 10, (x, y) => [x, 0.392 + y * 0.6, 0]), 0.006, 6)), 40],
      ['#brass', join([0, 0.11, 0.22].flatMap((y) => [0.02, 0.05, 0.08].map((h) => spin(tube([[-0.018, y + h, 0.1868], [0.018, y + h, 0.1868]], 0.0012, 4), 0, y * 900))))],
    ];
  },

  bowl_noodle() {
    const rnd = random(9);
    const strand = () => {
      const [a, r, w] = [rnd() * TAU, rnd() * 0.035, 0.02 + rnd() * 0.02];
      const p = Array.from({ length: 7 }, (_, k) => {
        const q = a + k * 0.85;
        return [cos(a) * r + cos(q) * w, 0.0605 + rnd() * 0.009 + (0.05 - r) * 0.08, sin(a) * r + sin(q) * w];
      });
      return tube(curve(p, 3), 0.0019, 5);
    };
    const egg = (x, z, a) => [['#egg', move(spin(scale(lathe([[0.0215, 0], [0.02, -0.006], [0, -0.014]].reverse(), 18), 1, 1, 1.25), 0, a), x, 0.071, z)], ['#egg', move(spin(scale(lathe([[0.0215, 0], [0.011, 0.0005]], 18), 1, 1, 1.25), 0, a), x, 0.071, z)], ['#yolk', move(rod(0.0115, 0, 0.0016, 14, 0.001), x, 0.071, z)]];
    return [
      ['paint', lathe([[0, 0.004], [0.036, 0.004], [0.036, 0], [0.04, 0], [0.041, 0.01], [0.062, 0.02], [0.08, 0.045], [0.089, 0.078], [0.09, 0.08], [0.0875, 0.0795], [0.078, 0.047], [0.06, 0.024], [0, 0.018]], 40), 50],
      ['#blue', join(lathe([[0.0842, 0.059], [0.0872, 0.069]], 40), lathe([[0.0884, 0.0735], [0.0893, 0.0765]], 40))],
      ['#broth', lathe([[0.082, 0.0605], [0, 0.0605]], 32)],
      ['#noodle', join(Array.from({ length: 26 }, strand))],
      ...egg(0.04, 0.02, 30), ...egg(0.026, 0.05, 70),
      ['#nori', join([0, 1, 2].map((k) => move(spin(box(-0.022, 0, -0.0006, 0.022, 0.055, 0.0006, 0.0003), -18 - k * 4, 0), -0.03 + k * 0.012, 0.05, -0.062 + k * 0.004)))],
      ['#leek', join(Array.from({ length: 22 }, () => move(spin(cup(0.0035, 0.0035, 0.003, 0.001, 8), rnd() * 40, rnd() * 90), -0.03 + (rnd() - 0.5) * 0.05, 0.071, 0.015 + (rnd() - 0.5) * 0.05)))],
      ['#red', join([-1, 1].map((s) => tube([[-0.1, 0.0835, 0.03 + s * 0.004], [0.13, 0.0835, 0.052 + s * 0.007]], (t) => mix(0.0018, 0.0033, t), 6)))],
    ];
  },

  shrine() {
    const stone = join(box(-0.4, 0, -0.35, 0.4, 0.22, 0.35, 0.018, 2), box(-0.33, 0.22, -0.28, 0.33, 0.5, 0.28, 0.014, 2), box(-0.36, 0.5, -0.31, 0.36, 0.56, 0.31, 0.012, 2), box(-0.16, 0.56, 0.2, 0.16, 0.6, 0.33, 0.008));
    const post = (x, z) => box(x - 0.022, 0.58, z - 0.022, x + 0.022, 1.24, z + 0.022, 0.004);
    const wall = join(Array.from({ length: 5 }, (_, k) => box(-0.235 + k * 0.095, 0.62, -0.2, -0.143 + k * 0.095, 1.22, -0.185, 0.003)), [-1, 1].flatMap((s) => Array.from({ length: 4 }, (_, k) => box(s * 0.235, 0.62, -0.18 + k * 0.085, s * 0.25, 1.22, -0.098 + k * 0.085, 0.003))));
    const door = (s) => {
      const bars = join(box(0, 0.62, 0, 0.012, 1.18, 0.014, 0.002), box(0.198, 0.62, 0, 0.21, 1.18, 0.014, 0.002), box(0, 0.62, 0, 0.21, 0.64, 0.014, 0.002), box(0, 1.16, 0, 0.21, 1.18, 0.014, 0.002), box(0, 0.8, 0, 0.21, 0.815, 0.014, 0.002), box(0.01, 0.635, 0.004, 0.2, 0.805, 0.01, 0.001), Array.from({ length: 6 }, (_, k) => box(0.035 + k * 0.0265, 0.81, 0.004, 0.0425 + k * 0.0265, 1.165, 0.011, 0.001)), [0.93, 1.05].map((y) => box(0.005, y, 0.002, 0.205, y + 0.008, 0.013, 0.001)));
      return move(scale(spin(bars, 0, s > 0 ? -58 : -14), -s, 1, 1), s * 0.22, 0, 0.19);
    };
    // Curved eaves in overlapping courses of bark.
    const roof = [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, k) => {
      const at = (t) => [0.02 + t * 0.4, 1.55 - 0.31 * t ** 0.72 + 0.03 * t * t];
      const sheet = grid(8, 3, (u, v) => {
        const t = (k + v * 1.25) / 6.25;
        const [z, y] = at(t);
        const x = (u * 2 - 1) * 0.4;
        return [x, y + v * 0.012 + abs(u * 2 - 1) ** 3 * 0.02 * t, z, x, z];
      });
      return spin(join(sheet, move(sheet, 0, -0.016, 0)), 0, s > 0 ? 0 : 180);
    }));
    const eave = [-1, 1].map((s) => tube(Array.from({ length: 9 }, (_, k) => { const x = k / 4 - 1; return [x * 0.4, 1.268 + abs(x) ** 3 * 0.02, s * 0.42]; }), 0.012, 6));
    const gable = [-1, 1].map((s) => plate([[0.26, 1.24], [0.16, 1.36], [0, 1.52], [-0.16, 1.36], [-0.26, 1.24]], 0.014, 0.002)).map((q, k) => spin(move(q, 0, 0, 0.27), 0, k ? -90 : 90));
    const shide = (x) => join(...[0, 1, 2].map((k) => box(x - 0.014 + k * 0.012, 1.11 - k * 0.045, 0.262, x + 0.014 + k * 0.012, 1.16 - k * 0.045, 0.2635, 0.0005)));
    return [
      ['concrete', stone],
      ['timber', join([[-0.24, 0.19], [0.24, 0.19], [-0.24, -0.19], [0.24, -0.19]].map(([x, z]) => post(x, z)), wall, door(-1), door(1), box(-0.31, 0.56, -0.25, 0.31, 0.6, 0.25, 0.005), box(-0.31, 1.22, -0.23, 0.31, 1.26, 0.23, 0.005), gable, eave, Array.from({ length: 9 }, (_, k) => [-1, 1].map((s) => tube([[-0.36 + k * 0.09, 1.38, s * 0.2], [-0.36 + k * 0.09, 1.262, s * 0.4]], 0.009, 5))).flat())],
      ['wood', join(roof, box(-0.42, 1.53, -0.035, 0.42, 1.585, 0.035, 0.008), [-0.24, 0, 0.24].map((x) => move(spin(rod(0.026, -0.075, 0.075, 12, 0.005), 90), x, 1.608, 0)), [-0.4, 0.4].flatMap((x) => [-1, 1].map((s) => move(spin(box(-0.01, -0.02, -0.016, 0.01, 0.24, 0.016, 0.003), s * 38), x, 1.5, 0)))), 30],
      ['rope', scaleRope(tube(curve([[-0.24, 1.2, 0.235], [-0.13, 1.165, 0.258], [0, 1.15, 0.265], [0.13, 1.165, 0.258], [0.24, 1.2, 0.235]], 6), (t) => 0.009 + 0.012 * sin(t * PI), 8), 0.02)],
      ['#white', join(shide(-0.12), shide(0), shide(0.12), [-0.09, 0.09].map((x) => move(lathe([[0, 0], [0.012, 0], [0.028, 0.012], [0.026, 0.013], [0, 0.004]], 18), x, 0.6, 0.275)))],
      ['#brass', join(move(lathe([[0, -0.05], [0.028, -0.045], [0.034, -0.025], [0.028, -0.005], [0.008, 0.004], [0, 0.004]], 18), 0, 1.1, 0.23), rod(0.055, 0.62, 0.626, 24, 0.001), move(spin(rod(0.06, 0, 0.006, 28, 0.002), 90), 0, 0.92, -0.06))],
      ['beam', join([-0.14, 0.14].map((x) => move(lathe([[0, 0], [0.018, 0.004], [0.02, 0.05], [0.012, 0.075], [0, 0.08]], 12), x, 0.64, 0.02)))],
      ['#red', join(box(-0.1, 0.602, -0.1, 0.1, 0.72, -0.02, 0.004))],
      ['#leek', join([-1, 1].map((s) => join(Array.from({ length: 9 }, (_, k) => move(spin(box(-0.012, 0, -0.001, 0.012, 0.09, 0.001, 0.0008), 30 + k * 7, k * 73), s * 0.13, 0.67 + k * 0.008, 0.26)))))],
      ['#cream', join([-0.13, 0.13].map((x) => move(cup(0.016, 0.02, 0.075, 0.003, 14), x, 0.602, 0.26)))],
    ];
  },

  ivy_hanging: () => ivy(21, 14, (rnd) => {
    const [x, z, long] = [(rnd() - 0.5) * 0.5, 0.03 + rnd() * 0.05, 0.55 + 1.2 * rnd() ** 0.7];
    const [a, b] = [rnd() * 6, (rnd() - 0.5) * 0.18];
    return Array.from({ length: 9 }, (_, k) => { const t = k / 8; return [x + b * t + 0.03 * sin(a + t * 7), 0.02 - t * long, z + 0.03 * sin(a * 2 + t * 5) * t]; });
  }, 0.034, (x, y) => min(1, max(0, -y / 1.8)) * 0.8),
  ivy_wall: () => ivy(33, 26, (rnd) => {
    const [x, tall] = [(rnd() - 0.5) * 0.8, 0.7 + 1.2 * rnd() ** 0.6];
    const [a, b] = [rnd() * 6, (rnd() - 0.5) * 1.3];
    return Array.from({ length: 9 }, (_, k) => { const t = k / 8; return [max(-0.72, min(0.72, x + b * t + 0.06 * sin(a + t * 8))), -1 + t * tall, 0.012]; });
  }, 0.036, () => 0.12),

  rubble() {
    const rnd = random(77);
    const chunk = (size, seg) => {
      const cuts = Array.from({ length: 7 }, () => { const [a, b] = [rnd() * TAU, rnd() * 2 - 1]; const q = sqrt(1 - b * b); return [cos(a) * q, b, sin(a) * q, 0.55 + rnd() * 0.3]; });
      const [a, b, c] = [size * (0.7 + rnd() * 0.6), size * (0.4 + rnd() * 0.4), size * (0.7 + rnd() * 0.5)];
      const faces = [[0, 0], [90, 0], [180, 0], [270, 0], [0, 90], [0, -90]].map(([y, x]) => spin(grid(seg, seg, (u, v) => [u * 2 - 1, v * 2 - 1, 1, 0, 0]), x, y));
      const noise = (x, y, z) => sin(x * 9.1 + y * 4.7 + cuts[0][3] * 40) * sin(y * 8.3 + z * 6.1 + cuts[1][3] * 40) * 0.05;
      const s = warp(join(faces), (x, y, z) => {
        let p = [x, y, z];
        for (const [i, j, k, d] of cuts) { const h = p[0] * i + p[1] * j + p[2] * k - d; if (h > 0) p = [p[0] - i * h, p[1] - j * h, p[2] - k * h]; }
        const n = 1 + noise(x, y, z);
        return [p[0] * a * n, p[1] * b * n, p[2] * c * n];
      });
      const shift = rnd() * 4;
      const o = { ...s, t: s.p.flatMap((_, k) => (k % 3 ? [] : [s.p[k] + s.p[k + 1] * 0.5 + shift, s.p[k + 2] + s.p[k + 1] * 0.6])) };
      return spin(o, rnd() * 50 - 25, rnd() * 360, rnd() * 50 - 25);
    };
    const lay = (n, size, seg, spread) => Array.from({ length: n }, (_, k) => {
      const [a, q] = [k * 2.39996 + rnd() * 0.5, sqrt((k + 0.5) / n)];
      const s = size * (0.6 + rnd() * 0.8);
      return move(chunk(s, seg), cos(a) * q * 0.72 * spread, max(0, (1 - q * 1.15)) * 0.34 + s * 0.22, sin(a) * q * 0.6 * spread);
    });
    const bar = (x, z, a) => spin(move(tube(curve([[0, 0.1, 0], [0.1, 0.28, 0.02], [0.32, 0.4, 0.05], [0.42, 0.36 + a * 0.0004, 0.15]], 4), 0.007, 6), x, 0, z), 0, a);
    return [
      ['concrete', join(lay(24, 0.17, 4, 0.9), lay(34, 0.06, 2, 1.05), lay(40, 0.025, 1, 1.1)), 24],
      ['rust', join(bar(0.05, 0.1, 20), bar(-0.1, 0.05, 150), bar(0, -0.1, 260), bar(0.1, 0, 300))],
    ];
  },

  rope_coil() {
    const rnd = random(4);
    const p = [];
    for (let k = 0; k <= 170; k++) {
      const t = k / 170;
      const [turn, layer] = [t * 9, Math.floor(t * 3.999)];
      const q = (t * 4) % 1;
      const r = 0.265 - (layer % 2 ? 1 - q : q) * 0.13;
      p.push([cos(turn * TAU) * r * (1 + 0.03 * sin(k * 0.7)), 0.027 + layer * 0.047 + rnd() * 0.004, sin(turn * TAU) * r * (1 + 0.03 * sin(k * 0.9))]);
    }
    p.push([0.2, 0.16, 0.22], [0.28, 0.06, 0.27], [0.3, 0.025, 0.2], [0.29, 0.024, 0.05]);
    return [['rope', scaleRope(tube(curve(p, 1), 0.026, 9), 0.026)]];
  },
};

/** The rope picture holds one turn of the lay and goes round the rope once. */
function scaleRope(s, r = 0.0032) {
  return { ...s, t: s.t.map((v) => v / (TAU * r)) };
}

function meter(x, y, z = 0) {
  const at = (s) => move(s, x, y, z);
  return [
    ['paint', at(join(box(-0.085, -0.15, 0, 0.085, 0.12, 0.05, 0.01, 2), box(-0.06, -0.145, 0.04, 0.06, -0.075, 0.075, 0.008, 2), move(spin(rod(0.076, 0, 0.022, 32, 0.004), 90), 0, 0.035, 0.045)))],
    ['dial', at(panel(-0.052, -0.017, 0.052, 0.087, 0.07, [0, 0, 1, 1], 1))],
    ['glass', at(move(spin(lathe([[0.068, 0], [0.068, 0.045], [0.06, 0.056], [0.03, 0.062], [0, 0.063]], 28), 90), 0, 0.035, 0.066))],
    ['zinc', at(join(move(spin(lathe([[0.07, 0], [0.074, 0.002], [0.074, 0.01], [0.07, 0.012]], 32), 90), 0, 0.035, 0.066), bolt(-0.045, -0.11, 0.075, 0.005), bolt(0.045, -0.11, 0.075, 0.005)))],
    ['#red', at(move(box(-0.006, -0.012, 0, 0.006, 0.004, 0.004, 0.001), 0, -0.1, 0.075))],
  ];
}

/** Paper over bamboo hoops, black caps, a ring to hang from; `full` is how much the belly swells. */
function lantern(r, h, ribs, region, full) {
  const cap = 0.028;
  const [y0, y1] = [-h + cap, -cap - 0.05];
  const belly = (t) => r * (1 - full * abs(t * 2 - 1) ** 2.6 * 0.72);
  const steps = ribs * 3;
  const profile = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    // The paper sinks in between hoops.
    return [belly(t) - 0.0035 * sin(t * ribs * PI) ** 2, mix(y0, y1, t)];
  });
  const end = belly(0);
  return [
    ['paper', label(profile, 32, region), 60],
    ['#black', join(lathe([[end - 0.014, y0 - 0.004], [end + 0.003, y0 - cap], [end + 0.004, y0 - cap + 0.004], [end + 0.004, y0 + 0.002], [end - 0.004, y0 + 0.004]], 32), lathe([[end - 0.004, y1 - 0.004], [end + 0.004, y1 - 0.002], [end + 0.004, y1 + cap - 0.003], [end + 0.001, y1 + cap], [end - 0.016, y1 + cap], [end - 0.016, y1]], 32), box(-end, y1 + cap - 0.004, -0.006, end, y1 + cap + 0.001, 0.006, 0.001))],
    ['zinc', join(tube([[-end + 0.004, y1 + cap - 0.002, 0], ...arc(end * 0.55, 160, 20, 8, (x, y) => [x, y1 + cap + y * 0.42, 0]), [end - 0.004, y1 + cap - 0.002, 0]], 0.0018, 5), tube([[0, y1 + cap + end * 0.225, 0], [0, 0, 0]], 0.0018, 5))],
    ['#red', join(tube([[0, y0 - cap + 0.004, 0], [0, y0 - cap - 0.001, 0]], 0.002, 4))],
  ];
}

const LEAVES = [[0.051, 0.016, 0.375, 0.32], [0.621, 0.055, 0.867, 0.313], [0.063, 0.371, 0.402, 0.676], [0.625, 0.395, 0.906, 0.633], [0.59, 0.691, 0.895, 0.973], [0.043, 0.695, 0.426, 0.984]];
/** Stems with leaves on both sides, each leaf folded along its midrib and facing away from the wall. */
function ivy(seed, stems, path, size, sway) {
  const rnd = random(seed);
  const [wood, leaves] = [[], []];
  for (let s = 0; s < stems; s++) {
    const p = curve(path(rnd), 3);
    wood.push(tube(p, (t) => mix(0.004, 0.0015, t), 4));
    for (let k = 1; k < p.length; k++)
      for (let q = 0; q < 2; q++) {
        const t = k / p.length;
        const w = size * (1.1 - 0.5 * t) * (0.7 + rnd() * 0.6);
        const [u0, v0, u1, v1] = LEAVES[Math.floor(rnd() * 6)];
        const fold = 0.25 + rnd() * 0.3;
        const leaf = grid(2, 2, (u, v) => { const x = u * 2 - 1; return [x * w, v * 2 * w * 0.94, abs(x) * w * fold - v * v * w * 0.35, mix(u0, u1, u), mix(v1, v0, v)]; });
        const side = q ? 1 : -1;
        const turned = spin(move(leaf, 0, 0.008, 0), -20 - rnd() * 35, side * rnd() * 40, side * (70 + rnd() * 70));
        leaves.push(move(turned, p[k][0] + side * 0.01, p[k][1], p[k][2] + 0.012 + rnd() * 0.035));
      }
  }
  const [stem, leaf] = [join(wood), join(leaves)];
  const off = (shape) => warp(shape, (x, y, z) => [x, y, max(0.003, z)]);
  return [['timber', off(stem)], ['ivy', { ...off(leaf), bend: sway }, 80]];
}

export const build = (raw, name) => {
  if (!MODELS[name]) throw new Error(`no model ${name}`);
  return dress(raw, MODELS[name]());
};
