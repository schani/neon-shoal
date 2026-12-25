import { hash, roomHue, type Town } from '../../../../model';
import { type Building, buildingOf, zoneOf } from '../common/variety';

/**
 * How a building stands up. glass: black curtain wall between stone piers. crate: splayed precast window boxes. fins: giant
 * concrete ribs. brace: steel frame with crosses over two storeys. blank: board-marked planes, slots, punched windows, oriels.
 * terrace: upturned concrete balconies. capsule: steel cabins plugged into a core. bands: ribbon windows under heavy spandrels.
 */
export type Scheme = 'glass' | 'crate' | 'fins' | 'brace' | 'blank' | 'terrace' | 'capsule' | 'bands';
export const SCHEMES: readonly Scheme[] = ['glass', 'crate', 'fins', 'brace', 'blank', 'terrace', 'capsule', 'bands'];

/** shaft: ordinary floors. plant: louvred machine floor. sky, loft: lower and upper half of an open lobby in mid-air. */
export type Floor = 'shaft' | 'plant' | 'sky' | 'loft';

/** One storey of a building. */
export interface Storey {
  floor: Floor;
  /** Kind of rhythm of the bays in this zone, 0..2; it changes from zone to zone. */
  rhythm: number;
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
  /** Width of its window module against the normal one. */
  bay: number;
  /** 1 well kept, 0 let floor by floor to whoever pays. */
  care: number;
  /** From the lowest floor up. */
  storeys: readonly Storey[];
  /** Corner cut, metres. */
  cut: number;
  /** What still shines at night. */
  shine: { plant: boolean; core: boolean; crown: boolean; floors: boolean };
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

export function designOf(town: Town, cell: number, level: number): Design {
  const b = buildingOf(town, cell, level);
  const key = (b.id * 32 + b.from) * 32 + b.to;
  let d = made.get(key);
  if (!d) {
    if (made.size > 4000) made.clear();
    made.set(key, (d = conceive(b, roomHue(town.get(cell, level)))));
  }
  return d;
}

function conceive(b: Building, hue: number): Design {
  const scheme = SCHEMES[b.family(SCHEMES.length)]!;
  const [x, y] = [b.rnd(101), b.rnd(102)];
  return {
    b,
    scheme,
    bay: 0.84 + 0.4 * b.rnd(103),
    care: b.rnd(104),
    storeys: storeys(b),
    cut: CUT[scheme][Math.floor(b.rnd(105) * 3)]!,
    shine: { plant: x < 0.6, core: y < 0.6, crown: x >= 0.45, floors: y >= 0.35 },
    crown: (['wall', 'ribs', 'frame', 'louvre'] as const)[Math.floor(b.rnd(106) * 4)]!,
    hue,
    tone: 0.76 + 0.44 * b.rnd(107),
    warm: 0.14 * (b.rnd(108) - 0.5),
  };
}

/** A zone may open with a machine floor or a lobby two storeys high, step in or jut out, and has a rhythm of its own. */
function storeys(b: Building): Storey[] {
  const out: Storey[] = [];
  const tall = b.to - b.from + 1 >= TALL;
  let rhythm = Math.floor(b.rnd(110) * 3);
  let inset = 0;
  let zone = -1;
  let special: Floor = 'shaft';
  let v: number[] = [];
  for (let level = b.from; level <= b.to; level++) {
    const z = zoneOf(b, level);
    if (z.index !== zone) {
      zone = z.index;
      const r = (i: number) => b.rnd(120 + zone * 4 + i);
      v = [0, 1, 2, 3, 4].map((i) => b.rnd(200 + zone * 8 + i));
      if (zone) rhythm = (rhythm + 1 + Math.floor(r(0) * 2)) % 3;
      const long = z.to - z.from + 1;
      special = !tall || zone === 0 || level - b.from < 3 || special !== 'shaft' ? 'shaft' : r(1) < 0.36 ? 'plant' : r(1) < 0.72 && long > 2 && z.kind === 'middle' ? 'sky' : 'shaft';
      if (tall && zone > 1) {
        if (inset <= 0 && z.kind === 'top' && r(2) < 0.3) inset = -0.27;
        else if (inset < 1 && r(2) < 0.62) inset = Math.max(0, inset) + 0.55;
      }
    }
    const at = level - z.from;
    const floor = special === 'plant' ? (at ? 'shaft' : 'plant') : special === 'sky' ? (at > 1 ? 'shaft' : at ? 'loft' : 'sky') : 'shaft';
    out.push({ floor, rhythm, zone, v, at, of: z.to - z.from + 1, inset });
  }
  return out;
}

/** Stable 0..1 values for one wall: of a cell's edge, and of one storey of it. */
export const wallRnd = (cell: number, edge: number, salt: number, level = 0): number => hash(cell * 4 + edge, level, salt, 700);
