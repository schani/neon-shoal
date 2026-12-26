import { cross, float, mix, normalWorldGeometry, positionView, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { type N, toWorld } from '../../nodes';

export const luma = (c: N): N => c.dot(vec3(0.2126, 0.7152, 0.0722));
/** Cloth that has been worn and washed: paler where it stands out, by 0..1, blotched by dirt, 0..1. Black stays black. */
export const aged = (c: N, raised: N, grime: N): N => {
  const pale: N = raised.mul(luma(c).smoothstep(0.03, 0.1));
  const dull: N = mix(vec3(luma(c)), c, grime.mul(0.25).add(0.8).sub(pale.mul(0.3)));
  return dull.mul(pale.mul(0.22).add(1)).mul(grime.mul(0.5).add(0.72));
};

/** Directions along which a flat coordinate grows over the surface, square to each other and to the smooth normal, or relief would show every triangle. */
export function frame(q: N): { across: N; down: N } {
  const n: N = normalWorldGeometry;
  const unit = (v: N): N => v.div(v.length().max(1e-12));
  const px: N = toWorld((positionView as N).dFdx()).toVar();
  const py: N = toWorld((positionView as N).dFdy()).toVar();
  const dx: N = q.dFdx().toVar();
  const dy: N = q.dFdy().toVar();
  const flip: N = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).sign();
  const lying = (v: N): N => unit(v.sub(n.mul(v.dot(n)))).mul(flip).toVar();
  const u: N = lying(px.mul(dy.y).sub(py.mul(dx.y)));
  const v: N = lying(py.mul(dx.x).sub(px.mul(dy.x)));
  const hand: N = (cross as N)(u, v).dot(n).sign().toVar();
  const across: N = unit(u.add((cross as N)(v, n).mul(hand))).toVar();
  return { across, down: (cross as N)(n, across).mul(hand).toVar() };
}

/** Direction over the surface in which `f` grows. */
export const climb = (f: N): N => {
  const n: N = normalWorldGeometry;
  const px: N = toWorld((positionView as N).dFdx()).toVar();
  const py: N = toWorld((positionView as N).dFdy()).toVar();
  const up: N = (cross as N)(py, n).toVar();
  const way: N = up.mul(f.dFdx()).add((cross as N)(n, px).mul(f.dFdy())).mul(px.dot(up).sign()).toVar();
  return way.div(way.length().max(1e-12));
};

export const rand = (p: N): N => sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453).fract();
/** Clouds of 0..1, one to a cell. */
export const clouds = (q: N): N => {
  const [cell, f]: [N, N] = [q.floor().toVar(), q.fract().toVar()];
  const at = (x: number, y: number): N => rand(cell.add(vec2(x, y)));
  const w: N = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(at(0, 0), at(1, 0), w.x), mix(at(0, 1), at(1, 1), w.x), w.y);
};
/** Round spots of 0..1, one or none per cell and up to `wide` of it across. */
export const spots = (q: N, share: N, wide: number): N => {
  const cell: N = q.floor().toVar();
  const size: N = rand(cell.add(41.7)).mul(0.7).add(0.3).mul(wide / 2);
  const off: N = q.fract().sub(0.5).sub(vec2(rand(cell), rand(cell.add(17.3))).sub(0.5).mul(1 - wide)).length();
  return smoothstep(size, size.mul(0.3), off).mul(rand(cell.add(73.1)).lessThan(share).select(float(1), float(0)));
};

/** Raindrops standing on a surface, one or none per cell: slopes, and how much is drop. */
export const drops = (q: N, share: N): N => {
  const cell: N = q.floor();
  const [a, b, c] = [rand(cell), rand(cell.add(17.3)), rand(cell.add(41.7))];
  const size: N = float(0.16).add(c.mul(0.26));
  const from: N = q.fract().sub(0.5).sub(vec2(a, b).sub(0.5).mul(float(1).sub(size.mul(2)))).div(size);
  const inside: N = from.dot(from).oneMinus().max(0).mul(rand(cell.add(73.1)).lessThan(share).select(float(1), float(0)));
  return vec3(from.mul(inside.sqrt()), inside.smoothstep(0, 0.35));
};
