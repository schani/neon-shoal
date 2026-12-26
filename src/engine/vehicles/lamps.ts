import type { Matrix4 } from 'three/webgpu';
import type { Emitter } from '../geometry/meshWriter';
import { type Light, LIFT, NIT } from '../lights/light';
import type { Lamp, LampKind } from './assets';
import type { Vehicle } from './fleet';

type RGB = readonly [number, number, number];

interface Throw {
  color: RGB;
  /** Candela down the axis, and what a far observer still gets from the side. */
  candela: number;
  side: number;
  /** Half-angle; none for bulbs that shine all round. */
  angle?: number;
  /** Profile of a spot, 1 unless told otherwise; see `Light.core`. */
  core?: number;
  range: number;
  /** Metres from the camera beyond which it lights nothing. */
  far: number;
  /** Share handed to the light volume as well. */
  bounce?: number;
  /** All of a kind as one light. */
  pair?: boolean;
  /** See `Light.room`. */
  room?: boolean;
}

const WHITE: RGB = [1, 0.84, 0.62];
const COLD: RGB = [0.82, 0.93, 1];
const RED: RGB = [1, 0.02, 0.01];

const THROWS: Record<LampKind, Throw> = {
  head: { color: WHITE, candela: 2800, side: 45, angle: 0.4, range: 48, far: 240, pair: true },
  tail: { color: RED, candela: 9, side: 26, range: 4.5, far: 60, pair: true },
  lift: { color: [1, 1, 1], candela: 1400, side: 8, angle: 1.5, core: 0, range: 16, far: 160, bounce: 0.1, pair: true },
  jet: { color: [1, 1, 1], candela: 240, side: 22, range: 8, far: 70, pair: true },
  raft: { color: [1, 1, 1], candela: 1500, side: 0, angle: 1, range: 34, far: 260, bounce: 1 },
  sign: { color: [1, 0.72, 0.4], candela: 26, side: 9, range: 4, far: 45 },
  strobe: { color: [1, 1, 1], candela: 520, side: 60, range: 22, far: 160, bounce: 1 },
  search: { color: COLD, candela: 14000, side: 3, angle: 0.13, range: 60, far: 160 },
  beacon: { color: [1, 0.36, 0.04], candela: 70, side: 130, range: 9, far: 120 },
  work: { color: WHITE, candela: 1500, side: 4, angle: 0.75, range: 18, far: 110, bounce: 1, pair: true },
  cabin: { color: [1, 0.78, 0.5], candela: 70, side: 0, angle: 1.35, range: 6, far: 75, bounce: 1, room: true },
  lantern: { color: [1, 0.55, 0.22], candela: 34, side: 5, range: 7, far: 80, bounce: 1 },
  mast: { color: [1, 0.93, 0.82], candela: 45, side: 9, range: 9, far: 70 },
  port: { color: RED, candela: 16, side: 5, range: 5, far: 45 },
  starboard: { color: [0.02, 1, 0.42], candela: 16, side: 5, range: 5, far: 45 },
  deck: { color: WHITE, candela: 420, side: 5, angle: 1.2, core: 0, range: 14, far: 110, bounce: 1, room: true },
  stern: { color: [1, 0.93, 0.82], candela: 20, side: 5, range: 6, far: 45 },
  beam: { color: COLD, candela: 60000, side: 6, angle: 0.055, range: 130, far: 400 },
  marker: { color: [1, 0.36, 0.04], candela: 0, side: 12, range: 1, far: 0 },
  screen: { color: [0.95, 0.62, 0.5], candela: 0, side: 0, range: 95, far: 400, bounce: 1 },
};
/** Mean brightness of the airship's screens, nits. */
const SCREEN = 260;

/** Xenon: up at once, gone in a blink. `p` within the cycle, seconds. */
const flash = (p: number, at: number): number => (p < at ? 0 : Math.exp((at - p) * 26));

/** Amber beacon, double flash. */
export const beaconAt = (time: number, seed: number): number => {
  const p = (time + seed * 9) % 1.5;
  return Math.min(1, flash(p, 0) + flash(p, 0.19));
};

/** Police strobes: three flashes to the left, three to the right. */
export const strobesAt = (time: number, seed: number): [number, number] => {
  const p = (time + seed * 9) % 0.96;
  const burst = (at: number) => Math.min(1, [0, 0.1, 0.2].reduce((s, d) => s + flash(p, at + d), 0));
  return [burst(0), burst(0.48)];
};

const powerOf = (v: Vehicle, kind: LampKind, left: boolean, time: number): number => {
  switch (kind) {
    case 'tail':
      return v.lamps * 0.35 + v.brake;
    case 'lift':
    case 'jet':
    case 'raft':
      return v.thrust;
    case 'cabin':
      return v.cabin;
    case 'beacon':
      return beaconAt(time, v.seed) * v.lamps;
    case 'strobe':
      return strobesAt(time, v.seed)[left ? 1 : 0] * v.alarm;
    default:
      return v.lamps;
  }
};

const tint = (v: Vehicle, kind: LampKind, lamp: Lamp, left: boolean): RGB => {
  if (kind === 'lift' || kind === 'jet' || kind === 'raft') return v.glow;
  if (kind === 'strobe') return left ? RED : [0.05, 0.14, 1];
  return lamp.colour ?? THROWS[kind].color;
};

export const place = ({ elements: e }: Matrix4, [x, y, z]: RGB, w: 0 | 1): [number, number, number] => [
  e[0]! * x + e[4]! * y + e[8]! * z + e[12]! * w,
  e[1]! * x + e[5]! * y + e[9]! * z + e[13]! * w,
  e[2]! * x + e[6]! * y + e[10]! * z + e[14]! * w,
];

/** Pairs of a kind that count as one light. */
export function paired(lamps: readonly Lamp[]): { lamp: Lamp; count: number }[] {
  const out: { lamp: Lamp; count: number }[] = [];
  const seen = new Set<LampKind>();
  for (const lamp of lamps) {
    if (!THROWS[lamp.kind].pair) {
      out.push({ lamp, count: 1 });
      continue;
    }
    if (seen.has(lamp.kind)) continue;
    seen.add(lamp.kind);
    const all = lamps.filter((l) => l.kind === lamp.kind);
    const mean = (pick: (l: Lamp) => RGB): RGB => [0, 1, 2].map((c) => all.reduce((s, l) => s + pick(l)[c]!, 0) / all.length) as unknown as RGB;
    const dir = mean((l) => l.dir);
    const length = Math.hypot(...dir) || 1;
    out.push({ lamp: { ...lamp, at: mean((l) => l.at), dir: [dir[0] / length, dir[1] / length, dir[2] / length] }, count: all.length });
  }
  return out;
}

/** What one vehicle throws on its surroundings, `away` metres from the camera. */
export function throwLight(v: Vehicle, lamps: readonly { lamp: Lamp; count: number }[], away: number, time: number, night: number, lights: Light[], emitters: Emitter[]): void {
  for (const { lamp, count } of lamps) {
    const t = THROWS[lamp.kind];
    if (away > t.far) continue;
    const left = lamp.at[0] > 0;
    const power = powerOf(v, lamp.kind, left, time) * v.presence * night;
    if (power < 0.02) continue;
    const [r, g, b] = tint(v, lamp.kind, lamp, left);
    const [x, y, z] = place(v.matrix, lamp.at, 1);
    const dir = place(v.matrix, lamp.dir, 0);
    const screen = lamp.kind === 'screen';
    const k = (screen ? SCREEN : t.candela * count) * power;
    lights.push({
      kind: screen ? 'rect' : t.angle ? 'spot' : 'point', x: x + dir[0] * 0.12, y: y + dir[1] * 0.12, z: z + dir[2] * 0.12, dir, along: place(v.matrix, screen ? [0, 0, 1] : [1, 0, 0], 0), r: r * k, g: g * k, b: b * k, range: t.range, angle: lamp.angle ?? t.angle ?? Math.PI, core: lamp.core ?? t.core ?? 1,
      w: screen ? lamp.wide! : lamp.r * 2, h: lamp.r * 2, mode: 0, shadow: 0, part: 0, room: t.room,
    });
    if (!t.bounce) continue;
    const share = screen ? (lamp.wide! * lamp.r) / 2 : t.angle ? (1 - Math.cos(t.angle)) / 2 : 1;
    const e = NIT * LIFT * k * share * t.bounce;
    emitters.push({ x: x + dir[0], y: y + dir[1], z: z + dir[2], r: r * e, g: g * e, b: b * e, mode: 0 });
  }
}

/** Candela that the eye at a place gets from one lamp, with its colour; for lamps too far off to have a shape. */
export function seenFrom(v: Vehicle, lamp: Lamp, eye: RGB, time: number, out: { x: number; y: number; z: number; r: number; g: number; b: number }): boolean {
  const t = THROWS[lamp.kind];
  const left = lamp.at[0] > 0;
  const power = powerOf(v, lamp.kind, left, time) * v.presence;
  if (!t.side || power < 0.01) return false;
  const [x, y, z] = place(v.matrix, lamp.at, 1);
  const d = [eye[0] - x, eye[1] - y, eye[2] - z] as const;
  const l = Math.hypot(...d) || 1;
  const dir = place(v.matrix, lamp.dir, 0);
  const facing = (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2]) / l;
  const sunk = t.angle || lamp.kind === 'tail' || lamp.kind === 'jet';
  // Lamps set into the body are hidden from behind; the glow under a craft spreads round it.
  const shown = lamp.kind !== 'lift' && sunk ? Math.max(0, Math.min(1, facing * 4)) : 1;
  const k = (t.side + (t.angle ? 0.05 * t.candela * Math.max(0, facing) ** (4 / (t.angle * t.angle)) : 0)) * power * shown;
  if (k < 0.02) return false;
  const [r, g, b] = tint(v, lamp.kind, lamp, left);
  const clear = sunk ? 0.1 : 0;
  Object.assign(out, { x: x + dir[0] * clear, y: y + dir[1] * clear, z: z + dir[2] * clear, r: r * k, g: g * k, b: b * k });
  return true;
}
