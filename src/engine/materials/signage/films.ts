import { hash } from '../../../model';
import { SCREEN_PROGRAMMES, type ScreenProgramme } from './adverts';

/** What films are shown for, without the running lines. */
const FILMS = SCREEN_PROGRAMMES.filter((p) => p !== 'ticker');
/** Metres that one sees at a time. */
const VIEW = 150;
/** Pieces of one wall ask from spots this close together. */
const WALL = 1.5;
/** What runs where. */
const running: { x: number; z: number; film: ScreenProgramme }[] = [];
/** Film for a wall at (x, z), metres: the one whose nearest other showing is furthest away. A place keeps its film. */
export const filmAt = (x: number, z: number): ScreenProgramme => {
  const away = ({ x: a, z: b }: { x: number; z: number }): number => Math.hypot(a - x, b - z);
  const here = running.find((r) => away(r) < WALL);
  if (here) return here.film;
  const score = (film: ScreenProgramme, i: number): number => running.reduce((d, r) => (r.film === film ? Math.min(d, away(r)) : d), VIEW) + hash(Math.round(x), Math.round(z), i);
  const film = FILMS.map((f, i) => [score(f, i), f] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  running.push({ x, z, film });
  return film;
};
