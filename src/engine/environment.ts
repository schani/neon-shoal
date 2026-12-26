import { Color, MathUtils, Vector3 } from 'three/webgpu';
import { G } from './globals';
import { SKY } from './sky/skyState';

const WEATHERS = ['clear', 'mist', 'drizzle', 'downpour', 'smog', 'storm'] as const;
export type Weather = (typeof WEATHERS)[number];

interface Key {
  hour: number;
  zenith: number;
  horizon: number;
  /** Colour temperature of the key light in kelvin, multiplied by `tint`. */
  kelvin: number;
  tint: number;
  power: number;
  /** Brightness of the sky. By day both it and the sun leave the lamps behind. */
  sky: number;
  /** Horizon colour under the sun, and its strength. */
  glow: number;
  glowPower: number;
  night: number;
}

/** Colour script. Interpolated around the clock. */
const KEYS: readonly Key[] = [
  { hour: 0, zenith: 0x0d141c, horizon: 0x222a2e, kelvin: 7800, tint: 0xdfeaf2, power: 0.34, sky: 1, glow: 0x2c343c, glowPower: 0, night: 1 },
  { hour: 3, zenith: 0x0d131c, horizon: 0x20282f, kelvin: 8200, tint: 0xdce8f4, power: 0.34, sky: 1, glow: 0x2c343c, glowPower: 0, night: 1 },
  { hour: 5, zenith: 0x263341, horizon: 0x56585c, kelvin: 7600, tint: 0xe6ecf2, power: 0.2, sky: 1, glow: 0xb8866a, glowPower: 0.3, night: 0.92 },
  { hour: 6.5, zenith: 0x556874, horizon: 0xb3a18c, kelvin: 3800, tint: 0xfff0e2, power: 6, sky: 1.6, glow: 0xffc292, glowPower: 1.1, night: 0.42 },
  { hour: 8.5, zenith: 0x4d6f8e, horizon: 0xa6b5bc, kelvin: 5900, tint: 0xffffff, power: 27, sky: 4.8, glow: 0xfff0e0, glowPower: 1.7, night: 0.08 },
  { hour: 12, zenith: 0x416a92, horizon: 0xa0b4c2, kelvin: 6400, tint: 0xfffcf6, power: 35, sky: 5.4, glow: 0xfff6ea, glowPower: 1.65, night: 0 },
  { hour: 15.5, zenith: 0x4a6c88, horizon: 0xb0b2aa, kelvin: 5700, tint: 0xfff9ee, power: 31, sky: 5.1, glow: 0xffeccc, glowPower: 2, night: 0.04 },
  { hour: 17.5, zenith: 0x416486, horizon: 0xa4988c, kelvin: 3700, tint: 0xfff3e4, power: 20, sky: 2.5, glow: 0xffd0a0, glowPower: 1.9, night: 0.3 },
  { hour: 18.3, zenith: 0x375270, horizon: 0x90847e, kelvin: 3300, tint: 0xffece0, power: 10, sky: 1.05, glow: 0xffcca0, glowPower: 1.3, night: 0.46 },
  { hour: 19, zenith: 0x30465c, horizon: 0x7e7470, kelvin: 3000, tint: 0xffe8da, power: 4.4, sky: 0.85, glow: 0xffc8a0, glowPower: 0.8, night: 0.6 },
  { hour: 20, zenith: 0x1b2c44, horizon: 0x43536a, kelvin: 3000, tint: 0xffe4d4, power: 0.35, sky: 1, glow: 0xdca08c, glowPower: 0.18, night: 0.82 },
  { hour: 20.75, zenith: 0x121e2e, horizon: 0x2c3746, kelvin: 6500, tint: 0xe6e6f0, power: 0.08, sky: 1, glow: 0x8a7a7c, glowPower: 0.08, night: 0.95 },
  { hour: 22, zenith: 0x0d141d, horizon: 0x232b30, kelvin: 7600, tint: 0xdfeaf2, power: 0.34, sky: 1, glow: 0x2c343c, glowPower: 0, night: 1 },
  { hour: 24, zenith: 0x0d141c, horizon: 0x222a2e, kelvin: 7800, tint: 0xdfeaf2, power: 0.34, sky: 1, glow: 0x2c343c, glowPower: 0, night: 1 },
];

/** Mist in streets by day, as a multiple of that at night. */
const DAY_AIR = 2;
/** Haze that gathers between the blocks at dawn and dusk, extinction per metre on the ground. */
const DUSK_MIST = 0.08;

/** Air that heavy rain fills, extinction per metre. */
const RAIN_VEIL = 0.002;

/** How far the sun hurries round before it sets, radians: dusk is seen against it. */
const SETTING = 1.5;

/** The key light changes from moon to sun and back here, while it is faint. */
const SUN_UP = 5.35;
const SUN_DOWN = 20.7;

interface Mood {
  rain: number;
  /** How wet the streets get. */
  wet: number;
  cover: number;
  gloom: number;
  haze: number;
  /** Extinction per metre. */
  fog: number;
  wind: number;
  swell: number;
  sun: number;
}

const MOODS: Record<Weather, Mood> = {
  clear: { rain: 0, wet: 0, cover: 0.18, gloom: 0, haze: 0.14, fog: 0.0016, wind: 1.6, swell: 0.08, sun: 1 },
  mist: { rain: 0.14, wet: 0.85, cover: 0.62, gloom: 0.12, haze: 0.28, fog: 0.0035, wind: 2, swell: 0.12, sun: 0.85 },
  drizzle: { rain: 0.35, wet: 0.77, cover: 0.8, gloom: 0.3, haze: 0.35, fog: 0.0055, wind: 2.6, swell: 0.18, sun: 0.7 },
  downpour: { rain: 1, wet: 1, cover: 0.95, gloom: 0.65, haze: 0.6, fog: 0.0085, wind: 4.5, swell: 0.4, sun: 0.4 },
  smog: { rain: 0, wet: 0.4, cover: 0.6, gloom: 0.15, haze: 1, fog: 0.0075, wind: 0.5, swell: 0.04, sun: 0.6 },
  storm: { rain: 1, wet: 1, cover: 1, gloom: 1, haze: 0.55, fog: 0.0078, wind: 10, swell: 1, sun: 0.3 },
};

/** Black-body colour in linear RGB, normalised to its brightest channel. */
function kelvin(k: number, out: Color): Color {
  const t = MathUtils.clamp(k, 1000, 15000) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const s = (v: number) => MathUtils.clamp(v, 0, 255) / 255;
  return out.setRGB(s(r), s(g), s(b), 'srgb');
}

const ramp = KEYS.map((k) => ({
  ...k,
  zenithC: new Color(k.zenith).multiplyScalar(k.sky),
  horizonC: new Color(k.horizon).multiplyScalar(k.sky),
  glowC: new Color(k.glow).multiplyScalar(k.glowPower),
  sunC: kelvin(k.kelvin, new Color()).multiply(new Color(k.tint)).multiplyScalar(k.power),
}));

const bump = (x: number, a: number, b: number) => MathUtils.smoothstep(x, a, b);

/** Direction from elevation and heading, both in radians. */
const aim = (out: Vector3, el: number, az: number) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

/** Turns clock and weather into the shared uniforms. */
export class Environment {
  hour = 21;
  weather: Weather = 'drizzle';
  /** 0 city → 1 hamlet. */
  homely = 0;
  /** 1 for a few houses, 0 for none and for a city. */
  hamlet = 0;
  /** Every lag was skipped since this was last cleared. */
  jumped = false;
  /** Called when lightning strikes: where, how strong (0..1). Thunder is up to the listener. */
  onLightning: ((x: number, y: number, z: number, strength: number) => void) | null = null;
  private shown = 21;
  private readonly mood: Mood = { ...MOODS.drizzle };
  private time = 0;
  private nextStrike = 3;
  private strikeAge = 1e3;
  private strikeSeed = 0;

  update(dt: number): void {
    this.time += Math.min(dt, 0.1);
    const settle = dt > 10;
    const gap = ((this.hour - this.shown + 36) % 24) - 12;
    this.shown = settle || Math.abs(gap) < 0.02 ? this.hour : this.shown + gap * (1 - Math.exp(-dt * 3.5));
    const h = ((this.shown % 24) + 24) % 24;
    this.blendMood(dt);
    this.light(h);
    for (const k of ['homely', 'hamlet'] as const) G[k].value += (this[k] - G[k].value) * (1 - Math.exp(-dt * 0.8));
    this.wind(dt);
    this.lightning(dt, settle);
  }

  /** Skip every lag, e.g. after loading. */
  settle(): void {
    this.jumped = true;
    this.update(1e3);
  }

  private blendMood(dt: number): void {
    const to = MOODS[this.weather];
    const m = this.mood;
    const k = 1 - Math.exp(-dt * 0.7);
    for (const key of Object.keys(to) as (keyof Mood)[]) m[key] += (to[key] - m[key]) * k;
    G.rain.value = m.rain;
    G.wet.value += (m.wet - G.wet.value) * (1 - Math.exp(-dt * (m.wet > G.wet.value ? 0.35 : 0.08)));
    SKY.cover.value = m.cover;
    SKY.gloom.value = m.gloom;
    SKY.haze.value = m.haze;
    SKY.swell.value = m.swell;
  }

  private light(h: number): void {
    let i = 0;
    while (ramp[i + 1]!.hour <= h) i++;
    const a = ramp[i]!;
    const b = ramp[i + 1]!;
    const t = (h - a.hour) / (b.hour - a.hour);
    const m = this.mood;
    G.hour.value = h;
    const night = a.night + (b.night - a.night) * t;
    G.night.value = Math.min(1, night + m.gloom * 0.35 * (1 - night));

    const zenith = G.skyZenith.value.copy(a.zenithC).lerp(b.zenithC, t) as Color;
    const horizon = G.skyHorizon.value.copy(a.horizonC).lerp(b.horizonC, t) as Color;
    const glow = SKY.glow.value.copy(a.glowC).lerp(b.glowC, t) as Color;
    const sun = G.sunColor.value.copy(a.sunC).lerp(b.sunC, t) as Color;
    // Overcast skies lose contrast between zenith and horizon and turn slate; smog keeps the horizon's hue.
    const mean = (zenith.r + zenith.g + zenith.b + horizon.r + horizon.g + horizon.b) / 6;
    slate.setRGB(mean * 0.62, mean * 0.86, mean * 1.02);
    zenith.lerp(slate, m.gloom * 0.6);
    horizon.lerp(slate, m.gloom * 0.55).multiplyScalar(1 - m.gloom * 0.25);
    zenith.lerp(horizon, m.haze * m.haze * 0.35);
    // At night rain and smog hold the light of the city across the bay.
    const lit = night * night * Math.min(1, m.rain * 0.75 + m.haze * 0.4);
    horizon.add(slate.copy(CITY_HAZE).multiplyScalar(lit));
    zenith.add(slate.multiplyScalar(0.3));
    glow.multiplyScalar(1 - m.gloom * 0.85);
    sun.multiplyScalar(m.sun);
    // Smog is dust: pale ochre by day, orange over the city at dusk. In streets and late at night it is dull, so that lamps stay the warm part.
    const thick = (SKY.dust.value = MathUtils.smoothstep(m.haze, 0.62, 1));
    // What gives a street its depth, by day more of it, is a veil over a city seen from above. Dust may hide it.
    G.fogDensity.value = m.fog * G.lens.value * MathUtils.lerp(MathUtils.lerp(MathUtils.lerp(0.35, 1, night) * 0.4, MathUtils.lerp(DAY_AIR, 1, night), G.street.value), 1, thick);
    G.aloft.value = (1 - G.street.value) * (1 - MathUtils.smoothstep(night, 0.2, 0.4));
    const clean = (1 - m.haze) ** 3;
    SKY.aerial.value = 0.003 * (1 - night * night) * clean + RAIN_VEIL * m.rain ** 2;
    SKY.murk.value = MathUtils.lerp(0.008 * clean, 0.026 * (1 - thick), night * night);
    SKY.mist.value = DUSK_MIST * clean * bump(night, 0.3, 0.45) * (1 - bump(night, 0.6, 0.8));
    SKY.rose.value = bump(night, 0.62, 0.8) * (1 - bump(night, 0.86, 0.97)) * (1 - m.haze) * (1 - m.rain);
    SKY.bank.value = 0.003 * bump(night, 0.2, 0.4) + bump(night, 0.5, 0.85) * (0.015 * Math.min(0.4, m.haze) + 0.015 * SKY.rose.value);
    dust.copy(DUST_DUSK).lerp(DUST_NIGHT, Math.max(G.street.value, MathUtils.smoothstep(night, 0.7, 0.95))).lerp(DUST_DAY, 1 - night).multiplyScalar(mean);
    horizon.lerp(dust, thick * 0.85);
    zenith.lerp(dust.multiply(ASH), thick * 0.8);

    const day = MathUtils.clamp((h - 5.6) / (20.15 - 5.6), -0.3, 1.3);
    const sunEl = day < 0 || day > 1 ? -0.9 * (day < 0 ? -day : day - 1) : 0.84 * Math.sin(day * Math.PI) ** (day < 0.5 ? 0.8 : 1);
    // It crosses the usual views from the side in the morning and stands behind the city by evening.
    const sunAz = 0.85 + 2.75 * Math.max(0, day) ** 1.25 + SETTING * MathUtils.smoothstep(day, 0.76, 0.88);
    aim(SKY.sunPos.value, sunEl, sunAz);
    const dark = ((h - 19.4 + 24) % 24) / 10.9;
    aim(SKY.moonPos.value, dark < 1.08 ? 0.76 * Math.sin(dark * Math.PI * 0.94) : -0.4, 3.25 + dark * 1.1);
    const sunUp = h > SUN_UP && h < SUN_DOWN;
    if (sunUp) aim(G.sunDir.value, Math.max(0.13, sunEl), sunAz);
    else G.sunDir.value.copy(SKY.moonPos.value);
    // Fade across the hand-over so shadows never swing.
    const hand = Math.min(bump(Math.abs(h - SUN_UP), 0.02, 0.5), bump(Math.abs(h - SUN_DOWN), 0.02, 0.5));
    sun.multiplyScalar(hand);

    SKY.moon.value = bump(G.night.value, 0.55, 0.95) * (sunUp && h < 12 ? 0.2 : 1) * (1 - m.gloom * 0.5);
    SKY.stars.value = bump(night, 0.8, 1) * (1 - m.haze * 0.7) * (1 - m.gloom);
    SKY.shade.value.copy(horizon).lerp(zenith, 0.55 * bump(glow.r, 0.1, 0.6));
    SKY.sunDisc.value.copy(sun).multiplyScalar(sunUp ? 9 : 0);
    G.fogColor.value.copy(horizon).lerp(zenith, 0.3 - m.haze * 0.15).multiplyScalar(0.92);
  }

  private wind(dt: number): void {
    const t = this.time;
    const gust = 1 + 0.35 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1) + 0.25 * Math.sin(t * 1.3) * Math.sin(t * 0.71);
    const heading = 0.35 + 0.25 * Math.sin(t * 0.05);
    const v = this.mood.wind * gust;
    G.wind.value.set(Math.cos(heading) * v, Math.sin(heading) * v);
    SKY.drift.value.addScaledVector(G.wind.value, Math.min(dt, 0.1));
  }

  private lightning(dt: number, settle: boolean): void {
    this.strikeAge += Math.min(dt, 0.1);
    if (this.weather === 'storm' && !settle && (this.nextStrike -= dt) <= 0) {
      const r = Math.random;
      this.nextStrike = 3 + r() ** 2 * 11;
      this.strikeAge = 0;
      this.strikeSeed = r();
      const az = r() * Math.PI * 2;
      const d = 520 + r() * 1500;
      SKY.strike.value.set(Math.sin(az) * d, 440, Math.cos(az) * d);
      this.onLightning?.(SKY.strike.value.x, 120, SKY.strike.value.z, 1 - (d - 520) / 1900);
    }
    // Return strokes: one leader, one or two re-strikes, a dying flicker.
    const s = this.strikeSeed;
    const pulse = (at: number, size: number, fade: number) => {
      const x = this.strikeAge - at;
      return x < 0 ? 0 : size * Math.min(1, x * 60) * Math.exp(-x * fade);
    };
    const f = pulse(0, 0.7, 26) + pulse(0.09 + s * 0.07, 1, 13) + (s > 0.45 ? pulse(0.3 + s * 0.12, 0.75, 9) : 0);
    G.flash.value = f < 1e-3 ? 0 : Math.min(1, f);
  }
}

const slate = new Color();
const dust = new Color();
const DUST_DAY = new Color(1.75, 1.2, 0.72);
const DUST_DUSK = new Color(8.5, 3, 0.62);
const DUST_NIGHT = new Color(3.4, 2.1, 1.35);
/** Dust overhead, away from the lights below it. */
const ASH = new Color(0.4, 0.62, 1);
const CITY_HAZE = new Color(0.05, 0.036, 0.029);
