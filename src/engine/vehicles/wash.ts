import { Vector4 } from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, vec3 } from 'three/tsl';
import type { N } from '../nodes';

/** Craft that stir the air at a time, the nearest to the camera; metres from it beyond which none do. */
const MOST = 6;
const FAR = 90;
/** Metres below the jets at which the air is still again. */
const REACH = 9;

const spots = Array.from({ length: MOST }, () => new Vector4());
const jets: N = uniformArray(spots, 'vec4');
const count: N = uniform(0, 'uint');

/** Air that jets push down and out. Rain and steam ask here where it takes them. */
export class Wash {
  private readonly found: { x: number; y: number; z: number; force: number; away: number }[] = [];

  begin(): void {
    this.found.length = 0;
  }

  /** The middle of the jets under a craft, `away` metres from the camera, and how hard they blow, 0..1. */
  add([x, y, z]: readonly [number, number, number], force: number, away: number): void {
    if (away < FAR && force > 0.05) this.found.push({ x, y, z, force, away });
  }

  end(): void {
    const { found } = this;
    if (found.length > MOST) found.sort((a, b) => a.away - b.away);
    count.value = Math.min(MOST, found.length);
    found.slice(0, MOST).forEach(({ x, y, z, force }, i) => spots[i]!.set(x, y, z, force));
  }
}

/** Which way the air blows at a place: outwards in xz and down in y, 1 where it is strongest. */
export const blown = (p: N): N =>
  (Fn as N)(() => {
    const out: N = vec3(0).toVar();
    If(count.greaterThan(0), () => {
      (Loop as N)({ start: 0, end: count, type: 'uint' }, ({ i }: { i: N }) => {
        const jet: N = jets.element(i).toVar();
        const below: N = jet.y.sub(p.y).toVar();
        If(below.greaterThan(-0.5).and(below.lessThan(REACH)), () => {
          const off: N = p.xz.sub(jet.xz).toVar();
          const r: N = off.length().max(0.05).toVar();
          const wide: N = below.max(0).mul(0.4).add(1.8);
          const force: N = r.div(wide).oneMinus().max(0).smoothstep(0, 0.6).mul(below.div(REACH).oneMinus()).mul(below.add(0.5).min(1)).mul(jet.w);
          out.addAssign(vec3(off.x.div(r), -1, off.y.div(r)).mul(force));
        });
      });
    });
    return out;
  })();
