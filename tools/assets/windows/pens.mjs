/** Tubes, stars, leaves and limbs to draw neon signs with, and the colours of the gases. */
import { spline, trace } from './trace.mjs';

export const rad = (d) => (d * Math.PI) / 180;
/** A bent tube through points; a straight one keeps its corners. */
export const c = (...p) => spline(p, 10);
export const l = (...p) => p;
export const arc = (x, y, rx, ry, from, to) => {
  const n = Math.max(8, Math.ceil((Math.abs(to - from) * Math.max(rx, ry)) / 900));
  return Array.from({ length: n + 1 }, (_, i) => rad(from + ((to - from) * i) / n)).map((a) => [x + rx * Math.cos(a), y + ry * Math.sin(a)]);
};
/** A whole ring, but for the gap where the tube turns to the wall. */
export const ring = (x, y, r, ry = r, at = -90) => arc(x, y, r, ry, at + 700 / r / 2, at + 360 - 700 / r / 2);
export const turn = (lines, deg, x = 500, y = 500) => lines.map((p) => p.map(([a, b]) => [x + (a - x) * Math.cos(rad(deg)) - (b - y) * Math.sin(rad(deg)), y + (a - x) * Math.sin(rad(deg)) + (b - y) * Math.cos(rad(deg))]));
export const put = (lines, k, x = 0, y = 0) => lines.map((p) => p.map(([a, b]) => [500 + (a - 500) * k + x, 500 + (b - 500) * k + y]));
export const flip = (lines, x = 500) => lines.map((p) => p.map(([a, b]) => [2 * x - a, b]));
export const both = (lines, x = 500) => [...lines, ...flip(lines, x)];
export const ripple = (x0, x1, y, amp, n) => Array.from({ length: n * 16 + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / (n * 16), y + amp * Math.sin((i / 8) * Math.PI)]);
/** Breaking wavelets, crest after crest. */
export const surf = (x0, x1, y, h, n) => {
  const w = (x1 - x0) / n;
  return Array.from({ length: n }, (_, i) => x0 + i * w).map((x) => c([x + w * 0.04, y + h * 0.1], [x + w * 0.3, y], [x + w * 0.62, y + h * 0.25], [x + w * 0.86, y + h * 0.8], [x + w * 0.74, y + h], [x + w * 0.6, y + h * 0.78], [x + w * 0.7, y + h * 0.62]));
};
export const star = (x, y, r, points = 5, inner = 0.42, at = 90) => {
  const p = Array.from({ length: points * 2 }, (_, i) => rad(at + (i * 180) / points)).map((a, i) => [x + (i % 2 ? inner : 1) * r * Math.cos(a), y + (i % 2 ? inner : 1) * r * Math.sin(a)]);
  return [[...p, p[0]]];
};
export const sparkle = (x, y, r) => [l([x, y + r * 0.28], [x, y + r]), l([x, y - r * 0.28], [x, y - r]), l([x + r * 0.22, y], [x + r * 0.75, y]), l([x - r * 0.22, y], [x - r * 0.75, y])];
/** A petal or leaf from its foot at x, y towards `deg`. */
export const petal = (x, y, long, wide, deg, tip = 0.6) => {
  const at = (u, v) => [x + long * u * Math.cos(rad(deg)) - v * Math.sin(rad(deg)), y + long * u * Math.sin(rad(deg)) + v * Math.cos(rad(deg))];
  const side = (s) => c(at(0.03, s * wide * 0.12), at(0.25, s * wide * 0.4), at(tip, s * wide * 0.5), at(0.88, s * wide * 0.26), at(0.985, s * wide * 0.03));
  return [side(1), side(-1)];
};
/** Leaf of a coconut palm: midrib with leaflets hanging from it. */
export const frond = (x, y, dx, dy, droop, wide, teeth = 7) => {
  const at = (t) => [x + dx * t, y + dy * t - droop * t * t];
  const upper = c(...Array.from({ length: 6 }, (_, i) => at(0.06 + (0.94 * i) / 5)));
  const lower = [];
  for (let i = 0; i < teeth; i++) {
    const t = 0.16 + (0.82 * i) / teeth;
    const [p, q, r] = [at(t), at(t + 0.11), at(t + 0.82 / teeth)];
    const w = wide * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.85)) + 14;
    lower.push([p[0] + dx * 0.01, p[1] - w * 0.38], [q[0], q[1] - w], [r[0], r[1] - w * 0.36]);
  }
  return [upper, lower];
};
/** Round limbs and polygons as one silhouette. */
export const limb = (...joints) => {
  const out = [];
  for (let i = 0; i + 1 < joints.length; i++) {
    const [[x0, y0, r0], [x1, y1, r1]] = [joints[i], joints[i + 1]];
    const d = Math.hypot(x1 - x0, y1 - y0) || 1;
    const lean = Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / d)));
    const a = Math.atan2(y1 - y0, x1 - x0);
    const half = (x, y, r, from, to) => Array.from({ length: 13 }, (_, k) => from + ((to - from) * k) / 12).map((v) => [x + r * Math.cos(v), y + r * Math.sin(v)]);
    out.push([...half(x1, y1, r1, a - lean, a + lean), ...half(x0, y0, r0, a + lean, a + 2 * Math.PI - lean)]);
  }
  return out;
};
export const ccw = (p) => (p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - y * p[(i + 1) % p.length][0], 0) < 0 ? [...p].reverse() : p);
export const shape = (parts, options) => trace(parts.map(ccw), options);
export const within = ([x0, y0, x1, y1]) => (p) => {
  const [x, y] = [0, 1].map((k) => p.reduce((s, v) => s + v[k], 0) / p.length);
  return x > x0 && x < x1 && y > y0 && y < y1;
};

export const PINK = 'ff3d8a', RED = 'ff3a30', ORANGE = 'ff7a2e', AMBER = 'ffae4a', YELLOW = 'ffd84f', GREEN = '3dff8f', MINT = '7dffd0', CYAN = '3fdcff', BLUE = '4a7bff', VIOLET = 'a66bff', WHITE = 'fff0de', ROSE = 'ff9ecb';
