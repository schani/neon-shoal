// node gear.mjs <raw people> <cache> <out> [name,…]   What is strapped on over clothes: a belt with pouches, looms of cable, an aerial, a bag with a deck.
// Fitted to the bodies of body.mjs as they are modelled; written as <out>/<name>/<name>.glb. uv is in metres.
import { mkdirSync } from 'node:fs';
import { BONES, INDEX } from '../people/rig.mjs';
import { smooth } from '../people/pix.mjs';
import { random } from '../people/shell.mjs';
import { body } from './body.mjs';
import { normals } from './view.mjs';
import { add, cross, dot, Ground, Kit, laid, mix, range, unit } from './parts.mjs';

/** Metres between clothes and what is strapped over them. */
const OVER = 0.004;
const flat = (h, w, cut = h * 0.6) => [[-h, -w], [h - cut, -w], [h, -w + cut], [h, w - cut], [h - cut, w], [-h, w]];
const pipe = (r, n = 8) => range(n, (i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);

/** Torso and thighs of a body, with rings and lines over them. */
class Wearer {
  constructor(b) {
    const { pos, tris, bone } = b.clothed;
    const own = new Set(BONES.flatMap(([n], i) => (/Pelvis|Spine|Neck|Clavicle|Thigh/.test(n) ? [i] : [])));
    const kept = [];
    for (let i = 0; i < tris.length; i += 3) if (own.has(bone[tris[i] * 4])) kept.push(tris[i], tris[i + 1], tris[i + 2]);
    const nrm = normals(pos, tris);
    this.ground = new Ground(kept.flatMap((v) => pos.slice(v * 3, v * 3 + 3)), kept.flatMap((v) => Array.from(nrm.slice(v * 3, v * 3 + 3))));
    this.at = (n) => b.bind[INDEX.get(n)].slice(0, 3);
    this.sex = b.sex;
  }
  /** A strap pulled tight round the torso in the plane of `u` and `v` through `c`, over hollows; closed. */
  taut(c, u, v, off, step = 0.012) {
    const up = cross(v, u);
    const hits = range(240, (i) => {
      const a = (i / 240) * Math.PI * 2;
      const d = add(u.map((q) => q * Math.cos(a)), v, Math.sin(a));
      const h = this.ground.hit(add(c, d, 0.42), d.map((q) => -q), 0.42);
      const r = h ? add(h.p, c, -1) : null;
      return r && [dot(r, u), dot(r, v)];
    }).filter(Boolean);
    const turn = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const chain = (list) => list.reduce((s, p) => {
      while (s.length > 1 && turn(s.at(-2), s.at(-1), p) <= 0) s.pop();
      return [...s, p];
    }, []);
    const ring = [...chain(hits).slice(0, -1), ...chain([...hits].reverse()).slice(0, -1)];
    const long = [...ring, ring[0]].map((p) => ({ p: [p[0], p[1], 0], n: [0, 0, 1] }));
    const even = laid(long, step, 0).slice(0, -1);
    let pts = even.map((q) => q.p);
    for (let k = 0; k < 6; k++) pts = pts.map((p, i) => mix(p, mix(pts.at(i - 1), pts[(i + 1) % pts.length], 0.5), 0.5));
    return pts.map((p, i) => {
      const [a, b] = [pts.at(i - 1), pts[(i + 1) % pts.length]];
      const t = unit([b[0] - a[0], b[1] - a[1], 0]);
      const n = [t[1], -t[0]];
      const s = [p[0] + n[0] * off, p[1] + n[1] * off];
      return { p: add(add(c, u, s[0]), v, s[1]), n: unit(add(u.map((q) => q * n[0]), v, n[1])), at: even[i].at, up };
    });
  }
  /** Down a side of the torso: `x(t)`, from one height to another, seen from ahead (1) or behind (-1). */
  down(x, [y0, y1], way) {
    return range(80, (i) => {
      const t = i / 79;
      return this.ground.hit([x(t), y0 + (y1 - y0) * t, way], [0, 0, -way]);
    }).filter(Boolean);
  }
}
/** Where on a closed strap one looks at from `degrees`, 0 ahead and 90 to the left. */
const facing = (ring, degrees) => {
  const a = (degrees * Math.PI) / 180;
  const c = ring.reduce((s, q) => add(s, q.p, 1 / ring.length), [0, 0, 0]);
  const way = [Math.sin(a), 0, Math.cos(a)];
  return ring.reduce((best, q, i) => (dot(unit(add(q.p, c, -1)), way) > dot(unit(add(ring[best].p, c, -1)), way) ? i : best), 0);
};
const place = ({ at, x, y, z }, [a, b, c]) => add(add(add(at, x, a), y, b), z, c);

/** Something sewn and filled, half as big as `[w, h, d]`, flat behind and fuller below. */
function sewn(kit, frame, [w, h, d], { square = 4.5, sag = 0.18, wrinkle = 0.05, seed = 1, rows = 12, sides = 28, material = 'nylon' } = {}) {
  const r = random(seed);
  const [p, q, s] = [r() * 6, r() * 6, r() * 6];
  const [pos, uv, tris] = [[], [], []];
  for (let j = 0; j <= rows; j++) {
    const t = -Math.cos((j / rows) * Math.PI);
    const y = Math.sign(t) * Math.abs(t) ** 0.55;
    const shut = (1 - Math.abs(y) ** 9) ** (1 / 5);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const [cx, cz] = [Math.sin(a), Math.cos(a)].map((c) => Math.sign(c) * Math.abs(c) ** (2 / square));
      const pull = 1 + wrinkle * (Math.sin(a * 3 + y * 5 + p) * 0.5 + Math.sin(a * 7 - y * 11 + q) * 0.3 + Math.sin(y * 17 + a * 2 + s) * 0.25) * Math.min(1, shut);
      const deep = cz < 0 ? 0.55 : pull * (1 - sag * y) * (1 - 0.22 * cx ** 4);
      pos.push(place(frame, [cx * w * (0.93 + 0.07 * shut) * (1 + (pull - 1) * 0.35), y * h, cz * d * shut * deep]));
      uv.push([(a / Math.PI) * (w + d), y * h]);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
    const [a, b] = [j * (sides + 1) + i, (j + 1) * (sides + 1) + i];
    tris.push(a, a + 1, b + 1, a, b + 1, b);
  }
  kit.put(material, { pos, uv, tris, crease: 0.35 });
  return (x, y) => 1.02 * d * (1 - sag * (y / h)) * (1 - 0.22 * (x / w) ** 4) * (1 - Math.min(1, Math.abs(x / w)) ** square) ** (1 / square);
}

/** A buckle that clicks shut, on a strap `w` half wide, `t` up it. */
function buckle(kit, { p, n }, way, w) {
  const y = unit(way);
  const x = cross(y, n);
  const at = add(p, n, 0.0035);
  kit.box('shell', at, [x, y, n], [w * 1.12, 0.011, 0.0034], 0.0014);
  kit.box('shell', add(at, y, 0.0155), [x, y, n], [w * 0.98, 0.0055, 0.0026], 0.001);
  for (const s of [-1, 1]) kit.box('shell', add(add(at, y, 0.0025), x, s * w * 1.1), [x, y, n], [0.0022, 0.0068, 0.0024], 0.0008);
  kit.box('alloy', add(at, y, -0.0135), [x, y, n], [w * 1.05, 0.0016, 0.0016], 0.0005);
}

/** A lid over the top of a pouch and down its front, bound at the edge, with a strap and a buckle. */
function lid(kit, frame, [w, h, d], front, down, strap) {
  const wide = w * 1.05;
  const over = [[-d * 0.5, h * 0.9], [-d * 0.52, h * 1.0], [-d * 0.2, h * 1.035], [front(0, h) * 0.55, h * 1.035], [front(0, h) * 0.92, h * 1.0], ...range(6, (i) => {
    const y = h * 0.9 - ((i + 1) / 6) * down;
    return [front(0, y) * 1.03 + 0.0015, y];
  })];
  const line = laid(over.map(([z, y], i) => {
    const [a, b] = [over[Math.max(0, i - 1)], over[Math.min(over.length - 1, i + 1)]];
    const t = unit([0, b[1] - a[1], b[0] - a[0]]);
    return { p: place(frame, [0, y, z]), n: unit(add(frame.y.map((v) => v * t[2]), frame.z, -t[1])) };
  }), 0.009, 1);
  // Across, its sides turn down over the edges of the pouch.
  const across = range(9, (i) => (i / 4 - 1) * wide);
  const bow = (x) => -0.009 * Math.abs(x / wide) ** 5;
  kit.band('nylon', line, [...across.map((x) => [bow(x) + 0.0009, x]), ...[...across].reverse().map((x) => [bow(x) - 0.0009, x])], { crease: 0.4 });
  const side = (q, s) => {
    const x = unit(cross(unit(add(line.at(-1).p, line[0].p, -1)), q.n));
    return { p: add(add(q.p, x, s * wide), q.n, bow(wide)), n: q.n };
  };
  const rim = [...line.map((q) => side(q, -1)), ...across.slice(1, -1).map((x) => ({ p: add(add(line.at(-1).p, unit(cross(unit(add(line.at(-1).p, line[0].p, -1)), line.at(-1).n)), x), line.at(-1).n, bow(x)), n: line.at(-1).n })), ...[...line].reverse().map((q) => side(q, 1))];
  kit.band('webbing', laid(rim, 0.01, 0), [[-0.0022, -0.0016], [-0.0022, 0.0016], [0.0022, 0.0016], [0.0022, -0.0016]]);
  const tail = strap > 0 ? [...line.slice(Math.floor(line.length * 0.45)), ...range(5, (i) => {
    const y = h * 0.9 - down - ((i + 1) / 5) * h * 0.45;
    return { p: place(frame, [0, y, front(0, y) * 1.02 + 0.0015]), n: frame.z };
  })].map((q) => ({ p: add(q.p, q.n, 0.0016), n: q.n })) : [];
  if (!tail.length) return;
  kit.band('webbing', laid(tail, 0.01, 1), flat(0.0008, strap));
  const y = h * 0.9 - down * 0.86;
  buckle(kit, { p: place(frame, [0, y, front(0, y) * 1.03 + 0.004]), n: frame.z }, frame.y, strap);
}
/** A zip in a curve over the front, with its pull. */
function zip(kit, frame, [w, h, d], front, y) {
  const line = laid(range(20, (i) => {
    const x = (i / 9.5 - 1) * w * 0.88;
    const z = front(x, y(x)) + 0.0008;
    return { p: place(frame, [x, y(x), z]), n: frame.z };
  }), 0.006, 1);
  kit.band('webbing', line, flat(0.0006, 0.009));
  kit.band('alloy', line.map((q) => ({ ...q, p: add(q.p, q.n, 0.0008) })), flat(0.0011, 0.0022));
  const end = line.at(-3);
  kit.box('alloy', add(end.p, end.n, 0.003), [frame.x, frame.y, frame.z], [0.0055, 0.0035, 0.0022], 0.0008);
  kit.box('webbing', add(add(end.p, end.n, 0.0035), frame.y, -0.017), [frame.x, frame.y, frame.z], [0.0032, 0.015, 0.0012], 0.0005);
}
/** Webbing sewn across, as on army packs. */
const rows = (kit, frame, [w], front, ys) => {
  for (const y of ys) kit.band('webbing', laid(range(13, (i) => {
    const x = (i / 6 - 1) * w * 0.93;
    return { p: place(frame, [x, y, front(x, y) + 0.001]), n: frame.z };
  }), 0.012, 0), flat(0.001, 0.0115));
};
/** Two loops over a belt that hold what hangs from it. */
function loops(kit, frame, w, h, depth) {
  for (const s of [-1, 1]) {
    const line = [[0.002, -0.02], [0.002, 0.018], [-0.001, 0.028], [-0.006, 0.0285], [-0.0105, 0.026], [-0.0112, 0.01]].map(([z, y]) => ({ p: place(frame, [s * w * 0.55, h + y, z - depth]), n: z > -0.001 ? frame.z : z < -0.01 ? frame.z.map((v) => -v) : frame.y }));
    kit.band('webbing', line, flat(0.0009, 0.011));
  }
}

/** A belt that hangs low, with what a repairer of things needs. */
function belt(kit, who) {
  const low = who.sex === 'm' ? 0.035 : 0.045;
  const hip = who.at('Pelvis');
  const c = [0, hip[1] + low, hip[2] + 0.01];
  const tilt = unit([0, -0.09, 1]);
  const ring = who.taut(c, [1, 0, 0], tilt, OVER + 0.002);
  kit.band('webbing', ring, flat(0.0018, 0.021, 0.0012), { round: true });
  kit.band('nylon', ring.map((q) => ({ ...q, p: add(q.p, q.n, 0.0019) })), flat(0.0004, 0.012, 0.0003), { round: true });
  const frameAt = (degrees, drop, out) => {
    const { p, n } = ring[facing(ring, degrees)];
    const z = unit([n[0], 0, n[2]]);
    return { at: add(add(p, z, out), [0, -1, 0], drop), x: cross([0, 1, 0], z), y: [0, 1, 0], z };
  };
  const hang = (degrees, [w, h, d], make) => {
    const f = frameAt(degrees, h * 0.62, d * 0.55 + 0.004);
    make(f, [w, h, d]);
    loops(kit, f, w, h * 0.62 - 0.004, d * 0.55 + 0.001);
  };
  hang(44, [0.056, 0.072, 0.025], (f, size) => {
    const front = sewn(kit, f, size, { seed: 4 });
    lid(kit, f, size, front, 0.062, 0.0125);
    rows(kit, f, size, front, [-0.048]);
  });
  hang(-46, [0.07, 0.05, 0.024], (f, size) => {
    const front = sewn(kit, f, size, { seed: 9, sag: 0.1 });
    zip(kit, f, size, front, (x) => 0.024 - 1.6 * x * x);
    rows(kit, f, size, front, [-0.012, -0.034]);
  });
  // A tall one for a torch and long tools.
  hang(133, [0.032, 0.088, 0.021], (f, size) => {
    const front = sewn(kit, f, size, { seed: 15, sag: 0.05, sides: 24 });
    const o = place(f, [0.004, 0.06, 0]);
    kit.turn('shell', o, add(o, f.y), [[0, 0.0125], [0.052, 0.0125], [0.054, 0.0118], [0.056, 0.0155], [0.074, 0.016], [0.076, 0.0148]], 18);
    kit.turn('lens', o, add(o, f.y), [[0.0745, 0.0148], [0.0745, 0]], 18);
    const band = range(9, (i) => {
      const x = (i / 4 - 1) * 0.031;
      return { p: place(f, [x, 0.045, front(x, 0.045) + 0.001]), n: f.z };
    });
    kit.band('webbing', band, flat(0.0009, 0.009));
    buckle(kit, { p: place(f, [0, 0.045, front(0, 0.045) + 0.002]), n: f.z }, f.x, 0.009);
  });
  hang(-146, [0.075, 0.058, 0.032], (f, size) => {
    const front = sewn(kit, f, size, { seed: 23, sag: 0.24 });
    lid(kit, f, size, front, 0.05, 0);
    for (const s of [-1, 1]) {
      const g = { ...f, at: add(f.at, f.x, s * 0.04) };
      const strap = laid(range(12, (i) => {
        const y = 0.055 - (i / 11) * 0.1;
        return { p: place(g, [0, y, front(s * 0.04, y) * 1.03 + 0.0035]), n: f.z };
      }), 0.01, 0);
      kit.band('webbing', strap, flat(0.0008, 0.0095));
      buckle(kit, strap[5], f.y, 0.0095);
    }
  });
  // The buckle, and the end of the strap that is too long.
  const b = frameAt(3, 0, 0.004);
  kit.box('shell', b.at, [b.x, b.y, b.z], [0.031, 0.0265, 0.0052], 0.0022);
  for (const s of [-1, 1]) {
    kit.box('alloy', add(b.at, b.x, s * 0.036), [b.x, b.y, b.z], [0.0035, 0.0255, 0.0036], 0.0012);
    kit.box('shell', add(add(b.at, b.y, s * 0.024), b.z, 0.001), [b.x, b.y, b.z], [0.013, 0.0052, 0.005], 0.0016);
  }
  const k = facing(ring, -8);
  const step = facing(ring, -20) > k ? 1 : -1;
  const tail = range(9, (i) => {
    const q = ring[(k + step * i + ring.length) % ring.length];
    return { p: add(add(q.p, q.n, 0.0055 + 0.0016 * i * smooth(4, 8, i)), [0, -1, 0], 0.0032 * i * smooth(3, 8, i)), n: q.n };
  });
  kit.band('webbing', laid(tail, 0.01, 0), flat(0.0012, 0.0195, 0.0008));
  kit.band('shell', tail.slice(3, 5), flat(0.0032, 0.0235, 0.0012));
  // A snap hook with keys and cards.
  const h = frameAt(-24, 0.024, 0.009);
  const oval = range(24, (i) => {
    const a = (i / 24) * Math.PI * 2;
    return { p: place(h, [Math.sin(a) * 0.012, Math.cos(a) * 0.026 - 0.008, 0]), n: add(h.x.map((v) => v * Math.sin(a)), h.y, Math.cos(a)) };
  });
  kit.band('alloy', oval, pipe(0.0022, 6), { round: true });
  for (const [i, turn] of [0.2, -0.15, 0.45].entries()) {
    const [x, y] = [add(h.x.map((v) => v * Math.cos(turn)), h.y, Math.sin(turn)), add(h.y.map((v) => v * Math.cos(turn)), h.x, -Math.sin(turn))];
    kit.box(['alloy', 'shell', 'rubber'][i], add(add(place(h, [0, -0.036, 0.003 * (i - 1)]), y, -0.024 - i * 0.004), x, 0), [x, y, h.z], [[0.0055, 0.022, 0.0009], [0.0135, 0.026, 0.0008], [0.008, 0.017, 0.0035]][i], 0.0007);
  }
}

/** Cables side by side along `line`, wound round each other and tied; `fan`: metres at both ends over which they part. */
function bundle(kit, line, cables, { turns = 1.2, ties = [], fan = 0.05 } = {}) {
  const whole = line.at(-1).at;
  const big = Math.max(...cables.map((c) => c.r));
  const spots = cables.map((c, i) => (cables.length === 1 ? [0, 0] : [Math.cos((i / cables.length) * Math.PI * 2) * big * (cables.length > 3 ? 1.5 : 1.05), Math.sin((i / cables.length) * Math.PI * 2) * big * (cables.length > 3 ? 1.5 : 1.05)]));
  const frame = (i) => {
    const t = unit(add(line[Math.min(line.length - 1, i + 1)].p, line[Math.max(0, i - 1)].p, -1));
    const n = unit(add(line[i].n, t, -dot(line[i].n, t)));
    return [n, cross(t, n)];
  };
  cables.forEach(({ r, material, wander = 0.004 }, c) => {
    const path = line.map(({ p, at }, i) => {
      const [n, s] = frame(i);
      const w = (at / whole) * turns * Math.PI * 2;
      const [a, b] = [spots[c][0] * Math.cos(w) - spots[c][1] * Math.sin(w), spots[c][0] * Math.sin(w) + spots[c][1] * Math.cos(w)];
      const loose = Math.min(1, ...ties.map((t) => Math.abs(t * whole - at) / 0.07));
      const apart = 1 + 1.6 * Math.max(0, 1 - Math.min(at, whole - at) / fan) ** 2;
      const off = wander * loose * Math.sin(at * 31 + c * 2.4);
      return { p: add(add(p, n, big * 1.6 + a * 0.8 + 0.0008), s, b * apart + off), n, at };
    });
    kit.band(material, path, pipe(r, r > 0.0025 ? 10 : 7));
  });
  for (const t of ties) {
    const i = Math.min(line.length - 3, Math.max(2, Math.round(t * (line.length - 1))));
    const [n, s] = frame(i);
    const way = unit(add(line[i + 1].p, line[i].p, -1));
    const c = add(line[i].p, n, big * 1.6);
    const ring = range(16, (k) => {
      const a = (k / 16) * Math.PI * 2;
      const out = add(n.map((v) => v * Math.cos(a)), s, Math.sin(a));
      return { p: add(c, out, big * (cables.length > 3 ? 2.7 : 2.1)), n: out };
    });
    kit.band('rubber', ring, flat(0.0007, 0.0021, 0.0004), { round: true });
    kit.box('rubber', add(add(c, s, big * 2.9), n, big), [s, way, n], [0.0024, 0.0028, 0.002], 0.0006);
    kit.box('rubber', add(add(c, s, big * 2.9 + 0.006), n, big * 1.3), [s, way, n], [0.006, 0.0017, 0.0006], 0.0002);
  }
}
/** A plug in line with a bundle, screwed into something. */
function plug(kit, p, way, r) {
  const t = unit(way);
  kit.turn('shell', p, add(p, t), [[-0.004, r * 0.75], [0, r * 1.02], [0.006, r * 1.05], [0.007, r * 1.3], [0.019, r * 1.3], [0.02, r * 1.1], [0.024, r * 1.1], [0.0245, 0]], 16, { crease: 0.7 });
  kit.turn('alloy', p, add(p, t), [[0.0205, r * 1.14], [0.0225, r * 1.18], [0.0245, r * 1.14]], 16);
}

/** From the nape over a shoulder blade to the belt behind. */
function loomBack(kit, who) {
  const [neck, hip] = [who.at('Neck'), who.at('Pelvis')];
  const line = laid(who.down((t) => -0.012 - 0.098 * smooth(0, 0.45, t) - 0.02 * smooth(0.5, 1, t), [neck[1] - 0.035, hip[1] + 0.06], -1), 0.011, 6, who.ground);
  bundle(kit, line, [{ r: 0.0036, material: 'rubber' }, { r: 0.0029, material: 'shell' }, { r: 0.0023, material: 'cable' }, { r: 0.0018, material: 'rubber', wander: 0.008 }, { r: 0.0018, material: 'cable', wander: 0.006 }], { ties: [0.1, 0.34, 0.62, 0.9] });
  // A stretch in ribbed hose.
  const hose = line.slice(Math.floor(line.length * 0.42), Math.floor(line.length * 0.56)).map((q) => ({ ...q, p: add(q.p, q.n, 0.0055) }));
  kit.band('rubber', laid(hose, 0.0022, 1), pipe(0.0088, 12), { size: (at) => (Math.round(at / 0.0022) % 2 ? 1 : 0.86), crease: 0.2 });
  for (const [q, o] of [[line[0], line[2]], [line.at(-1), line.at(-3)]]) plug(kit, add(q.p, q.n, 0.006), add(q.p, o.p, -1), 0.0085);
  const top = line[0];
  kit.box('shell', add(add(top.p, top.n, 0.002), [0, 1, 0], 0.036), [[1, 0, 0], cross(top.n, [1, 0, 0]), top.n], [0.019, 0.014, 0.0045], 0.0018);
}
/** Two thin ones down the chest from the collar, with a microphone. */
function loomFront(kit, who) {
  const [neck, hip] = [who.at('Neck'), who.at('Pelvis')];
  const line = laid(who.down((t) => 0.062 + 0.045 * smooth(0, 0.5, t), [neck[1] - 0.045, hip[1] + 0.05], 1), 0.011, 6, who.ground);
  bundle(kit, line, [{ r: 0.0022, material: 'rubber' }, { r: 0.0016, material: 'cable', wander: 0.007 }], { ties: [0.2, 0.7], turns: 2 });
  plug(kit, add(line[0].p, line[0].n, 0.004), add(line[0].p, line[3].p, -1), 0.0045);
  const q = line[Math.floor(line.length * 0.14)];
  const t = unit(add(line[8].p, line[2].p, -1));
  const s = cross(t, q.n);
  kit.box('shell', add(q.p, q.n, 0.0085), [s, t, q.n], [0.0125, 0.027, 0.0065], 0.0024);
  for (let i = -2; i <= 2; i++) kit.box('rubber', add(add(q.p, q.n, 0.0149), t, -0.01 + i * 0.0032), [s, t, q.n], [0.0085, 0.0009, 0.0006], 0.0003);
  const o = add(add(add(q.p, q.n, 0.0148), t, 0.016), s, 0.006);
  kit.turn('glow', o, add(o, q.n), [[0, 0.0017], [0.0006, 0.0015], [0.0009, 0]], 10, { color: [0.7, 0, 1, 1] });
}

/** A whip on a spring, on a foot of its own: stands at the origin, `y` up, clips to what is behind it. */
function aerial(kit) {
  kit.box('shell', [0, 0.012, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0.015, 0.024, 0.007], 0.0024);
  kit.box('alloy', [0, 0.008, -0.009], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0.009, 0.026, 0.0012], 0.0005);
  for (const y of [-0.004, 0.022]) kit.turn('alloy', [0, y, 0.0065], [0, y, 1], [[0, 0.0032], [0.0012, 0.0032], [0.0017, 0.0024], [0.0017, 0]], 10);
  kit.turn('alloy', [0, 0.034, 0], [0, 1, 0], [[0, 0.0062], [0.006, 0.0062], [0.007, 0.0048], [0.012, 0.0046], [0.0125, 0]], 14);
  const spring = range(66, (i) => {
    const a = (i / 11) * Math.PI * 2;
    return { p: [Math.cos(a) * 0.0036, 0.046 + i * 0.00042, Math.sin(a) * 0.0036], n: [Math.cos(a), 0, Math.sin(a)], at: i * 0.002 };
  });
  kit.band('alloy', spring, pipe(0.0009, 5));
  const bend = (y) => [0.012 * (y / 0.6) ** 2, 0.072 + y, -0.05 * (y / 0.6) ** 2.2];
  const whip = range(28, (i) => ({ p: bend((i / 27) * 0.6), n: [0, 0, 1], at: (i / 27) * 0.6 }));
  kit.turn('rubber', [0, 0.07, 0], [0, 1, 0], [[0, 0], [0, 0.0036], [0.004, 0.004], [0.026, 0.0024], [0.028, 0.0015]], 12);
  kit.band('rubber', whip, pipe(0.0016, 6), { size: (at) => 1 - 0.55 * (at / 0.6) });
  kit.band('alloy', whip.slice(17, 19), pipe(0.0021, 8));
  const tip = bend(0.6);
  kit.turn('rubber', add(tip, [0, -0.003, 0]), add(tip, [0, 1, 0]), [[0, 0.0012], [0.0015, 0.0026], [0.004, 0.0029], [0.0065, 0.0021], [0.0075, 0]], 10);
}

/** A bag worn across the back, and strapped to it a deck: a keyboard with a machine in it, that has seen better days. */
function bag(kit, who) {
  const [neck, hip] = [who.at('Neck'), who.at('Pelvis')];
  const lean = 0.6;
  const mid = [-0.005, mix(neck, hip, 0.43)[1], 0];
  const [high, low] = [0.09, -0.09].map((o) => who.ground.hit([mid[0], mid[1] + o, -1], [0, 0, 1]).p);
  const up = unit(add(high, low, -1));
  const z = cross(up, [1, 0, 0]);
  const x = add([-Math.cos(lean), 0, 0], up, -Math.sin(lean));
  const f = { at: add(mix(high, low, 0.5), z, 0.034), x, y: cross(z, x), z };
  const size = [0.2, 0.112, 0.056];
  const front = sewn(kit, f, size, { square: 5, sag: 0.12, wrinkle: 0.04, seed: 31, rows: 16, sides: 40 });
  zip(kit, f, size, front, (a) => 0.086 - 0.3 * a * a);
  // The deck lies on the bag under two straps.
  const d = { ...f, at: place(f, [0.012, -0.022, front(0, -0.02) + 0.0115]) };
  const [w, h, t] = [0.166, 0.062, 0.0112];
  const axes = [d.x, d.y, d.z];
  kit.box('shell', d.at, axes, [w, h, t], 0.0035);
  for (const a of [-1, 1]) for (const b of [-1, 1]) kit.box('rubber', place(d, [a * (w - 0.009), b * (h - 0.009), 0.0004]), axes, [0.0112, 0.0112, t + 0.0012], 0.0036);
  const keys = random(77);
  kit.box('rubber', place(d, [-0.018, -0.012, t]), axes, [0.123, 0.0385, 0.0009], 0.0006);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) {
    if (keys() < 0.035) continue;
    const wide = r === 0 && k > 2 && k < 9 ? (k === 5 ? 6 : 0) : 1;
    if (!wide) continue;
    const at = [-0.018 + (k - 6 + (wide > 1 ? 0.5 : 0)) * 0.0184 + (r % 2 ? 0.0025 : -0.0025), -0.012 + (r - 1.5) * 0.0184, t + 0.0024 + (keys() - 0.5) * 0.0006];
    kit.box(keys() < 0.09 ? 'alloy' : 'key', place(d, at), axes, [0.0078 * wide + (wide - 1) * 0.0014, 0.0078, 0.0021], 0.0014);
  }
  // A narrow display, a row of lamps, a jog wheel, and holes a finger wide for leads.
  kit.box('lens', place(d, [-0.03, 0.043, t]), axes, [0.108, 0.0095, 0.0011], 0.0006);
  for (let i = 0; i < 5; i++) kit.box('glow', place(d, [0.092 + i * 0.008, 0.046, t + 0.0002]), axes, [0.0024, 0.0011, 0.0006], 0.0003, { color: [[1, 0.25, 0, 0.8, 0][i], 0.2, i / 5, 1] });
  const wheel = place(d, [0.136, -0.008, t - 0.001]);
  kit.turn('alloy', wheel, add(wheel, d.z), [[0, 0.0155], [0.005, 0.0155], [0.0062, 0.0143], [0.0062, 0.0062], [0.0052, 0.0052], [0.0052, 0]], 28);
  for (let i = 0; i < 4; i++) {
    const o = place(d, [w - 0.001, -0.03 + i * 0.019, 0]);
    kit.turn('alloy', o, add(o, d.x), [[0, 0.0056], [0.0022, 0.0056], [0.0026, 0.005], [0.0026, 0.0034], [-0.004, 0.0032], [-0.004, 0]], 14);
  }
  for (const s of [-0.108, 0.118]) {
    const strap = [[-0.085, -t * 1.4], [-0.074, -0.002], [-0.066, t * 0.8], [-0.055, t + 0.0058], [0, t + 0.0062], [0.052, t + 0.0052], [0.066, t * 0.8], [0.074, -0.002], [0.086, -t * 1.4]].map(([a, b], i, all) => {
      const [p, q] = [all[Math.max(0, i - 1)], all[Math.min(all.length - 1, i + 1)]];
      const way = unit([q[0] - p[0], q[1] - p[1], 0]);
      return { p: place(d, [s, a, b]), n: unit(add(d.y.map((v) => v * -way[1]), d.z, way[0])) };
    });
    const line = laid(strap, 0.009, 1);
    kit.band('webbing', line, flat(0.0009, 0.0125));
    buckle(kit, line[Math.floor(line.length * 0.74)], d.y, 0.0125);
  }
  // A lead from the deck back into the bag.
  const from = place(d, [w + 0.004, -0.011, 0]);
  plug(kit, add(from, d.x, 0.022), d.x.map((v) => -v), 0.0042);
  const lead = laid([[0.022, 0, 0], [0.036, -0.002, 0], [0.048, 0.016, -0.004], [0.046, 0.05, -0.012], [0.028, 0.082, -0.02], [-0.004, 0.09, -0.024]].map((o) => ({ p: place({ ...d, at: from }, o), n: d.z })), 0.008, 5);
  kit.band('rubber', lead, pipe(0.0024, 8));
  // The strap: round the chest from corner to corner, over one shoulder.
  const chest = [-0.035, mid[1], neck[2] - 0.005];
  const ring = who.taut(chest, unit([neck[0] + 0.095 - chest[0], neck[1] + 0.02 - chest[1], 0]), [0, 0, 1], OVER + 0.002);
  const keep = ring.filter((q) => {
    const o = add(q.p, f.at, -1);
    return !(q.n[2] < -0.2 && Math.abs(dot(o, f.x)) < size[0] * 0.86);
  });
  const cut = keep.findIndex((q, i) => i && Math.hypot(...add(q.p, keep[i - 1].p, -1)) > 0.05);
  const open = cut > 0 ? [...keep.slice(cut), ...keep.slice(0, cut)] : keep;
  const ends = [1, -1].map((s) => ({ p: place(f, [s * size[0] * 0.93, 0.02, 0.005]), n: f.z }));
  const first = dot(add(open[0].p, f.at, -1), f.x) > 0 ? 0 : 1;
  const strap = laid([ends[first], ...open, ends[1 - first]], 0.012, 3, who.ground);
  kit.band('webbing', strap, flat(0.0011, 0.019, 0.0007));
  // Where it lies on the shoulder it is padded; on the chest it can be made longer.
  const top = strap.reduce((b, q, i) => (q.p[1] > strap[b].p[1] ? i : b), 0);
  kit.band('nylon', strap.slice(top - 8, top + 8).map((q) => ({ ...q, p: add(q.p, q.n, 0.001) })), flat(0.0045, 0.027, 0.003));
  const ahead = strap.findIndex((q, i) => q.n[2] > 0.75 && q.p[1] < mid[1] + 0.06 && i > 3);
  const q = strap[ahead < 0 ? top + 14 : ahead];
  const o = strap[(ahead < 0 ? top + 14 : ahead) - 2];
  buckle(kit, q, add(o.p, q.p, -1), 0.019);
}

const LOOKS = Object.fromEntries(Object.entries({
  nylon: [0.028, 0.03, 0.032, 0.7, 0], webbing: [0.018, 0.018, 0.02, 0.75, 0], shell: [0.035, 0.036, 0.04, 0.42, 0], alloy: [0.42, 0.42, 0.44, 0.38, 1], rubber: [0.02, 0.02, 0.021, 0.6, 0],
  cable: [0.32, 0.035, 0.02, 0.45, 0], lens: [0.01, 0.012, 0.015, 0.08, 0], key: [0.14, 0.14, 0.135, 0.55, 0], glow: [0.6, 0.8, 0.8, 0.4, 0],
}).map(([k, [r, g, b, roughnessFactor, metallicFactor]]) => [k, { pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], roughnessFactor, metallicFactor }, ...(k === 'glow' ? { emissiveFactor: [0.4, 0.9, 1] } : {}) }]));

const THINGS = { belt, loom_back: loomBack, loom_front: loomFront, sling: bag };
const [raw, cache, out, only] = process.argv.slice(2);
const list = only?.split(',') ?? ['aerial', ...['m', 'f'].flatMap((s) => Object.keys(THINGS).map((n) => `${n}_${s}`))];
const bodies = new Map();
for (const name of list) {
  const kit = new Kit();
  const [, thing, sex] = name.match(/^(.*?)(?:_([mf]))?$/);
  if (sex && !bodies.has(sex)) bodies.set(sex, new Wearer(await body(raw, cache, sex)));
  if (thing === 'aerial') aerial(kit);
  else THINGS[thing](kit, bodies.get(sex));
  mkdirSync(`${out}/${name}`, { recursive: true });
  kit.write(`${out}/${name}/${name}.glb`, name, LOOKS);
  console.log(name, [...kit.parts].map(([m, p]) => `${m} ${p.tris.length / 3}`).join(', '));
}
