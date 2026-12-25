import { type BufferGeometry, Color, CylinderGeometry, Group, Mesh, RingGeometry, type StorageTexture } from 'three/webgpu';
import { float, Fn, normalWorld, select, smoothstep, uniform, uv, vec2 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { hash21 } from '../sky/noise';
import { hologram, solidify } from './hologram';

const F = Fn as N;

/** Slow rings of glyphs and ticks around a mast. Drawn at unit scale around the origin, y up. */
export class Halo {
  readonly group = new Group();
  readonly presence: N = (uniform as N)(0);
  private readonly spins: { mesh: Mesh; speed: number }[] = [];

  constructor(fog: Fog, noise: StorageTexture, radius: number, hue: number, hue2: number) {
    const tone: N = (uniform as N)(new Color(hue));
    const tone2: N = (uniform as N)(new Color(hue2));
    const ring = (geometry: BufferGeometry, y: number, speed: number, tilt: number, color: N, detail: N, gain: number, tall = true) => {
      const m = hologram(fog, noise, { color, rim: color.mul(0), detail, normal: normalWorld, presence: this.presence, fill: 0.05, softness: 0.8, gain });
      const mesh = new Mesh(geometry, m);
      mesh.position.y = y;
      mesh.rotation.x = tilt;
      mesh.layers.enable(LAYER_REFLECT);
      mesh.name = 'holo:halo';
      if (tall) solidify(mesh);
      this.group.add(mesh);
      this.spins.push({ mesh, speed });
    };
    const band = (r: number, h: number) => new CylinderGeometry(r, r, h, 96, 1, true);
    // Ring one: a line of glyphs, each cell a 3 × 5 pattern that is redrawn every few seconds.
    const cells = Math.round(radius * 7);
    const glyphs: N = F(() => {
      const q: N = (uv() as N).mul(vec2(cells, 1));
      const cell: N = q.x.floor().toVar();
      const word: N = hash21(vec2(cell.div(6).floor(), 5)).greaterThan(0.25);
      const p: N = vec2(q.x.fract().mul(4), q.y.sub(0.2).div(0.6).mul(5)).toVar();
      const era: N = G.time.mul(0.3).add(hash21(vec2(cell, 9)).mul(9)).floor();
      const on: N = hash21(p.floor().add(vec2(cell.mul(13), era.mul(7)))).greaterThan(0.45);
      const inside: N = p.x.lessThan(3).and(p.y.greaterThan(0)).and(p.y.lessThan(5));
      const rail: N = smoothstep(0.045, 0.02, (uv() as N).y.sub(0.5).abs().sub(0.46).abs());
      return select(word.and(inside).and(on), float(1), float(0)).add(rail);
    })();
    ring(band(radius, 1.7), 0, 0.09, 0, tone, glyphs, 1.5);
    const ticks: N = F(() => {
      const a: N = (uv() as N).x.mul(72);
      const long: N = a.floor().mod(6).lessThan(0.5);
      return smoothstep(0.12, 0.06, a.fract().sub(0.5).abs()).mul(select(long, float(1), smoothstep(0.4, 0.45, (uv() as N).y)));
    })();
    ring(band(radius * 1.16, 0.7), -0.5, -0.05, 0.06, tone2, ticks, 1.3);
    const arcs: N = F(() => {
      const a: N = (uv() as N).x.mul(5);
      return smoothstep(0, 0.02, a.fract()).mul(smoothstep(0.72, 0.7, a.fract()));
    })();
    ring(band(radius * 0.82, 0.16), 1.4, 0.21, -0.05, tone, arcs, 1.8);
    const disc: N = F(() => {
      const p: N = (uv() as N).sub(0.5).mul(2);
      const r: N = p.length();
      const angle: N = p.y.atan(p.x.add(1e-5));
      const sweep: N = angle.div(6.2832).add(0.5).sub(G.time.mul(0.08)).fract();
      return sweep.pow(6).mul(0.5).add(smoothstep(0.015, 0.004, r.mul(4).fract().sub(0.5).abs()).mul(0.35));
    })();
    ring(new RingGeometry(radius * 0.3, radius * 0.98, 64, 1).rotateX(-Math.PI / 2), -0.1, 0, 0, tone, disc, 0.5, false);
  }

  update(dt: number): void {
    for (const s of this.spins) s.mesh.rotation.y += s.speed * dt;
  }

  dispose(): void {
    for (const { mesh } of this.spins) {
      mesh.geometry.dispose();
      (mesh.material as { dispose(): void }).dispose();
    }
  }
}
