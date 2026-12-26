import { Color, Vector2, Vector3 } from 'three/webgpu';
import { u } from '../nodes';

/** What the sky, sea and rain need beyond the shared uniforms. Written by Environment, Sky and Water. */
export const SKY = {
  /** True directions of the discs, also when below the horizon. */
  sunPos: u(new Vector3(0, 1, 0)),
  moonPos: u(new Vector3(0, 1, 0)),
  /** Light scattered towards the viewer around the sun, at the horizon. */
  glow: u(new Color(0, 0, 0)),
  /** Horizon colour on the far side from the sun. */
  shade: u(new Color(0, 0, 0)),
  sunDisc: u(new Color(0, 0, 0)),
  /** 0 hidden → 1 full strength. */
  moon: u(1),
  stars: u(1),
  /** Cloud cover 0..1 and how dark the clouds are. */
  cover: u(0.4),
  gloom: u(0),
  /** 0 clear air → 1 thick smog. Lifts the horizon haze. */
  haze: u(0.2),
  /** Light of the city below on the cloud base. Grows with the town. */
  city: u(0.3),
  /** Sunlight reaching the clouds, still warm after sunset on the ground. */
  cloudSun: u(new Color(0, 0, 0)),
  /** Integral of the wind, so gusts never make anything jump. */
  drift: u(new Vector2()),
  /** 0 clean air → 1 dust: tall, thick and orange. */
  dust: u(0),
  /** Blue air and rain between the subject and what stands behind it: extinction per metre. */
  aerial: u(0),
  /** Haze over a dense city: extinction per metre. */
  murk: u(0),
  /** The same at dusk on the ground, between the houses. */
  mist: u(0),
  /** Haze on the open bay from dusk to dawn: extinction per metre at the water. */
  bank: u(0),
  /** 1 at blue hour, when rose light lingers all round the horizon. */
  rose: u(0),
  /** 0 calm → 1 storm swell. */
  swell: u(0.1),
  /** Where the last lightning struck. */
  strike: u(new Vector3(400, 440, 0)),
};
