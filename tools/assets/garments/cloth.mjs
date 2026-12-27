// Cloth as points held apart by what lies flat between them (XPBD): it hardly stretches, bends by its stiffness, falls, and lies on a moving body and on itself.
import { random } from '../people/shell.mjs';

const GRAVITY = 9.81;

/** Triangles of a body in cells, to find the closest point of its skin. */
export class Skin {
  constructor(tris, count, thick) {
    this.tris = Uint32Array.from(tris);
    this.thick = Float64Array.from(thick);
    this.nrm = new Float64Array(count * 3);
    this.cell = 0.025;
    this.lo = [-0.95, -0.2, -0.9];
    this.n = [76, 92, 72];
    this.first = new Uint32Array(this.n[0] * this.n[1] * this.n[2] + 1);
  }
  moved(pos, before = pos) {
    this.pos = pos;
    this.before = before;
    const { tris, nrm, cell, lo, n, first } = this;
    nrm.fill(0);
    const box = new Int16Array(tris.length * 2);
    first.fill(0);
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i] * 3, tris[i + 1] * 3, tris[i + 2] * 3];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) (nrm[k] += nx), (nrm[k + 1] += ny), (nrm[k + 2] += nz);
      for (let k = 0; k < 3; k++) {
        box[i * 2 + k] = Math.max(0, Math.floor((Math.min(pos[a + k], pos[b + k], pos[c + k]) - lo[k]) / cell));
        box[i * 2 + 3 + k] = Math.min(n[k] - 1, Math.floor((Math.max(pos[a + k], pos[b + k], pos[c + k]) - lo[k]) / cell));
      }
      this.over(box, i, (q) => first[q + 1]++);
    }
    for (let q = 1; q < first.length; q++) first[q] += first[q - 1];
    const fill = first.slice();
    this.list = new Uint32Array(first.at(-1));
    for (let i = 0; i < tris.length; i += 3) this.over(box, i, (q) => (this.list[fill[q]++] = i));
    for (let i = 0; i < nrm.length; i += 3) {
      const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
      (nrm[i] /= l), (nrm[i + 1] /= l), (nrm[i + 2] /= l);
    }
  }
  over(box, i, f) {
    const [nx, ny] = this.n;
    for (let z = box[i * 2 + 2]; z <= box[i * 2 + 5]; z++) for (let y = box[i * 2 + 1]; y <= box[i * 2 + 4]; y++) for (let x = box[i * 2]; x <= box[i * 2 + 3]; x++) f((z * ny + y) * nx + x);
  }
  /** Writes the plane next to a point into `out` at `o`: normal, height of the plane, and how far it moves along x, y, z in a frame. False if the skin is further than `far` away. */
  plane(px, py, pz, out, o, far = 0.05) {
    const { pos, tris, cell, nrm, before, thick, lo, n, first, list } = this;
    const gx = (px - lo[0]) / cell, gy = (py - lo[1]) / cell, gz = (pz - lo[2]) / cell;
    const cx = Math.floor(gx), cy = Math.floor(gy), cz = Math.floor(gz);
    let best = far * far, at = -1, bv = 0, bw = 0;
    for (let step = 0; step < 27; step++) {
      const s = ORDER[step];
      const x = cx + s[0], y = cy + s[1], z = cz + s[2];
      if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
      const ex = s[0] < 0 ? gx - cx : s[0] > 0 ? cx + 1 - gx : 0, ey = s[1] < 0 ? gy - cy : s[1] > 0 ? cy + 1 - gy : 0, ez = s[2] < 0 ? gz - cz : s[2] > 0 ? cz + 1 - gz : 0;
      if ((ex * ex + ey * ey + ez * ez) * cell * cell >= best) continue;
      const q = (z * n[1] + y) * n[0] + x;
      for (let e = first[q]; e < first[q + 1]; e++) {
        const i = list[e];
        const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
        const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
        const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
        const qx = px - ax, qy = py - ay, qz = pz - az;
        const d1 = ux * qx + uy * qy + uz * qz, d2 = vx * qx + vy * qy + vz * qz;
        let v = 0, w = 0;
        if (d1 > 0 || d2 > 0) {
          const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
          const d3 = d1 - uu, d4 = d2 - uv, d5 = d1 - uv, d6 = d2 - vv;
          const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
          if (d3 >= 0 && d4 <= d3) v = 1;
          else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
          else if (d6 >= 0 && d5 <= d6) w = 1;
          else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
          else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) (w = (d4 - d3) / (d4 - d3 + (d5 - d6))), (v = 1 - w);
          else {
            const s_ = 1 / (va + vb + vc);
            (v = vb * s_), (w = vc * s_);
          }
        }
        const x_ = qx - ux * v - vx * w, y_ = qy - uy * v - vy * w, z_ = qz - uz * v - vz * w;
        const d = x_ * x_ + y_ * y_ + z_ * z_;
        if (d < best) (best = d), (at = i), (bv = v), (bw = w);
      }
    }
    if (at < 0) return false;
    const a = tris[at], b = tris[at + 1], c = tris[at + 2], bu = 1 - bv - bw;
    let nx = nrm[a * 3] * bu + nrm[b * 3] * bv + nrm[c * 3] * bw, ny = nrm[a * 3 + 1] * bu + nrm[b * 3 + 1] * bv + nrm[c * 3 + 1] * bw, nz = nrm[a * 3 + 2] * bu + nrm[b * 3 + 2] * bv + nrm[c * 3 + 2] * bw;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    (nx /= l), (ny /= l), (nz /= l);
    const mix = (s, k) => s[a * 3 + k] * bu + s[b * 3 + k] * bv + s[c * 3 + k] * bw;
    const x = mix(pos, 0), y = mix(pos, 1), z = mix(pos, 2);
    out[o] = nx;
    out[o + 1] = ny;
    out[o + 2] = nz;
    out[o + 3] = nx * x + ny * y + nz * z + thick[a] * bu + thick[b] * bv + thick[c] * bw;
    out[o + 4] = before === pos ? 0 : x - mix(before, 0);
    out[o + 5] = before === pos ? 0 : y - mix(before, 1);
    out[o + 6] = before === pos ? 0 : z - mix(before, 2);
    return true;
  }
}
/** Neighbouring cells, the closest first. */
const ORDER = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/**
 * `sewn`: from pattern.mjs. `start`: where its points begin. `weight`: kilograms per square metre; `bend`: newton metres; `stretch`: newton per metre;
 * `stiff(corner a, corner b)`: how many times stiffer it is there; `gather(a, b)`: how much shorter.
 */
export class Cloth {
  constructor(sewn, start, { weight = 0.28, bend = 1.4e-5, stretch = 900, apart = 0.005, friction = 0.35, stiff = () => 1, gather = () => 1, seed = 3 } = {}) {
    const { flat, of, tris, count } = sewn;
    Object.assign(this, { count, apart, friction, sewn });
    this.x = Float64Array.from(start);
    this.v = new Float64Array(count * 3);
    this.p = new Float64Array(count * 3);
    const mass = new Float64Array(count);
    const edges = new Map();
    this.tris = Uint32Array.from(tris, (c) => of[c]);
    const len = (a, b) => Math.hypot(flat[a][0] - flat[b][0], flat[a][1] - flat[b][1]);
    this.area = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const t = [tris[i], tris[i + 1], tris[i + 2]];
      const area = Math.abs((flat[t[1]][0] - flat[t[0]][0]) * (flat[t[2]][1] - flat[t[0]][1]) - (flat[t[1]][1] - flat[t[0]][1]) * (flat[t[2]][0] - flat[t[0]][0])) / 2;
      this.area += area;
      for (const c of t) mass[of[c]] += (area * weight) / 3;
      for (let k = 0; k < 3; k++) {
        const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
        const [p, q] = [of[a], of[b]];
        const key = p < q ? p * count + q : q * count + p;
        const l = len(a, b) * gather(a, b);
        // Cotangents of the corners at both ends.
        const cot = (o, u, w) => {
          const [x1, y1, x2, y2] = [flat[u][0] - flat[o][0], flat[u][1] - flat[o][1], flat[w][0] - flat[o][0], flat[w][1] - flat[o][1]];
          return (x1 * x2 + y1 * y2) / Math.max(1e-9, Math.abs(x1 * y2 - y1 * x2));
        };
        const e = { a: p, b: q, c: of[c], l, area, ca: cot(a, b, c), cb: cot(b, a, c), s: stiff(a, b) };
        if (edges.has(key)) edges.get(key).push(e);
        else edges.set(key, [e]);
      }
    }
    this.w = mass.map((m) => 1 / m);
    this.mass = mass;
    const all = [...edges.values()];
    const r = random(seed);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    this.ea = Uint32Array.from(all, (e) => e[0].a);
    this.eb = Uint32Array.from(all, (e) => e[0].b);
    this.el = Float64Array.from(all, (e) => e.reduce((s, o) => s + o.l, 0) / e.length);
    this.ec = Float64Array.from(all, (e) => 1 / (stretch * Math.max(...e.map((o) => o.s))));
    this.open = all.filter((e) => e.length === 1).map((e) => [e[0].a, e[0].b]);
    const hinges = all.filter((e) => e.length === 2);
    this.hv = new Uint32Array(hinges.length * 4);
    this.hk = new Float64Array(hinges.length * 4);
    this.hc = new Float64Array(hinges.length);
    hinges.forEach(([e, f], i) => {
      const [fa, fb] = f.a === e.a ? [f.ca, f.cb] : [f.cb, f.ca];
      this.hv.set([e.a, e.b, e.c, f.c], i * 4);
      this.hk.set([e.cb + fb, e.ca + fa, -e.ca - e.cb, -fa - fb], i * 4);
      this.hc[i] = (e.area + f.area) / (3 * bend * Math.max(e.s, f.s) ** 2);
    });
    this.contact = new Float64Array(count * 7);
    this.near = new Uint8Array(count);
    this.pairs = [];
    this.held = new Map();
  }

  /** Points that stay where they are put: numbers to [x, y, z]. */
  hold(points) {
    this.held = points;
    for (const i of points.keys()) this.w[i] = 0;
  }

  /** Points that may come too close in the next moment. */
  crowd(reach) {
    const { x, count, sewn, apart } = this;
    const size = 1 << 16;
    const hash = (a, b, c) => ((a * 92837111) ^ (b * 689287499) ^ (c * 283923481)) & (size - 1);
    const first = (this.first ??= new Uint32Array(size + 1)).fill(0);
    const own = (this.own ??= new Uint32Array(count));
    const list = (this.list ??= new Uint32Array(count));
    const cells = (this.cells ??= new Int32Array(count * 3));
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) cells[i * 3 + k] = Math.floor(x[i * 3 + k] / reach);
      own[i] = hash(cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2]);
      first[own[i]]++;
    }
    for (let q = 0, sum = 0; q <= size; q++) first[q] = sum += first[q];
    for (let i = 0; i < count; i++) list[--first[own[i]]] = i;
    this.flatOf ??= (() => {
      const f = Array.from({ length: count }, () => []);
      sewn.of.forEach((p, c) => f[p].push([sewn.piece[c], ...sewn.flat[c]]));
      return f;
    })();
    const out = [];
    const r2 = reach * reach;
    for (let i = 0; i < count; i++) {
      const px = x[i * 3], py = x[i * 3 + 1], pz = x[i * 3 + 2];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const ca = cells[i * 3] + a, cb = cells[i * 3 + 1] + b, cc = cells[i * 3 + 2] + c;
        const q = hash(ca, cb, cc);
        for (let e = first[q]; e < first[q + 1]; e++) {
          const j = list[e];
          if (j <= i || cells[j * 3] !== ca || cells[j * 3 + 1] !== cb || cells[j * 3 + 2] !== cc) continue;
          const dx = px - x[j * 3], dy = py - x[j * 3 + 1], dz = pz - x[j * 3 + 2];
          if (dx * dx + dy * dy + dz * dz > r2) continue;
          let rest = 1;
          for (const [p, u, v] of this.flatOf[i]) for (const [o, s, t] of this.flatOf[j]) if (p === o) rest = Math.min(rest, Math.hypot(u - s, v - t));
          // Neighbours across a seam are close as well.
          if (rest === 1 && (this.flatOf[i].length > 1 || this.flatOf[j].length > 1)) continue;
          if (rest > apart * 1.3) out.push(i, j);
        }
      }
    }
    this.pairs = Uint32Array.from(out);
  }

  /** One frame of `dt` seconds in `steps`. `drag`: share of its speed cloth keeps for a second; `soft`: how many times easier it stretches; `pull(point)`: metres per second and second along x, y, z. */
  frame(skin, dt, steps, { drag = 0.2, gravity = 1, still = 0.05, soft = 1, pull = null } = {}) {
    const { x, v, p, w, ea, eb, el, ec, hv, hk, hc, contact, near, count, apart, friction } = this;
    const h = dt / steps;
    for (let i = 0; i < count; i++) near[i] = skin.plane(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], contact, i * 7) ? 1 : 0;
    this.crowd(apart * 1.9);
    const { pairs } = this;
    const keep = drag ** h;
    const fall = GRAVITY * gravity * h;
    const ih2 = 1 / (h * h);
    if (pull) for (let i = 0; i < count; i++) {
      const a = pull(i);
      if (a) for (let k = 0; k < 3; k++) v[i * 3 + k] += a[k] * dt;
    }
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        v[k + 1] -= fall;
        const speed = Math.hypot(v[k], v[k + 1], v[k + 2]);
        const f = keep * (speed > 3 ? 3 / speed : 1);
        for (let a = k; a < k + 3; a++) {
          v[a] *= f;
          p[a] = x[a];
          x[a] += v[a] * h;
        }
      }
      for (let i = 0; i < hc.length; i++) {
        const o = i * 4;
        const a = hv[o] * 3, b = hv[o + 1] * 3, c = hv[o + 2] * 3, d = hv[o + 3] * 3;
        const ka = hk[o], kb = hk[o + 1], kc = hk[o + 2], kd = hk[o + 3];
        const wa = w[hv[o]] * ka, wb = w[hv[o + 1]] * kb, wc = w[hv[o + 2]] * kc, wd = w[hv[o + 3]] * kd;
        const s_ = -1 / (wa * ka + wb * kb + wc * kc + wd * kd + hc[i] * ih2);
        for (let k = 0; k < 3; k++) {
          const l = (ka * x[a + k] + kb * x[b + k] + kc * x[c + k] + kd * x[d + k]) * s_;
          x[a + k] += wa * l;
          x[b + k] += wb * l;
          x[c + k] += wc * l;
          x[d + k] += wd * l;
        }
      }
      for (let i = 0; i < el.length; i++) {
        const a = ea[i] * 3, b = eb[i] * 3;
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        const wa = w[ea[i]], wb = w[eb[i]];
        const g = (el[i] - l) / (wa + wb + ec[i] * soft * ih2) / l;
        x[a] += dx * g * wa;
        x[a + 1] += dy * g * wa;
        x[a + 2] += dz * g * wa;
        x[b] -= dx * g * wb;
        x[b + 1] -= dy * g * wb;
        x[b + 2] -= dz * g * wb;
      }
      for (let i = 0; i < pairs.length; i += 2) {
        const a = pairs[i] * 3, b = pairs[i + 1] * 3;
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= apart * apart) continue;
        const l = Math.sqrt(d2) || 1e-9;
        const g = (apart - l) / l / 2;
        // They drag each other along.
        for (let k = 0; k < 3; k++) {
          const e = k === 0 ? dx : k === 1 ? dy : dz;
          const slide = (x[a + k] - p[a + k] - x[b + k] + p[b + k]) * 0.08;
          x[a + k] += e * g - slide;
          x[b + k] -= e * g - slide;
        }
      }
      const share = (s + 1) / steps - 1;
      for (let i = 0; i < count; i++) {
        if (!near[i]) continue;
        const o = i * 7;
        const k = i * 3;
        const nx = contact[o], ny = contact[o + 1], nz = contact[o + 2];
        const bx = contact[o + 4], by = contact[o + 5], bz = contact[o + 6];
        const deep = contact[o + 3] + (nx * bx + ny * by + nz * bz) * share - (nx * x[k] + ny * x[k + 1] + nz * x[k + 2]);
        if (deep <= 0 || deep > 0.08) continue;
        x[k] += nx * deep;
        x[k + 1] += ny * deep;
        x[k + 2] += nz * deep;
        const tx = x[k] - p[k] - bx / steps, ty = x[k + 1] - p[k + 1] - by / steps, tz = x[k + 2] - p[k + 2] - bz / steps;
        const tn = tx * nx + ty * ny + tz * nz;
        const [sx, sy, sz] = [tx - nx * tn, ty - ny * tn, tz - nz * tn];
        const l = Math.hypot(sx, sy, sz);
        const f = l > 0 ? Math.min(1, (friction * deep) / l) : 0;
        x[k] -= sx * f;
        x[k + 1] -= sy * f;
        x[k + 2] -= sz * f;
      }
      for (const [i, at] of this.held) for (let k = 0; k < 3; k++) x[i * 3 + k] = p[i * 3 + k] = at[k];
      for (let i = 0; i < count * 3; i++) v[i] = (x[i] - p[i]) / h;
    }
    if (still) {
      // Neighbours even out how fast they move.
      const { ea: a, eb: b } = this;
      for (let i = 0; i < a.length; i++) for (let k = 0; k < 3; k++) {
        const d = (v[a[i] * 3 + k] - v[b[i] * 3 + k]) * still;
        v[a[i] * 3 + k] -= d;
        v[b[i] * 3 + k] += d;
      }
    }
  }

  /** How much longer than cut its threads are, on average and at worst, and how fast it moves. */
  state() {
    let [sum, most, speed] = [0, 0, 0];
    for (let i = 0; i < this.el.length; i++) {
      const [a, b] = [this.ea[i] * 3, this.eb[i] * 3];
      const s = Math.hypot(this.x[a] - this.x[b], this.x[a + 1] - this.x[b + 1], this.x[a + 2] - this.x[b + 2]) / this.el[i] - 1;
      sum += Math.abs(s);
      most = Math.max(most, s);
    }
    for (let i = 0; i < this.count; i++) speed += Math.hypot(this.v[i * 3], this.v[i * 3 + 1], this.v[i * 3 + 2]);
    return { stretch: sum / this.el.length, most, speed: speed / this.count };
  }
}

/** Where the points of a finer mesh of the same pieces lie on a coarser one. */
export function finer(coarse, x, fine) {
  const cell = 0.05;
  const cells = new Map();
  const { flat, tris, piece, of } = coarse;
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]].map((c) => flat[c]);
    const id = piece[tris[i]];
    const lo = [0, 1].map((k) => Math.floor(Math.min(...t.map((p) => p[k])) / cell));
    const hi = [0, 1].map((k) => Math.floor(Math.max(...t.map((p) => p[k])) / cell));
    for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) {
      const key = `${id},${a},${b}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
  }
  const out = new Float64Array(fine.count * 3);
  const n = new Float64Array(fine.count);
  fine.flat.forEach(([u, v], c) => {
    let best = -1e9;
    let at = null;
    for (let r = 0; r <= 2 && best < -0.5; r++)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of cells.get(`${fine.piece[c]},${Math.floor(u / cell) + a},${Math.floor(v / cell) + b}`) ?? []) {
        const [p, q, s] = [flat[tris[i]], flat[tris[i + 1]], flat[tris[i + 2]]];
        const det = (q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1]);
        const l1 = ((u - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (v - p[1])) / det;
        const l2 = ((q[0] - p[0]) * (v - p[1]) - (u - p[0]) * (q[1] - p[1])) / det;
        const low = Math.min(l1, l2, 1 - l1 - l2);
        if (low > best) (best = low), (at = [i, 1 - l1 - l2, l1, l2]);
      }
    if (!at) throw new Error('A point off the cloth');
    const o = fine.of[c];
    n[o]++;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) out[o * 3 + k] += at[1 + j] * x[of[tris[at[0] + j]] * 3 + k];
  });
  for (let i = 0; i < fine.count; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] /= n[i];
  return out;
}
