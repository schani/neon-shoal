import { MathUtils } from 'three/webgpu';
import { G } from '../globals';
import { SKY } from '../sky/skyState';

type Rgb = readonly [number, number, number];

/** How a colourist sets one scene. Every field interpolates, so looks cross-fade. */
export interface Look {
  /** Stops on top of the metered exposure. */
  key: number;
  /** Share of the light's own colour taken out by white balance, 0..1. */
  balance: number;
  /** -1 cold … 1 warm, and -1 green … 1 magenta. */
  temperature: number;
  tint: number;
  /** Slope around middle grey; 1 is the print stock's own. */
  contrast: number;
  /** Ratio between channels, in stops; 1 leaves it alone. Raising it darkens colours rather than brightening them. */
  saturation: number;
  /** Stops the shadows are lifted by, above a black that stays where it is. */
  toe: number;
  /** How far the strongest colours are held back, 0..1, as dyes do near their limit. */
  restraint: number;
  /** Stops per channel in the dark, everywhere, and in the bright part of the image. */
  shadows: Rgb;
  mids: Rgb;
  highlights: Rgb;
  /** The colour a scene leans towards and how far, 0..1. */
  cast: Rgb;
  leaning: number;
  /** Channel weights of brightness; a coloured filter for black and white. */
  weights: Rgb;
  /** Light the print never blocks. */
  base: Rgb;
  /** Multipliers on glare, halation, grain and vignette. */
  glow: number;
  halation: number;
  grain: number;
  vignette: number;
}

const STOCK: Look = {
  key: 0,
  balance: 0.3,
  temperature: 0,
  tint: 0,
  contrast: 1,
  saturation: 1.08,
  toe: 0,
  restraint: 0,
  shadows: [0, 0, 0],
  mids: [0, 0, 0],
  highlights: [0, 0, 0],
  cast: [1, 1, 1],
  leaning: 0,
  weights: [0.2126, 0.7152, 0.0722],
  base: [0.0006, 0.0006, 0.0007],
  glow: 1,
  halation: 1,
  grain: 1,
  vignette: 1,
};

const NIGHT: Look = { ...STOCK, balance: 0.55, toe: 0.8, shadows: [-0.4, 0, 0.18], highlights: [0.12, 0.02, -0.12], saturation: 1.02 };
/** Teal-green shadows against warm practicals. */
const RAIN_NIGHT: Look = { ...STOCK, balance: 0.55, contrast: 1.03, saturation: 1, toe: 1, shadows: [-0.6, 0.02, 0.16], mids: [-0.04, 0.01, 0.02], highlights: [0.18, 0.03, -0.18], base: [0.0004, 0.0008, 0.0008], glow: 1.1 };
/** Lamps glow in the dust, and what they do not reach is cool and black. */
const SMOG_NIGHT: Look = { ...STOCK, key: 0.6, balance: 0.5, contrast: 1.04, saturation: 1, toe: 0.7, shadows: [-0.45, 0, 0.16], highlights: [0.12, 0.02, -0.12], base: [0.0005, 0.0006, 0.0006], glow: 1.1 };
const SMOG_DAY: Look = { ...STOCK, key: 0.7, balance: 0.35, contrast: 0.96, saturation: 0.96, restraint: 0.8, cast: [1, 0.72, 0.44], leaning: 0.12, shadows: [-0.12, -0.02, 0.1], highlights: [0.06, 0, -0.06], base: [0.0008, 0.0006, 0.0004], glow: 1.15 };
const BLUE_HOUR: Look = { ...STOCK, key: 0.25, saturation: 0.98, shadows: [-0.6, -0.04, 0.46], mids: [-0.16, 0, 0.16], highlights: [0.24, 0.05, -0.3] };
/** Hard sun: cream where it falls, blue where it does not. */
const SUN: Look = { ...STOCK, key: 1.1, balance: 0.2, contrast: 1.08, saturation: 1.1, restraint: 0.6, shadows: [-0.16, 0, 0.16], highlights: [0.08, 0.02, -0.1], glow: 0.3, grain: 0.8 };
/** In the street, sun and shade share the frame, and skin is close. */
const SUN_STREET: Look = { ...SUN, contrast: 0.92, saturation: 0.98, restraint: 1, shadows: [0, 0, 0] };
/** White sky, no shadows, colours washed out. */
const OVERCAST: Look = { ...STOCK, key: 1.05, contrast: 1.16, saturation: 1.2, restraint: 0.8, shadows: [-0.08, 0, 0.08], base: [0.0007, 0.0007, 0.0008], glow: 0.4, grain: 0.8 };
const STORM_NIGHT: Look = { ...STOCK, key: 0, contrast: 1.08, saturation: 0.8, toe: 0.8, shadows: [-0.5, 0, 0.14], mids: [-0.08, 0.03, 0.03], highlights: [0.1, 0.02, -0.06], base: [0.0005, 0.0006, 0.0007] };
const STORM_DAY: Look = { ...STOCK, key: -0.5, contrast: 1.04, saturation: 0.6, shadows: [-0.18, 0, 0.08], mids: [-0.06, 0.02, 0.03] };
const SUNSET: Look = { ...STOCK, key: 0.7, balance: 0.24, contrast: 1.1, saturation: 1.12, restraint: 0.8, cast: [1, 0.55, 0.2], leaning: 0.08, shadows: [-0.35, -0.02, 0.32], highlights: [0.16, 0.02, -0.2], glow: 1.25 };
/** The sun hardly reaches the streets, and lamps stand out against dark houses. */
const DUSK: Look = { ...SUNSET, key: 0.4 };
const DAWN: Look = { ...STOCK, key: 0.5, saturation: 0.94, restraint: 0.6, cast: [1, 0.76, 0.52], leaning: 0.06, shadows: [-0.24, 0, 0.22], highlights: [0.1, 0.02, -0.12], base: [0.0007, 0.0007, 0.0008] };

/** The day under a clear sky. */
const DAY: readonly (readonly [number, Look])[] = [
  [0, NIGHT], [4.6, NIGHT], [5.5, BLUE_HOUR], [6.8, DAWN], [9, SUN], [15.5, SUN], [17.3, SUNSET], [18.3, DUSK], [18.9, DUSK], [19.8, BLUE_HOUR], [21, NIGHT], [24, NIGHT],
];

/** Films a photographer can load instead of the colourist's own choice. */
const FILMS: Record<string, Look> = {
  'Teal rain': { ...RAIN_NIGHT, saturation: 0.9, shadows: [-0.85, 0.12, 0.2], highlights: [0.28, 0.04, -0.3] },
  'Kodak night': { ...STOCK, temperature: 0.12, contrast: 1.05, saturation: 1.1, shadows: [-0.2, -0.04, 0.16], highlights: [0.26, 0.06, -0.26], base: [0.002, 0.0013, 0.0016], halation: 2, grain: 1.7 },
  'Blue hour': { ...BLUE_HOUR, temperature: -0.2, shadows: [-0.6, -0.04, 0.3] },
  Sodium: { ...SMOG_NIGHT, key: 1.1, balance: 0.28, cast: [1, 0.45, 0.16], leaning: 0.72, contrast: 1, base: [0.0018, 0.0012, 0.0008] },
  Bleach: { ...STOCK, contrast: 1.26, saturation: 0.42, shadows: [-0.08, 0, 0.06], grain: 1.5 },
  Fog: { ...OVERCAST, contrast: 0.82, saturation: 0.6, base: [0.006, 0.0068, 0.0075], glow: 2, vignette: 0.6 },
  Mono: { ...STOCK, contrast: 1.1, leaning: 1, weights: [0.42, 0.44, 0.14], halation: 0.6, grain: 2, vignette: 1.3 },
};

/** Share of the lift of the shadows that is left from above, in a city, where roofs and gaps between houses are black, and in a hamlet. */
const ROOFS = [0.3, 0.6] as const;

/** Names a photographer can choose from. `neutral` grades by hour and weather. */
export const GRADES: readonly string[] = ['neutral', ...Object.keys(FILMS)];

const FIELDS = Object.keys(STOCK) as (keyof Look)[];

export function blend(a: Look, b: Look, t: number): Look {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out: Record<string, unknown> = {};
  for (const f of FIELDS) {
    const x = a[f];
    const y = b[f];
    out[f] = typeof x === 'number' ? MathUtils.lerp(x, y as number, t) : x.map((v, i) => MathUtils.lerp(v, (y as Rgb)[i]!, t));
  }
  return out as unknown as Look;
}

interface Conditions {
  hour: number;
  /** All 0..1. */
  night: number;
  rain: number;
  haze: number;
  gloom: number;
  /** 1 on foot, 0 from above. */
  street: number;
  /** 1 for a few houses. */
  hamlet: number;
}

/** What the colourist does with this hour and weather. */
function lookFor({ hour, night, rain, haze, gloom, street, hamlet }: Conditions): Look {
  let i = 0;
  while (i < DAY.length - 2 && DAY[i + 1]![0] <= hour) i++;
  const [from, a] = DAY[i]!;
  const [to, b] = DAY[i + 1]!;
  const sunny = blend(SUN, SUN_STREET, street);
  let look = blend(a === SUN ? sunny : a, b === SUN ? sunny : b, MathUtils.smoothstep(hour, from, to));
  const dark = MathUtils.smoothstep(night, 0.45, 0.95);
  look = blend(look, blend(OVERCAST, RAIN_NIGHT, dark), MathUtils.smoothstep(rain, 0, 0.3));
  look = blend(look, blend(STORM_DAY, STORM_NIGHT, dark), MathUtils.smoothstep(gloom, 0.6, 1));
  look = blend(look, blend(SMOG_DAY, SMOG_NIGHT, dark), MathUtils.smoothstep(haze, 0.62, 1));
  return { ...look, toe: look.toe * MathUtils.lerp(MathUtils.lerp(...ROOFS, hamlet), 1, street) };
}

/** The look in use: chosen by the photographer, or by hour and weather. */
export const currentLook = (film: string): Look =>
  FILMS[film] ?? lookFor({ hour: G.hour.value, night: G.night.value, rain: G.rain.value, haze: SKY.haze.value, gloom: SKY.gloom.value, street: G.street.value, hamlet: G.hamlet.value });
