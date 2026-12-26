import { Color, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { u } from './nodes';

/** Lamps go from their level by day to that by night while `night` rises through this. */
export const DUSK = [0.15, 0.32] as const;
/** How brightly signs and lanterns, and bare neon, burn in the shade while the sun is up, where 1.35 is the dead of night. */
export const DAYTIME = { face: '0.5', neon: '0.35' } as const;
/** What is left of that where the sun shines on them. */
export const SUNLIT = 0.3;
/** How much of their light falls on what is around them then. The sun drowns the rest. */
export const DROWNED = 0.08;

/** Uniforms shared by every shader. Written only by Environment and Engine. */
export const G = {
  time: u(0),
  dt: u(1 / 60),
  frame: u(0, 'uint'),
  /** 0..24 */
  hour: u(21),
  /** 0 day → 1 full night. Drives windows, signs and lamps. */
  night: u(1),
  /** Direction towards the key light: sun by day, moon by night. */
  sunDir: u(new Vector3(0.4, 0.7, 0.5).normalize()),
  sunColor: u(new Color(1, 1, 1)),
  skyZenith: u(new Color(0.02, 0.03, 0.06)),
  skyHorizon: u(new Color(0.1, 0.06, 0.12)),
  fogColor: u(new Color(0.05, 0.05, 0.09)),
  /** Extinction per metre at sea level. */
  fogDensity: u(0.0022),
  /** 0 dry → 1 soaked. Lags behind rain. */
  wet: u(0.8),
  /** 0 none → 1 downpour. */
  rain: u(0.4),
  /** xz metres per second. */
  wind: u(new Vector2(1.5, 0.6)),
  /** Lightning flash, 0 most of the time. */
  flash: u(0),
  /** What the camera looks at. */
  focus: u(new Vector3()),
  /** Whom the picture is about in the street: the middle of a face in the crowd, and how much, 0..1. */
  subject: u(new Vector4(0, 0, 0, 0)),
  /** Metres from the eye times this: how far away a normal lens would show it. Below 1 for long lenses. */
  lens: u(1),
  /** Size of a finished pixel in drawn ones. Surfaces are as detailed as the finished picture can show. */
  fine: u(1),
  /** 0 orbit → 1 street-level. */
  street: u(0),
  /** 1 for a day seen from above. */
  aloft: u(0),
  /** 0 city → 1 hamlet, where far more windows are lit. */
  homely: u(0),
  /** 1 where a few houses stand alone in the dark. */
  hamlet: u(0),
};
