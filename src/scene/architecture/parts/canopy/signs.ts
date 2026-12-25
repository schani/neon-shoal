import type { MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { bladeSign, wallSign } from '../common';
import { type Look } from './look';
import { vineCurtain } from './plants';
import { reachOf, type Site } from './rules';

/** Who trades up here: nurseries, tea, clinics, kitchens that grow their own. */
const TRADES = [['plant'], ['mushroom', 'food'], ['health'], ['drink'], ['plant', 'shop']] as const;
const LIGHTS = [0x7dff9a, 0xff7ad0, 0xffc27a, 0x79e0ff] as const;

/** A sign or two a house, up among the windows, and the creepers that have found its brackets. */
export function signs(w: MeshWriter, c: WallCtx, k: Look, s: Site): void {
  const { building: b, level, opposite, wall } = c;
  const e = wall.edge;
  const f = (n: number) => c.frnd(e, 500 + n);
  if (b.aspects[e] === 'rear' || level < 2 || opposite < 4.5 || c.rise > 0 || f(0) > 0.68) return;
  const from = Math.min(b.to, 2 + Math.floor(3.5 * f(1)));
  const wide = f(2) < 0.35;
  if (level !== from && !(f(3) < 0.35 && level === from + 3)) return;
  const tags = TRADES[Math.floor(f(4) * TRADES.length)]!;
  const color = LIGHTS[Math.floor(f(5) * LIGHTS.length)]!;
  const seed = (f(6) + level * 0.37) % 1;
  const taken = [
    ...s.openings.filter((o) => !wide || o.y1 > 2.55 || o.reach).map((o) => [o.x0 - (o.reach ? 0.9 : 0.12), o.x1 + (o.reach ? 0.9 : 0.12)] as const),
    ...s.features.filter((t) => t.z > 0 || t.rule.clears || reachOf(t)).map((t) => [t.x0 - 0.15, t.x1 + 0.15] as const),
    [c.w - 0.3, c.w] as const,
  ].sort((p, q) => p[0] - q[0]);
  let [x, at, room] = [0.3, 0, 0];
  for (const [p, q] of taken) {
    if (p - x > room) [at, room] = [x, p - x];
    x = Math.max(x, q);
  }
  if (wide) {
    if (room < 1.4) return;
    const l = Math.min(room, 2.6);
    const m = at + l / 2 + (room - l) * f(7);
    const got = wallSign(w, 'wide', seed, m, 2.62, 0.55, l, color, 0.42, 0.2, { tags });
    vineCurtain(w, m - got * (0.5 - 0.3 * f(8)), 3.2, 0.33, got * 0.45, 0.45 + 0.5 * f(9), f(9));
    return;
  }
  if (room < 0.36) return;
  const [m, y, tall] = [at + 0.18 + (room - 0.36) * f(7), 0.5 + 0.4 * f(8), 2.1 + 0.6 * f(9)];
  const reach = bladeSign(w, seed, m, y, tall, 1.2, color, 0.42, 0, { tags });
  for (const side of [-1, 1]) {
    w.push().translate(m + side * 0.1, y + tall + 0.12, side > 0 ? reach : 0.1).rotate('y', (side * Math.PI) / 2);
    vineCurtain(w, 0, 0, 0, (reach - 0.1) * (0.4 + 0.5 * k.grown), 0.4 + 0.8 * k.grown * f(10), f(11) + side * 0.2);
    w.pop();
  }
}
