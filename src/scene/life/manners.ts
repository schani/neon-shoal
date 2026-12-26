import { type Arms, Hold, type Piece } from '../../engine';
import type { Act } from './acting';
import { Pose } from './pavement';

/** How somebody holds themselves: the clip, what each hand does besides, and what it does that with. */
export interface Manner {
  act: Act;
  right: number;
  left: number;
  holds: Piece | null;
}

const { free, pocket, crossed, phone, ear, smoke, cup, bowl, sticks, page, camera, strap, behind, rail, load, broom } = Hold;
const does = (act: Act, right: number, left: number, holds: Piece | null = null): Manner => ({ act, right, left, holds });

export const plain = does('idle', free, free);
/** Never two empty hands that hang. */
const M = {
  pockets: does('idle', pocket, pocket),
  crossed: does('idle', crossed, crossed),
  behind: does('idle', behind, behind),
  strap: does('idle', strap, pocket),
  thinks: does('think', free, free),
  texts: does('idle', phone, pocket, 'phone'),
  types: does('idle', phone, phone, 'phone'),
  calls: does('idle', ear, pocket, 'phone'),
  smokes: does('idle', smoke, pocket, 'smoke'),
  drinks: does('idle', cup, pocket, 'cup'),
  eats: does('idle', sticks, bowl, 'bowl'),
  reads: does('idle', page, page, 'news'),
  films: does('idle', camera, camera, 'camera'),
  leans: does('idle', rail, rail),
  sweeps: does('idle', broom, broom, 'broom'),
  lifts: does('idle', load, load, 'parcel'),
  hauls: does('idle', load, load, 'tray'),
  brings: does('idle', load, load, 'buns'),
  squats: does('crouch', phone, free, 'phone'),
  listens: does('listen', pocket, pocket),
  nods: does('listen', crossed, crossed),
  waits: does('listen', behind, behind),
  sips: does('listen', cup, pocket, 'cup'),
  puffs: does('listen', smoke, pocket, 'smoke'),
  stands: does('listen', pocket, free),
  laughs: does('laugh', pocket, pocket),
  chuckles: does('laugh', crossed, crossed),
  shares: does('listen', phone, pocket, 'phone'),
} as const;

/** What people do at each kind of place; those named twice are more common. Neighbours take turns down the list. */
export const MANNERS: Record<number, readonly Manner[]> = {
  [Pose.wait]: [M.pockets, M.smokes, M.texts, M.crossed, M.drinks, M.calls, M.reads, M.strap, M.behind, M.types, M.smokes, M.squats, M.thinks, M.films],
  [Pose.phone]: [M.texts, M.calls, M.types, M.texts, M.types, M.texts],
  [Pose.talk]: [M.listens, M.sips, M.nods, M.laughs, M.puffs, M.stands, M.shares, M.waits, M.listens, M.chuckles],
  [Pose.queue]: [M.texts, M.pockets, M.crossed, M.types, M.strap, M.behind, M.calls, M.pockets],
  [Pose.watch]: [M.leans, M.smokes, M.leans, M.films, M.pockets, M.leans, M.drinks, M.texts],
  [Pose.lean]: [M.texts, M.crossed, M.smokes, M.pockets, M.drinks, M.calls, M.types, M.squats, M.eats, M.thinks],
  [Pose.eat]: [M.eats, M.drinks, M.eats, M.smokes, M.eats],
  [Pose.sill]: [M.leans, M.texts, M.smokes, M.leans, M.drinks, M.calls, M.crossed, M.films],
  [Pose.work]: [M.sweeps, M.lifts, M.hauls, M.sweeps, M.brings],
};
/** What those who walk with empty hands do when held up. */
export const HELD_UP: readonly Manner[] = [M.pockets, M.behind, M.crossed, M.strap];
/** Hands of those who sit: on a bench, and at a counter. */
export const SEATED: readonly Manner[] = [does('sit', free, free), does('sit', phone, free, 'phone'), does('sit', crossed, crossed), does('sit', smoke, free, 'smoke'), does('sit', cup, free, 'cup'), does('sit', phone, phone, 'phone'), does('sit', page, page, 'news'), does('sit', sticks, bowl, 'bowl')];
export const DINING: readonly Manner[] = [does('table', sticks, bowl, 'bowl'), does('table', free, free), does('table', sticks, bowl, 'bowl'), does('table', cup, free, 'cup'), does('table', phone, free, 'phone')];
export const RIDING = does('sit', Hold.bars, Hold.bars);
/** What keeps those who walk busy, by how common it is. */
export const STROLLING: readonly (readonly [number, Manner])[] = [
  [0.4, does('walk', free, free)],
  [0.15, does('walk', pocket, pocket)],
  [0.13, does('walk', free, pocket)],
  [0.09, does('walk', phone, free, 'phone')],
  [0.02, does('walk', ear, free, 'phone')],
  [0.02, does('walk', ear, pocket, 'phone')],
  [0.05, does('walk', cup, free, 'cup')],
  [0.04, does('walk', smoke, free, 'smoke')],
  [0.03, does('walk', load, load, 'parcel')],
  [0.02, does('walk', load, load, 'tray')],
  [0.02, does('walk', load, load, 'buns')],
];
/** The old walk with their hands behind them. */
export const AMBLING = does('walk', behind, behind);
export const PUSHING = does('walk', Hold.bar, Hold.bar, 'cart');

/** Nobody stands like somebody else closer than this, in metres. */
const APART = 8;
/** What one sees of a manner from across the street, as a number: the hands, an umbrella in one of them, and whether somebody stands, crouches or sits. */
export const stanceOf = ({ act, right, left }: Manner, brolly = false): number => 1 + right + (brolly ? Hold.umbrella : left) * 32 + (act === 'crouch' ? 1024 : act === 'sit' || act === 'table' ? 2048 : 0);

/** The first of a list, from a turn on and round, that nobody near does, or of `others`; if there is none, the one done furthest away. `alone`: metres to the nearest in a stance. */
export function unlike(list: readonly Manner[], turn: number, others: readonly Manner[], alone: (stance: number) => number, brolly = false): Manner {
  let [best, room] = [plain, -1];
  for (const of of [list, others])
    for (let k = 0; k < of.length && room < APART; k++) {
      const m = of[(turn + k) % of.length]!;
      const d = alone(stanceOf(m, brolly));
      if (d > room) [best, room] = [m, d];
    }
  return best;
}

/** Whether both hands are in it. */
const both = (m: Manner): boolean => [crossed, page, camera, rail, load, broom, sticks, behind].some((h) => h === m.right) || (m.right === phone && m.left === phone);

/** What people have to their name besides their clothes: something hanging from a hand, straps to hold on to. */
export interface Burden {
  hanging: boolean;
  /** How a hand holds on to the straps they wear, or 0. */
  straps: number;
  /** Whether they have a raincoat or a skirt, and something over their ears, if only for the rain. */
  coat: boolean;
  hooded: boolean;
}

/** Those of a list that somebody can do with what they carry and with an umbrella up. */
export function fitting(list: readonly Manner[], { hanging, straps, coat, hooded }: Burden, brolly: boolean): Manner[] {
  return list.filter((m) => !(coat && (m.act === 'crouch' || m.right === broom)) && !(hooded && m.right === ear) && !((hanging || brolly) && both(m)) && !(m.right === strap && !straps) && !(m.act === 'think' && (hanging || brolly)) && !(m.act === 'crouch' && hanging) && !(hanging && brolly && m.right !== pocket));
}

/** The hands, with the umbrella or the bag in the left; the bag moves over when both are out. */
export function hands(m: Manner, { hanging, straps }: Burden, brolly: boolean, clip: number): Arms {
  if (brolly) return { right: hanging ? Hold.handle : m.right === strap ? straps : m.right, left: Hold.umbrella, clip };
  return { right: m.right === strap ? straps : m.right, left: hanging ? Hold.handle : m.left, clip };
}
