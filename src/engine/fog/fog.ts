import type { PerspectiveCamera } from 'three/webgpu';
import { cameraPosition, exp, float, Fn, fract, screenCoordinate, vec2, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { sided } from '../sky/radiance';
import { SKY } from '../sky/skyState';
import { pathDensity } from './air';
import { Froxels } from './froxels';

/** Metres of blue air over the bay. The far shore brings its own. */
const BAY = 700;

/** How much air stands in front of the sky, in metres. */
export const SKY_DISTANCE = 420;

/** Light gained (rgb) and share kept (a) over `length` metres between two heights: height fog in the horizon's colour. */
const plain = (y0: N, y1: N, length: N): N => {
  const kept: N = exp(pathDensity(y0, y1, length).negate());
  return vec4(G.fogColor.mul(kept.oneMinus()), kept);
};

/** Air between the camera and everything else. */
export class Fog {
  private readonly froxels: Froxels;

  /** `hid`: see `DepthGrid`. */
  constructor(
    readonly gi: RadianceVolume,
    hid: (centre: N, radius: N) => N,
  ) {
    this.froxels = new Froxels(gi, hid);
  }

  /** Fog over opaque pixels: `worldPos` reconstructed from depth, `color` linear HDR. Returns linear HDR. */
  opaque(color: N, worldPos: N): N {
    const n: N = fract(fract(screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715))).mul(52.9829189).add(float(G.frame.bitAnd(63)).mul(0.6180339))).toVar();
    const air: N = this.between(worldPos, vec3(fract(n.mul(7.31)), fract(n.mul(13.7)), n).sub(0.5)).toVar();
    return color.mul(air.a).add(air.rgb);
  }

  /** Light that this air adds (rgb), and the share it keeps (a). */
  before(worldPos: N): N {
    return this.between(worldPos, vec3(0));
  }

  /** The same air for transparent materials to apply to their own colour. Falls back to plain height fog in the sea's mirror. */
  transparent(color: N, worldPos: N): N {
    const eye: N = cameraPosition;
    const own: N = eye.distance(this.froxels.now.pos).lessThan(0.5);
    const air: N = own.select(this.between(worldPos, vec3(0)), plain(eye.y.abs(), worldPos.y, worldPos.distance(eye))).toVar();
    return color.mul(air.a).add(air.rgb);
  }

  /** The sky along a unit direction as the sea sees it, through as much air as the frame puts in front of it: from an orbit twice as thick behind the subject. */
  overhead(sky: N, dir: N): N {
    const air: N = plain(float(0), dir.y.mul(SKY_DISTANCE), G.street.oneMinus().add(1).mul(SKY_DISTANCE)).toVar();
    return sky.mul(air.a).add(air.rgb);
  }

  /** The picture jumps: forget what the air looked like. */
  cut(): void {
    this.froxels.cut();
  }

  /** `coarser`: finest picture levels left out at this quality. */
  fit(coarser: number): void {
    this.froxels.fit(coarser);
  }

  update(_dt: number, camera: PerspectiveCamera): void {
    this.froxels.update(camera);
  }

  /** Light gained (rgb) and share kept (a) on the way from the camera to `pos`. */
  private readonly between: N = Fn(([pos, jitter]: N[]) => {
    const { now } = this.froxels;
    const v: N = pos.sub(now.pos).toConst();
    const depth: N = v.dot(now.ahead).toConst();
    const near: N = this.froxels.sample(pos, jitter).toConst();
    // Past the grid: plain height fog towards the horizon colour.
    const beyond: N = depth.div(now.range.y).max(1).toConst();
    const edge: N = now.pos.add(v.div(beyond));
    const rest: N = v.length().mul(beyond.sub(1).div(beyond)).toConst();
    const kept: N = exp(pathDensity(edge.y, pos.y, rest).add(rest.min(BAY).mul(SKY.aerial).mul(0.3)).negate()).toConst();
    return vec4(near.rgb.add(G.fogColor.mul(sided(v)).mul(kept.oneMinus()).mul(near.a)), near.a.mul(kept));
  }, { pos: 'vec3', jitter: 'vec3', return: 'vec4' });
}
