import { hash, LEVELS, roomHue, type Town } from '../../../../model';

/**
 * How a building stands up, one family per hue, so neighbours of another colour never share one.
 * glass: black curtain wall between stone piers. crate: splayed precast window boxes. fins: giant concrete ribs.
 * brace: bronze steel frame with crosses over two storeys. blank: board-marked planes, slots and punched windows.
 * terrace: upturned concrete balconies. capsule: steel cabins plugged into a core. bands: ribbon windows under heavy spandrels.
 */
export type Scheme = 'glass' | 'crate' | 'fins' | 'brace' | 'blank' | 'terrace' | 'capsule' | 'bands';
export const SCHEMES: readonly Scheme[] = ['glass', 'crate', 'fins', 'brace', 'blank', 'terrace', 'capsule', 'bands'];

/** shaft: ordinary floors. plant: louvred machine floor. sky, loft: lower and upper half of an open lobby in mid-air. */
export type Floor = 'shaft' | 'plant' | 'sky' | 'loft';

/** One storey of a design, by absolute level, the same in every cell of the building. */
export interface Storey {
  floor: Floor;
  /** Rhythm of the bays in this zone, 0..2; it changes from zone to zone. */
  rhythm: number;
  /** Position in the zone and its height in storeys. */
  at: number;
  of: number;
}

/** Everything a building decides once. */
export interface Design {
  id: number;
  scheme: Scheme;
  /** Width of its window module against the normal one. */
  bay: number;
  /** 1 well kept, 0 let floor by floor to whoever pays. */
  care: number;
  storeys: readonly Storey[];
  /** Floors below the top at which the outline steps in; a jut widens the top floors instead. */
  steps: readonly number[];
  jut: number;
  /** Corner cut, metres. */
  cut: number;
  /** What still shines at night. */
  shine: { plant: boolean; core: boolean; crown: boolean; floors: boolean; sky: boolean };
  crown: 'wall' | 'ribs' | 'frame' | 'louvre';
  /** Tone against the family's own colour. */
  tone: number;
}

/** Buildings of one colour larger than this were built in parts. */
const PLOT = 19;
const STEPS: readonly (readonly number[])[] = [[], [2], [4], [1, 3], [3, 8], [5], [2, 5], [1]];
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

const made = new Map<number, Design>();

export function designOf(town: Town, cell: number, level: number): Design {
  const { centers } = town.grid;
  const hue = roomHue(town.get(cell, level));
  const [i, j] = [Math.floor(centers[cell * 2]! / PLOT + hue * 0.37), Math.floor(centers[cell * 2 + 1]! / PLOT + hue * 0.61)];
  const key = ((i + 64) * 128 + j + 64) * 8 + hue;
  let d = made.get(key);
  if (!d) made.set(key, (d = conceive(key, hue)));
  return d;
}

function conceive(id: number, hue: number): Design {
  const r = (i: number) => hash(id, i, 500);
  const scheme = SCHEMES[hue]!;
  const [a, b] = [r(1), r(2)];
  return {
    id,
    scheme,
    bay: 0.84 + 0.4 * r(3),
    care: r(4),
    storeys: storeys(id),
    steps: STEPS[Math.floor(r(5) * STEPS.length)]!,
    jut: r(6) < 0.28 ? 1 + Math.floor(r(7) * 3) : 0,
    cut: CUT[scheme][Math.floor(r(8) * 3)]!,
    shine: { plant: a < 0.55, core: b < 0.6, crown: a >= 0.4, floors: b >= 0.35, sky: true },
    crown: (['wall', 'ribs', 'frame', 'louvre'] as const)[Math.floor(r(9) * 4)]!,
    tone: 0.84 + 0.3 * r(10),
  };
}

/** Zones of 2–5 storeys from the street up, parted by machine floors and sky lobbies, each with a rhythm of its own. */
function storeys(id: number): Storey[] {
  const out: Storey[] = [];
  let rhythm = Math.floor(hash(id, 20) * 3);
  // The base takes the first two.
  let left = 3 + Math.floor(hash(id, 21) * 3);
  for (let zone = 0; out.length < LEVELS + 8; zone++) {
    const of = left;
    for (let at = 0; at < of; at++) out.push({ floor: 'shaft', rhythm, at, of });
    const s = hash(id, zone, 22);
    if (s < 0.42) out.push({ floor: 'plant', rhythm, at: 0, of: 1 });
    else if (s < 0.72) out.push({ floor: 'sky', rhythm, at: 0, of: 2 }, { floor: 'loft', rhythm, at: 1, of: 2 });
    rhythm = (rhythm + 1 + Math.floor(hash(id, zone, 23) * 2)) % 3;
    left = 2 + Math.floor(hash(id, zone, 24) * 4);
  }
  return out;
}
