/** Name of a scanned model, as listed in the catalogue. */
export type PropName = string;

/** A scanned model placed in the world. */
export interface PropRef {
  name: PropName;
  x: number;
  y: number;
  z: number;
  /** Rotation as a quaternion. */
  q: readonly [number, number, number, number];
  scale: number;
  /** sRGB hex multiplied into the paint; white leaves the scan as it is. */
  tint: number;
  /** 0..1 variation. */
  seed: number;
  /** 0 clean → 1 filthy. */
  wear: number;
  part: number;
}
