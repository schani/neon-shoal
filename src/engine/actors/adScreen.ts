import { BufferAttribute, BufferGeometry, type Matrix4, Mesh, MeshStandardNodeMaterial, type Scene } from 'three/webgpu';
import { cameraPosition, cos, float, Fn, fract, hash, max, mix, normalWorld, positionWorld, sin, smoothstep, step, uv, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { AIRSHIP } from './vehicleMeshes';

const F = Fn as N;

/** Slow-moving pictures made of discs, waves and blocks: a koi, a sun over the sea, a winking face, glyph rain. */
const programme: N = F(([p, time]: N[]) => {
  const t: N = time.mul(0.11);
  const turn: N = fract(t);
  const wipe: N = smoothstep(0.93, 1, turn);
  const reel: N = t.floor().mod(4);
  const q: N = p.mul(vec2(3.2, 1)).toVar();
  const col: N = vec3(0).toVar();

  // Koi swimming across deep blue.
  const swim: N = q.x.sub(sin(time.mul(0.5)).mul(1.6));
  const body: N = q.y.add(sin(swim.mul(2.4).sub(time.mul(3))).mul(0.16)).abs();
  const girth: N = smoothstep(1.25, 0.2, swim.abs()).mul(0.42).mul(smoothstep(-1.5, -0.2, swim).add(0.25));
  const koi: N = smoothstep(0.03, -0.03, body.sub(girth));
  const patch: N = step(0.1, sin(swim.mul(5.1)).add(sin(q.y.mul(7).add(1.4))));
  const pond: N = mix(vec3(0.01, 0.05, 0.22), vec3(0.02, 0.35, 0.5), sin(q.x.mul(3).add(time)).mul(sin(q.y.mul(9).sub(time.mul(1.3)))).mul(0.5).add(0.5));
  const fish: N = mix(pond, mix(vec3(1, 0.93, 0.85), vec3(1, 0.16, 0.05), patch), koi);

  // Banded sun setting into a grid of waves.
  const disc: N = smoothstep(0.02, -0.02, q.sub(vec2(0, 0.12)).length().sub(0.72));
  const bands: N = step(q.y.mul(0.5).add(0.32), fract(q.y.mul(6).add(time.mul(0.3))));
  const sun: N = mix(vec3(1, 0.1, 0.5), vec3(1, 0.75, 0.15), q.y.add(0.5));
  const dusk: N = mix(vec3(0.28, 0.02, 0.3), vec3(0.04, 0.02, 0.22), q.y.mul(0.5).add(0.5));
  const swell: N = step(0.86, fract(q.y.mul(q.y).mul(5).add(time.mul(0.25)))).mul(step(q.y, -0.35));
  const sunset: N = mix(dusk, sun, disc.mul(bands.max(step(0.2, q.y)))).add(vec3(0.1, 0.7, 0.9).mul(swell));

  // A face that winks.
  const eye = (x: number, shut: N): N => {
    const d: N = q.sub(vec2(x, 0.18)).mul(vec2(1, mix(float(1), float(6), shut))).length();
    return smoothstep(0.02, -0.02, d.sub(0.23));
  };
  const wink: N = smoothstep(0.9, 0.98, sin(time.mul(1.1)));
  const grin: N = smoothstep(0.05, 0.02, q.y.add(0.52).sub(q.x.mul(q.x).mul(0.42)).abs()).mul(step(q.x.abs(), 0.72));
  const rays: N = step(0, sin(q.y.atan(q.x).mul(14).add(time.mul(0.6))));
  const face: N = mix(mix(vec3(1, 0.72, 0.05), vec3(1, 0.5, 0.02), rays), vec3(0.08, 0.02, 0.05), eye(-0.5, float(0)).max(eye(0.5, wink)).max(grin));

  // Columns of falling glyphs with a bright diagonal.
  const cell: N = vec2(q.x.mul(4), q.y.mul(4).add(time.mul(1.5).mul((hash as N)(q.x.mul(4).floor().add(40)).add(0.4))));
  const ink: N = step(0.45, (hash as N)(cell.mul(3).floor().dot(vec2(17, 131)).add(9000))).mul(step(0.12, fract(cell.x))).mul(step(0.12, fract(cell.y)));
  const sweep: N = smoothstep(0.35, 0, fract(q.x.add(q.y).mul(0.16).sub(time.mul(0.2))).sub(0.5).abs());
  const glyphs: N = mix(vec3(0.0, 0.06, 0.08), mix(vec3(0.05, 0.85, 0.65), vec3(0.95, 0.2, 0.9), sweep), ink);

  col.assign(reel.lessThan(1).select(fish, reel.lessThan(2).select(sunset, reel.lessThan(3).select(face, glyphs))));
  return mix(col, vec3(0.9, 0.95, 1), wipe.mul(step(fract(p.y.mul(8).add(p.x)), wipe)));
});

/** The blimp's two curved LED walls. */
export class AdScreen {
  readonly mesh: Mesh;

  constructor(scene: Scene) {
    const { screen, radius, length } = AIRSHIP;
    const pos: number[] = [];
    const nor: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const nz = 16;
    const ny = 8;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nz; i++) {
          const z = screen.z0 + ((screen.z1 - screen.z0) * i) / nz;
          const y = screen.y0 + ((screen.y1 - screen.y0) * j) / ny;
          const t = z / (length / 2);
          const r = radius * Math.sqrt(1 - t * t) ** 0.82 * (1 - 0.12 * Math.max(0, -t)) + 0.16;
          const x = Math.sqrt(Math.max(0.1, r * r - y * y));
          pos.push(side * x, y, z);
          nor.push((side * x) / r, y / r, 0);
          uvs.push(side > 0 ? 1 - i / nz : i / nz, j / ny);
        }
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nz; i++) {
          const a = base + j * (nz + 1) + i;
          const [b, c, d] = [a + 1, a + nz + 2, a + nz + 1];
          if (side > 0) idx.push(a, c, b, a, d, c);
          else idx.push(a, b, c, a, c, d);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    g.setIndex(idx);

    const m = new MeshStandardNodeMaterial({ roughness: 0.25 });
    m.colorNode = vec3(0.012);
    const dots = vec2(150, 46);
    const at: N = uv();
    const px: N = at.mul(dots);
    const p: N = px.floor().add(0.5).div(dots).mul(2).sub(1);
    // LED dots dissolve into a smooth picture with distance.
    const far: N = smoothstep(20, 70, (cameraPosition as N).sub(positionWorld).length());
    const dot: N = mix(smoothstep(0.5, 0.25, fract(px).sub(0.5).length()).mul(1.7), float(1), far);
    const facing: N = (normalWorld as N).dot((cameraPosition as N).sub(positionWorld).normalize()).clamp(0, 1).pow(0.6);
    const frame: N = max(p.x.abs(), p.y.abs()).lessThan(0.985).select(float(1), float(0));
    const scan: N = cos(at.y.mul(6.28).sub((G.time as N).mul(2.2))).mul(0.06).add(0.94);
    m.emissiveNode = programme(p, G.time).mul(dot).mul(frame).mul(scan).mul(facing).mul(mix(float(1.1), float(2.6), G.night));
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'airship:screen';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    scene.add(this.mesh);
  }

  place(m: Matrix4, visible: boolean): void {
    this.mesh.visible = visible;
    this.mesh.matrix.copy(m);
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
