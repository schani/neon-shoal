import { G } from '../globals';
import type { N } from '../nodes';
import { float, floor, Fn, fract, max, mix, sin, smoothstep, vec2, vec3 } from './tsl';

const hash3 = (p: N): N => {
  const q: N = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.11369, 0.13787))).toVar();
  q.addAssign(q.dot(q.yzx.add(19.19)));
  return fract(vec3(q.x.add(q.y).mul(q.z), q.x.add(q.z).mul(q.y), q.y.add(q.z).mul(q.x)));
};

/** Water thickness on the lens: beads that condense and fade, and drops that slip down leaving a broken trail. */
const thickness = (p: N, amount: N): N => {
  const water: N = float(0).toVar();

  for (const [scale, seed] of [[5, 3.1], [12, 7.7]] as const) {
    const q: N = p.mul(scale).add(seed);
    const cell: N = floor(q).toVar();
    const r: N = hash3(cell).toVar();
    const life: N = fract(G.time.mul(0.06).add(r.z)).toVar();
    const d: N = fract(q).sub(0.5).sub(r.xy.sub(0.5).mul(0.6)).length();
    const size: N = r.z.mul(0.2).add(0.1);
    const alive: N = smoothstep(0, 0.05, life).mul(smoothstep(1, 0.6, life)).mul(r.x.add(r.y).mul(0.5).lessThan(amount.mul(0.6)).select(float(1), float(0)));
    water.assign(max(water, smoothstep(size, size.mul(0.25), d).mul(alive)));
  }

  const lanes: N = vec2(p.x.mul(5.5), p.y.mul(1.2)).toVar();
  const lane: N = floor(lanes.x).toVar();
  const fall: N = hash3(vec2(lane, 11.3)).toVar();
  lanes.y.subAssign(G.time.mul(fall.x.mul(0.05).add(0.04)).add(fall.y.mul(7)));
  const id: N = hash3(vec2(lane, floor(lanes.y))).toVar();
  const local: N = vec2(fract(lanes.x).sub(0.5), fract(lanes.y)).toVar();
  const t: N = fract(G.time.mul(0.12).add(id.z)).toVar();
  const slip: N = smoothstep(0, 0.85, t).mul(t).mul(0.8).add(0.1).toVar();
  const sway: N = id.x.sub(0.5).mul(0.5).add(sin(p.y.mul(34).add(id.y.mul(40))).mul(0.06)).toVar();
  const on: N = id.y.lessThan(amount.mul(0.75)).select(smoothstep(0, 0.1, t).mul(smoothstep(1, 0.9, t)), float(0)).toVar();
  const head: N = vec2(local.x.sub(sway), local.y.sub(slip).mul(5.4)).length();
  water.assign(max(water, smoothstep(0.26, 0.05, head).mul(on)));
  const trail: N = smoothstep(slip, slip.sub(0.55), local.y).oneMinus().mul(smoothstep(slip.add(0.02), slip.sub(0.02), local.y));
  const beads: N = vec2(local.x.sub(sway), fract(local.y.mul(9)).sub(0.5).mul(0.6)).length();
  water.assign(max(water, smoothstep(0.13, 0.03, beads).mul(trail).mul(on).mul(0.8)));
  return water;
};

/** Refraction offset in uv for `amount` 0..1 of rain on the lens; z is how much water covers the pixel. */
export const dropletOffset = (at: N, aspect: N, amount: N): N =>
  Fn(() => {
    const p: N = vec2(at.x.mul(aspect), at.y).toVar();
    const e = 0.0016;
    const h: N = thickness(p, amount).toVar();
    const dx: N = thickness(p.add(vec2(e, 0)), amount).sub(h);
    const dy: N = thickness(p.add(vec2(0, e)), amount).sub(h);
    return vec3(vec2(dx, dy).mul(mix(float(0.05), float(0.12), h)).clamp(-0.06, 0.06), h);
  })();
