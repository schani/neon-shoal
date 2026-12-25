import { hash, roomHue, type Town } from '../../../../model';
import { type Aspect, type Building, buildingOf, choose, spanOf, zoneOf } from '../common/variety';

/**
 * How a building stands up. glass: black curtain wall between stone piers. crate: splayed precast window boxes. fins: giant
 * concrete ribs. brace: steel frame with crosses over two storeys. blank: board-marked planes, slots, punched windows, oriels.
 * terrace: upturned concrete balconies. capsule: steel cabins plugged into a core. bands: ribbon windows under heavy spandrels.
 */
export type Scheme = 'glass' | 'crate' | 'fins' | 'brace' | 'blank' | 'terrace' | 'capsule' | 'bands';
export const SCHEMES: readonly Scheme[] = ['glass', 'crate', 'fins', 'brace', 'blank', 'terrace', 'capsule', 'bands'];

/** shaft: ordinary floors. plant: louvred machine floor. sky, loft: lower and upper half of an open lobby in mid-air. */
export type Floor = 'shaft' | 'plant' | 'sky' | 'loft';

/**
 * The one thing a building is known by from afar at night. floors: offices at work on every other storey. lines: light up the
 * reveals of its piers. crown: a washed cap with the owner's mark. halo: an open frame on the roof, lit from within. stairs: a
 * lit slot from foot to head. sky: a lit lobby in mid-air. plant: lamps left on behind the louvres of its machine floors.
 */
export type Gesture = 'floors' | 'lines' | 'crown' | 'halo' | 'stairs' | 'sky' | 'plant';
const GESTURES: readonly Gesture[] = ['halo', 'floors', 'plant', 'stairs', 'crown', 'lines', 'sky'];

/**
 * How a building shows its stairs and lifts. flights: stairs behind glass. decks: open landings behind solid edges. lights: small
 * windows that climb with the steps. blocks: a strip of glass blocks. slots: tall slits. lift: cars in a glass shaft. shaft:
 * louvres before the ducts. bare: a closed wall.
 */
export type Spine = 'flights' | 'decks' | 'lights' | 'blocks' | 'slots' | 'lift' | 'shaft' | 'bare';
const SPINES: readonly (Spine | null)[] = ['flights', 'slots', null, 'lift', 'lights', 'shaft', 'decks', 'blocks', null];

/** One storey of a building. */
export interface Storey {
  floor: Floor;
  /** Counts zones, and values 0..1 that set the measures of this one: sills, depths, bay ratios. */
  zone: number;
  v: readonly number[];
  /** Position in the zone and its height in storeys. */
  at: number;
  of: number;
  /** Extra inset of the outline, metres; negative where floors jut out. */
  inset: number;
}

/** Everything a building decides once. */
export interface Design {
  b: Building;
  scheme: Scheme;
  /** 1 well kept, 0 let floor by floor to whoever pays. */
  care: number;
  /** Storeys that a few towers have let to an advertiser. */
  film: { from: number; to: number } | null;
  /** From the lowest floor up. */
  storeys: readonly Storey[];
  /** Corner cut, metres. */
  cut: number;
  gesture: Gesture;
  /** Its core; none where that does not show. */
  spine: Spine | null;
  crown: 'wall' | 'ribs' | 'frame' | 'louvre';
  /** Swatch it was ordered in, and how it came out: tone, and warm against cold. */
  hue: number;
  tone: number;
  warm: number;
}

/** Sharp arrises for concrete, splays for glass. */
const CUT: Record<Scheme, readonly number[]> = {
  glass: [0.55, 0.07, 0.35],
  crate: [0.07, 0.07, 0.3],
  fins: [0.07, 0.4, 0.07],
  brace: [0.55, 0.45, 0.07],
  blank: [0.07, 0.07, 0.5],
  terrace: [0.5, 0.35, 0.07],
  capsule: [0.07, 0.07, 0.07],
  bands: [0.07, 0.5, 0.3],
};
/** Floors of a building tall enough for machine floors, lobbies in mid-air and setbacks. */
const TALL = 7;

const made = new Map<number, Design>();

export const designOf = (town: Town, cell: number, level: number): Design => designFor(buildingOf(town, cell, level), roomHue(town.get(cell, level)));

export function designFor(b: Building, hue: number): Design {
  const key = (b.id * 32 + b.from) * 32 + b.to;
  let d = made.get(key);
  if (!d) {
    if (made.size > 4000) made.clear();
    made.set(key, (d = conceive(b, hue)));
  }
  return d;
}

function conceive(b: Building, hue: number): Design {
  const scheme = SCHEMES[b.family(SCHEMES.length)]!;
  // Next-door buildings have others.
  const wish = GESTURES[b.family(GESTURES.length)]!;
  // Board-marked walls have no reveals to light.
  const gesture = scheme === 'blank' && wish === 'lines' ? 'stairs' : wish;
  const film = filmOf(b);
  const spine = SPINES[b.family(SPINES.length)]!;
  return {
    b,
    scheme,
    care: b.rnd(104),
    film,
    storeys: storeys(b, gesture, !!film),
    cut: CUT[scheme][Math.floor(b.rnd(105) * 3)]!,
    gesture,
    spine: gesture !== 'stairs' ? spine : spine === 'shaft' ? 'slots' : (spine ?? 'lift'),
    crown: gesture === 'halo' ? 'frame' : (['wall', 'ribs', 'louvre', 'frame'] as const)[Math.floor(b.rnd(106) * (gesture === 'crown' ? 3 : 4))]!,
    hue,
    tone: 0.76 + 0.44 * b.rnd(107),
    warm: 0.14 * (b.rnd(108) - 0.5),
  };
}

/** How the outline goes up. straight: one shaft. step: set back once. steps: set back again and again. jut: broader at the top. */
const MASSES = [['straight', 0.38], ['step', 0.27], ['steps', 0.17], ['jut', 0.18]] as const;

/** A zone may open with a machine floor, one of them with a lobby two storeys high. */
function storeys(b: Building, gesture: Gesture, plumb: boolean): Storey[] {
  const out: Storey[] = [];
  const tall = b.to - b.from + 1 >= TALL;
  const mass = plumb ? 'straight' : choose(MASSES, b.rnd(111));
  // Which of the zones after the base sets back, and which one opens to the air.
  const [stepAt, skyAt] = [1 + Math.floor(b.rnd(112) * 3), gesture === 'sky' ? 1 + Math.floor(b.rnd(114) * 2) : -1];
  let inset = 0;
  let zone = -1;
  let count = -1;
  let special: Floor = 'shaft';
  let hall = gesture === 'sky';
  let v: number[] = [];
  for (let level = b.from; level <= b.to; level++) {
    const z = zoneOf(b, level);
    if (z.index !== zone) {
      zone = z.index;
      count++;
      const r = (i: number) => b.rnd(120 + zone * 4 + i);
      v = [0, 1, 2, 3, 4].map((i) => b.rnd(200 + zone * 8 + i));
      const long = z.to - z.from + 1;
      const free: boolean = tall && zone > 0 && level - b.from > 2 && special === 'shaft';
      special = !free ? 'shaft' : hall && count >= skyAt && long > 1 && z.kind === 'middle' ? 'sky' : r(1) < (gesture === 'plant' ? 0.8 : 0.36) ? 'plant' : 'shaft';
      if (special === 'sky') hall = false;
      if (tall && zone > 1) {
        const by = 0.3 + 0.55 * r(2);
        if (mass === 'jut' && z.kind === 'top') inset = -0.27;
        else if ((mass === 'step' && count >= stepAt && !inset) || mass === 'steps') inset = Math.min(0.95, inset + by);
      }
    }
    const at = level - z.from;
    const floor = special === 'plant' ? (at ? 'shaft' : 'plant') : special === 'sky' ? (at > 1 ? 'shaft' : at ? 'loft' : 'sky') : 'shaft';
    out.push({ floor, zone, v, at, of: z.to - z.from + 1, inset });
  }
  return out;
}

function filmOf(b: Building): Design['film'] {
  if (b.to - b.from < 8 || b.rnd(4122) > 0.25) return null;
  const from = b.from + 2 + Math.floor(b.rnd(412) * 2);
  return { from, to: Math.min(b.to - 1, from + 4 + Math.floor(b.rnd(413) * 3)) };
}

/** Does the advertiser's screen cover this wall? It hangs on the fronts of one cell, round the corner where there are two. */
export const screened = ({ film, b }: Design, cell: number, aspect: Aspect, level: number): boolean =>
  !!film && level >= film.from && level <= film.to && aspect === 'front' && Math.floor(b.id / 64) === cell;

/**
 * What goes on behind a storey's windows after dark. office: all at work. cleaners: some of the tubes on. desks: rooms let one by
 * one, a lamp in every other. works: stripped for the next tenant. dark: nobody.
 */
export type Shift = 'office' | 'cleaners' | 'desks' | 'works' | 'dark';
const SHIFTS = [['office', 0.3], ['cleaners', 0.16], ['desks', 0.34], ['works', 0.08], ['dark', 0.12]] as const;
const BUSY = [['office', 0.38], ['cleaners', 0.2], ['desks', 0.28], ['dark', 0.14]] as const;

/** Tenants have one to three floors each, and every tower a fair mix of them; no more than one floor in a row stands empty. */
export function shiftOf({ b, gesture }: Design, level: number): Shift {
  const span = spanOf(b, level, 151, 1, 1, 3);
  const s = choose(gesture === 'floors' ? BUSY : SHIFTS, (b.rnd(6100) + 0.618 * (span?.index ?? 0)) % 1);
  return span && level > span.from && (s === 'works' || s === 'dark') ? 'desks' : s;
}
export const staffed = (s: Shift): boolean => s === 'office' || s === 'cleaners';

/** Metres by which a tenant has cut down the sills of a storey, or walled them up to leave a strip of light. Offices keep their windows. */
export function refit(d: Design, level: number): number {
  const { b } = d;
  const s = b.to - b.from + 1 >= TALL ? spanOf(b, level, 152, 0.45, 1, 2) : null;
  return !s ? 0 : b.rnd(6200 + s.index) < 0.5 ? -0.6 : staffed(shiftOf(d, level)) ? 0 : 0.8;
}

/** Stable 0..1 values for one wall: of a cell's edge, and of one storey of it. */
export const wallRnd = (cell: number, edge: number, salt: number, level = 0): number => hash(cell * 4 + edge, level, salt, 700);
