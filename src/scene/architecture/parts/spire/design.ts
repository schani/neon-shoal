import { hash, roomHue, type Town } from '../../../../model';
import { type Building, buildingOf, choose, zoneOf } from '../common/variety';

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
    shine: { plant: x < 0.5, core: y < 0.5, crown: x >= 0.64, floors: y >= 0.35 },
    crown: (['wall', 'ribs', 'frame', 'louvre'] as const)[Math.floor(b.rnd(106) * 4)]!,
    hue,
    tone: 0.76 + 0.44 * b.rnd(107),
    warm: 0.14 * (b.rnd(108) - 0.5),
  };
}

/** How the outline goes up. straight: one shaft. step: set back once. steps: set back again and again. jut: broader at the top. */
const MASSES = [['straight', 0.38], ['step', 0.27], ['steps', 0.17], ['jut', 0.18]] as const;

/** A zone may open with a machine floor, one in a few towers with a lobby two storeys high. */
function storeys(b: Building): Storey[] {
  const out: Storey[] = [];
  const tall = b.to - b.from + 1 >= TALL;
  const mass = choose(MASSES, b.rnd(111));
  // Which of the zones after the base sets back, and which one opens to the air.
  const [stepAt, skyAt] = [1 + Math.floor(b.rnd(112) * 3), b.rnd(113) < 0.34 ? 1 + Math.floor(b.rnd(114) * 3) : -1];
  let inset = 0;
  let zone = -1;
  let count = -1;
  let special: Floor = 'shaft';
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
      special = !free ? 'shaft' : count === skyAt && long > 2 && z.kind === 'middle' ? 'sky' : r(1) < 0.36 ? 'plant' : 'shaft';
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

/** Storeys of one front that a few towers have let to an advertiser, in one plane from foot to head. */
export function filmOf({ b, storeys }: Design, cell: number, edge: number): { from: number; to: number } | null {
  if (b.to - b.from < 8 || b.rnd(410) > 0.26 || Math.floor(b.id / 64) !== cell || Math.floor(b.rnd(411) * 4) !== edge) return null;
  const from = b.from + 2 + Math.floor(b.rnd(412) * 2);
  let to = from;
  while (to < b.to - 1 && to - from < 2 + Math.floor(b.rnd(413) * 3) && storeys[to + 1 - b.from]!.inset === storeys[from - b.from]!.inset) to++;
  return to - from > 1 ? { from, to } : null;
}

/** Stable 0..1 values for one wall: of a cell's edge, and of one storey of it. */
export const wallRnd = (cell: number, edge: number, salt: number, level = 0): number => hash(cell * 4 + edge, level, salt, 700);
