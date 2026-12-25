/** World box covered by the voxel grid. */
export const VOXEL = 1.5;
export const VOX_X = 192;
export const VOX_Y = 64;
export const VOX_Z = 192;
export const VOX_MIN = [-144, -3, -144] as const;

/** Light probes sit where eight voxels meet. */
export const PROBE = VOXEL * 2;
export const PROBES_X = VOX_X / 2;
export const PROBES_Y = VOX_Y / 2;
export const PROBES_Z = VOX_Z / 2;
export const PROBE_COUNT = PROBES_X * PROBES_Y * PROBES_Z;

/** Unit of upload and of GPU work: 8³ voxels, 4³ probes, 12 m. */
export const BRICK = 8;
export const BRICKS_X = VOX_X / BRICK;
export const BRICKS_Y = VOX_Y / BRICK;
export const BRICKS_Z = VOX_Z / BRICK;
export const BRICK_COUNT = BRICKS_X * BRICKS_Y * BRICKS_Z;

export const brickOf = (x: number, y: number, z: number): number => (x >> 3) + BRICKS_X * ((y >> 3) + BRICKS_Y * (z >> 3));

/** Calls `fn` for every brick within `r` bricks of `b`. */
export function aroundBrick(b: number, r: number, fn: (b: number) => void): void {
  const bx = b % BRICKS_X;
  const by = Math.floor(b / BRICKS_X) % BRICKS_Y;
  const bz = Math.floor(b / (BRICKS_X * BRICKS_Y));
  for (let z = Math.max(0, bz - r); z <= Math.min(BRICKS_Z - 1, bz + r); z++)
    for (let y = Math.max(0, by - r); y <= Math.min(BRICKS_Y - 1, by + r); y++)
      for (let x = Math.max(0, bx - r); x <= Math.min(BRICKS_X - 1, bx + r); x++) fn(x + BRICKS_X * (y + BRICKS_Y * z));
}
