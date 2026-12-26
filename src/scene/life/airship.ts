import { type Engine, G, type Vehicle } from '../../engine';
import type { Airspace } from './airspace';
import { attitude, Spring } from './motion';
import type { Chart } from './routes';

/** Half its width, metres. */
const HALF = 11;

/** The advertising airship: far out over the water, one lap in a quarter of an hour. */
export class Airship {
  private craft: Vehicle | null = null;
  private angle = 0.6;
  private readonly radius = new Spring();
  private eye = 0;
  private readonly height = new Spring(80);
  private readonly climb = new Spring();

  constructor(
    private readonly engine: Engine,
    private readonly chart: Chart,
    private readonly sky: Airspace,
  ) {}

  update(dt: number, tier: number): void {
    const { chart, engine } = this;
    if (tier >= 3) this.craft ??= engine.fleet.add('airship', { seed: 0.3, dirt: 0.8, spin: 1, thrust: 0.5, cabin: 0.8, glow: [0.03, 3, 1.3], paint: [0.04, 0.042, 0.045], paint2: [0.12, 0.03, 0.02] });
    const { craft } = this;
    if (!craft) return;
    craft.presence = Math.max(0, Math.min(1, craft.presence + (tier >= 3 ? dt : -dt) * 0.12));
    if (craft.presence === 0) {
      engine.fleet.remove(craft);
      this.craft = null;
      return;
    }
    // Circles outside the camera's own orbit, never between it and the town; a cut of the camera takes it along at once.
    const eye = Math.hypot(engine.camera.position.x - chart.cx, engine.camera.position.z - chart.cz);
    const lap = Math.max(150, chart.radius * 2.1);
    const wide = eye > lap * 0.5 ? Math.max(lap, eye + 90) : lap;
    if (Math.abs(eye - this.eye) > 40) this.radius.value = wide;
    this.eye = eye;
    const r = this.radius.update(wide, dt, this.radius.value < eye + 60 ? 1.5 : 0.3);
    const over = this.height.update(Math.max(60, chart.height * 0.9 + 24), dt, 0.3);
    this.angle += (dt * 1.6) / r;
    const x = chart.cx + Math.cos(this.angle) * r;
    const z = chart.cz + Math.sin(this.angle) * r;
    // Rises over anything tall in its way, long before reaching it.
    let roof = 0;
    for (let i = 0; i < 6; i++) {
      const at = [chart.cx + Math.cos(this.angle + i * 0.1) * r, chart.cz + Math.sin(this.angle + i * 0.1) * r] as const;
      roof = Math.max(roof, this.sky.over(...at, HALF), engine.farShore.roofAt(...at));
    }
    this.climb.update(Math.max(0, roof + 18 - over), dt, 0.35);
    const y = over + this.climb.value + Math.sin(G.time.value * 0.3) * 0.7 + (1 - craft.presence) * 60;
    attitude(craft.matrix, x, y, z, Math.atan2(-Math.sin(this.angle), Math.cos(this.angle)), this.climb.velocity * 0.12, -0.03 + 0.012 * Math.sin(G.time.value * 0.23));
  }
}
