import { Matrix4 } from 'three/webgpu';
import { AdScreen, airshipGeometry, type Emitter, type Engine, Fleet, G, linear } from '../../engine';
import { attitude, Spring } from './motion';
import type { Chart } from './routes';

const BODY = linear(0xcfd3d6);
const FINS = linear(0xb8324a);
const GLOW = linear(0x46e8ff);

/** The advertising blimp: far out over the water, one lap in a quarter of an hour. */
export class Airship {
  private readonly hull: Fleet;
  private readonly screen: AdScreen;
  private readonly m = new Matrix4();
  private angle = 0.6;
  private presence = 0;
  private readonly radius = new Spring(170);
  private readonly height = new Spring(80);
  private readonly climb = new Spring();

  constructor(
    engine: Engine,
    private readonly chart: Chart,
  ) {
    this.hull = new Fleet(engine.scene, engine.gi, airshipGeometry(), 1, 'airship', true);
    this.screen = new AdScreen(engine.scene, engine.city.core);
  }

  update(dt: number, tier: number, emitters: Emitter[]): void {
    const { chart } = this;
    this.presence = Math.max(0, Math.min(1, this.presence + (tier >= 3 ? dt : -dt) * 0.12));
    this.hull.begin();
    if (this.presence > 0) {
      const r = this.radius.update(Math.max(150, chart.radius * 2.1), dt, 0.3);
      const over = this.height.update(Math.max(60, chart.height * 0.9 + 24), dt, 0.3);
      this.angle += (dt * 1.6) / r;
      const x = chart.cx + Math.cos(this.angle) * r;
      const z = chart.cz + Math.sin(this.angle) * r;
      // Rises over anything tall in its way, long before reaching it.
      let roof = 0;
      for (let i = 0; i < 6; i++) roof = Math.max(roof, chart.roofAt(chart.cx + Math.cos(this.angle + i * 0.1) * r, chart.cz + Math.sin(this.angle + i * 0.1) * r));
      this.climb.update(Math.max(0, roof + 13 - over), dt, 0.35);
      const y = over + this.climb.value + Math.sin(G.time.value * 0.3) * 0.7 + (1 - this.presence) * 90;
      attitude(this.m, x, y, z, Math.atan2(-Math.sin(this.angle), Math.cos(this.angle)), this.climb.velocity * 0.12, -0.05 + 0.02 * Math.sin(G.time.value * 0.23));
      this.hull.add(0, this.m, BODY, FINS, GLOW, 0.3);
      if (G.night.value > 0.3) {
        const k = 26 * G.night.value * this.presence;
        for (const s of [1, -1]) emitters.push({ x: x + Math.cos(this.angle) * 8 * s, y: y - 1, z: z + Math.sin(this.angle) * 8 * s, r: k * 0.5, g: k * 0.35, b: k * 0.7, mode: 0 });
      }
    }
    this.hull.end();
    this.screen.place(this.m, this.presence > 0);
  }
}
