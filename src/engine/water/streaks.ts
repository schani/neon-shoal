import { type PerspectiveCamera, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import { storage } from 'three/tsl';
import { G } from '../globals';
import type { Light } from '../lights/light';
import type { Lights } from '../lights/lights';
import { STREAK_CELL, STREAK_CELLS, STREAK_LAMPS, STREAK_LONGEST, STREAK_REACH, STREAK_SPAN } from '../lights/lamps.wgsl';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';
import type { Shore } from './shore';

/** Lamps that hang lower than this, and no further from the water than that, in metres, draw a streak on it. */
const HIGH = 9;
const NEAR = 6;
/** How far the eye may move, as a share of its height, before the streaks of the lamps on land are laid out again; in the plane this share of a cell at least. */
const STEP = 0.05;
const AMBLE = 1 / 8;
/** Places in a cell kept for boats. */
const SPARE = 2;

/**
 * The broken streak under every bulb near the water. The mirror cannot draw it: it does not know how close a lamp is, and spreads it over ten
 * times the water. A map of the sea holds, for the eye of this frame, the lamps whose streaks cross each cell.
 */
export class Streaks {
  private readonly map = new StorageBufferAttribute(new Uint32Array((STREAK_CELLS ** 2 * (STREAK_LAMPS + 1)) / 2), 1);
  private readonly slots = new Uint16Array(this.map.array.buffer);
  private readonly cells: N = (storage(this.map, 'uint') as N).toReadOnly();
  /** The same for the lamps on land alone. */
  private readonly landed = new Uint16Array(this.slots.length);
  private readonly eye = new Vector3(Infinity);
  private still: Light[] = [];
  private known = -1;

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
    const { lights, shore, slots } = this;
    const near = (l: Light) => (l.kind === 'point' || l.kind === 'spot') && l.y > 0.2 && l.y < HIGH && shore.near(l.x, l.z, NEAR);
    const now = lights.version + shore.version;
    const fresh = now !== this.known;
    if (fresh) {
      this.known = now;
      this.still = lights.still().filter(near).sort((a, b) => strength(b) - strength(a));
    }
    if (G.night.value < 0.1) {
      slots.fill(0);
    } else {
      const { x, y, z } = this.camera.position;
      const step = this.eye.y * STEP;
      if (fresh || Math.abs(y - this.eye.y) > step || Math.hypot(x - this.eye.x, z - this.eye.z) > Math.max(step, STREAK_CELL * AMBLE)) {
        this.eye.copy(this.camera.position);
        slots.fill(0);
        for (const l of this.still) this.draw(l, STREAK_LAMPS - SPARE);
        this.landed.set(slots);
      }
      slots.set(this.landed);
      for (const l of lights.moving().filter(near)) this.draw(l, STREAK_LAMPS);
    }
    this.map.needsUpdate = true;
  }

  /** Enter a lamp in every cell between it and the eye where waves may lean the right way. */
  private draw(l: Light, most: number): void {
    const { x, y, z } = this.camera.position;
    const id = this.lights.id(l);
    const far = Math.hypot(x - l.x, z - l.z);
    const low = Math.max(0.02, y / Math.max(far, 0.1));
    const [dx, dz] = [(x - l.x) / Math.max(far, 0.1), (z - l.z) / Math.max(far, 0.1)];
    // Waves lean this far and throw a ray off by twice that.
    const lean = 0.24 + SKY.swell.value * 0.3;
    const to = Math.min((STREAK_REACH * l.y) / low, far, STREAK_LONGEST);
    const level = y / Math.hypot(far, y);
    for (let s = Math.min(to, l.y / Math.tan(Math.min(1.4, Math.atan(low) + lean * 2))); ; s += STREAK_CELL / 2) {
      const along = Math.min(s, to);
      const half = (l.y + along * level) * lean;
      const n = Math.ceil(half / STREAK_CELL);
      for (let i = -n; i <= n; i++) this.enter(id, most, l.x + dx * along + (dz * half * i) / n, l.z + dz * along - (dx * half * i) / n);
      if (s >= to) return;
    }
  }

  private enter(id: number, most: number, x: number, z: number): void {
    const [i, j] = [Math.floor((x + STREAK_SPAN / 2) / STREAK_CELL), Math.floor((z + STREAK_SPAN / 2) / STREAK_CELL)];
    if (i < 0 || j < 0 || i >= STREAK_CELLS || j >= STREAK_CELLS) return;
    const { slots } = this;
    const at = (j * STREAK_CELLS + i) * (STREAK_LAMPS + 1);
    const n = slots[at]!;
    if (n >= most || (n && slots[at + n] === id)) return;
    slots[at] = n + 1;
    slots[at + n + 1] = id;
  }
}

/** How bright a lamp is where its streak lies. */
const strength = (l: Light): number => (l.r + l.g + l.b) / l.y ** 2;
