export type LightKind = 'point' | 'spot' | 'rect' | 'tube';

/** A lamp that lights surfaces directly, with highlights and, near the camera, shadows. */
export interface Light {
  kind: LightKind;
  x: number;
  y: number;
  z: number;
  /** Unit axis: where a spot points, the front of a rect. */
  dir: readonly [number, number, number];
  /** Unit axis along a rect's width or a tube's length. */
  along: readonly [number, number, number];
  /** Linear RGB × candela (point, spot) or × nits (rect, tube). */
  r: number;
  g: number;
  b: number;
  /** Metres; no light beyond. */
  range: number;
  /** Outer half-angle of a spot, radians. */
  angle: number;
  /** Rect width or tube length, metres. */
  w: number;
  /** Rect height or tube diameter, metres. */
  h: number;
  /** 0 always on; 1 follows night; 2 flickers. */
  mode: 0 | 1 | 2;
  /** 0 never casts shadows → 1 first in line for a shadow map. */
  shadow: number;
  part: number;
}
