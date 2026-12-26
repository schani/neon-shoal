import { MathUtils, type PerspectiveCamera, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import { storage } from 'three/tsl';
import { G } from '../globals';
import type { Light } from '../lights/light';
import type { Lights } from '../lights/lights';
import { STREAK_CELL, STREAK_CELLS, STREAK_ID, STREAK_LAMPS, STREAK_LONGEST, STREAK_REACH, STREAK_SPAN, STREAK_WEIGHTS } from '../lights/lamps.wgsl';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';
import type { Shore } from './shore';

/** Lamps that hang lower than this, and no further from the water than that, in metres, draw a streak on it. */
const HIGH = 9;
const NEAR = 6;
/** How far the eye may move, as a share of its height, before the streaks of the lamps on land are laid out again; in the plane this share of a cell at least. */
const STEP = 0.05;
const AMBLE = 1 / 8;
/** Lamps that light the water below them with less than this many lux draw nothing worth seeing, nor does any lamp where it sends less than the second. */
const FAINT = [1.5, 0.05] as const;

/**
 * The broken streak under every bulb near the water. The mirror cannot draw it: it does not know how close a lamp is, and spreads it over ten
 * times the water. A map of the sea holds, for the eye of this frame, the lamps whose streaks cross each cell.
 */
export class Streaks {
  private readonly map = new StorageBufferAttribute(new Uint32Array((STREAK_CELLS ** 2 * (STREAK_LAMPS + 1)) / 2), 1);
  private readonly slots = new Uint16Array(this.map.array.buffer);
  private readonly cells: N = (storage(this.map, 'uint') as N).toReadOnly();
  /** How bright each lamp in the map is there. */
  private readonly power = new Float32Array(this.slots.length);
  /** How bright the brightest lamp is that found no room in each cell. */
  private readonly spilt = new Float32Array(STREAK_CELLS ** 2);
  /** The same three for the lamps on land alone. */
  private readonly landed = [new Uint16Array(this.slots.length), new Float32Array(this.slots.length), new Float32Array(this.spilt.length)] as const;
  private readonly eye = new Vector3(Infinity);
  private still: Light[] = [];
  private ids: number[] = [];
  private known = -1;
  /** Other lamps than those laid out hang near the water. */
  private stale = true;

  constructor(
    private readonly lights: Lights,
    private readonly shore: Shore,
    private readonly camera: PerspectiveCamera,
  ) {}

  /** Shader: radiance of the streaks at a point of the sea. `slope`: of the waves seen there. `variance`: of the slopes too fine to see. */
  at(position: N, view: N, slope: N, variance: N): N {
    return this.lights.streaks(position, view, slope, variance, this.cells);
  }

  update(): void {
    const { lights, shore, slots, power, spilt, landed } = this;
    const near = (l: Light) => (l.kind === 'point' || l.kind === 'spot') && !l.room && l.y > 0.2 && l.y < HIGH && strength(l) / l.y ** 2 > FAINT[0] && shore.near(l.x, l.z, NEAR);
    const now = lights.version + shore.version;
    if (now !== this.known) {
      this.known = now;
      const still = lights.still().filter(near);
      const ids = still.map((l) => lights.id(l));
      this.stale ||= still.length !== this.still.length || still.some((l, i) => l !== this.still[i] || ids[i] !== this.ids[i]);
      this.still = still;
      this.ids = ids;
    }
    if (G.night.value < 0.1) {
      slots.fill(0);
    } else {
      const { x, y, z } = this.camera.position;
      const step = this.eye.y * STEP;
      if (this.stale || Math.abs(y - this.eye.y) > step || Math.hypot(x - this.eye.x, z - this.eye.z) > Math.max(step, STREAK_CELL * AMBLE)) {
        this.stale = false;
        this.eye.copy(this.camera.position);
        slots.fill(0);
        spilt.fill(0);
        for (const l of this.still) this.draw(l);
        landed[0].set(slots);
        landed[1].set(power);
        landed[2].set(spilt);
      }
      slots.set(landed[0]);
      power.set(landed[1]);
      spilt.set(landed[2]);
      for (const l of lights.moving().filter(near)) this.draw(l);
      this.fade();
    }
    this.map.needsUpdate = true;
  }

  /** Enter a lamp in every cell between it and the eye where waves may lean the right way. */
  private draw(l: Light): void {
    const { x, y, z } = this.camera.position;
    const id = this.lights.id(l);
    const far = Math.sqrt((x - l.x) ** 2 + (z - l.z) ** 2);
    const low = Math.max(0.02, y / Math.max(far, 0.1));
    const dx = (x - l.x) / Math.max(far, 0.1);
    const dz = (z - l.z) / Math.max(far, 0.1);
    // Waves lean this far and throw a ray off by twice that.
    const lean = 0.24 + SKY.swell.value * 0.3;
    const all = strength(l);
    const to = Math.min((STREAK_REACH * l.y) / low, far, STREAK_LONGEST);
    const level = y / Math.sqrt(far * far + y * y);
    for (let s = Math.min(to, l.y / Math.tan(Math.min(1.4, Math.atan(low) + lean * 2))); ; s += STREAK_CELL / 2) {
      const along = Math.min(s, to);
      const half = (l.y + along * level) * lean * 1.5;
      const n = Math.ceil(half / STREAK_CELL);
      const here = (all / (along ** 2 + l.y ** 2)) * Math.exp(-0.5 * ((Math.atan2(l.y, along) - Math.atan(low)) / lean) ** 2);
      // As bright as at the cell's near side.
      for (let i = -n; i <= n && here > FAINT[1]; i++) this.enter(id, here * Math.exp(-4.5 * Math.max(0, Math.abs(i / n) - STREAK_CELL / 2 / half) ** 2), l.x + dx * along + (dz * half * i) / n, l.z + dz * along - (dx * half * i) / n);
      if (s >= to) return;
    }
  }

  /** Give each lamp its weight. Where a cell was too small, those that barely found room are faint, so no streak ends at its border. */
  private fade(): void {
    const { slots, power, spilt } = this;
    for (let c = 0; c < spilt.length; c++) {
      const at = c * (STREAK_LAMPS + 1);
      for (let k = at + slots[at]!; k > at; k--) slots[k]! |= Math.round((1 - spilt[c]! / power[k]!) * STREAK_WEIGHTS) << STREAK_ID;
    }
  }

  /** Of too many lamps in a cell the brightest stay. */
  private enter(id: number, power: number, x: number, z: number): void {
    const i = Math.floor((x + STREAK_SPAN / 2) / STREAK_CELL);
    const j = Math.floor((z + STREAK_SPAN / 2) / STREAK_CELL);
    if (i < 0 || j < 0 || i >= STREAK_CELLS || j >= STREAK_CELLS) return;
    const { slots, power: powers, spilt } = this;
    const c = j * STREAK_CELLS + i;
    const at = c * (STREAK_LAMPS + 1);
    const n = slots[at]!;
    let to = at + 1;
    for (let k = at + 1; k <= at + n; k++) {
      if (slots[k] === id) {
        powers[k] = Math.max(powers[k]!, power);
        return;
      }
      if (powers[k]! < powers[to]!) to = k;
    }
    if (n < STREAK_LAMPS) {
      slots[at] = n + 1;
      to = at + n + 1;
    } else {
      spilt[c] = Math.max(spilt[c]!, Math.min(powers[to]!, power));
      if (powers[to]! >= power) return;
    }
    slots[to] = id;
    powers[to] = power;
  }
}

/** What a lamp sends across the water. A hood hides the bulb. */
const strength = (l: Light): number => (l.r + l.g + l.b) * (l.kind === 'spot' ? 0.62 - 0.6 * MathUtils.smoothstep(Math.cos(l.angle), 0.32, 0.42) : 1);
