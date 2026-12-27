// Patterns of rain wear: flat pieces in metres, laid out as they lie on somebody seen from the front, and where each begins in space.
import { smooth } from '../people/pix.mjs';
import { INDEX } from '../people/rig.mjs';
import { along, curve, lengthOf } from './pattern.mjs';

const mirror = (pts) => pts.map(([x, y]) => [-x, y]);

/** Measures of a body that patterns are cut by. */
export function measures({ bind, height }) {
  const at = (n) => bind[INDEX.get(n)].slice(0, 3);
  const [neck, eye, arm, elbow, wrist, knee] = ['Neck', 'LEye', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'L_Calf'].map(at);
  return { neck, eye, arm, elbow, wrist, knee, height };
}

/**
 * A raincoat as they are sold for little money: a front and a back in one with the sleeves, sealed along shoulders and sides, a hood of two halves.
 * `hem`: metres above the ground; `ease`: how much wider than the body half of it is; `open`: metres above the hem where the front is closed from.
 */
export function raincoat(m, { hem = 0.5, chest = 0.33, flare = 0.095, cuff = 0.08, bicep = 0.1, open = 0.22, hood = true } = {}) {
  const { neck, arm, elbow, wrist, eye } = m;
  const d = [wrist[0] - arm[0], wrist[1] - arm[1]];
  const l = Math.hypot(...d);
  const [ux, uy] = [d[0] / l, d[1] / l];
  const [nx, ny] = [-uy, ux];
  const reach = l + 0.075;
  const on = (t, off) => [arm[0] + ux * t + nx * off, arm[1] + uy * t + ny * off];
  const side = [0.09, neck[1] + 0.012];
  const throat = [0, neck[1] - 0.085];
  const nape = [0, neck[1] - 0.004];
  const pit = [chest, arm[1] - 0.325];
  const shoulder = curve([side, [arm[0] * 0.8, arm[1] + 0.057], on(0.03, bicep * 0.74), on(l * 0.5, bicep * 0.9), on(reach, cuff)]);
  const wristed = [on(reach, cuff), on(reach, -cuff)];
  const under = curve([on(reach, -cuff), on(l * 0.62, -bicep * 0.98), [pit[0] + 0.035, pit[1] + 0.045], [pit[0] + 0.002, pit[1] - 0.05], [chest + flare * 0.45, (pit[1] + hem) / 2], [chest + flare, hem + 0.022]]);
  const bottom = curve([[chest + flare, hem + 0.022], [(chest + flare) * 0.55, hem + 0.006], [0, hem]]);
  const front = curve([throat, [0.05, throat[1] + 0.016], [side[0] - 0.006, side[1] - 0.03], side]);
  const back = curve([nape, [0.045, nape[1] + 0.004], side]);
  const snap = [0, hem + open];
  const half = (name, s, neckline, middle) => {
    const f = s > 0 ? (p) => p : mirror;
    return { name, flip: name[0] === 'b', edges: [
      ...middle,
      { seam: `${name[0]}neck${s}`, pts: f(neckline) },
      { seam: `shoulder${s}`, pts: f(shoulder) },
      { seam: `cuff${name[0]}${s}`, pts: f(wristed) },
      { seam: `under${s}`, pts: f(under) },
      { seam: `hem${name[0]}${s}`, pts: f(bottom) },
    ] };
  };
  const pieces = [
    half('fl', 1, front, [{ seam: 'slitL', pts: [[0, hem], snap] }, { seam: 'front', pts: [snap, throat] }]),
    half('fr', -1, front, [{ seam: 'slitR', pts: [[0, hem], snap] }, { seam: 'front', pts: [snap, throat] }]),
    half('bl', 1, back, [{ seam: 'spine', pts: [[0, hem], nape] }]),
    half('br', -1, back, [{ seam: 'spine', pts: [[0, hem], nape] }]),
  ];
  const cap = hood ? hoodie(m, lengthOf(front), lengthOf(back)) : null;
  if (cap) pieces.push(...hooded(cap));
  const tip = on(0.03, bicep * 0.74);
  const [a, b] = [tip[0] - pit[0], tip[1] - pit[1]];
  // How far out along the sleeve from where that begins; below the armpit it is the side of the coat.
  const sleeve = (s, v) => smooth(-0.05, 0.05, Math.min(((s - pit[0]) * b - (v - pit[1]) * a) / Math.hypot(a, b), (v - pit[1] + 1.6 * (s - pit[0])) / 1.89));
  return { pieces, cap, sleeve, closed: [shoulder, under], hems: [bottom, wristed], seams: [shoulder, under], placket: 0.022, arm: { arm, elbow, wrist }, neck };
}

/**
 * A poncho or a cape: front and back joined over the shoulders, round at the bottom. `front`, `side`, `back`: metres of cloth from the neck down;
 * `split`: open all the way down in front, held at the throat.
 */
export function poncho(m, { front = 0.8, side = 0.56, back = 0.84, slope = 0.36, split = false, hood = true } = {}) {
  const { neck, arm, elbow, wrist } = m;
  const root = [0.09, neck[1] + 0.012];
  const throat = [0, neck[1] - 0.085];
  const nape = [0, neck[1] - 0.004];
  const top = [arm[0] * 0.85, arm[1] + 0.066];
  const [ux, uy] = [Math.cos(slope), -Math.sin(slope)];
  const end = [top[0] + ux * side, top[1] + uy * side];
  const shoulder = curve([root, [arm[0] * 0.45, arm[1] + 0.088], top, [top[0] + ux * side * 0.5, top[1] + uy * side * 0.5 + 0.004], end]);
  const round = (low) => curve([end, [end[0] * 0.985, end[1] - 0.12], [end[0] * 0.72, end[1] + (low - end[1]) * 0.74], [end[0] * 0.36, low + 0.02], [0, low]]);
  const [fore, aft] = [throat[1] - front, nape[1] - back].map(round);
  const line = curve([throat, [0.05, throat[1] + 0.016], [root[0] - 0.006, root[1] - 0.03], root]);
  const collar = curve([nape, [0.045, nape[1] + 0.004], root]);
  const half = (name, s, neckline, low, middle) => {
    const f = s > 0 ? (p) => p : mirror;
    return { name, flip: name[0] === 'b', edges: [...middle, { seam: `${name[0]}neck${s}`, pts: f(neckline) }, { seam: `shoulder${s}`, pts: f(shoulder) }, { seam: `hem${name[0]}${s}`, pts: f(low) }] };
  };
  const held = [0, throat[1] - 0.07];
  const middle = (s) => (split ? [{ seam: `edge${s}`, pts: [[0, throat[1] - front], held] }, { seam: 'front', pts: [held, throat] }] : [{ seam: 'front', pts: [[0, throat[1] - front], throat] }]);
  const spine = [{ seam: 'spine', pts: [[0, nape[1] - back], nape] }];
  const pieces = [half('fl', 1, line, fore, middle(1)), half('fr', -1, line, fore, middle(-1)), half('bl', 1, collar, aft, spine), half('br', -1, collar, aft, spine)];
  const cap = hood ? hoodie(m, lengthOf(line), lengthOf(collar)) : null;
  if (cap) pieces.push(...hooded(cap));
  return { pieces, cap, closed: [shoulder], hems: [fore, aft], seams: [shoulder], placket: split ? 0.022 : 0, hangs: true, arm: { arm, elbow, wrist }, neck };
}

const hooded = (cap) => [['hl', 1], ['hr', -1]].map(([name, s]) => ({ name, flip: s > 0, edges: [
  { seam: `fneck${s}`, pts: cap.fore },
  { seam: `bneck${s}`, pts: cap.aft, back: true },
  { seam: 'crown', pts: cap.crown },
  { seam: `face${s}`, pts: cap.face },
] }));

/** Half a hood from the side: ahead and up. Its lower edge is as long as front and back of the neckline. */
function hoodie({ neck, eye }, front, back) {
  const [z, y] = [neck[2], neck[1]];
  const side = [z - 0.012, y - 0.004];
  const fore = [side[0] + front * 0.86, side[1] - front * 0.51];
  const nape = [side[0] - back * 0.985, side[1] + back * 0.17];
  const top = eye[1] + 0.152;
  const brim = [eye[2] + 0.04, top - 0.03];
  return {
    fore: curve([fore, [side[0] + front * 0.45, side[1] - front * 0.2], side]),
    aft: [side, nape],
    crown: curve([nape, [z - 0.112, y + 0.08], [z - 0.13, eye[1] + 0.03], [z - 0.105, top - 0.052], [z - 0.035, top], [eye[2] - 0.045, top - 0.004], brim]),
    face: curve([brim, [eye[2] + 0.016, eye[1] + 0.055], [eye[2] - 0.004, eye[1] - 0.06], fore]),
  };
}

/** Half as wide as a hood is at first. */
const HOOD = 0.14;
/** Where the points of a coat begin: puffed up around the body, sewn edges meeting beside it. */
export function begin(cut, sewn, r = 0.2, lift = 0.045) {
  const { closed, arm: { arm, elbow, wrist } } = cut;
  const x = new Float64Array(sewn.count * 3);
  const n = new Float64Array(sewn.count);
  sewn.flat.forEach(([u, v], c) => {
    const { name } = cut.pieces[sewn.piece[c]];
    if (name[0] === 'h') {
      const off = Math.min(HOOD, along(cut.cap.crown, u, v));
      const o = sewn.of[c];
      n[o]++;
      x[o * 3] += Math.sqrt(off * (2 * HOOD - off)) * (name === 'hl' ? 1 : -1);
      x[o * 3 + 1] += v + lift;
      x[o * 3 + 2] += u;
      return;
    }
    const s = Math.abs(u);
    const off = Math.min(r, ...closed.map((q) => along(q, s, v)));
    const deep = Math.sqrt(off * (2 * r - off));
    const mid = s < arm[0] ? arm[2] : s < elbow[0] ? arm[2] + ((elbow[2] - arm[2]) * (s - arm[0])) / (elbow[0] - arm[0]) : elbow[2] + ((wrist[2] - elbow[2]) * (s - elbow[0])) / (wrist[0] - elbow[0]);
    const o = sewn.of[c];
    n[o]++;
    x[o * 3] += u;
    x[o * 3 + 1] += v + lift;
    x[o * 3 + 2] += mid + (name[0] === 'f' ? deep : -deep);
  });
  for (let i = 0; i < sewn.count; i++) for (let k = 0; k < 3; k++) x[i * 3 + k] /= n[i];
  return x;
}

/** Metres from a corner of the pattern to the nearest edge that is folded over, and to the nearest seam. */
export const edges = (cut, sewn) => (c) => {
  const [u, v] = sewn.flat[c];
  const { name } = cut.pieces[sewn.piece[c]];
  if (name[0] === 'h') return [along(cut.cap.face, u, v), along(cut.cap.crown, u, v)];
  const s = Math.abs(u);
  const near = (list) => Math.min(...list.map((q) => along(q, s, v)));
  return [Math.min(near(cut.hems), cut.placket && name[0] === 'f' ? s + 0.024 - cut.placket : 1), near(cut.seams)];
};

/** How many times stiffer it is where cloth lies double, and in a hood, which keeps off the head. */
export const doubled = (cut, sewn) => {
  const near = edges(cut, sewn);
  return (c) => (near(c)[0] < 0.024 ? 2.5 : cut.pieces[sewn.piece[c]].name[0] === 'h' ? 1.8 : 1);
};

/** A cord in the edge of the hood: how much shorter than cut it is there. */
export const gathered = (cut, sewn, by) => (a, b) => {
  if (cut.pieces[sewn.piece[a]].name[0] !== 'h') return 1;
  const near = Math.max(...[a, b].map((c) => along(cut.cap.face, ...sewn.flat[c])));
  return near < 0.012 ? by : 1;
};

const lower = (m) => m.height / 1.8;
/** What is sewn, by name. */
export const KINDS = {
  raincoat: (m) => raincoat(m, { hem: 0.5 * lower(m), chest: m.arm[0] + 0.15, open: 0.22 }),
  rainjacket: (m) => raincoat(m, { hem: 0.8 * lower(m), chest: m.arm[0] + 0.12, flare: 0.035, open: 0.02 }),
  poncho: (m) => poncho(m),
  cape: (m) => poncho(m, { front: 0.86, side: 0.44, back: 0.98, split: true }),
};
