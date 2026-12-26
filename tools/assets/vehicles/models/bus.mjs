/** City buses on lift skirts with jets between them, full of people on their way home: a long one, a short one, a double-decker. */
import { ART } from '../art.mjs';
import { move, spin, tube } from '../forms.mjs';
import { Craft } from '../kit.mjs';
import { merge } from '../mesh.mjs';
import { jet, people, seat } from '../parts.mjs';
import { above, behind, below, box, curve, field, join, limb, plane, prism, ring, rod, sheet, within } from '../sdf.mjs';

/** Length of a window bay, distance of two rows of seats, height of an upper deck. */
const BAY = 1.52;
const ROW = 0.92;
const DECK = 2.02;
const chance = (i) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

export const bus = (quick = 1) => coach('bus', quick, 6, 0);
export const shuttle = (quick = 1) => coach('shuttle', quick, 3, 0);
export const tram = (quick = 1) => coach('tram', quick, 4, DECK);

/** `up`: how much higher an upper deck makes it, or 0. */
function coach(name, quick, bays, up) {
  // Drawn 12 metres long with six bays; without some of them front and tail move together.
  const short = (6 - bays) * BAY;
  const fore = (z) => z - short / 2;
  const aft = (z) => z + short / 2;
  const top = 3.02 + up;
  const long = bays === 6;
  const c = new Craft(name, [2.9, 3.5 + up, 12.2 - short], { h: 0.0105, quick, between: true });
  const lean = curve([[0.3, -0.05], [0.6, 0], [1.4, 0], [top, -0.09 - up * 0.01]], 0.1);
  const side = field((x, y, z) => `abs(${x}) - 1.25 - ${lean(y)} + 0.0012 * ${z} * ${z}`, 0.98);
  /** Half the width inside the glass. */
  const inner = (y, z) => 1.17 - ((0.09 + up * 0.01) * Math.max(0, y - 1.4)) / (top - 1.4) - 0.0012 * z * z;
  const crown = field((x, y) => `${y} - ${top} + 0.04 * ${x} * ${x}`, 0.98);
  const bow = field((x, y, z) => `${z} - ${fore(6)} + 0.07 * ${x} * ${x}`, 0.98);
  const outline = [[aft(-5.98), 0.5, 0.1], [aft(-5.92), 3.12 + up, 0.14], [fore(5.55), 3.12 + up, 0.3], [fore(5.92), 2.1 + up, 0.4], [fore(6.04), 0.6, 0.12], [fore(5.86), 0.36, 0.08], [aft(-5.8), 0.36, 0.08]];
  const shell = prism('x', outline).and(side, 0.1).and(crown, 0.12).and(bow, 0.08);
  const inside = shell.grow(-0.055).and(above(0.72));
  // Long panes along the sides, two doors on the left, one great windscreen; upstairs another over the doors.
  const row = (n, y) => range(n, (i) => [aft(-4.9) + i * BAY, 1.42 + y, 2.5 + y]);
  const windows = [...row(bays, 0), ...(up ? row(bays + 1, up) : [])];
  const panes = join(windows.map(([z, y0, y1]) => prism('x', [[z - 0.7, y0], [z + 0.7, y0], [z + 0.7, y1], [z - 0.7, y1]], 0.07)));
  const cabPane = prism('x', [[fore(4.24), 1.3], [fore(5.2), 1.3], [fore(5.2), 1.6], [fore(5.2), 2.5], [fore(4.24), 2.5]], 0.07).and(plane(-1, 0, 0, 0));
  const doorPanes = join([4.45, 5.0].map(fore).map((z) => prism('x', [[z - 0.22, 0.86], [z + 0.22, 0.86], [z + 0.22, 2.5], [z - 0.22, 2.5]], 0.05))).and(plane(1, 0, 0, 0));
  const levels = up ? [0, up] : [0];
  const shield = join([prism('z', [[-1.08, 1.22], [1.08, 1.22], [1.03, 2.42], [-1.03, 2.42]], 0.12), ...(up ? [prism('z', [[-1.04, 1.36 + up], [1.04, 1.36 + up], [1.0, 2.48 + up], [-1.0, 2.48 + up]], 0.12)] : [])]).cut(behind(fore(4)));
  const rear = join(levels.map((y) => prism('z', [[-0.9, 1.75 + y], [0.9, 1.75 + y], [0.86, 2.5 + y], [-0.86, 2.5 + y]], 0.1))).and(behind(aft(-4)));
  const openings = join([panes.cut(within(0.8)), cabPane.cut(within(0.8)), doorPanes.cut(within(0.8)), shield, rear]);
  const face = box(2.0, 0.24, 0.4, 0.05).at(0, 0.82, fore(6.0));
  const stern = box(2.1, 0.26, 0.4, 0.04).at(0, 1.1, aft(-6.08));
  const signs = join([box(1.8, 0.27, 0.5, 0.03).at(0, 2.66, fore(5.93)), box(1.0, 0.24, 0.24, 0.02).at(-1.2, 2.72, fore(3.5))]);
  const doorway = prism('x', [[fore(4.18), 0.5], [fore(4.18), 2.62], [fore(5.28), 2.62], [fore(5.28), 0.5]], 0.04).and(plane(1, 0, 0, 0)).cut(within(0.8));
  const hatches = join(range(bays, (i) => aft(-4.6) + i * 1.5).map((z) => prism('x', [[z - 0.68, 0.62], [z - 0.68, 1.12], [z + 0.68, 1.12], [z + 0.68, 0.62]], 0.03))).cut(within(0.8));
  const seams = [doorway, hatches, plane(0, 1, 0, 1.22), ...levels.map((y) => box(9, 0.0002, 11 - short).at(0, 2.66 + y, -0.5).grow(0.0002)), ...[aft(-5.7), ...range(bays, (i) => aft(-4.14) + i * BAY)].map((z) => plane(0, 0, 1, z).and(above(2.66))), prism('z', [[-0.95, 0.62], [0.95, 0.62], [0.95, 1.62], [-0.95, 1.62]], 0.05).and(behind(aft(-5)))];
  const engine = join([box(1.5, 0.06, 0.4, 0.012).repeat('y', 0.09, 3).at(0, 1.42, aft(-6))]);
  const body = shell.score(seams, 0.006, 0.016, 0.003).cut(inside).cut(openings, 0.008).cut(join([face, stern, signs, engine]), 0.008);
  const tone = (x, y, z) => (hatches.f(x, y, z) < 0 ? 0.35 + ((Math.floor((z + 20) / 1.5) * 37) % 10) * 0.035 : 0.5);
  // The second colour starts above the lower windows' sill, on a double-decker above the lower deck.
  const split = up ? 3.12 : 1.22;
  c.solid('paint', body.and(below(split)), { tone });
  c.solid('paint2', body.and(above(split + 0.0001)));
  c.solid('glass', shell.grow(-0.01).shell(0.036).and(openings.grow(0.014)), { h: 1.5, last: 3 });
  c.solid('trim', sheet(openings, 0.02).and(shell.grow(0.009).shell(0.032), 0.003), { h: 0.8, last: 2 });
  c.solid('trim', join([side.grow(0.014).shell(0.03).and(box(4, 0.07, 11.4 - short, 0.02).at(0, 0.56, 0), 0.006).cut(within(0.8)), bow.grow(0.06).shell(0.09).and(box(2.3, 0.2, 2, 0.05).at(0, 0.5, fore(5.4)), 0.02).and(side.grow(0.02), 0.05), box(2.3, 0.2, 0.1, 0.03).at(0, 0.52, aft(-6.0))]), { last: 2 });

  // Lift skirts: long units a side in a frame below the floor, and jets behind each, turned a little aft.
  const units = range(long ? 3 : 2, (i) => i * 2.9);
  const lifts = units.map((z) => aft(-4.1) + z);
  c.solid('iron', join([...lifts.map((z) => sheet(box(0.86, 0.34, 2.0, 0.06), 0.02).and(below(0.1)).at(0.66, 0.26, z).mirror()), box(2.3, 0.08, 11.4 - short, 0.02).at(0, 0.42, -0.1), box(0.3, 0.2, 9 - short, 0.04).at(0, 0.3, -0.8)]), { last: 2 });
  c.solid('steel', join(lifts.map((z) => box(0.82, 0.11, 0.014, 0.003).turn('x', 26).repeat('z', 0.12, 16).at(0.66, 0.28, z).mirror())), { h: 0.7, last: 1 });
  c.solid('glow', join(lifts.map((z) => box(0.8, 0.04, 1.9).at(0.66, 0.36, z).mirror())), { last: 3 });
  for (const z of units.map((u) => aft(-2.65) + u)) {
    jet(c, 0.92, 0.02, z - 0.06, 0.24, 0.46, { down: 20 });
    c.solid('steel', join([rod('x', 0.07, 0.62, 0.01).at(0.92, 0.26, z + 0.03), ...[0.64, 1.2].map((x) => limb([x, 0.26, z + 0.03], [x, 0.5, z + 0.16], 0.034, 0.045))]).mirror(), { h: 0.7, last: 2 });
  }
  c.lamp('raft', [0, 0, 0], [0, -1, 0], { r: 0.9 });
  jet(c, 0.84, 0.78, aft(-6.02), 0.17, 0.4);

  // Inside: floor, ceiling lights, seats two and two, poles.
  c.solid('cloth', join([box(2.3, 0.05, 11.4 - short).at(0, 0.75, -0.1), box(0.05, 1.5, 0.9).at(-0.35, 1.6, fore(4.5)), box(1.1, 0.6, 0.3, 0.06).at(-0.6, 1.2, fore(5.45))]), { h: 1.6, last: 2 });
  c.solid('cream', join([shell.grow(-0.06).shell(0.04).and(above(top - 0.46)).and(behind(fore(5))), ...(up ? [box(2.8, 0.1, 11 - short).at(0, 2.8, -0.1).and(shell.grow(-0.06))] : [])]), { h: 1.4, last: 3, tone: () => 1 });
  c.solid('cabin', join(levels.map((y) => box(0.16, 0.03, 9.4 - short, 0.01).at(0.5, (y || !up ? top - 0.16 : 2.72), -0.7).mirror())), { h: 1.4, last: 3 });
  const rows = Math.floor((9 * ROW - short) / ROW + 0.01);
  const places = levels.flatMap((y, k) => range(k ? rows + 1 : rows, (i) => aft(-5.1) + i * ROW).flatMap((z) => [-0.94, -0.47, 0.47, 0.94].map((x) => [x, 1.2 + y + (y ? 0.08 : 0), z])));
  c.solid('cloth', seat(0.44), { h: 1.4, last: 2, copies: places, tone: () => 0.95 });
  const poles = [];
  for (const y of levels) {
    const [low, high] = [y ? 0.86 + y : 0.78, y || !up ? top - 0.18 : 2.74];
    for (let z = aft(-3.9); z < fore(3.6); z += 1.85) for (const x of [-0.24, 0.24]) poles.push(tube([[x, low, z], [x, high, z]], 0.018, 6));
    for (const x of [-0.24, 0.24]) poles.push(tube([[x, high - 0.28, aft(-5)], [x, high - 0.28, fore(3.6)]], 0.014, 5));
  }
  c.form('amber', merge(poles), { last: 1 });

  // The windows across the aisle are misted over and shine with the lamps; from outside they are not there. Some have a blind down.
  const pane = (z0, z1, y0, y1, deep = 0) => {
    const at = [[y0, z0], [y0, z1], [y1, z1], [y1, z0]].map(([y, z]) => [inner(y, z) - deep, y, z]);
    return { position: Float32Array.from(at.flat()), normal: Float32Array.from(range(4, () => [-1, 0, 0]).flat()), uv: new Float32Array(8), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) };
  };
  const mist = (_x, y, z) => 0.1 + 0.5 * (((y - 1.42) % DECK) / 1.08) + 0.4 * chance(Math.floor((z - aft(-5.66)) / BAY) + Math.floor(y / 2.7) * 9);
  for (const [i, [z, y0, y1]] of windows.entries()) {
    c.form('cream', pane(z - 0.74, z + 0.74, y0 - 0.04, y1 + 0.04), { both: true, last: 3, tone: mist });
    if (chance(i + bays) < 0.4) c.form('canvas', pane(z - 0.7, z + 0.7, y1 - 0.25 - 0.5 * chance(i * 3 + 1), y1 + 0.03, 0.012), { both: true, last: 3, tone: () => 0.6 });
  }
  // Advertisements above them.
  levels.forEach((y, k) => range(bays, (i) => c.picture([ART.vanSide, ART.taxiBoat, ART.liftName, ART.boxB][(i + k) % 4], 'decal', (m) => move(spin(spin(m, 'x', 24), 'y', -90), inner(2.66 + y, 0) - 0.05, 2.63 + y, aft(-4.9) + i * BAY), 0.9, 0.2, { both: false, last: 1 })));

  // People: most have a seat, the others hold on.
  const taken = places.filter((_, i) => chance(i * 1.7 + bays) < [0.72, 0.3, 0.3, 0.72][i % 4]).map(([x, y, z], i) => [x, y + 0.08 + 0.04 * chance(i), z - 0.02, (x > 0 ? -1 : 1) * 16 * chance(i + 5)]);
  const pick = (n, k) => taken.filter((_, i) => i % 3 === k).slice(0, n);
  people(c, pick(9, 0), { last: 3 });
  people(c, pick(9, 1), { last: 3, hand: [0.1, 0.2, 0.24] });
  people(c, pick(9, 2), { last: 3, hand: [0.05, 0.3, 0.14], grip: [0.16, 0.04, 0.26] });
  const aisle = levels.flatMap((y) => range(y ? 2 : bays + 1, (i) => [i % 2 ? 0.1 : -0.1, y ? 0.86 + y : 0.78, aft(-4.4) + (i + 0.3 * chance(i)) * ((8.6 - short) / (y ? 2 : bays + 1)), [90, -80, 160, -100, 70, 20, -60][(i + bays) % 7]]));
  people(c, aisle.filter((_, i) => i % 2), { stand: true, last: 3, grip: [0.2, 0.72, 0.16] });
  people(c, aisle.filter((_, i) => i % 2 === 0), { stand: true, last: 3, hand: [0.1, 0.24, 0.22] });
  people(c, [[-0.72, 1.32, fore(4.85)]], { capped: true, last: 1 });
  c.solid('cloth', seat(0.52).at(-0.72, 1.24, fore(4.86)), { h: 1.2, last: 1 });
  c.solid('trim', ring('z', 0.24, 0.018).turn('x', 60).at(-0.72, 1.52, fore(5.28)), { last: 1 });
  c.solid('dash', box(0.6, 0.12, 0.014).turn('x', 30).at(-0.72, 1.56, fore(5.5)), { last: 1 });

  // Roof: air conditioning, hatches, cable duct, aerials.
  const fans = [-4.0, -3.4, -2.8].map(aft);
  const lids = (long ? [-0.8, 3.4] : [3.4]).map(fore);
  c.solid('cream', join([box(1.6, 0.26, 2.3, 0.08).at(0, top + 0.1, aft(-3.4)), ...(long ? [box(1.4, 0.2, 1.4, 0.07).at(0, top + 0.08, 1.2)] : [])]).cut(join(fans.map((z) => rod('y', 0.22, 0.12).at(0, top + 0.23, z))), 0.01).score([plane(0, 0, 1, aft(-3.7)), plane(0, 0, 1, aft(-3.1))], 0.004, 0.01), { last: 2 });
  c.solid('iron', join(fans.flatMap((z) => [...[0.07, 0.14, 0.2].map((r) => ring('y', r, 0.006).at(0, top + 0.22, z)), box(0.44, 0.01, 0.014).at(0, top + 0.218, z)])), { h: 0.7, last: 1 });
  c.solid('iron', join(lids.map((z) => box(0.7, 0.06, 0.7, 0.02).at(0, top, z))), { last: 2 });
  c.form('trim', tube([[0.6, top, aft(-5.4)], [0.62, top + 0.01, -1], [0.6, top + 0.01, fore(4.2)]], 0.03, 6), { last: 1 });
  c.form('iron', tube([[0.5, top - 0.02, fore(4.6)], [0.5, top + 0.68, fore(4.4)]], [0.01, 0.003], 6), { last: 0 });

  // Lamps and signs.
  const lens = (x, w, h, coat, y, z) => c.solid(coat, box(w, h, 0.05, 0.014).at(x, y, z).mirror(), { h: 0.8, last: 3 });
  c.solid('trim', join([box(1.96, 0.22, 0.03).at(0, 0.82, fore(5.78)), box(2.06, 0.24, 0.03).at(0, 1.1, aft(-5.86))]), { last: 2 });
  lens(0.78, 0.2, 0.13, 'head', 0.82, fore(5.83));
  lens(0.54, 0.16, 0.13, 'head', 0.82, fore(5.83));
  lens(0.92, 0.06, 0.13, 'amber', 0.82, fore(5.82));
  lens(0.86, 0.26, 0.15, 'tail', 1.1, aft(-5.9));
  lens(0.6, 0.18, 0.15, 'amber', 1.1, aft(-5.9));
  lens(0.42, 0.12, 0.15, 'head', 1.1, aft(-5.9));
  c.solid('amber', join([-0.7, 0, 0.7].map((x) => box(0.14, 0.04, 0.05, 0.014).at(x, top - 0.09, fore(5.62)))), { h: 0.8, last: 2 });
  c.solid('tail', box(0.3, 0.04, 0.05, 0.014).at(0.6, top - 0.14, aft(-5.94)).mirror(), { h: 0.8, last: 2 });
  c.solid('void', join([box(1.78, 0.25, 0.04).at(0, 2.66, fore(5.7)), box(0.04, 0.22, 0.98).at(-1.09, 2.72, fore(3.5)), box(1.5, 0.3, 0.04).at(0, 1.42, aft(-5.81))]), { last: 2 });
  c.picture(ART[`${name}Front`], 'sign', (m) => move(m, 0, 2.66, fore(5.72)), 1.74, 0.22, { last: 3 });
  c.picture(ART[`${name}Side`], 'sign', (m) => move(spin(m, 'y', -90), -1.105, 2.72, fore(3.5)), 0.92, 0.2, { last: 2 });
  c.lamp('head', [0.72, 0.82, fore(5.9)], [0.02, -0.12, 1], { both: true, r: 0.08 });
  c.lamp('tail', [0.86, 1.1, aft(-5.95)], [0, 0, -1], { both: true, r: 0.09 });
  for (const x of [-0.7, 0, 0.7]) c.lamp('marker', [x, top - 0.06, fore(5.64)], [0, 1, 0], { r: 0.05 });
  c.lamp('marker', [0.6, top - 0.11, aft(-5.97)], [0, 0, -1], { both: true, r: 0.05, colour: [1, 0.02, 0.01] });
  c.room([-1.2, 0.72, aft(-5.9)], [1.2, top, fore(5.95)]);
  for (const y of levels) for (const z of [fore(2.6), aft(-2.6)]) c.lamp('cabin', [0, 2.3 + y, z], [0, -1, 0], { r: 0.8 });

  // Mirrors like antennae, wipers, handles.
  c.solid('trim', join([limb([1.05, 2.62, fore(5.75)], [1.32, 2.6, fore(6.12)], 0.02), limb([1.32, 2.6, fore(6.12)], [1.34, 2.4, fore(6.14)], 0.02), box(0.2, 0.4, 0.1, 0.03).at(1.33, 2.16, fore(6.13))], 0.012).mirror(), { h: 0.8, last: 1 });
  for (const x of [-0.75, 0.2]) c.form('iron', tube([[x, 1.16, fore(6.02)], [x + 0.5, 1.5, fore(6.0)], [x + 0.62, 1.95, fore(5.9)]], 0.01, 5), { last: 0 });
  c.decal(ART[`${name}Name`], [1.8, up ? 2.92 : 1.04, -0.9], [-1, 0, 0], up ? 3.4 : 2.7, up ? 0.49 : 0.39, { both: true, last: 3 });
  c.decal(ART[`${name}Number`], [1.8, 2.76 + up, aft(-5.0)], [-1, 0, 0], 0.4, 0.22, { both: true, last: 2 });
  c.decal(ART[`${name}Number`], [0, top + 0.58, long ? 0.1 : fore(2.4)], [0, -1, 0], 1.3, 0.72, { up: [0, 0, 1], last: 2 });
  c.decal(ART.plateD, [0, 0.52, fore(6.6)], [0, 0, -1], 0.44, 0.13);
  c.decal(ART.plateD, [0, 0.72, aft(-6.6)], [0, 0, 1], 0.44, 0.13);
  c.decal(ART.hot, [0.5, 0.86, aft(-6.6)], [0, 0, 1], 0.24, 0.11);
  c.decal(ART.noStep, [0, top + 0.58, aft(-1.9)], [0, -1, 0], 0.5, 0.15, { up: [0, 0, 1], last: 1 });
  return c;
}
