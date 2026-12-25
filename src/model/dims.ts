/** World units are metres. Sea level is y = 0. */
export const CELL = 6;
export const GRID_RINGS = 12;
export const WORLD_RADIUS = CELL * 2 * GRID_RINGS;

/** Level 0 is the platform (quay); levels 1..MAX_LEVEL-1 are building floors. */
export const LEVELS = 26;
export const FLOOR_H = 3.4;
export const DECK_Y = 1.6;
export const KEEL_Y = -7;
/** Walls sit this far inside the cell boundary, leaving a kerb. */
export const WALL_INSET = 0.35;

export const levelBase = (level: number): number => (level === 0 ? KEEL_Y : DECK_Y + (level - 1) * FLOOR_H);
export const levelTop = (level: number): number => DECK_Y + level * FLOOR_H;
