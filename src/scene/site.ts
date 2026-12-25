import type { BurstKind, Engine, Loose, Vec } from '../engine';
import { type Edit, FLOOR_H, footprint, type Grid, levelBase, levelTop, type Town } from '../model';

/** Rooms of one stroke that get a scaffold of their own, and that leave rubble. */
const DRESSED = 16;
/** Platforms, or five times as many rooms, whose dust and water are complete. In larger strokes each has less. */
const FULL = 5;
/** Seconds after a room begins to rise when its scaffold comes away. */
const STRIKE = 0.6;
const TUBE = 0.045;
const SPARK = 0xffa050;

interface Splash {
  at: number;
  x: number;
  z: number;
  strength: number;
}

const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** What happens around rooms that go up or come down: scaffolds, water running off, sparks and rubble. */
export class Site {
  private clock = 0;
  private splashes: Splash[] = [];
  /** Of its particles that every room of a stroke gets. */
  private share = 1;
  private readonly grid: Grid;

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
  ) {
    this.grid = town.grid;
  }

  /** `delay` says how many seconds a room waits before it rises. */
  work(edits: readonly Edit[], delay: (e: Edit) => number): void {
    const loose: Loose[] = [];
    this.share = Math.min(1, FULL / edits.reduce((n, e) => n + (e.level ? 0.2 : 1), 0));
    edits.forEach((e, i) => {
      const x = this.grid.centers[e.cell * 2]!;
      const z = this.grid.centers[e.cell * 2 + 1]!;
      const wait = delay(e);
      if (!e.to) this.wreck(e, x, z, loose, i < DRESSED);
      else if (e.level === 0) this.surface(x, z, wait);
      else {
        this.burst('dust', x, levelBase(e.level), z, 0, wait);
        if (i < DRESSED) this.strike(e, x, z, wait, loose);
      }
    });
    this.engine.weather.tumble(loose);
  }

  update(dt: number): void {
    this.clock += dt;
    if (!this.splashes.length) return;
    this.splashes = this.splashes.filter((s) => {
      if (s.at > this.clock) return true;
      this.engine.water.splash(s.x, s.z, s.strength);
      return false;
    });
  }

  private burst(kind: BurstKind, x: number, y: number, z: number, color: number, delay = 0): void {
    this.engine.weather.burst(kind, x, y, z, color, delay, 0, this.share);
  }

  /** A platform breaks through the sea, and the sea runs off it. */
  private surface(x: number, z: number, wait: number): void {
    this.splashes.push({ at: this.clock + wait, x, z, strength: 1.2 });
    this.burst('spray', x, 0.2, z, 0, wait + 0.1);
    this.burst('pour', x, levelTop(0) - 0.1, z, 0, wait + 0.3);
    this.burst('pour', x, levelTop(0) - 0.5, z, 0, wait + 0.45);
    for (let k = 0; k < 6; k++) {
      const a = between(0, 6.28);
      this.splashes.push({ at: this.clock + wait + between(0.5, 1.4), x: x + Math.cos(a) * 3.6, z: z + Math.sin(a) * 3.6, strength: 0.25 });
    }
  }

  /** The scaffold around a new room comes away, tube by tube from the top. */
  private strike(e: Edit, x: number, z: number, wait: number, out: Loose[]): void {
    const f = footprint(this.town, e.cell, e.level);
    const y0 = levelBase(e.level);
    const y1 = y0 + FLOOR_H + 0.5;
    const corner = (k: number, y: number): Vec => {
      const [px, pz] = [f[(k % 4) * 2]!, f[(k % 4) * 2 + 1]!];
      const far = 1 + 0.35 / Math.hypot(px - x, pz - z);
      return [x + (px - x) * far, y, z + (pz - z) * far];
    };
    const tube = (a: Vec, b: Vec, after: number) => {
      const [dx, dz] = [(a[0] + b[0]) / 2 - x, (a[2] + b[2]) / 2 - z];
      const d = Math.hypot(dx, dz);
      const push = between(1.1, 2.6);
      const release = wait + STRIKE + after + between(0, 0.12);
      const speed: Vec = [(dx / d) * push, between(-0.2, 1), (dz / d) * push];
      out.push({ a, b, radius: TUBE, speed, release, steel: true });
      this.drop([x + dx, (a[1] + b[1]) / 2, z + dz], speed, release, 0.15);
    };
    for (let k = 0; k < 4; k++) {
      tube(corner(k, y1), corner(k + 1, y1), 0);
      tube(corner(k, y0 + 1.6), corner(k + 1, y0 + 1.6), 0.16);
      tube(corner(k, k % 2 ? y0 : y1), corner(k + 1, k % 2 ? y1 : y0), 0.08);
      tube(corner(k, y0), corner(k, y1 + 0.4), 0.24);
    }
    for (const k of [0, 2]) {
      const [sx, sy, sz] = corner(k + Math.floor(between(0, 2)), y1);
      this.burst('sparks', sx, sy, sz, SPARK, wait + STRIKE - 0.25 + k * 0.09);
    }
  }

  private wreck(e: Edit, x: number, z: number, out: Loose[], rubble: boolean): void {
    const { water } = this.engine;
    const y0 = Math.max(0, levelBase(e.level));
    this.burst('dust', x, y0, z, 0);
    if (e.level === 0) {
      water.splash(x, z, 1.4);
      this.burst('spray', x, 0.2, z, 0);
    } else {
      this.burst('dust', x, y0 + 1.8, z, 0, 0.06);
      this.burst('sparks', x + between(-2, 2), y0 + 2.4, z + between(-2, 2), SPARK);
      this.burst('sparks', x + between(-2, 2), y0 + 1.2, z + between(-2, 2), SPARK, 0.12);
    }
    if (!rubble) return;
    for (let i = 0; i < 26; i++) {
      const steel = i % 5 === 0;
      const a = between(0, 6.28);
      const r = between(0.8, 2.8);
      const at: Vec = [x + Math.cos(a) * r, y0 + between(0.3, e.level ? 3.2 : 1.4), z + Math.sin(a) * r];
      const size = steel ? between(0.8, 2) : between(0.12, 0.55) ** 1.4;
      const speed: Vec = [Math.cos(a) * between(0.6, 3.4), between(-0.5, 2.4), Math.sin(a) * between(0.6, 3.4)];
      out.push({ a: at, b: [at[0] + size * between(-0.4, 0.4), at[1] + size, at[2] + size * between(-0.4, 0.4)], radius: steel ? 0.016 : size * 0.6, speed, release: 0, steel });
      if (i % 3 === 0) this.drop(at, speed, 0, 0.3);
    }
  }

  /** Whatever misses the town lands in the water. */
  private drop([x, y, z]: Vec, [vx, vy, vz]: Vec, release: number, strength: number): void {
    const t = (vy + Math.sqrt(vy * vy + 19.6 * y)) / 9.8;
    const cell = this.grid.cellAt(x + vx * t, z + vz * t);
    if (cell < 0 || this.town.top(cell) < 0) this.splashes.push({ at: this.clock + release + t, x: x + vx * t, z: z + vz * t, strength });
  }
}
