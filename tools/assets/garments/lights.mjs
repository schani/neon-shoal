// node lights.mjs <garments> <out> [name,…]   Lamps sewn onto jackets by hand, some years ago: tubes of light on tape along their edges, parts of them dead.
// Read from <garments>/<name>/<name>.glb, written as <out>/<name>_lights/<name>_lights.glb in the same place. Materials: glow, dead, tape, rubber, wire, shell. Colours: r how bright, g how dirty, b which of the lamps.
import { mkdirSync } from 'node:fs';
import { glb } from '../people/glb.mjs';
import { smooth } from '../people/pix.mjs';
import { random } from '../people/shell.mjs';
import { add, cross, dot, far, Ground, Kit, laid, mix, range, unit } from './parts.mjs';

/** Metres from one lamp of a tube to where the next can be cut off, and between points along it. */
const [UNIT, STEP] = [0.05, 0.0125];
const TUBE = range(5, (i) => ((i - 2) / 2) * (Math.PI / 2)).map((a) => [0.0005 + Math.cos(a) * 0.0024, Math.sin(a) * 0.0021]);
const TAPE = [[-0.0006, -0.0058], [0.0006, -0.0052], [0.0006, 0.0052], [-0.0006, 0.0058]];
const PATCH = [[-0.0008, -0.0125], [0.0009, -0.011], [0.0033, -0.0028], [0.0035, 0], [0.0033, 0.0028], [0.0009, 0.011], [-0.0008, 0.0125]];
const CLIP = [[-0.0006, -0.007], [0.001, -0.0066], [0.0034, -0.0024], [0.0036, 0], [0.0034, 0.0024], [0.001, 0.0066], [-0.0006, 0.007]];
const wire = (r) => range(5, (i) => [Math.cos((i / 5) * Math.PI * 2) * r, Math.sin((i / 5) * Math.PI * 2) * r]);

class Jacket {
  constructor(file, own = /./) {
    const parts = glb(file).filter((p) => own.test(p.mesh));
    this.tris = parts.flatMap((p) => Array.from(p.tris));
    this.ground = new Ground(this.tris, parts.flatMap((p) => Array.from(p.nrm)));
    this.points = range(this.tris.length / 3, (i) => this.tris.slice(i * 3, i * 3 + 3));
  }
  /** Down or up the front at `x(y)`; behind for `way` -1. */
  front(x, [y0, y1], way = 1) {
    return this.cast(range(160, (i) => {
      const y = y0 + ((y1 - y0) * i) / 159;
      return [[x(y), y, way], [0, 0, -way]];
    }));
  }
  /** Beside the edge a jacket is open at, `off` metres from it. */
  opening(side, [y0, y1], off) {
    const rows = range(41, (i) => {
      const y = y0 + ((y1 - y0) * i) / 40;
      const near = this.points.filter((p) => Math.abs(p[1] - y) < 0.022 && p[2] > 0.02 && p[0] * side > 0.004);
      return near.reduce((m, p) => Math.min(m, p[0] * side), 1);
    });
    const even = rows.map((_, i) => [-2, -1, 0, 1, 2].reduce((s, k) => s + rows[Math.min(40, Math.max(0, i + k))], 0) / 5);
    return this.front((y) => {
      const t = Math.min(39.999, Math.max(0, ((y - y0) / (y1 - y0)) * 40));
      const k = Math.floor(t);
      return side * (even[k] + (even[k + 1] - even[k]) * (t - k) + off);
    }, [y0, y1]);
  }
  /** Round something upright at `[x, z]`, from one angle to another in degrees, 0 ahead and 90 to the left; nothing further out than `from` is met. */
  round([x, z], [a0, a1], y, from = 0.3) {
    return this.cast(range(200, (i) => {
      const a = ((a0 + ((a1 - a0) * i) / 199) * Math.PI) / 180;
      const d = [Math.sin(a), 0, Math.cos(a)];
      return [[x + d[0] * from, y(a), z + d[2] * from], d.map((v) => -v)];
    }));
  }
  /** Along the highest edge of a collar or a hood that lies on the back, `down` metres below it on the outside. */
  brim([x, z], [a0, a1], down, [low, reach] = [1.4, 0.22]) {
    const near = this.points.map((p) => ({ p, a: Math.atan2(p[0] - x, p[2] - z), r: Math.hypot(p[0] - x, p[2] - z) })).filter(({ p, r }) => p[1] > low && r < reach);
    const tops = range(61, (i) => {
      const a = ((a0 + ((a1 - a0) * i) / 60) * Math.PI) / 180;
      return near.reduce((m, q) => (Math.abs(((q.a - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.09 ? Math.max(m, q.p[1]) : m), low);
    });
    const even = tops.map((_, i) => [-2, -1, 0, 1, 2].reduce((s, k) => s + tops[Math.min(60, Math.max(0, i + k))], 0) / 5);
    return this.round([x, z], [a0, a1], (a) => {
      const t = Math.min(59.999, Math.max(0, (((a * 180) / Math.PI - a0) / (a1 - a0)) * 60));
      const k = Math.floor(t);
      return even[k] + (even[k + 1] - even[k]) * (t - k) - down;
    });
  }
  /** From beside the neck over the shoulder down a sleeve, from `x0` to `x1` metres out; `turn`: degrees towards the front; `xa`, `xb`: where its line is measured. */
  sleeve(side, [x0, x1], turn = 0, [xa, xb] = [0.3, 0.52]) {
    const middle = (x) => {
      const near = this.points.filter((p) => Math.abs(p[0] * side - x) < 0.012);
      return [1, 2].map((k) => (Math.min(...near.map((p) => p[k])) + Math.max(...near.map((p) => p[k]))) / 2);
    };
    const [[ya, za], [yb, zb]] = [middle(xa), middle(xb)];
    const [dy, dz] = [(yb - ya) / (xb - xa), (zb - za) / (xb - xa)];
    const w = (turn * Math.PI) / 180;
    return this.cast(range(200, (i) => {
      const x = x0 + ((x1 - x0) * i) / 199;
      const over = smooth(0.12, xa, x);
      const d = add(unit(mix([0, 1, 0], [-dy, 1, 0], over)).map((v) => v * Math.cos(w * over)), [0, 0, 1], Math.sin(w * over));
      const c = [x, ya + (Math.max(x, 0.2) - xa) * dy, za + (x - xa) * dz * over];
      const o = add(c, d, 0.5);
      return [[o[0] * side, o[1], o[2]], [-d[0] * side, -d[1], -d[2]]];
    }));
  }
  /** Down the outside of an arm that hangs, from one height to another; `out`: metres from the middle it hangs at above and below. */
  hanging(side, [y0, y1], [xa, xb], turn = 0) {
    const w = (turn * Math.PI) / 180;
    return this.cast(range(160, (i) => {
      const t = i / 159;
      const y = y0 + (y1 - y0) * t;
      const near = this.points.filter((p) => Math.abs(p[1] - y) < 0.012 && p[0] * side > xa + (xb - xa) * t - 0.03);
      const z = near.reduce((s, p) => s + p[2], 0) / (near.length || 1);
      return [[side * 0.8, y, z + Math.sin(w) * 0.03], [-side, 0, 0]];
    }));
  }
  cast(rays) {
    return rays.map(([o, d]) => this.ground.hit(o, d)).filter(Boolean);
  }
}

/** One tube on its tape. `dead`: stretches of it, 0 to 1, that are out; `loose`: metres at its end that have come off and hang. */
function tube(kit, jacket, line, seed, { dead = [], loose = 0, patches = [], box = true } = {}) {
  const r = random(seed);
  const path = laid(line, STEP, 3, jacket.ground);
  const whole = path.at(-1).at;
  const units = range(Math.ceil((whole + loose) / UNIT) + 1, (i) => {
    const t = (i + 0.5) / (whole / UNIT);
    const out = dead.some(([a, b]) => t > a && t < b) || r() < 0.05;
    return { power: out ? 0 : r() < 0.12 ? 0.25 + r() * 0.2 : 0.75 + r() * 0.25, own: Math.floor(r() * 255) / 255 };
  });
  const color = (at) => {
    const { power, own } = units[Math.floor(Math.min(at, whole + loose) / UNIT)];
    return [power, 0.3 + 0.5 * Math.abs(Math.sin(at * 23 + seed) * Math.sin(at * 61)), own, 1];
  };
  kit.band('tape', path, TAPE);
  let lit = path;
  if (loose) {
    // What has come off bends outwards and down by its weight.
    const end = path.at(-1);
    const t = unit(add(end.p, path.at(-3).p, -1));
    let [p, way] = [end.p, t];
    lit = [...path, ...range(Math.round(loose / STEP), (i) => {
      way = unit(add(add(way, end.n, i < 3 ? 0.3 : 0.04), [0, -1, 0], 0.18));
      p = add(p, way, STEP);
      return { p, n: unit(add(end.n, way, -dot(end.n, way))), at: whole + (i + 1) * STEP };
    })];
  }
  // What is dead is a tube of its own, for it is no lamp.
  for (let from = 0; from < lit.length - 1; ) {
    const on = color(lit[from].at + 1e-6)[0] > 0;
    let to = from + 1;
    while (to < lit.length - 1 && color(lit[to].at + 1e-6)[0] > 0 === on) to++;
    kit.band(on ? 'glow' : 'dead', lit.slice(from, to + 1), TUBE, { color });
    from = to;
  }
  const last = lit.at(-1);
  const tip = unit(add(last.p, lit.at(-2).p, -1));
  for (const s of [-1, 1]) {
    const side = cross(tip, last.n);
    const strand = range(6, (i) => ({ p: add(add(add(last.p, tip, i * 0.004), side, s * (0.0008 + i * i * 0.00018)), [0, -1, 0], i * i * 0.0002), n: last.n, at: i * 0.004 }));
    if (loose) kit.band('wire', strand, wire(0.0005));
  }
  const near = (t) => Math.min(path.length - 4, Math.max(3, Math.round(t * (path.length - 1))));
  for (let at = 0.06 + r() * 0.05; at < whole - 0.03; at += 0.1 + r() * 0.06) {
    const i = near(at / whole);
    kit.band('rubber', path.slice(i, i + 2), CLIP);
  }
  for (const t of patches) {
    const i = near(t);
    const skew = (r() - 0.5) * 0.5;
    kit.band('tape', path.slice(i, i + 3).map((q, k, all) => {
      const along = unit(add(all.at(-1).p, all[0].p, -1));
      return { ...q, p: add(q.p, cross(along, q.n), (k - 1) * STEP * skew) };
    }), PATCH, { color: () => [0, 1, 0, 1] });
  }
  if (box) {
    const [a, b] = [path[0], path[2]];
    const t = unit(add(b.p, a.p, -1));
    const axes = [t, unit(cross(t, a.n)), a.n];
    const at = add(add(a.p, a.n, 0.0036), t, -0.012);
    kit.box('shell', at, axes, [0.014, 0.0072, 0.0044], 0.0013);
    kit.turn('glow', add(add(at, a.n, 0.0043), t, -0.008), add(at, add(a.n, t, -1.8), 1), [[0, 0.0011], [0.0005, 0.0009], [0.0007, 0]], 8, { color: [0.6, 0, 1, 1] });
  }
}

/** A small lamp clipped to a collar, shining along it. */
function lamp(kit, { p, n }, along) {
  const t = unit(add(along, n, -dot(along, n)));
  const at = add(p, n, 0.0075);
  const [a, b] = [add(at, t, -0.024), add(at, t, 0.024)];
  kit.turn('shell', a, b, [[0, 0], [0, 0.0038], [0.0012, 0.0056], [0.0125, 0.0058], [0.013, 0.0052]], 16);
  kit.turn('glow', a, b, [[0.0128, 0.0051], [0.0355, 0.0051]], 16, { color: [1, 0.3, 0.5, 1] });
  kit.turn('shell', a, b, [[0.035, 0.0052], [0.0355, 0.0058], [0.0465, 0.0056], [0.048, 0.0038], [0.048, 0]], 16);
  const s = cross(t, n);
  kit.box('shell', add(at, n, -0.0062), [t, s, n], [0.012, 0.0048, 0.0016], 0.0008);
}

const JACKETS = {
  puffer_m: (j, k) => {
    tube(k, j, j.front(() => 0.034, [1.47, 0.925]), 3, { dead: [[0.52, 0.71]], patches: [0.5], loose: 0.05 });
    tube(k, j, j.brim([0, -0.01], [-60, -330], 0.014, [1.45, 0.16]), 5, { dead: [[0.3, 0.42]], patches: [0.32], box: false });
    tube(k, j, j.sleeve(1, [0.17, 0.58]), 8, { dead: [[0.7, 1]] });
  },
  bomber_m: (j, k) => {
    tube(k, j, j.round([0, 0], [75, 285], () => 1.231, 0.26), 11, { dead: [[0.62, 0.8]], patches: [0.61, 0.82] });
    tube(k, j, j.sleeve(-1, [0.13, 0.57], 12), 13, { dead: [[0.35, 0.5]], loose: 0.07 });
    tube(k, j, j.sleeve(1, [0.13, 0.3], 12), 14, { box: false });
    lamp(k, j.brim([0, -0.01], [62, 60], 0.018, [1.45, 0.16])[0], [0.3, 0, 1]);
  },
  longcoat_m: (j, k) => {
    tube(k, j, j.opening(1, [1.38, 0.53], 0.016), 21, { dead: [[0.42, 0.5], [0.83, 1]], patches: [0.42] });
    tube(k, j, j.opening(-1, [1.38, 0.53], 0.03), 22, { dead: [[0, 0.36], [0.6, 0.66]], loose: 0.09, patches: [0.2, 0.75] });
    tube(k, j, j.brim([0, -0.02], [120, 240], 0.02, [1.45, 0.18]), 23, { box: false });
  },
  jacket_tech_m: (j, k) => {
    tube(k, j, j.hanging(1, [1.5, 1.07], [0.2, 0.3], 10), 31, { dead: [[0.5, 0.75]], patches: [0.48] });
    tube(k, j, j.hanging(-1, [1.5, 1.07], [0.2, 0.3], 10), 32, { dead: [[0.8, 0.9]] });
    tube(k, j, j.opening(1, [1.52, 1.07], 0.014), 33, { dead: [[0.7, 1]], loose: 0.05 });
    tube(k, j, j.round([0, 0.02], [130, 230], () => 1.49), 34, { patches: [0.4], box: false });
  },
  leatherhood_f: (j, k) => {
    tube(k, j, j.brim([0, -0.04], [35, 325], 0.012, [1.4, 0.18]), 41, { dead: [[0.2, 0.3]], patches: [0.31], box: false });
    tube(k, j, j.front(() => 0.02, [1.3, 0.975]), 42, { dead: [[0.55, 1]], loose: 0.06 });
  },
  parka_f: (j, k) => {
    tube(k, j, j.brim([0, -0.05], [60, 300], 0.014, [1.38, 0.2]), 51, { dead: [[0.55, 0.7]], patches: [0.56], box: false });
    tube(k, j, j.opening(1, [1.3, 0.75], 0.018), 52, { dead: [[0.3, 0.44]], patches: [0.3, 0.6] });
    tube(k, j, j.sleeve(-1, [0.14, 0.44], 10, [0.26, 0.42]), 53, { loose: 0.04 });
  },
};
const LOOKS = {
  glow: { emissiveFactor: [0.55, 0.9, 1], pbrMetallicRoughness: { baseColorFactor: [0.75, 0.78, 0.76, 1], metallicFactor: 0, roughnessFactor: 0.45 } },
  dead: { pbrMetallicRoughness: { baseColorFactor: [0.42, 0.42, 0.37, 1], metallicFactor: 0, roughnessFactor: 0.45 } },
  tape: { pbrMetallicRoughness: { baseColorFactor: [0.02, 0.02, 0.022, 1], metallicFactor: 0, roughnessFactor: 0.6 } },
  rubber: { pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.055, 1], metallicFactor: 0, roughnessFactor: 0.5 } },
  wire: { pbrMetallicRoughness: { baseColorFactor: [0.3, 0.02, 0.02, 1], metallicFactor: 0, roughnessFactor: 0.4 } },
  shell: { pbrMetallicRoughness: { baseColorFactor: [0.03, 0.03, 0.035, 1], metallicFactor: 0, roughnessFactor: 0.4 } },
};

const [garments, out, only = Object.keys(JACKETS).join()] = process.argv.slice(2);
for (const name of only.split(',')) {
  const kit = new Kit();
  JACKETS[name](new Jacket(`${garments}/${name}/${name}.glb`, name === 'jacket_tech_m' ? /jacket|epaulettes/ : /./), kit);
  const to = `${name}_lights`;
  mkdirSync(`${out}/${to}`, { recursive: true });
  kit.write(`${out}/${to}/${to}.glb`, to, LOOKS);
  console.log(to, [...kit.parts].map(([m, p]) => `${m} ${p.tris.length / 3}`).join(', '));
}
