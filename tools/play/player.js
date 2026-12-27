// What a player does who follows the coach: a platform, a house, a street, then houses along it. Runs in the page (or in the simulation).
// next(ns, n) -> { points: [[x, y], ...], key, what } for stroke n (from 1); key: number key of the style, pressed before.
export function next(ns, n) {
  const { game, town, scene } = ns;
  const { grid } = town;
  const W = innerWidth, H = innerHeight, LEVELS = town.rooms.length / grid.cellCount;
  const top = (level) => 1.2 + level * 3.4;
  const near = (c, k) => grid.neighbors[c * 4 + k];
  const chain = (c, k, len) => {
    const out = [];
    while (out.length < len) {
      const next = near(c, k);
      if (next < 0) break;
      k = (grid.neighborEdges[c * 4 + k] + 2) % 4;
      out.push([(c = next), k]);
    }
    return out;
  };
  const px = (x, y, z) => {
    const p = scene.project(x, y, z);
    return p && [((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H];
  };
  const mid = (c, level) => px(grid.centers[c * 2], top(level - 1) - (level ? 0 : 1.2 - 3.4), grid.centers[c * 2 + 1]);
  const around = [];
  for (let dy = -60; dy <= 90; dy += 6) for (let dx = -60; dx <= 60; dx += 6) around.push([dx, dy]);
  around.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  /** A pixel where a click builds exactly this room. */
  const spot = (c, level) => {
    const m = mid(c, level);
    if (!m) return null;
    for (const [dx, dy] of around) {
      const [x, y] = [m[0] + dx, m[1] + dy];
      if (x < 20 || x > W - 20 || y < 110 || y > H - 110) continue;
      const t = game.builder.aim(game.rayAt(x, y));
      if (t.cell === c && t.level === level) return [x, y];
    }
    return null;
  };
  const drag = (cells, level) => {
    const todo = cells.filter((c) => c >= 0 && !town.has(c, level) && (!level || town.has(c, level - 1)));
    for (const order of [todo, [...todo].reverse()]) {
      const first = order.length && spot(order[0], level);
      if (first) return [first, ...order.slice(1).map((c) => mid(c, level)).filter(Boolean)];
    }
    return null;
  };
  const click = (c) => {
    const p = spot(c, town.top(c) + 1);
    return p && [p];
  };
  if (n === 1) return { points: [[W / 2 + 4, H * 0.6]], what: 'sea' };
  if (n === 2) return { points: click(game.builder.plot), what: 'first house' };
  const plan = (ns.plan ??= (() => {
    const quay = [...game.lane];
    const { yaw } = scene.orbit;
    const depth = (c) => -(grid.centers[c * 2] * Math.sin(yaw) + grid.centers[c * 2 + 1] * Math.cos(yaw));
    const i = Math.min(2, quay.length - 1);
    const from = quay[i];
    const back = [0, 1, 2, 3].find((k) => near(from, k) === quay[i - 1]);
    const [k, front] = [(back + 1) % 4, (back + 3) % 4].sort((a, b) => depth(near(from, b)) - depth(near(from, a)));
    const alley = chain(from, k, 5);
    const row = (side) => alley.map(([c, k]) => near(c, (k + side) % 4));
    const wing = (side) => chain(alley[0][0], (alley[0][1] + side) % 4, 4).slice(1).map(([c]) => c);
    const [left, right, west, east] = [row(1), row(3), wing(1), wing(3)];
    const square = [near(from, front), ...chain(from, front, 1).flatMap(([c, k]) => [near(c, (k + 1) % 4), near(c, (k + 3) % 4)])];
    // Style and floors that each house is to have in the end.
    const wish = new Map();
    const want = (cells, key, floors) => cells.forEach((c, i) => wish.set(c, [typeof key === 'number' ? key : key[i], floors[i]]));
    want(left, [1, 1, 1, 6, 3], [2, 3, 3, 5, 7]);
    want(right, [1, 1, 1, 1, 1], [3, 2, 4, 5, 6]);
    want(west, 2, [2, 3, 2]);
    want(east, 2, [3, 2, 3]);
    return { quay, alley: alley.map(([c]) => c), left, right, west, east, square, wish };
  })());
  const { quay, alley, left, right, west, east, square, wish } = plan;
  /** One floor more on the house in sight that lacks most. */
  const raise = (more = false) => {
    const lack = [...wish].map(([c, [key, floors]]) => ({ c, key, d: town.top(c) > 0 ? floors - town.top(c) : 0 })).filter((x) => x.d > 0);
    lack.sort((a, b) => b.d - a.d);
    for (const { c, key } of lack) {
      const p = click(c);
      if (p) return { points: p, key, what: 'floor ' + (town.top(c) + 1) };
    }
    if (more) return { points: null, what: 'nothing in sight to raise' };
    for (const w of wish.values()) w[1]++;
    return raise(true);
  };
  const rows = { 3: [quay, 0], 4: [alley, 0], 5: [left, 0], 6: [right, 0], 7: [left, 1], 8: [right, 1], 9: [left, 2], 10: [right, 2], 13: [west, 0], 14: [west, 1, 2], 15: [east, 0], 16: [east, 1, 2], 22: [square, 0] };
  const row = rows[n];
  const points = row && drag(row[0], row[1]);
  return points ? { points, key: row[2] ?? 1, what: 'row' } : raise();
}
