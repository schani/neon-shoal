/** Road cars that learnt to fly: sedan, taxi and patrol car from one set of rules. */
import { lathe, move, spin, tube } from '../forms.mjs';
import { jet, people, seat, wheel } from '../parts.mjs';
import { above, ahead, all, behind, below, box, curve, field, join, limb, plane, prism, ring, rod, sheet, slab, within } from '../sdf.mjs';
import { Craft } from '../kit.mjs';
import { ART } from '../art.mjs';

const { abs } = Math;

export function car(name, spec, quick = 1) {
  const s = { seams: [], seatY: 0.36, ...spec };
  const c = new Craft(name, [2.2, s.roof + 0.25, 5], { h: 0.0055, quick });

  // Skin: half-width along the car and up the side, height along the car and across it.
  const plan = curve(s.plan, 0.3);
  const lean = curve(s.lean, 0.05);
  const top = curve(s.top, 0.12);
  const crown = curve([[0, 0], [0.34, -0.004], [0.42, 0.014], [0.5, 0.016], [0.86, -0.03], [1.1, -0.06]], 0.05);
  const side = field((x, y, z) => `abs(${x}) - ${plan(z)} - ${lean(y)}`, 0.96);
  const lid = field((x, y, z) => `${y} - ${top(z)} - ${crown(`abs(${x})`)}`, 0.97);
  const nose = field((x, y, z) => `${z} - ${s.nose(y)} + 0.1 * ${x} * ${x}`, 0.95);
  const tail = field((x, y, z) => `${s.tail(y)} - ${z} + 0.05 * ${x} * ${x}`, 0.95);
  const floor = field((_x, y, z) => `${s.floor(z)} - ${y}`, 0.98);
  const shell = all([side.and(lid, s.shoulder ?? 0.022), nose, tail, floor], 0.028);

  // Cabin.
  const g = s.cabin;
  const flank = field((x, y, z) => `abs(${x}) - ${g.half} + (${y} - 0.9) * ${g.lean} + 0.035 * (${z} + ${-g.mid}) * (${z} + ${-g.mid})`, 0.9);
  /** Curved pane through two points (z, y), bulging by `bow`; `way` is 1 for the front. */
  const screenOf = ([z0, y0, z1, y1], way, bow) => {
    const [dz, dy] = [(z1 - z0) * way, y1 - y0];
    const l = Math.hypot(dz, dy);
    return field((x, y, z) => `(${z} * ${way} - (${z0 * way})) * ${dy / l} - (${y} - ${y0}) * (${dz / l}) + ${bow} * ${x} * ${x}`);
  };
  const screen = screenOf(g.front, 1, 0.07);
  const back = screenOf(g.rear, -1, 0.06);
  const roof = field((x, y, z) => `${y} - ${s.roof} + 0.05 * ${x} * ${x} + 0.03 * (${z} + ${-g.mid}) * (${z} + ${-g.mid})`, 0.98);
  const cabin = all([flank, screen, back], 0.05).and(roof, 0.045).cut(below(0.6));
  const hollow = cabin.grow(-0.045).and(above(0.62)).add(box(1.42, 0.62, 2.3, 0.08).at(0, 0.66, g.mid));

  // Openings.
  const pane = (k) => prism('x', g.panes[k], 0.045).cut(within(0.35));
  const front = prism('z', g.shield, 0.06).and(ahead(g.front[2] - 0.12));
  const rear = prism('z', g.light, 0.06).and(behind(g.rear[2] + 0.1));
  const openings = join([...g.panes.map((_, k) => pane(k)), front, rear]);

  const arches = [s.axles[0], s.axles[1]];
  // Fairings closed over the wheels, which come out through a slot below; between them the lift jets, each in a notch of the sill.
  const pods = join(arches.map((z) => prism('x', [[z - 0.56, 0.4], [z - 0.4, 0.15], [z + 0.36, 0.15], [z + 0.5, 0.24], [z + 0.56, 0.4]], 0.07).and(side.grow(0.024), 0.03).cut(within(0.5))));
  const covers = join(arches.map((z) => prism('x', [[z - 0.36, 0.05], [z - 0.36, 0.42], [z - 0.22, 0.62], [z + 0.22, 0.62], [z + 0.36, 0.42], [z + 0.36, 0.05]], 0.1))).cut(within(0.5));
  const slot = (z) => box(0.2, 0.56, 0.5, 0.03).at(plan(z) - 0.2, 0.37, z);
  const wells = join(arches.map(slot)).mirror();
  const lifts = [[0.7, 0.66], [0.7, -0.72]];
  const nooks = join(lifts.map(([, z]) => prism('x', [[z - 0.23, 0.1], [z - 0.19, 0.375], [z + 0.3, 0.375], [z + 0.24, 0.1]], 0.04))).cut(within(0.48));

  const doors = s.doors.map((p) => prism('x', p, 0.05).cut(within(0.4)));
  const bonnet = prism('y', [[-0.72, s.hood[0]], [0.72, s.hood[0]], [0.62, s.hood[1]], [-0.62, s.hood[1]]], 0.05).and(above(0.55));
  const boot = prism('y', [[-0.74, s.boot[0]], [0.74, s.boot[0]], [0.72, s.boot[1]], [-0.72, s.boot[1]]], 0.05).and(above(0.62));
  const seams = [...doors, bonnet, boot, plane(0, 0, 1, s.nose(0.5) - 0.17).and(below(0.62)).and(above(0)), plane(0, 0, -1, -s.tail(0.5) - 0.16).and(below(0.62)), covers, ...s.seams];

  // Recesses front and rear for the lamps.
  const face = box(1.52, s.mask.h, 0.3, 0.025).at(0, s.mask.y, s.nose(s.mask.y) + 0.095);
  const stern = box(1.6, s.stern.h, 0.3, 0.025).at(0, s.stern.y, s.tail(s.stern.y) - 0.095);
  const intake = box(1.05, 0.1, 0.4, 0.03).at(0, 0.34, s.nose(0.34) + 0.02);
  const gills = slab('x', [[-1.03, 0.52], [-1.62, 0.6], [-1.58, 0.8], [-1.12, 0.78]], 0.14, 0.03).at(0.98, 0, 0).mirror();
  const slots = join([box(0.36, 0.05, 0.05, 0.015).turn('x', -6).at(0.42, 0.98, -2.02), box(0.36, 0.05, 0.05, 0.015).turn('x', -6).at(0.42, 0.98, -1.93), box(0.36, 0.05, 0.05, 0.015).turn('x', -6).at(0.42, 0.98, -1.84)]).mirror();

  let body = shell.fuse(0.018, cabin).fuse(0.02, pods).score(seams, 0.0045, 0.014, 0.0025);
  body = body.cut(hollow).cut(openings, 0.006).cut(join([wells, nooks]), 0.008).cut(join([face, stern, intake, gills, slots]), 0.008);
  const panel = (x, y, z) => {
    if (y > 0.86 && z < s.hood[1] && z > s.boot[0] && abs(x) < 0.8) return 0.5;
    const k = doors.findIndex((d) => d.f(x, y, z) < 0);
    if (k >= 0) return [0.62, 0.36][k % 2] + (x > 0 ? 0.08 : -0.05);
    if (bonnet.f(x, y, z) < 0) return 0.44;
    return y < 0.62 && z > s.nose(0.5) - 0.17 ? 0.75 : 0.5;
  };
  c.solid('paint', body, { tone: panel });

  // Glass.
  const pate = cabin.grow(-0.007).shell(0.018);
  c.solid('glass', pate.and(openings.grow(0.012)), { h: 1.3, last: 3 });
  const gasket = sheet(openings, 0.012).and(cabin.grow(0.0065).shell(0.02), 0.002);
  c.solid('trim', gasket, { h: 0.8, last: 1 });

  // Lower cladding, bumpers, lips.
  const sill = side.grow(0.012).shell(0.03).and(prism('x', [[-0.5, 0.17], [0.4, 0.17], [0.38, 0.37], [-0.45, 0.37]], 0.03), 0.006).cut(within(0.6));
  const bumper = nose.grow(0.055).shell(0.07).and(box(1.72, 0.12, 1, 0.03).at(0, 0.455, 2.2), 0.012).and(side.grow(0.02), 0.03);
  const rump = tail.grow(0.05).shell(0.07).and(box(1.8, 0.12, 1, 0.03).at(0, 0.47, -2.2), 0.012).and(side.grow(0.02), 0.03);
  const rubs = side.grow(0.011).shell(0.02).and(box(3, 0.045, 2.35, 0.018).at(0, 0.6, -0.14), 0.004).cut(within(0.6));
  c.solid('trim', join([sill, bumper, rump, rubs]), { last: 2 });

  // Lamps.
  const zf = s.nose(s.mask.y) - 0.045;
  const zr = s.tail(s.stern.y) + 0.045;
  const mask = box(1.5, s.mask.h - 0.012, 0.03, 0.004).at(0, s.mask.y, zf - 0.035);
  const grille = box(0.62, 0.012, 0.05, 0.003).repeat('y', 0.024, Math.floor((s.mask.h - 0.03) / 0.024)).at(0, s.mask.y, zf);
  c.solid('trim', mask, { h: 1.2, last: 2 });
  c.solid('iron', grille, { h: 0.7, last: 1 });
  s.heads.forEach(([x, w, h, coat = 'head']) => {
    const bezel = box(w + 0.03, h + 0.03, 0.07, 0.008).cut(box(w, h, 0.2, 0.006).at(0, 0, 0.06)).at(x, s.mask.y, zf);
    c.solid('chrome', bezel.mirror(), { h: 0.8, last: 1 });
    c.solid(coat, box(w - 0.002, h - 0.002, 0.03, 0.008).at(x, s.mask.y, zf + 0.012).mirror(), { h: 0.9, last: 3 });
  });
  const pit = box(1.58, s.stern.h - 0.012, 0.03, 0.004).at(0, s.stern.y, zr + 0.035);
  c.solid('trim', pit, { h: 1.2, last: 2 });
  s.tails.forEach(([x, w, h, coat = 'tail']) => {
    c.solid(coat, box(w, h, 0.045, 0.008).at(x, s.stern.y, zr).mirror(), { h: 0.9, last: 3 });
    c.solid('chrome', sheet(box(w + 0.012, h + 0.012, 0.3, 0.008), 0.004).and(box(1, 1, 0.05)).at(x, s.stern.y, zr).mirror(), { h: 0.7, last: 0 });
  });
  c.solid('void', box(1.03, 0.09, 0.03).at(0, 0.34, s.nose(0.34) - 0.14), { last: 1 });
  c.solid('iron', box(1.04, 0.01, 0.03, 0.003).repeat('y', 0.026, 4).at(0, 0.34, s.nose(0.34) - 0.09), { h: 0.7, last: 0 });
  const slats = box(0.02, 0.022, 0.6, 0.004).turn('z', 38).repeat('y', 0.045, 7).at(0.93, 0.69, -1.33).mirror().and(gills.grow(-0.004));
  c.solid('iron', slats, { h: 0.7, last: 1 });
  c.solid('void', gills.grow(0.006).and(within(0.93)).cut(within(0.88)), { last: 1 });

  // Lift jets, turned a little aft, each on a trunnion between two arms.
  for (const [x, z] of lifts) {
    jet(c, x, 0.075, z - 0.05, 0.165, 0.36, { down: 20 });
    c.solid('steel', join([rod('x', 0.05, 0.42, 0.01).at(x, 0.24, z + 0.02), ...[-0.19, 0.19].map((d) => limb([x + d, 0.24, z + 0.02], [x + d, 0.4, z + 0.12], 0.026, 0.034)), limb([x + 0.12, 0.2, z - 0.15], [x + 0.08, 0.4, z - 0.17], 0.013)]).mirror(), { h: 0.7, last: 2 });
  }
  c.solid('void', sheet(nooks, 0.012).and(side.grow(-0.02)).and(above(0.25)).cut(within(0.46)), { last: 2 });
  // Main thrusters under the tail.
  const [tx, ty] = s.jets;
  const jz = s.tail(ty) - 0.02;
  jet(c, tx, ty, jz, 0.15, 0.36);

  // Running gear.
  for (const z of arches) wheel(c, plan(z) - 0.2, 0.2, z, 0.2, 0.13);
  c.solid('void', sheet(wells, 0.012).and(above(0.17)), { h: 1.5, last: 2 });
  // Belly: pan, frame rails, pipes.
  c.solid('iron', join([box(0.09, 0.06, 3.4, 0.012).at(0.76, 0.245, 0).mirror(), box(1.5, 0.05, 0.1, 0.012).at(0, 0.24, 0), box(0.34, 0.09, 1.2, 0.02).at(0, 0.24, -1.45), rod('z', 0.05, 1.5, 0.01).at(0.16, 0.225, 0.95), rod('z', 0.035, 2.4, 0.01).at(-0.1, 0.23, 0.3)]), { last: 1 });

  // Inside.
  const y0 = s.seatY;
  c.solid('cloth', join([box(1.4, 0.03, 2.2).at(0, 0.29, g.mid), seat(0.5).at(0.36, y0, g.mid + 0.18), seat(0.5).at(-0.36, y0, g.mid + 0.18), box(1.24, 0.16, 0.5, 0.06).at(0, y0 + 0.02, g.mid - 0.6), box(1.24, 0.52, 0.14, 0.06).turn('x', -20).at(0, y0 + 0.3, g.mid - 0.92), box(1.36, 0.22, 0.4, 0.07).at(0, 0.8, g.front[0] - 0.27)]), { h: 1.7, last: 1 });
  c.solid('dash', join([box(0.46, 0.07, 0.01).turn('x', 20).at(-0.36, 0.86, g.front[0] - 0.48), box(0.3, 0.13, 0.01).turn('x', 16).at(0.06, 0.84, g.front[0] - 0.48)]), { h: 1, last: 1 });
  c.solid('trim', ring('z', 0.17, 0.014).turn('x', 24).at(-0.36, 0.79, g.front[0] - 0.62), { h: 1, last: 1 });
  people(c, [[-0.36, y0 + 0.08, g.mid + 0.14]], { capped: s.capped, hand: [0.14, 0.2, 0.27] });

  // Navigation lights on the front fairings.
  const nz = arches[0] + 0.44;
  c.solid('strobe', box(0.03, 0.028, 0.1, 0.01).at(plan(nz) + lean(0.33) + 0.022, 0.33, nz).mirror(), { h: 0.7, tone: () => 1 });
  c.lamp('marker', [plan(nz) + 0.03, 0.33, nz], [1, 0, 0.3], { r: 0.02, colour: [1, 0.02, 0.01] }).lamp('marker', [-plan(nz) - 0.03, 0.33, nz], [-1, 0, 0.3], { r: 0.02, colour: [0.02, 1, 0.3] });
  if (s.fins) {
    const fin = slab('x', [[-1.5, 0.9], [-2.24, 1.13], [-2.42, 1.13], [-2.37, 0.9]], 0.034, 0.03, 0.012).turn('z', -10).at(0.6, 0, 0);
    c.solid('paint', fin.score([plane(0, 0, -1, 2.2)], 0.003, 0.01).mirror(), { h: 0.8 });
    c.solid('tail', box(0.022, 0.14, 0.02, 0.006).at(0, 1.04, -2.405).turn('z', -10).at(0.6, 0, 0).mirror(), { h: 0.7, last: 2 });
  }

  // Small things.
  const mirror = join([limb([0.86, 0.93, g.front[0] - 0.42], [0.99, 0.965, g.front[0] - 0.4], 0.016), box(0.2, 0.1, 0.09, 0.025).at(1.03, 1.0, g.front[0] - 0.4)], 0.02).mirror();
  c.solid('trim', mirror, { last: 1 });
  for (const [z, y] of s.handles) c.solid('trim', box(0.03, 0.032, 0.17, 0.008).at(plan(z) + lean(y) - 0.004, y, z).mirror(), { h: 0.8, last: 0 });
  c.form('iron', tube([[0.5, s.roof - 0.02, g.rear[2] + 0.02], [0.51, s.roof + 0.5, g.rear[2] - 0.32]], [0.006, 0.002], 6), { last: 0 });
  for (const x of [-0.34, 0.3]) {
    const wy = g.front[1] + 0.015;
    c.form('iron', tube([[x, wy, g.front[0] + 0.02], [x + 0.36, wy + 0.13, g.front[0] - 0.12], [x + 0.5, wy + 0.18, g.front[0] - 0.2]], 0.006, 5), { last: 0 });
  }
  s.extra?.(c, { side, plan, lean, top, body, cabin });

  // Lettering.
  c.decal(ART[s.plate], [0, 0.47, s.nose(0.47) + 0.4], [0, 0, -1], 0.44, 0.13, { coat: 'decal' });
  c.decal(ART[s.plate], [0, 0.47, s.tail(0.47) - 0.4], [0, 0, 1], 0.44, 0.13, { coat: 'decal' });
  c.decal(ART.vent, [0, 1.4, s.boot[0] - 0.12], [0, -1, 0], 0.22, 0.07, { up: [0, 0, 1] });
  c.decal(ART.jack, [1.4, 0.44, 0.75], [-1, 0, 0], 0.16, 0.05, { both: true, last: 0 });

  for (const [x, w, h, coat = 'head'] of s.heads) if (coat === 'head') c.lamp('head', [x, s.mask.y, zf + 0.05], [0.02, -0.09, 1], { both: true, r: Math.min(w, h) / 2 });
  for (const [x, , , coat = 'tail'] of s.tails.slice(0, 1)) if (coat === 'tail') c.lamp('tail', [x, s.stern.y, zr - 0.05], [0, 0, -1], { both: true, r: 0.06 });
  for (const [x, , , coat] of s.heads) if (coat === 'amber') c.lamp('marker', [x + 0.03, s.mask.y, zf + 0.04], [0, 0, 1], { both: true, r: 0.04 });
  c.room([-0.72, 0.3, g.mid - 1.2], [0.72, s.roof - 0.1, g.mid + 0.95]);
  return c;
}

export const sedan = (quick) =>
  car('sedan', {
    plan: [[-2.45, 0.85], [-1.95, 0.93], [-1.2, 0.975], [0.7, 0.965], [1.7, 0.9], [2.45, 0.76]],
    lean: [[0.2, -0.08], [0.4, -0.01], [0.7, 0.008], [0.78, -0.004], [1.05, -0.11]],
    top: [[-2.5, 0.95], [-1.7, 0.975], [0.95, 0.9], [2.1, 0.725], [2.5, 0.63]],
    nose: curve([[0.2, 2.2], [0.46, 2.4], [0.62, 2.39], [0.75, 2.24]], 0.06),
    tail: curve([[0.2, -2.05], [0.45, -2.36], [0.84, -2.4], [1.0, -2.36]], 0.06),
    floor: curve([[-2.5, 0.42], [-1.9, 0.26], [1.9, 0.26], [2.4, 0.32]], 0.2),
    roof: 1.3,
    cabin: {
      half: 0.86, lean: 0.62, mid: -0.3,
      front: [1.12, 0.86, 0.12, 1.31], rear: [-1.72, 0.92, -0.86, 1.32],
      panes: [[[0.68, 0.945], [0.15, 1.215], [-0.27, 1.235], [-0.27, 0.95]], [[-0.36, 0.95], [-0.36, 1.235], [-0.8, 1.225], [-1.28, 0.965]]],
      shield: [[-0.74, 0.9], [0.74, 0.9], [0.56, 1.255], [-0.56, 1.255]],
      light: [[-0.7, 0.99], [0.7, 0.99], [0.54, 1.26], [-0.54, 1.26]],
    },
    axles: [1.45, -1.42], fins: true,
    doors: [[[0.86, 0.38], [0.86, 0.86], [0.2, 1.27], [-0.315, 1.275], [-0.315, 0.38]], [[-0.315, 0.38], [-0.315, 1.275], [-0.82, 1.265], [-1.34, 0.93], [-1.02, 0.72], [-0.98, 0.38]]],
    hood: [1.04, 2.2], boot: [-1.86, -2.3],
    mask: { y: 0.6, h: 0.135 }, stern: { y: 0.72, h: 0.17 },
    heads: [[0.62, 0.17, 0.095], [0.42, 0.17, 0.095], [0.745, 0.05, 0.095, 'amber']],
    tails: [[0.58, 0.34, 0.12], [0.34, 0.1, 0.12, 'amber'], [0.23, 0.08, 0.12, 'head']],
    jets: [0.52, 0.36],
    handles: [[-0.16, 0.8], [-0.98, 0.82]],
    plate: 'plateA',
    extra: (c) => {
      c.solid('paint2', box(0.5, 0.035, 0.36, 0.015).at(0, 1.3, -0.62), { last: 1 });
      c.solid('beacon', box(0.05, 0.03, 0.08, 0.012).at(0, 1.33, -0.62), { h: 0.8, last: 3 });
      c.lamp('beacon', [0, 1.36, -0.62], [0, 1, 0], { r: 0.03 });
    },
  }, quick);

/** Upright three-box saloon, thirty years in service. */
export const taxi = (quick) =>
  car('taxi', {
    plan: [[-2.45, 0.86], [-1.9, 0.93], [-1.0, 0.955], [0.9, 0.95], [1.9, 0.9], [2.4, 0.8]],
    lean: [[0.2, -0.07], [0.42, -0.01], [0.75, 0.006], [0.84, -0.002], [1.1, -0.09]],
    top: [[-2.5, 0.98], [-1.6, 1.0], [1.0, 0.985], [2.1, 0.86], [2.5, 0.8]],
    nose: curve([[0.2, 2.22], [0.46, 2.38], [0.66, 2.36], [0.9, 2.3]], 0.06),
    tail: curve([[0.2, -2.1], [0.45, -2.36], [0.84, -2.38], [1.0, -2.34]], 0.06),
    floor: curve([[-2.5, 0.4], [-1.9, 0.26], [1.9, 0.26], [2.4, 0.32]], 0.2),
    roof: 1.47,
    cabin: {
      half: 0.87, lean: 0.38, mid: -0.32,
      front: [1.02, 0.98, 0.36, 1.46], rear: [-1.62, 1.0, -1.18, 1.46],
      panes: [[[0.68, 1.02], [0.3, 1.36], [-0.27, 1.38], [-0.27, 1.02]], [[-0.36, 1.02], [-0.36, 1.38], [-0.98, 1.36], [-1.18, 1.03]]],
      shield: [[-0.75, 1.02], [0.75, 1.02], [0.64, 1.39], [-0.64, 1.39]],
      light: [[-0.72, 1.06], [0.72, 1.06], [0.63, 1.38], [-0.63, 1.38]],
    },
    axles: [1.45, -1.42],
    doors: [[[0.86, 0.38], [0.86, 0.96], [0.36, 1.42], [-0.315, 1.43], [-0.315, 0.38]], [[-0.315, 0.38], [-0.315, 1.43], [-1.0, 1.42], [-1.26, 1.0], [-0.98, 0.72], [-0.95, 0.38]]],
    hood: [1.0, 2.24], boot: [-1.7, -2.3],
    mask: { y: 0.68, h: 0.16 }, stern: { y: 0.76, h: 0.2 },
    heads: [[0.63, 0.24, 0.12], [0.78, 0.05, 0.12, 'amber']],
    tails: [[0.68, 0.2, 0.15], [0.52, 0.1, 0.15, 'amber'], [0.42, 0.08, 0.15, 'head']],
    jets: [0.5, 0.36],
    handles: [[-0.16, 0.86], [-0.88, 0.87]],
    plate: 'plateB',
    capped: true, seatY: 0.46,
    extra: (c) => {
      c.solid('trim', box(0.52, 0.03, 0.2, 0.01).at(0, 1.475, -0.2), { last: 1 });
      c.solid('cream', box(0.46, 0.13, 0.14, 0.03).at(0, 1.55, -0.2), { last: 2 });
      c.picture(ART.taxiRoof, 'sign', (m) => move(m, 0, 1.55, -0.127), 0.36, 0.1, { last: 3 });
      c.picture(ART.taxiRoof, 'sign', (m) => move(spin(m, 'y', 180), 0, 1.55, -0.273), 0.36, 0.1, { last: 3 });
      c.picture(ART.taxiFree, 'sign', (m) => move(spin(m, 'x', -18), 0.44, 1.06, 0.72), 0.17, 0.08, { last: 1 });
      c.solid('beacon', box(0.05, 0.03, 0.05, 0.01).at(0, 1.5, -0.75), { h: 0.8, last: 3 });
      c.lamp('beacon', [0, 1.53, -0.75], [0, 1, 0], { r: 0.03 });
      c.lamp('sign', [0, 1.62, -0.2], [0, 1, 0], { r: 0.2, colour: [1, 0.72, 0.4] });
      c.decal(ART.taxiDoor, [1.4, 0.66, 0.25], [-1, 0, 0], 0.62, 0.3, { both: true, last: 2 });
      c.decal(ART.check, [1.4, 0.93, -0.62], [-1, 0, 0], 0.72, 0.075, { both: true, last: 2 });
      c.decal(ART.check, [1.4, 0.93, 0.26], [-1, 0, 0], 0.72, 0.075, { both: true, last: 2 });
      c.decal(ART.taxiNumber, [1.4, 0.68, -1.88], [-1, 0, 0], 0.22, 0.14, { both: true });
      c.decal(ART.taxiNumber, [0, 1.9, 0.02], [0, -1, 0], 0.3, 0.2, { up: [0, 0, 1] });
    },
  }, quick);

/** Patrol car: low, wide, armoured at the front, with a light bar and a searchlight. */
export const police = (quick) =>
  car('police', {
    plan: [[-2.45, 0.9], [-1.95, 0.99], [-1.2, 1.0], [0.6, 0.955], [1.7, 0.92], [2.45, 0.8]],
    lean: [[0.2, -0.09], [0.4, -0.01], [0.7, 0.01], [0.8, -0.01], [1.05, -0.13]],
    top: [[-2.5, 1.0], [-1.7, 1.02], [0.95, 0.9], [2.1, 0.74], [2.5, 0.66]],
    nose: curve([[0.2, 2.2], [0.46, 2.42], [0.62, 2.4], [0.78, 2.2]], 0.05),
    tail: curve([[0.2, -2.0], [0.45, -2.36], [0.84, -2.42], [1.05, -2.3]], 0.05),
    floor: curve([[-2.5, 0.44], [-1.9, 0.26], [1.9, 0.26], [2.4, 0.33]], 0.2),
    roof: 1.33,
    cabin: {
      half: 0.88, lean: 0.6, mid: -0.25,
      front: [1.3, 0.87, 0.2, 1.33], rear: [-1.6, 0.98, -0.9, 1.34],
      panes: [[[0.8, 0.955], [0.22, 1.235], [-0.27, 1.255], [-0.27, 0.965]], [[-0.36, 0.975], [-0.36, 1.255], [-0.84, 1.24], [-1.18, 1.0]]],
      shield: [[-0.75, 0.92], [0.75, 0.92], [0.57, 1.275], [-0.57, 1.275]],
      light: [[-0.68, 1.05], [0.68, 1.05], [0.55, 1.28], [-0.55, 1.28]],
    },
    axles: [1.45, -1.42], fins: true,
    doors: [[[0.95, 0.38], [0.95, 0.86], [0.26, 1.29], [-0.315, 1.3], [-0.315, 0.38]], [[-0.315, 0.38], [-0.315, 1.3], [-0.86, 1.285], [-1.34, 0.96], [-1.02, 0.74], [-0.98, 0.38]]],
    hood: [1.16, 2.18], boot: [-1.78, -2.3],
    mask: { y: 0.61, h: 0.12 }, stern: { y: 0.76, h: 0.14 },
    heads: [[0.66, 0.2, 0.075], [0.43, 0.14, 0.075]],
    tails: [[0.5, 0.56, 0.05], [0.16, 0.1, 0.05, 'amber']],
    jets: [0.5, 0.37],
    handles: [[-0.16, 0.81], [-0.98, 0.84]],
    plate: 'plateC',
    capped: true,
    extra: (c, { body }) => {
      // Light bar on two feet.
      c.solid('trim', join([box(1.16, 0.05, 0.26, 0.02).at(0, 1.4, -0.32), box(0.06, 0.1, 0.16, 0.01).at(0.4, 1.35, -0.32).mirror()]), { last: 2 });
      c.solid('strobe', box(0.4, 0.075, 0.22, 0.03).at(0.36, 1.46, -0.32).mirror(), { h: 0.9, last: 3 });
      c.solid('chrome', box(0.26, 0.06, 0.2, 0.02).at(0, 1.455, -0.32), { last: 1 });
      c.picture(ART.policeLit, 'sign', (m) => move(spin(m, 'y', 180), 0, 1.4, -0.456), 0.3, 0.05, { last: 2 });
      c.lamp('strobe', [0.42, 1.5, -0.32], [0, 1, 0], { r: 0.16, both: true });
      // Push bar.
      c.form('iron', tube([[0.3, 0.3, 2.42], [0.3, 0.36, 2.56], [0.3, 0.74, 2.5], [0.24, 0.8, 2.44]], 0.022, 8), { both: true, last: 1 });
      c.form('iron', tube([[-0.62, 0.42, 2.5], [0, 0.42, 2.57], [0.62, 0.42, 2.5]], 0.02, 8), { last: 1 });
      c.form('iron', tube([[-0.5, 0.7, 2.48], [0, 0.7, 2.53], [0.5, 0.7, 2.48]], 0.016, 8), { last: 1 });
      // Searchlight at the left pillar.
      c.form('trim', move(lathe([[0, -0.1], [0.05, -0.09], [0.075, 0], [0.075, 0.03], [0.066, 0.03], [0.062, 0.0], [0, -0.02]], 24), 0.93, 1.02, 1.02), { last: 1 });
      c.form('head', move(lathe([[0.062, 0], [0, 0.012]], 20), 0.93, 1.02, 1.035), { last: 2 });
      c.lamp('search', [0.93, 1.02, 1.08], [0.1, -0.35, 1], { r: 0.06 });
      c.decal(ART.policeSide, [1.4, 0.66, 0.02], [-1, 0, 0], 1.22, 0.25, { both: true, last: 2 });
      c.decal(ART.policeFoot, [1.4, 0.46, -0.1], [-1, 0, 0], 0.9, 0.085, { both: true });
      c.decal(ART.policeRoof, [0, 1.9, -0.72], [0, -1, 0], 0.4, 0.34, { up: [0, 0, 1], on: body });
      c.decal(ART.policeRoof, [0, 1.9, 1.7], [0, -1, 0], 0.4, 0.34, { up: [0, 0, -1], on: body });
    },
  }, quick);
