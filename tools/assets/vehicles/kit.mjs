/** Collects the pieces of a vehicle and turns them into levels of detail. */
import { Coat } from '../../../src/engine/vehicles/coats.ts';
import { card, flip, move, spin } from './forms.mjs';
import { merge, Mill, refine } from './mesh.mjs';
import { parallel } from './pool.mjs';
import { join } from './sdf.mjs';

const { max, hypot } = Math;
const unit = (v) => v.map((e) => e / hypot(...v));

const MESH = new URL('./mesh.mjs', import.meta.url).href;

/**
 * `error`: largest distance from the true surface, metres, for something 5 m long; `shown`: what counts for it when a level is chosen, still
 * less than a pixel; `bend`: how many metres a normal that is wrong by 1 counts as.
 */
const LEVELS = [
  { level: 0, error: 0.0012, bend: 0.03 },
  { level: 1, error: 0.004, bend: 0.1 },
  { level: 2, error: 0.018, bend: 0.16 },
  { level: 3, error: 0.07, shown: 0.045, bend: 0.2 },
];
/** For what is large and seldom close. */
const BETWEEN = { level: 1.5, error: 0.009, bend: 0.13 };

export class Craft {
  /** `h`: size of the grid a solid is cut from, `size`: [width, height, length] of the whole, `deep`: how far below 0 it reaches, `between`: with a level between the second and the third. */
  constructor(name, size, { h = 0.006, quick = 1, deep = 0.6, between = false } = {}) {
    this.name = name;
    this.size = size;
    this.deep = deep;
    this.levels = between ? [...LEVELS, BETWEEN] : LEVELS;
    this.h = h * quick;
    this.quick = quick;
    this.pieces = [];
    this.solids = [];
    this.joined = {};
    this.lamps = [];
  }

  /**
   * A solid of one material. `last`: coarsest level that shows it. `tone(x, y, z, copy)`: 0..1, sets neighbouring panels apart.
   * `h`: grid cell, in units of the craft's own. `blunt`: how much rougher than the rest the third level and the one before it may be. `copies`: places [x, y, z, yaw] of repeated things, which cast no wear on
   * the rest.
   */
  solid(coat, solid, { h = 1, last = 3, blunt = 1, tone, copies } = {}) {
    if (coat !== 'glass' && !copies) this.solids.push(solid);
    this.pieces.push({ coat, last, blunt, tone, solid, copies, h: this.h * h });
    return this;
  }

  /** Ready-made triangles; `both` adds the mirror image, `gear` is drawn up in flight, levels before `whole` keep every corner, `first`: finest level that shows it, `edge`: how much of its paint is knocked off along edges. */
  form(coat, mesh, { first = 0, edge = 1, last = 1, tone, both = false, gear = false, whole = 1.5 } = {}) {
    for (const m of both ? [mesh, flip(mesh)] : [mesh]) this.pieces.push({ coat, first, edge, last, tone, gear, whole, mesh: m });
    return this;
  }

  /**
   * A picture from the atlas wrapped onto the body: shot from `at` along `dir`, `w` × `h` metres, upright along `up`.
   * It keeps `lift` metres clear of the paint.
   */
  decal(cell, at, dir, w, h, { up = [0, 1, 0], lift = 0.002, coat = 'decal', both = false, last = 1, on } = {}) {
    const d = unit(dir);
    const x = unit([up[1] * -d[2] - up[2] * -d[1], up[2] * -d[0] - up[0] * -d[2], up[0] * -d[1] - up[1] * -d[0]]);
    const y = [-d[1] * x[2] + d[2] * x[1], -d[2] * x[0] + d[0] * x[2], -d[0] * x[1] + d[1] * x[0]];
    const [nx, ny] = [w, h].map((v) => max(1, Math.ceil(v / max(0.05, w / 40))));
    const [p, uv, idx] = [[], [], []];
    const [u0, v0, u1, v1] = cell;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const [a, b] = [i / nx, j / ny];
        p.push(...[0, 1, 2].map((k) => at[k] + x[k] * (a - 0.5) * w + y[k] * (b - 0.5) * h));
        uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
        if (i && j) {
          const s = j * (nx + 1) + i;
          idx.push(s - nx - 2, s - nx - 1, s, s - nx - 2, s, s - 1);
        }
      }
    const mesh = { position: Float32Array.from(p), uv: Float32Array.from(uv), index: Uint32Array.from(idx) };
    this.pieces.push({ coat, last, mesh, wrap: { on: on ?? (this.joined[this.solids.length] ??= join([...this.solids])), dir: d, lift } });
    // Lettering must read the right way round on the other side too.
    if (both) this.pieces.push({ coat, last, mesh, wrap: { of: this.pieces.length - 1, across: u0 + u1 } });
    return this;
  }

  /** Flat picture, not wrapped. */
  picture(cell, coat, place, w, h, opts) {
    const c = card(w, h);
    c.uv = Float32Array.from([cell[0], cell[1], cell[2], cell[1], cell[2], cell[3], cell[0], cell[3]]);
    return this.form(coat, place(c), opts);
  }

  /** Something that shines: where, which way, linear colour, candela, half-angle, radius of the lens. */
  lamp(kind, at, dir, { both = false, ...more } = {}) {
    this.lamps.push({ kind, at, dir, ...more });
    if (both) this.lamps.push({ kind, at: [-at[0], at[1], at[2]], dir: [-dir[0], dir[1], dir[2]], ...more });
    return this;
  }

  /** Two corners of the cabin that its lamps light. */
  room(low, high) {
    this.lit = [low, high];
    return this;
  }

  /** One mesh per level, and how far it is `off`: position, normal, uv, wear [openness, edge, hollow, tone], material, gear. */
  async build() {
    const [w, t, l] = this.size;
    const bounds = [-w / 2 - 0.2, -this.deep, -l / 2 - 0.3, w / 2 + 0.2, t + 0.3, l / 2 + 0.3];
    const cut = this.pieces.filter((p) => p.solid);
    const wraps = this.pieces.filter((p) => p.wrap?.on);
    const bodies = [...new Set(wraps.map((p) => p.wrap.on))];
    const mill = new Mill([...cut.map((p) => p.solid), join(this.solids), ...bodies]);
    const meshes = mill.meshes(cut.map((p, i) => ({ solid: i, h: p.h, bounds })));
    mill.drop(wraps.map((p) => ({ solid: cut.length + 1 + bodies.indexOf(p.wrap.on), position: p.mesh.position, dir: Float32Array.from({ length: p.mesh.position.length }, (_, i) => p.wrap.dir[i % 3]) }))).forEach((m, i) => {
      const { mesh, wrap } = wraps[i];
      for (let k = 0; k < m.normal.length; k += 3) m.normal.set(unit(m.normal.subarray(k, k + 3)), k);
      wraps[i].mesh = { ...mesh, normal: m.normal, position: m.position.map((v, k) => v + m.normal[k] * wrap.lift) };
    });
    for (const p of this.pieces) {
      if (p.wrap?.of === undefined) continue;
      const m = flip(this.pieces[p.wrap.of].mesh);
      p.mesh = { ...m, uv: m.uv.map((v, i) => (i % 2 ? v : p.wrap.across - v)) };
    }
    const scale = hypot(...this.size) / 5.5;
    const found = this.pieces.map((p) => (p.solid ? meshes[cut.indexOf(p)] : p.mesh));
    found.forEach((m, i) => {
      if (!m.position.every(Number.isFinite)) throw new Error(`${this.name}: a piece of ${this.pieces[i].coat} (${i}) is not anywhere`);
    });
    // Drafts are too coarse for the thinnest pieces.
    const pieces = this.pieces.filter((p, i) => {
      if (found[i].index.length) return true;
      if (this.quick === 1) throw new Error(`${this.name}: nothing left of a piece of ${p.coat}`);
      return false;
    });
    const raw = found.filter((m) => m.index.length);
    const thinned = await parallel(MESH, 'thin', raw.map((m, i) => (pieces[i].solid ? [m, 0.0004 * this.quick * max(1, scale * 0.6), 0.008] : [m, 0, 0])));
    const fine = thinned.map((m, i) => {
      const { copies } = pieces[i];
      return copies ? merge(copies.map(([x, y, z, yaw = 0]) => move(spin({ position: m.position, normal: m.normal, index: m.index }, 'y', yaw), x, y, z))) : m;
    }).map((m) => ({ position: m.position, normal: m.normal, index: m.index, uv: m.uv ?? new Float32Array((m.position.length / 3) * 2) }));
    const own = thinned.map((m, i) => pieces[i].copies && mill.wear(cut.indexOf(pieces[i]), [m])[0]);
    const wear = () =>
      mill.wear(cut.length, fine).forEach((worn, i) => {
        const { tone, copies, edge = 1 } = pieces[i];
        if (copies) for (let k = 0; k < worn.length; k += 3) {
          const j = k % own[i].length;
          worn.set([Math.min(worn[k], own[i][j]), own[i][j + 1], max(worn[k + 2], own[i][j + 2])], k);
        }
        const p = fine[i].position;
        const each = p.length / 3 / (copies?.length ?? 1);
        fine[i].wear = new Float32Array((worn.length / 3) * 4);
        for (let k = 0; k < worn.length / 3; k++) fine[i].wear.set([worn[k * 3], worn[k * 3 + 1] * edge, worn[k * 3 + 2], tone ? tone(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], Math.floor(k / each)) : 0.5], k * 4);
      });
    wear();
    for (const reach of [0.02, 0.05]) {
      pieces.forEach((p, i) => {
        if (p.solid && !p.copies) fine[i] = refine(fine[i], reach * max(1, scale * 0.6) * this.quick);
      });
      wear();
    }
    mill.close();
    const grade = scale > 1 ? scale ** 0.6 : scale;
    const jobs = this.levels.flatMap(({ level, error, bend }) => {
      const e = error * grade * (level ? 1 : this.quick);
      return pieces.flatMap((p, i) => (p.last < Math.floor(level) || p.first > level ? [] : [{ level, i, args: [fine[i], !p.solid && level < (p.whole ?? 1.5) ? 0 : level > 1 && level < 3 ? e * (p.blunt ?? 1) : e, bend] }]));
    });
    const done = await parallel(MESH, 'thin', jobs.map((j) => j.args));
    return this.levels.map(({ level, error, shown = error }) => ({
      off: shown * grade,
      ...merge(
        jobs.flatMap((j, k) => {
          const m = done[k];
          const { coat, gear } = pieces[j.i];
          const each = (v) => new Uint8Array(m.position.length / 3).fill(v);
          return j.level === level && m.index.length ? [{ ...m, material: each(Coat[coat]), gear: each(gear ? 1 : 0) }] : [];
        }),
      ),
    }));
  }
}
