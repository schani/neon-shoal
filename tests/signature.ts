import type { Wall } from '../src/model';
import type { Piece } from '../src/scene/architecture/parts/common/variety';

/** What a storey looks like in short. Two storeys with the same signature look the same. */
export const signature = (pieces: readonly Piece[], wall: Pick<Wall, 'width'>): string => {
  const across = (x: number) => Math.round((x / wall.width) * 16);
  return pieces.map((p) => [p.what, across(p.x0), across(p.x1), Math.round(p.y0 * 4), Math.round(p.y1 * 4)].join(' ')).sort().join('|');
};
