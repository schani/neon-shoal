/**
 * Double-ended harbour ferry: green hull, a cream house on two decks with lit saloons, a wheelhouse at each end. Twenty-six metres.
 * What is large and flat is made of panels; the solids of it only tell how open and worn a place is.
 */
import { BENCHES } from '../../../../src/engine/vehicles/assets.ts';
import { ART } from '../art.mjs';
import { bar, lathe, move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { batten, frame, ledge, lengthOf, lid, outset, pane, Panels, sidesOf, wall } from '../panels.mjs';
import { fender, lantern, lifebuoy, people, rail } from '../parts.mjs';
import { above, below, box, join, prism, rod } from '../sdf.mjs';
import { hull } from './hull.mjs';

/** Outline of a deck `l` metres to either end and `w` to either side. */
const deck = (l, w) => [[-w * 0.72, l], [w * 0.72, l], [w, l - 1.1], [w, 1.1 - l], [w * 0.72, -l], [-w * 0.72, -l], [-w, 1.1 - l], [-w, l - 1.1]];
const [FRONT, PORT, BACK, STARBOARD] = [0, 2, 4, 6];
/** Every panel at every level but the last. */
const WHOLE = { last: 3, whole: 3, edge: 0.4 };
const PITCH = 1.32;
/** What the pane of a window of the passenger decks tells the shader: which it is, and how high above the floor. */
const PANES = 64;
const TALL = 2.6;

export function ferry(quick = 1) {
  const c = new Craft('ferry', [8.6, 11.2, 26.6], { h: 0.024, quick, deep: 0.9, between: true });
  const lines = hull({
    plan: [[-1, 3.95], [6, 3.85], [10.5, 2.7], [12.9, 0.7], [13.1, 0.3]],
    sheer: [[-1, 1.45], [7, 1.5], [13, 1.95]],
    keel: [[-1, -1.2], [13, -1.2]],
    section: [[0, 0.75], [0.4, 0.92], [1, 1], [1.8, 1.05]],
    depth: 2.2, rake: 0.8, slope: 0.8,
  });
  const body = lines.body.double();
  const [f1, f2, f3] = [1.36, 3.95, 6.45];
  const flat = (coat, meshes, tone = 0.5, more = WHOLE) => c.form(coat, merge(Array.isArray(meshes) ? meshes : [meshes]), { ...more, tone: () => tone });

  // Hull: plates between lines along it, the bow raked at either end.
  const sheer = (z) => lines.sheer(Math.abs(z));
  const wide = (y, z) => Math.max(0, lines.wide(y, Math.abs(z)));
  /** Where her end is cut off flat. */
  const tip = (y) => {
    let [a, b] = [11, 14];
    for (let i = 0; i < 24; i++) wide(y, (a + b) / 2) > 0.22 ? (a = (a + b) / 2) : (b = (a + b) / 2);
    return a;
  };
  const stations = Array.from({ length: 73 }, (_, i) => Math.sin(((i - 36) / 36) * 1.35) / Math.sin(1.35));
  /** Strip of the ship's side between two heights, `out` metres off it. */
  const strake = (low, high, rows, out = 0) => {
    const m = new Panels();
    const at = (u, k, s) => {
      const reach = tip(low(0) + (high(0) - low(0)) * k);
      const z = u * reach;
      const y = low(z) + (high(z) - low(z)) * k;
      return [s * (wide(y, z) + out), y, z + Math.sign(u) * (Math.abs(u) > 0.999 ? out : 0)];
    };
    const e = 0.004;
    const soft = (u, k, s) => {
      const [p, q, r, t] = [at(Math.min(1, u + e), k, s), at(Math.max(-1, u - e), k, s), at(u, Math.min(1, k + e), s), at(u, Math.max(0, k - e), s)];
      const [a, b] = [[0, 1, 2].map((i) => p[i] - q[i]), [0, 1, 2].map((i) => r[i] - t[i])];
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((v) => v * -s);
      const l = Math.hypot(...n) || 1;
      return n.map((v) => v / l);
    };
    for (const s of [1, -1])
      for (let i = 1; i < stations.length; i++)
        for (let j = 1; j <= rows; j++) {
          const q = [[stations[i], (j - 1) / rows], [stations[i - 1], (j - 1) / rows], [stations[i - 1], j / rows], [stations[i], j / rows]];
          if (s < 0) q.reverse();
          m.quad(q.map(([u, k]) => at(u, k, s)), { soft: q.map(([u, k]) => soft(u, k, s)) });
        }
    for (const u of [1, -1])
      for (let j = 1; j <= rows; j++) m.quad([at(u, (j - 1) / rows, -u), at(u, (j - 1) / rows, u), at(u, j / rows, u), at(u, j / rows, -u)]);
    return m.mesh;
  };
  const under = (d) => (z) => sheer(z) - d;
  /** Shelf round the ship at height `y`, from `a` to `b` metres off its side; shaded as a worn edge, or it would glitter from afar. */
  const shelf = (y, a, b, up) => {
    const reach = tip(y(13));
    const ring = (out) => [...stations.map((u) => [-(wide(y(u * reach), u * reach) + out), u * (reach + (Math.abs(u) > 0.999 ? out : 0))]), ...stations.map((u) => [wide(y(u * reach), u * reach) + out, u * (reach + (Math.abs(u) > 0.999 ? out : 0))]).reverse()];
    const [p, q] = [ring(b), ring(a)];
    const m = new Panels();
    p.forEach(([x, z], i) => {
      const j = (i + 1) % p.length;
      const l = Math.hypot(z - p[j][1], p[j][0] - x) || 1;
      const soft = Array(4).fill([(0.9 * (z - p[j][1])) / l, up ? 0.44 : -0.44, (0.9 * (p[j][0] - x)) / l]);
      const corners = [[x, y(z), z], [p[j][0], y(p[j][1]), p[j][1]], [q[j][0], y(q[j][1]), q[j][1]], [q[i][0], y(q[i][1]), q[i][1]]];
      m.quad(up ? corners : corners.reverse(), { soft });
    });
    return m.mesh;
  };
  c.solids.push(body, lines.belt(0.1, 0.34, 0.14, 0.05).double(), lines.belt(0.75, 0.87, 0.08, 0.03).double());
  flat('hull', [strake(() => -1.2, under(-0.05), 9), shelf(under(-0.05), -0.08, 0, true)]);
  for (const [a, b, out] of [[0.1, 0.34, 0.14], [0.75, 0.87, 0.08]]) flat('trim', [strake(under(b), under(a), 1, out), shelf(under(a), 0, out, true), shelf(under(b), 0, out, false)]);
  // Deck, plank by plank.
  for (let i = -13; i < 13; i++) {
    const m = new Panels();
    for (let j = 1; j < stations.length; j++) {
      const at = (x, u) => {
        const z = u * 13;
        const most = Math.max(0, wide(sheer(z), z) - 0.06);
        return [Math.max(-most, Math.min(most, x)), sheer(z) + 0.005, z];
      };
      const [x0, x1] = [i * 0.3, i * 0.3 + 0.3];
      m.quad([at(x0, stations[j]), at(x1, stations[j]), at(x1, stations[j - 1]), at(x0, stations[j - 1])]);
    }
    c.form('wood', m.mesh, { ...WHOLE, last: 2, tone: () => 0.42 + (((i + 40) * 17) % 7) * 0.035 });
  }

  // Lower deck: a house, green to the sills; upper deck: a wider one; a roof over both.
  const bays = Array.from({ length: 12 }, (_, i) => (i - 5.5) * PITCH);
  const [low, floor, up, roof] = [deck(9, 3.3), deck(10.2, 3.7), outset(deck(10.2, 3.7), -0.12), deck(11.2, 4.05)];
  const solid = (outline, r = 0.05) => prism('y', outline, r);
  /** Windows of the long sides and of the ends, as [where, half its width]. */
  const holesOf = (outline, k, along, sill, head, across) => {
    const l = lengthOf(sidesOf(outline)[k]);
    return (k === FRONT || k === BACK ? across : k === PORT || k === STARBOARD ? along : []).map(([at, half]) => [l / 2 + at - half, sill, l / 2 + at + half, head]);
  };
  let window_ = 0;
  /** Windows in the holes of a storey whose floor is at `floorAt`. */
  const glaze = (outline, holes, floorAt) =>
    sidesOf(outline).forEach((side, k) => {
      for (const h of holes[k]) {
        const id = (window_++ + 0.5) / PANES;
        flat('glass', pane(side, h, 0.05, (_s, y) => [id, (y - floorAt) / TALL]), 1);
        flat('wood', frame(side, h, { bar: 0.56 }), 0.2 + ((window_ * 5) % 4) * 0.05, { ...WHOLE, last: 2 });
      }
    });
  /** Walls all round; far off they are plainer. */
  const walls = (coat, outline, y0, y1, holes, tone) => {
    const made = (options) => sidesOf(outline).map((side, k) => wall(side, y0, y1, holes[k].filter((h) => h[1] < y1 && h[3] > y0), options));
    flat(coat, made({ thick: 0.09 }), tone, { ...WHOLE, last: 2 });
    flat(coat, made({ plain: true, most: 9 }), tone, { ...WHOLE, first: 3 });
  };
  const lowHoles = sidesOf(low).map((_, k) => holesOf(low, k, bays.map((z) => [z, 0.54]), f1 + 0.88, f1 + 2.12, []));
  // A doorway at either end.
  const openings = sidesOf(low).map((side, k) => (k === FRONT || k === BACK ? [[lengthOf(side) / 2 - 1.3, f1 - 0.1, lengthOf(side) / 2 + 1.3, f1 + 2.1]] : lowHoles[k]));
  glaze(low, lowHoles, f1);
  const dado = f1 + 0.76;
  walls('paint', low, f1 - 0.1, dado, openings, 0.55);
  walls('cream', low, dado, f2 - 0.02, openings, 0.5);
  const across = [-2, -0.67, 0.67, 2].map((x) => [x, 0.55]);
  const upHoles = sidesOf(up).map((_, k) => holesOf(up, k, [...bays.map((z) => [z, 0.57]), [-8.46, 0.48], [8.46, 0.48]], f2 + 0.9, f2 + 2.2, across));
  glaze(up, upHoles, f2 + 0.1);
  walls('cream', up, f2 + 0.06, f3 - 0.02, upHoles, 0.5);
  c.solids.push(solid(low).shell(0.09).and(above(f1 - 0.1)).and(below(f2)), solid(up).shell(0.07).and(above(f2)).and(below(f3)), solid(outset(floor, 0.05)).and(above(f2 - 0.05)).and(below(f2 + 0.1)), solid(roof).and(above(f3 - 0.02)).and(below(f3 + 0.06)));
  // Edges of the upper floor and the roof, its fascia with a gutter behind, and battens along the walls.
  const lip = outset(floor, 0.05);
  flat('cream', [...sidesOf(lip).map((s) => wall(s, f2 - 0.05, f2 + 0.1)), ledge(lip, up, f2 + 0.1), lid(lip, () => f2 - 0.05, false)], 0.66);
  const fascia = outset(roof, 0.03);
  const bed = outset(roof, -0.06);
  flat('cream', [...sidesOf(fascia).map((s) => wall(s, f3 - 0.16, f3 + 0.14)), ledge(fascia, bed, f3 + 0.14), lid(roof, () => f3 - 0.02, false), ledge(fascia, roof, f3 - 0.16, false)], 0.62);
  // Cambered, and brought down to the gutter all round.
  const inside = (x, z) => Math.min(...sidesOf(bed).map((s) => ((s[1][1] - s[0][1]) * (x - s[0][0]) - (s[1][0] - s[0][0]) * (z - s[0][1])) / lengthOf(s)));
  flat('cream', lid(bed, (x, z) => f3 + 0.14 + Math.min(0.14 - 0.0088 * x * x, 2 * inside(x, z))), 0.45);
  flat('wood', [...batten(up, f2 + 0.76, 0.055, 0.03), ...batten(up, f2 + 0.08, 0.11, 0.02)], 0.25);
  flat('cream', batten(low, f2 - 0.2, 0.06, 0.035), 0.55);
  const sill = outset(low, 0.03);
  flat('wood', [...sidesOf(sill).filter((_, k) => k !== FRONT && k !== BACK).map((s) => wall(s, dado - 0.03, dado + 0.03)), ledge(sill, low, dado + 0.03, true, [FRONT, BACK])], 0.25);

  // The saloons: floors, the casing amidships, slatted benches to either side, poles and rails to hold on to, lamps.
  const shown = { ...WHOLE, last: 2 };
  const slat = (w, h, d, x, y, z) => move(bar(w, h, d, 0.006), x, y, z);
  /** A bench that faces ahead: planks for the seat and the back, cast ends. */
  const bench = {
    wood: merge([-0.15, 0, 0.15].map((z) => slat(BENCHES.wide, 0.03, 0.135, 0, BENCHES.seat - 0.015, z)).concat([0.62, 0.77, 0.92].map((y) => slat(BENCHES.wide, 0.13, 0.026, 0, y, -0.2 - (y - 0.6) * 0.16)))),
    iron: merge([-1, 1].flatMap((s) => [slat(0.05, BENCHES.seat - 0.03, 0.06, s * (BENCHES.wide / 2 - 0.1), BENCHES.seat / 2 - 0.02, 0.12), slat(0.05, 0.98, 0.05, s * (BENCHES.wide / 2 - 0.1), 0.49, -0.24), slat(0.04, 0.04, 0.4, s * (BENCHES.wide / 2 - 0.02), 0.66, 0)])),
  };
  [low, up].forEach((outline, storey) => {
    const y = BENCHES.floors[storey];
    const top = [f2 - 0.05, f3 - 0.02][storey];
    flat('wood', lid(outset(outline, -0.08), () => y), 0.24, WHOLE);
    flat('cream', sidesOf([[-1.1, 1.7], [1.1, 1.7], [1.1, -1.7], [-1.1, -1.7]]).map((s) => wall(s, y, top)), 0.5, WHOLE);
    flat('wood', sidesOf([[-1.12, 1.72], [1.12, 1.72], [1.12, -1.72], [-1.12, -1.72]]).map((s) => wall(s, y, y + 0.95, [], { plain: true })), 0.2, shown);
    BENCHES.rows.forEach(([z, way], i) => {
      for (const s of [-1, 1]) for (const coat of ['wood', 'iron']) flat(coat, move(way < 0 ? spin(bench[coat], 'y', 180) : bench[coat], s * BENCHES.across, y, z), coat === 'wood' ? 0.26 + ((i * 5 + s + storey) % 4) * 0.05 : 0.5, { ...shown, last: coat === 'wood' ? 2 : 1 });
    });
    const reach = [8.2, 9.4][storey];
    flat('iron', [-1, 1].flatMap((s) => [tube([[s * 1.3, y + 1.96, -reach], [s * 1.3, y + 1.96, reach]], 0.016, 6), ...[-6.6, -3.96, 3.96, 6.6].map((z) => tube([[s * 1.3, y, z], [s * 1.3, top, z]], 0.02, 7))]), 0.5, shown);
    // Beams under the ceiling, and lamps between them.
    flat('cream', BENCHES.rows.map(([z]) => slat(6.3, 0.09, 0.07, 0, top - 0.045, z + 0.66)), 0.62, { ...shown, last: 1 });
    for (const [x, z] of [-7.26, -4.62, -1.98, 1.98, 4.62, 7.26].flatMap((z) => [[-2.05, z], [2.05, z]])) flat('cabin', slat(0.16, 0.06, 0.72, x, top - 0.05, z), 0.5, WHOLE);
    // They light those by the windows from the side one sees. Those upstairs are hooded: the sea has room for the streaks of a few.
    const warm = { r: 0.6, core: 0, colour: [6.6, 3.5, 1.5], angle: [1.35, 1.13][storey] };
    for (const z of [-5.6, 0, 5.6]) c.lamp('cabin', [[3.12, 3.38][storey], top - 0.14, z], [-0.5, -0.87, 0], { both: true, ...warm });
    if (storey) for (const s of [-1, 1]) c.lamp('cabin', [0, top - 0.14, 9.9 * s], [0, -0.87, -0.5 * s], warm);
  });
  c.room([-3.3, f1 - 0.1, -8.1], [3.3, f3, 8.1]);

  // On the roof: a wheelhouse at each end, dark so that the helmsman sees out; funnel, rafts, cowls, tank.
  const house = [[-0.85, 8.85], [0.85, 8.85], [1.35, 8.3], [1.35, 6.4], [-1.35, 6.4], [-1.35, 8.3]];
  const glazing = [[[-0.41, 0.35], [0.41, 0.35]], [[0, 0.24]], [[-0.4, 0.36], [0.4, 0.36]], [], [[-0.4, 0.36], [0.4, 0.36]], [[0, 0.24]]];
  const turned = (m) => [m, spin(m, 'y', 180)];
  sidesOf(house).forEach((side, k) => {
    const holes = glazing[k].map(([at, half]) => [lengthOf(side) / 2 + at - half, f3 + 1.1, lengthOf(side) / 2 + at + half, f3 + 1.94]);
    flat('cream', turned(wall(side, f3 + 0.12, f3 + 2.24, holes, { thick: 0.06 })), 0.5);
    for (const h of holes) {
      flat('wood', turned(frame(side, h, { wide: 0.045, deep: 0.05 })), 0.3);
      flat('glass', turned(pane(side, h, 0.03)));
    }
  });
  flat('wood', batten(house, f3 + 0.95, 0.05, 0.025).flatMap(turned), 0.25);
  c.solids.push(solid(house).shell(0.06).and(above(f3 + 0.1)).and(below(f3 + 2.25)).double());
  const cap = outset(house, 0.2);
  flat('iron', [...sidesOf(cap).map((s) => wall(s, f3 + 2.2, f3 + 2.32)), ledge(cap, house, f3 + 2.2, false), lid(cap, (x) => f3 + 2.4 - 0.03 * x * x)].flatMap(turned));
  c.solid('cloth', box(1.5, 0.75, 0.4, 0.05).at(0, f3 + 0.62, 8.35).double(), { last: 1 });
  people(c, [[0.35, f3 + 0.24, 7.7]], { stand: true, capped: true, hand: [0.2, 0.2, 0.36], last: 2 });
  const funnel = prism('y', [[-0.7, -1.4], [0.7, -1.4], [0.9, -0.3], [0.9, 0.3], [0.7, 1.4], [-0.7, 1.4], [-0.9, 0.3], [-0.9, -0.3]], 0.35).and(above(f3)).and(below(f3 + 2.9), 0.1);
  c.solid('paint', funnel.cut(rod('y', 0.34, 1).at(0, f3 + 3, 0.6).double(), 0.02), { last: 3 });
  c.solid('paint2', funnel.grow(0.016).and(box(9, 0.62, 9).at(0, f3 + 2.36, 0)), { last: 3 });
  c.solid('cream', join([rod('z', 0.34, 1.3, 0.1).at(2.5, f3 + 0.62, 3.4), rod('z', 0.34, 1.3, 0.1).at(2.5, f3 + 0.62, -3.4), rod('z', 0.34, 1.3, 0.1).at(-2.5, f3 + 0.62, 3.4), rod('z', 0.34, 1.3, 0.1).at(-2.5, f3 + 0.62, -3.4)]), { h: 0.8, last: 2, tone: () => 0.9 });
  c.solid('iron', join([box(0.8, 0.12, 0.1, 0.02).at(2.5, f3 + 0.26, 3).mirror().double(), box(0.8, 0.12, 0.1, 0.02).at(2.5, f3 + 0.26, 3.8).mirror().double(), box(1.5, 0.7, 2.0, 0.08).at(0, f3 + 0.5, 3.4), box(1.2, 0.9, 1.3, 0.05).at(0, f3 + 0.6, -3.6)]), { last: 2 });
  const cowls = join([rod('y', 0.16, 1.0, 0.02).at(1.9, f3 + 0.7, 1.2), rod('y', 0.16, 1.0, 0.02).at(1.9, f3 + 0.7, -1.2), rod('z', 0.24, 0.4, 0.1).at(1.9, f3 + 1.25, 1.34), rod('z', 0.24, 0.4, 0.1).at(1.9, f3 + 1.25, -1.34)], 0.06).mirror();
  c.solid('cream', cowls.cut(join([rod('z', 0.2, 0.3).at(1.9, f3 + 1.25, 1.5), rod('z', 0.2, 0.3).at(1.9, f3 + 1.25, -1.5)]).mirror()), { h: 0.8, last: 2, tone: () => 0.5 });

  // Rails, buoys, fenders, masts, stays.
  const bow = rail([[3.1, f1 + 0.1, 9.3], [2.2, f1 + 0.2, 11.2], [0.9, f1 + 0.45, 12.5], [-0.9, f1 + 0.45, 12.5], [-2.2, f1 + 0.2, 11.2], [-3.1, f1 + 0.1, 9.3]], 1.0, { gap: 0.9, r: 0.018 });
  c.form('iron', merge([...turned(bow), rail([[3.7, f3 + 0.12, 5.6], [3.7, f3 + 0.12, -5.6], [-3.7, f3 + 0.12, -5.6], [-3.7, f3 + 0.12, 5.6], [3.7, f3 + 0.12, 5.6]], 0.8, { rows: 2, gap: 1.6 })]), { last: 2 });
  for (const z of [-6.6, -2.6, 1.3, 5.3]) for (const s of [-1, 1]) c.form('amber', move(lifebuoy(0.31), s * 3.66, f2 + 0.47, z + 0.66), { last: 2, tone: () => 0 });
  for (const z of [-7, -5, -3, -1, 1, 3, 5, 7]) for (const s of [-1, 1]) {
    const x = s * (lines.plan(Math.abs(z)) + 0.24);
    const slant = (Math.atan2(lines.plan(Math.abs(z + 0.3)) - lines.plan(Math.abs(z - 0.3)), 0.6) * 180) / Math.PI;
    c.form('rubber', move(spin(fender(0.46, 0.26), 'y', slant * s), x, 0.7, z), { last: 3 });
    c.form('rope', tube([[x, 1.12, z], [x - s * 0.2, 1.6, z]], 0.014, 4), { last: 0 });
  }
  // Mooring bitts with a line, on either foredeck, and the lamp that hangs over it.
  const bitts = merge([-1, 1].map((e) => move(spin(lathe([[0.09, 0], [0.09, 0.34], [0.13, 0.36], [0.13, 0.42], [0, 0.43]], 14), 'x', -90), 0.17 * e, 0, 0)));
  const coil = tube(Array.from({ length: 50 }, (_, i) => [Math.cos(i * 0.6) * (0.3 - (i % 13) * 0.004), 0.02 + i * 0.0022, Math.sin(i * 0.6) * (0.3 - (i % 13) * 0.004)]), 0.02, 5);
  for (const s of [-1, 1]) {
    c.form('iron', merge(turned(move(bitts, 1.5 * s, f1 + 0.28, 11.3))), { last: 2 });
    c.form('iron', merge(turned(merge([tube([[1.35 * s, f3 - 0.02, 11.05], [1.35 * s, f3 - 0.3, 11.05]], 0.014, 6), move(spin(lathe([[0.03, 0.12], [0.06, 0.1], [0.2, -0.02], [0.205, -0.035], [0.19, -0.03], [0.05, 0.08], [0, 0.08]], 22), 'x', -90), 1.35 * s, f3 - 0.38, 11.05)]))), { last: 2 });
    c.form('head', merge(turned(move(spin(lathe([[0, -0.03], [0.05, -0.02], [0.065, 0.02], [0.04, 0.07]], 14), 'x', -90), 1.35 * s, f3 - 0.38, 11.05))), { last: 3 });
  }
  for (const s of [-1, 1]) c.lamp('deck', [0, f3 - 0.42, 11.05 * s], [0, -1, 0], { r: 0.2, colour: [1.8, 1.32, 0.78] });
  c.form('rope', merge(turned(move(coil, -0.9, f1 + 0.34, 11.75))), { last: 1 });
  const masts = [];
  for (const s of [-1, 1]) {
    masts.push(tube([[0, f3 + 2.3, 6.9 * s], [0, f3 + 4.6, 6.6 * s]], [0.05, 0.03], 7), tube([[-0.8, f3 + 3.7, 6.72 * s], [0.8, f3 + 3.7, 6.72 * s]], 0.02, 5), tube([[0, f3 + 4.5, 6.6 * s], [0, f3 + 2.9, 1.2 * s]], 0.009, 4), tube([[1.0, f3 + 2.3, 7.4 * s], [1.02, f3 + 4.2, 7.2 * s]], [0.01, 0.003], 5));
    lantern(c, 0, f3 + 4.66, 6.6 * s, { r: 0.09, kind: 'mast' });
    lantern(c, -1.62, f3 + 1.4, 8.0 * s, { r: 0.09, coat: s > 0 ? 'glow' : 'tail', kind: s > 0 ? 'starboard' : 'port' });
    lantern(c, 1.62, f3 + 1.4, 8.0 * s, { r: 0.09, coat: s > 0 ? 'tail' : 'glow', kind: s > 0 ? 'port' : 'starboard' });
  }
  c.form('iron', merge(masts), { last: 2 });
  for (const s of [-1, 1]) {
    const way = (m) => (s > 0 ? m : spin(m, 'y', 180));
    c.form('trim', way(move(bar(2.3, 0.34, 0.1, 0.015), 0, f3 - 0.36, 10.18)), WHOLE);
    c.picture(ART.ferryLit, 'sign', (m) => way(move(m, 0, f3 - 0.36, 10.235)), 2.2, 0.29, { last: 3 });
    // Her name on a board between the buoys.
    c.form('paint', way(spin(move(bar(3.1, 0.5, 0.04, 0.01), -0.02 * s, f2 + 0.42, 3.6), 'y', 90)), { ...WHOLE, tone: () => 0.55 });
    c.picture(ART.ferryName, 'decal', (m) => move(spin(m, 'y', 90 * s), 3.624 * s, f2 + 0.42, 0.02), 2.7, 0.42, { last: 3 });
  }
  c.decal(ART.ferryLine, [5, f1 + 0.42, 0], [-1, 0, 0], 6.4, 0.62, { both: true, last: 2, on: solid(low, 0) });
  c.decal(ART.ferryName, [5, 1.11, 9.0], [-1, 0, 0], 2.0, 0.31, { both: true, last: 1, on: body });
  c.decal(ART.draught, [4, 0.45, 11.3], [-1, 0, 0], 0.15, 1.05, { both: true, last: 1, on: body });
  return c;
}
