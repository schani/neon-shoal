import { MathUtils } from 'three/webgpu';
import type { Emitter } from '../geometry/meshWriter';

/**
 * Scene-linear value of one nit: 1.0 on screen before exposure is 100 cd/m². Everything that shines agrees on it.
 * Neon tube 3000 nits (30), sign face 500 (5), shop window 300 (3), lit home window 80 (0.8), asphalt under a street lamp 1–3
 * (0.01–0.03), city-lit cloud 0.3–1 (0.003–0.01), clear night sky 0.05. Candela scale alike: a street lamp is 600–1500 cd,
 * which puts 25–50 lux below it; a lantern 20–60 cd, a bulkhead lamp 60–150 cd.
 */
export const NIT = 0.01;

/**
 * As on a film set, lamps light the street harder than their faces in the picture suggest. Applies to matte surfaces, air and
 * bounce; mirror images of lamps keep their true brightness.
 */
export const LIFT = 6;

/** Share of the light under a clear coat that flakes throw back as a broad highlight instead of scattering it, and how rough that is. */
export const FLAKES = 0.4;
export const FLAKE_ROUGH = 0.42;

/** Signs, shop fronts, lanterns and kitchens light the street by this much more, as if a soft box hung beside each: white ones and coloured ones, or white would drown the neon. */
const SOFTBOX = [2, 6] as const;
/** Saturation of a lamp that counts as white, and as a colour. */
const COLOURED = [0.45, 0.9] as const;
/** That of a blue or violet one, which the picture shows as strong as it is pale: with more it would lie on whole fronts like paint. */
const DEEP = 1.5;
/** Metres above the water over which that fades: upper walls stay dark. */
const [LOW, HIGH] = [6, 14];
const coloured = (r: number, g: number, b: number): number => MathUtils.smoothstep(1 - Math.min(r, g, b) / Math.max(r, g, b, 1e-6), ...COLOURED);
/** 1 for blue and violet, 0 for cyan and pink. */
const deep = (r: number, g: number, b: number): number => MathUtils.smoothstep(1 - Math.max(r, g) / Math.max(b, 1e-6), 0.3, 0.6);
/** Extra strength of a lamp over what its face shows. */
export const boost = ({ kind, y, r, g, b }: Light): number => {
  if (kind === 'spot') return 1;
  const box = MathUtils.lerp(MathUtils.lerp(...SOFTBOX, coloured(r, g, b)), DEEP, deep(r, g, b));
  return MathUtils.lerp(box, 1, MathUtils.clamp((y - LOW) / (HIGH - LOW), 0, 1));
};

export type LightKind = 'point' | 'spot' | 'rect' | 'tube';

/** A lamp that lights surfaces directly, with highlights and, near the camera, shadows. */
export interface Light {
  kind: LightKind;
  x: number;
  y: number;
  z: number;
  /** Unit axis: where a spot points, the front of a rect. */
  dir: readonly [number, number, number];
  /** Unit axis along a rect's width or a tube's length. */
  along: readonly [number, number, number];
  /** Linear RGB × candela (point, spot) or × nits (rect, tube). Unscaled; the engine applies `NIT`. */
  r: number;
  g: number;
  b: number;
  /** Metres; no light beyond. */
  range: number;
  /** Outer half-angle of a spot, radians. */
  angle: number;
  /** Profile of a spot: 0 even with bright shoulders, as in street lanterns, → 1 a hot middle, as in reflector bulbs. */
  core?: number;
  /** Rect width, tube length, or diameter of the bulb or shade of a point or spot. Metres. */
  w: number;
  /** Rect height or tube diameter, metres. */
  h: number;
  /** 0 always on; 1 follows night; 2 flickers; 3 follows night, under moving water; 4 follows night and flickers. */
  mode: 0 | 1 | 2 | 3 | 4;
  /** 0 never casts shadows → 1 first in line for a shadow map. */
  shadow: number;
  part: number;
  /** Stands for a lit room, whose windows the sea mirrors as they are: there is no bulb that would draw a streak on it. */
  room?: boolean;
}

const named = new Set<string>();

/** The lamps made of real numbers only. A single NaN would spread through the light volume and blacken every reflection. */
export function sound<T extends Light | Emitter>(lamps: readonly T[], group: string): readonly T[] {
  const good = lamps.filter((l) => {
    const sum = l.x + l.y + l.z + l.r + l.g + l.b;
    if (!('kind' in l)) return Number.isFinite(sum);
    const { dir, along } = l;
    return Number.isFinite(sum + dir[0] + dir[1] + dir[2] + along[0] + along[1] + along[2] + l.range + l.angle + l.w + l.h);
  });
  if (good.length < lamps.length && !named.has(group)) {
    named.add(group);
    console.error(`${lamps.length - good.length} of ${lamps.length} lights of "${group}" are not finite:`, lamps.find((l) => !good.includes(l)));
  }
  return good;
}

const looks = (l: Light): string => [l.kind, l.x, l.y, l.z, ...l.dir, ...l.along, l.r, l.g, l.b, l.range, l.angle, l.core, l.w, l.h, l.mode, l.shadow].join();

/** For each lamp of `next` that shines just like one of `gone`, that one; nobody twice. */
export function heirs(gone: Iterable<Light>, next: Iterable<Light>): Map<Light, Light> {
  const known = new Map<string, Light[]>();
  for (const l of gone) (known.get(looks(l)) ?? known.set(looks(l), []).get(looks(l))!).push(l);
  const out = new Map<Light, Light>();
  for (const l of next) {
    const old = known.get(looks(l))?.pop();
    if (old) out.set(l, old);
  }
  return out;
}

/** Highest intensity a lamp has in any direction, candela. */
export const peakIntensity = (l: Pick<Light, 'kind' | 'r' | 'g' | 'b' | 'w' | 'h'>): number => Math.max(l.r, l.g, l.b) * (l.kind === 'rect' || l.kind === 'tube' ? l.w * l.h : 1);

/** Colour of a lamp for a face: 1 for a white or warm one, less for a saturated one. */
const kind = ({ r, g, b }: Light): number => 0.35 + 0.65 * Math.min(1, (2 * Math.min(r, g)) / Math.max(r, g, b, 1e-6));

/** Lux that a lamp gives something turned towards it, so many metres from it, with nothing in between and when it is `night`; for faces, on which strong colours count less. */
export function luxAt(l: Light, dx: number, dy: number, dz: number, night: number): number {
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.range * l.range || l.mode === 3) return 0;
  const towards = (dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / Math.sqrt(d2 + 1e-6);
  const share = l.kind === 'spot' ? (towards > Math.cos(l.angle) ? 1 : 0) : l.kind === 'rect' ? Math.max(0, towards) : 1;
  return (share * peakIntensity(l) * boost(l) * kind(l) * (l.mode === 1 || l.mode === 4 ? night : 1)) / Math.max(0.25, d2);
}

/** Metres from the end of a coloured lamp over which it dyes the walls: little more than a storey, or a few signs would paint whole fronts. */
const DYED = 7;
/** The weaker of red and green over the strongest channel: of a coloured lamp, and of a white or merely warm one. */
export const TINTED = [0.3, 0.6] as const;
/** Metres at which a lamp is down to a few lux. Beyond, the light volume carries what is left of it. */
export const usefulRange = (l: Parameters<typeof peakIntensity>[0]): number => {
  const range = Math.min(20, Math.max(2.5, Math.sqrt(peakIntensity(l) / 4)));
  const plain = MathUtils.smoothstep(Math.min(l.r, l.g) / Math.max(l.r, l.g, l.b, 1e-6), ...TINTED);
  return l.kind === 'spot' ? range : MathUtils.lerp(Math.min(range, DYED + Math.max(l.w, l.h) / 2), range, plain);
};
