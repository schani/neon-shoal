// A gull and a pigeon, modelled as distance fields on the skeleton of birdPose.ts.
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { Bvh, occlusion } from '../people/bvh.mjs';
import { bundle, Indices, optimize, pick } from '../people/pack.mjs';
import { grid, join as blend, levels, normalsOf, relax, tidy } from '../people/shell.mjs';

/** Skeleton units of the largest position. */
const SCALE = 0.5;
const len = Math.hypot;
const s16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
const ball = (c, r) => (x, y, z) => {
  const [a, b, d] = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]];
  const k = len(a, b, d);
  return ((k - 1) * k) / Math.max(1e-6, len(a / r[0], b / r[1], d / r[2]));
};
const limb = (a, b, ra, rb) => {
  const u = b.map((v, k) => v - a[k]);
  const l = u.reduce((s, v) => s + v * v, 0);
  return (x, y, z) => {
    const p = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(1, Math.max(0, (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / l));
    return len(p[0] - u[0] * t, p[1] - u[1] * t, p[2] - u[2] * t) - ra - (rb - ra) * t;
  };
};
function finish(m, counts) {
  const ao = occlusion(new Bvh(m.pos, m.tris), m.pos, m.nrm);
  return { count: m.pos.length / 3, pos: m.pos, nrm: m.nrm, uv: m.uv, rig: m.rig, part: m.part, ao, lods: levels(m.pos, Float32Array.from(m.nrm), m.tris, counts) };
}

const BIRD = { body: 0, head: 1, innerL: 2, outerL: 3, innerR: 4, outerR: 5, legs: 6 };
/** What a bird's vertex belongs to. */
const PLUME = { body: 0, wing: 1, tail: 2, beak: 3, neck: 4, eye: 5 };
const lerp = (table, x) => {
  const i = Math.max(1, table.findIndex(([at]) => at >= x));
  const [[a, u], [b, v]] = [table[i - 1], table[i]];
  return u + (v - u) * Math.min(1, Math.max(0, (x - a) / (b - a)));
};

/** Outstretched and level, wings of `SPAN` skeleton units a side. */
function bird(gull) {
  const plump = gull ? 1 : 1.1;
  const bill = gull ? 0.166 : 0.15;
  const shapes = [
    [ball([0, 0, -0.018], [0.034 * plump, 0.034 * plump, 0.086]), 0.03],
    [ball([0, -0.003, 0.034], [0.034 * plump, 0.036 * plump, 0.05]), 0.03],
    [limb([0, 0.004, -0.06], [0, 0.01, -0.125], 0.022, 0.008), 0.03],
    [limb([0, 0.01, 0.058], [0, 0.034, 0.1], 0.026, 0.0185), 0.025],
    [ball([0, 0.0385, 0.108], [0.0185, 0.0195, 0.0235]), 0.015],
    [limb([0, 0.0345, 0.124], [0, 0.031, bill], 0.0068, 0.0022), 0.006],
  ];
  const { fill, surface } = grid({ H: 0.0036, LO: [-0.054, -0.054, -0.15], N: [31, 34, 92], FAR: 0.02 });
  const whole = surface(fill((x, y, z) => shapes.reduce((v, [f, soft]) => blend(v, f(x, y, z), soft), 9)));
  relax(whole, 1);
  const m = tidy(whole);
  Object.assign(m, { uv: [], rig: [], part: [] });
  for (let v = 0; v < m.pos.length / 3; v++) {
    const [y, z] = [m.pos[v * 3 + 1], m.pos[v * 3 + 2]];
    const t = Math.min(1, Math.max(0, (z + y - 0.082) / 0.035));
    m.uv.push(0.5 + z, 0.5 + y);
    m.rig.push(BIRD.body, BIRD.head, t);
    m.part.push(z > 0.1295 ? PLUME.beak : z + y > 0.075 ? PLUME.neck : PLUME.body);
  }
  const put = (p, uv, rig, part) => {
    m.pos.push(...p);
    m.uv.push(...uv);
    m.rig.push(...rig);
    m.part.push(part);
    return m.pos.length / 3 - 1;
  };
  /** A thin panel, `at(u, v)` its middle, seen from both sides. */
  const panel = (nu, nv, at, rig, part, flip) => {
    for (const side of [1, -1]) {
      const rows = Array.from({ length: nu + 1 }, (_, i) =>
        Array.from({ length: nv + 1 }, (_, j) => {
          const [u, v] = [i / nu, j / nv];
          const [x, y, z] = at(u, v);
          const thick = 0.0032 * Math.sin(Math.PI * Math.min(1, v * 1.4 + 0.1)) ** 0.5 * (1 - u * 0.7);
          return put([x, y + side * thick, z], [u, v], rig(u), part);
        }),
      );
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const [a, b, c, d] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]];
          m.tris.push(...(side * flip > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
        }
    }
  };
  const SPAN = gull ? 0.37 : 0.3;
  const front = gull ? [[0, 0.06], [0.4, 0.092], [0.7, 0.058], [1, -0.03]] : [[0, 0.064], [0.42, 0.088], [0.75, 0.056], [1, 0]];
  const chord = gull ? [[0, 0.118], [0.4, 0.1], [0.75, 0.062], [0.93, 0.03], [1, 0.006]] : [[0, 0.13], [0.42, 0.122], [0.75, 0.085], [0.93, 0.045], [1, 0.012]];
  for (const s of [1, -1]) {
    const [inner, outer] = s > 0 ? [BIRD.innerL, BIRD.outerL] : [BIRD.innerR, BIRD.outerR];
    const wing = (u, v) => {
      const long = lerp(chord, u);
      // Flight feathers end one by one.
      const tooth = u > 0.45 ? 0.0065 * Math.abs(((u * 16) % 1) - 0.5) * v : 0;
      return [s * (0.024 + SPAN * u), 0.022 + 0.011 * Math.sin(Math.PI * v ** 0.7) * (1 - u * 0.6), lerp(front, u) - v * long + tooth];
    };
    const share = (u) => {
      const x = 0.024 + SPAN * u;
      return x < 0.1 ? [BIRD.body, inner, Math.min(1, Math.max(0, (x - 0.02) / 0.02))] : [inner, outer, Math.min(1, Math.max(0, (x - 0.165) / 0.03))];
    };
    panel(18, 4, wing, share, PLUME.wing, s);
    // Leg and foot.
    const foot = [s * 0.014, -0.112, -0.004];
    const ring = (y, z, r) => [0, 1, 2, 3].map((k) => put([s * 0.014 + Math.cos((k * Math.PI) / 2) * r, y, z + Math.sin((k * Math.PI) / 2) * r], [0, 0], [BIRD.legs, BIRD.legs, 0], PLUME.beak));
    const [top, low] = [ring(-0.028, -0.01, 0.0042), ring(foot[1], foot[2], 0.0024)];
    for (let k = 0; k < 4; k++) m.tris.push(top[k], top[(k + 1) & 3], low[k], low[k], top[(k + 1) & 3], low[(k + 1) & 3]);
    for (const a of gull ? [0] : [-0.5, 0, 0.5, Math.PI]) {
      const w = gull ? 0.42 : 0.13;
      const toe = (b, l) => put([foot[0] + Math.sin(b) * l, foot[1] - 0.001, foot[2] + Math.cos(b) * l], [0, 0], [BIRD.legs, BIRD.legs, 0], PLUME.beak);
      m.tris.push(toe(0, 0), toe(a - w, 0.026), toe(a + w, 0.026));
    }
    // Eyes sit in the sides of the head.
    const c = [s * 0.0152, 0.0425, 0.1155];
    const first = m.pos.length / 3;
    for (let j = 0; j <= 3; j++)
      for (let i = 0; i <= 6; i++) {
        const [a, b] = [(j / 3) * 1.7, (i / 6) * Math.PI * 2];
        put([c[0] + s * Math.cos(a) * 0.0042, c[1] + Math.sin(a) * Math.cos(b) * 0.0042, c[2] + s * Math.sin(a) * Math.sin(b) * 0.0042], [0.5 + Math.sin(a) * Math.cos(b) * 0.5, 0.5 + Math.sin(a) * Math.sin(b) * 0.5], [BIRD.head, BIRD.head, 0], PLUME.eye);
        if (j && i) {
          const k = first + j * 7 + i;
          m.tris.push(k, k - 1, k - 7, k - 1, k - 8, k - 7);
        }
      }
  }
  panel(4, 3, (u, v) => [(u - 0.5) * (0.034 + v * (gull ? 0.062 : 0.05)), 0.012 - 0.002 * v, -0.095 - v * (gull ? 0.1 : 0.115) + 0.012 * (u - 0.5) ** 2 * 4 * v], () => [BIRD.body, BIRD.body, 0], PLUME.tail, -1);
  m.nrm = Array.from(normalsOf(m.pos, m.tris));
  return finish(m, [1500, 320]);
}

/** Pictures: the dog's coat, and a patch of its black saddle made to repeat, for the cats. */

/** 20 bytes per vertex, two bones each. The last byte holds the part (3 bits) and occlusion (5 bits). */
function pack({ count, pos, nrm, uv, rig, part, ao }, scale) {
  const [position, normal, chart, bones] = [new Int16Array(count * 4), new Int8Array(count * 4), new Uint16Array(count * 2), new Uint8Array(count * 4)];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 4 + k] = s16(pos[i * 3 + k] / scale);
      normal[i * 4 + k] = Math.round(nrm[i * 3 + k] * 127);
    }
    for (let k = 0; k < 2; k++) chart[i * 2 + k] = Math.round((uv[i * 2 + k] - Math.floor(uv[i * 2 + k])) * 65535);
    bones.set([rig[i * 3], rig[i * 3 + 1], Math.round(rig[i * 3 + 2] * 255), part[i] | (Math.round(ao[i] * 31) << 3)], i * 4);
  }
  const stream = (a, size) => ({ count, size, data: MeshoptEncoder.encodeVertexBuffer(new Uint8Array(a.buffer), count, size) });
  return { position: stream(position, 8), normal: stream(normal, 4), uv: stream(chart, 4), rig: stream(bones, 4) };
}

/** What the game loads: a table and the streams it speaks of. */
export function birds() {
  const [indices, streams, models] = [new Indices(), {}, {}];
  for (const [name, m] of Object.entries({ gull: bird(true), pigeon: bird(false) })) {
    const { order, lists } = optimize(m.count, m.lods);
    for (const [k, v] of Object.entries(pack(pick(m, order, { pos: 3, nrm: 3, uv: 2, rig: 3, part: 1, ao: 1 }), SCALE))) streams[`${name}.${k}`] = v;
    models[name] = lists.map((l) => indices.add(l, 0));
  }
  const { table, data } = bundle({ ...streams, index: indices.stream(4) });
  return { info: { scale: SCALE, streams: table, models }, data };
}
