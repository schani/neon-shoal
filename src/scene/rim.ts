import { Color, Quaternion, Vector3 } from 'three/webgpu';
import type { Engine, Light, PropRef } from '../engine';
import type { Grid } from '../model';
import { Bulbs, Struts } from './ghost';
import { clamp01, easeInOut } from './rig/smooth';

/** Metres between two buoys, from the last cells out to them, and around the pointer in which they come up. */
const STEP = 8;
const OUT = 1.6;
const NEAR = 26;
const RISE = 0.7;
/** Metres that they lie under water when down, and from the waterline to the lamp. */
const DEEP = 3.4;
const LAMP = 2.02;
/** Size of its light, against a bare bulb. */
const SIZE = 2.6;
const AMBER = new Color(0xffa437);
/** Candela of a lamp, seconds between two flashes, and how far each is behind its neighbour. */
const POWER = 40;
const PERIOD = 2.4;
const LAG = 0.09;

interface Buoy {
  x: number;
  z: number;
  /** 0 below → 1 afloat. */
  up: number;
  lamp: Light;
  prop: PropRef;
}

const spin = new Quaternion();
const lean = new Quaternion();
const axis = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Where the sea ends for builders: lit buoys on a line, which come up when one builds near it. */
export class Rim {
  private readonly buoys: Buoy[];
  private readonly struts: Struts;
  private readonly bulbs: Bulbs;
  private at: { x: number; z: number } | null = null;
  private time = 0;
  private shown = 0;

  constructor(
    private readonly engine: Engine,
    grid: Grid,
  ) {
    this.buoys = outline(grid).map(({ x, z }, i) => ({
      x,
      z,
      up: 0,
      lamp: { kind: 'point', x, y: 0, z, dir: [0, -1, 0], along: [1, 0, 0], r: 0, g: 0, b: 0, range: 12, angle: 1, w: 0.15, h: 0.15, mode: 0, shadow: 0, part: 0 },
      prop: { name: 'buoy', x, y: 0, z, q: [0, 0, 0, 1], scale: 1, stretch: 1, tint: 0xffffff, seed: (i * 0.618) % 1, wear: 0.5 + 0.4 * ((i * 0.382) % 1), glow: 0, mode: 0, part: 0 },
    }));
    this.struts = new Struts(engine, 24);
    this.bulbs = new Bulbs(engine, 24);
  }

  /** Somebody builds here, or nobody anywhere. */
  near(at: { x: number; z: number } | null): void {
    this.at = at;
  }

  update(dt: number): void {
    this.time += dt;
    const { at, struts, bulbs, engine } = this;
    const { water, lights, props } = engine;
    const afloat: PropRef[] = [];
    struts.begin();
    bulbs.begin();
    let most = 0;
    this.buoys.forEach((b, i) => {
      const goal = at && Math.hypot(b.x - at.x, b.z - at.z) < NEAR ? 1 : 0;
      if (!goal && !b.up) return;
      if (goal && !b.up) water.splash(b.x, b.z, 0.5);
      b.up = clamp01(b.up + (goal ? dt : -dt) / RISE);
      if (!b.up) {
        lights.guides.delete(b.lamp);
        return;
      }
      const swell = (dx: number, dz: number) => water.heightAt(b.x + dx, b.z + dz);
      const [n, s, w, e] = [swell(0, -1), swell(0, 1), swell(-1, 0), swell(1, 0)];
      const y = (n + s + w + e) / 4 - DEEP * (1 - easeInOut(b.up));
      // It leans with the slope of the water.
      axis.set((s - n) / 2, 0, (w - e) / 2);
      const slope = axis.length();
      lean.setFromAxisAngle(slope ? axis.divideScalar(slope) : axis.set(1, 0, 0), Math.atan(slope) * 1.4).multiply(spin.setFromAxisAngle(UP, i * 2.4));
      Object.assign(b.prop, { y, q: lean.toArray() });
      afloat.push(b.prop);
      const flash = clamp01(1 - Math.abs((((this.time - i * LAG) % PERIOD) + PERIOD) % PERIOD - 0.5) * 2) ** 2;
      const power = b.up * (0.4 + 0.6 * flash);
      const { x, y: top, z } = axis.set(0, LAMP, 0).applyQuaternion(lean).add(b.prop);
      bulbs.add(x, top, z, AMBER, power, SIZE);
      Object.assign(b.lamp, { x, y: top, z, r: AMBER.r * POWER * power, g: AMBER.g * POWER * power, b: AMBER.b * POWER * power });
      lights.guides.add(b.lamp);
      const next = this.buoys[(i + 1) % this.buoys.length]!;
      if (next.up) struts.add(b.x, 0.12 + swell(0, 0), b.z, next.x, 0.12 + water.heightAt(next.x, next.z), next.z);
      most = Math.max(most, b.up);
    });
    struts.end(AMBER, most);
    bulbs.end();
    if (afloat.length || this.shown) props.set('rim', afloat);
    this.shown = afloat.length;
  }
}

/** Places at even distances along the outer edge of the cells, a little further out. */
export function outline({ cellCount, quads, neighbors, verts }: Grid): { x: number; z: number }[] {
  const after = new Map<number, number>();
  for (let c = 0; c < cellCount; c++) for (let k = 0; k < 4; k++) if (neighbors[c * 4 + k]! < 0) after.set(quads[c * 4 + k]!, quads[c * 4 + ((k + 1) & 3)]!);
  const loop: number[] = [];
  for (let v = after.keys().next().value!; loop.length < after.size; v = after.get(v)!) loop.push(v);
  // Every second corner juts out; the line runs straight past them.
  const line = loop.map((_, i) => {
    let [x, z] = [0, 0];
    for (let j = -1; j <= 1; j++) {
      const v = loop[(i + j + loop.length) % loop.length]! * 2;
      x += verts[v]! / 3;
      z += verts[v + 1]! / 3;
    }
    const r = Math.hypot(x, z);
    return { x: x * (1 + OUT / r), z: z * (1 + OUT / r) };
  });
  const lengths = line.map((p, i) => Math.hypot(line[(i + 1) % line.length]!.x - p.x, line[(i + 1) % line.length]!.z - p.z));
  const whole = lengths.reduce((a, b) => a + b, 0);
  const count = Math.round(whole / STEP);
  const out: { x: number; z: number }[] = [];
  let [i, past] = [0, 0];
  for (let n = 0; n < count; n++) {
    const want = (n * whole) / count;
    while (past + lengths[i]! < want) past += lengths[i++]!;
    const [a, b, t] = [line[i]!, line[(i + 1) % line.length]!, (want - past) / lengths[i]!];
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}
