import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Storage3DTexture, StorageTexture3DNode } from 'three/webgpu';
import { Break, float, Fn, If, ivec3, localId, log2, Loop, texture3D, texture3DLoad, textureStore, uvec3, vec3, vec4, workgroupId } from 'three/tsl';
import { finite, type N } from '../nodes';
import { VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';
import { type Jobs, kernel } from './jobs';
import type { Lights } from '../lights/lights';
import { dimmed } from './lightTree';
import { inside, type ProbeField } from './probeField';
import { skyRadiance } from './skylight';
import { EMIT, shares, type VoxelField } from './voxelField';

const LEVELS = 4;
/** Lamps mirror directly in surfaces near them; this much of their glow is left for rays from far away. */
const LAMP_ECHO = 0.5;
/** The same for lamps under a hood, which send little that far up. */
const HOOD_ECHO = 0.06;

/** One mip level of a 3D texture, so a kernel can read a level while writing the next. */
class MipNode extends StorageTexture3DNode {
  constructor(tex: Storage3DTexture, access: 'readOnly' | 'writeOnly', level: number) {
    super(tex);
    (this as N).setAccess(access);
    (this as N).setMipLevel(level);
  }
  getUniformHash(): string {
    const self = this as N;
    return `${self.value.uuid}:${self.access}:${self.mipLevel}`;
  }
}

/** What each voxel looks like from outside: emission plus lit albedo, with opacity and mips. Read by glossy rays. */
export class GlowField {
  private readonly glow = new Storage3DTexture(VOX_X, VOX_Y, VOX_Z);
  readonly kernels: readonly { node: N; groups: number }[];

  constructor(field: VoxelField, probes: ProbeField, lamps: Lights, jobs: Jobs) {
    this.glow.name = 'gi.glow';
    this.glow.type = HalfFloatType;
    this.glow.generateMipmaps = true;
    this.glow.minFilter = LinearMipmapLinearFilter;
    this.glow.magFilter = LinearFilter;

    const light: N = kernel(
      Fn(() => {
        const target: N = new MipNode(this.glow, 'writeOnly', 0);
        const { at } = jobs.read();
        const cell: N = at.mul(8).add(ivec3(localId)).add(ivec3(0, 0, (workgroupId as N).y.mul(4))).toConst();
        const s: N = field.load(cell).toConst();
        const e: N = texture3DLoad(field.emission, cell).toConst();
        const part: N = shares(e.a).toConst();
        const out: N = e.rgb.mul(dimmed(part.x)).mul(part.y.greaterThan(0).select(e.a.lessThan(0).select(float(HOOD_ECHO), float(LAMP_ECHO)), float(1))).mul(EMIT / (VOXEL * VOXEL)).toVar();
        const lit: N = vec3(0).toVar();
        If(s.a.greaterThan(0), () => {
          const n: N = vec3(0).toVar();
          for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
            const o: N = ivec3(x, y, z);
            n.addAssign(vec3(x, y, z).mul(field.load(cell.sub(o).max(ivec3(0))).a.sub(field.load(cell.add(o).min(ivec3(VOX_X - 1, VOX_Y - 1, VOX_Z - 1))).a)));
          }
          const len: N = n.length().toConst();
          If(len.greaterThan(0.1), () => {
            const normal: N = n.div(len).toConst();
            const pos: N = vec3(cell).add(0.5).mul(VOXEL).add(vec3(...VOX_MIN)).add(normal.mul(VOXEL)).toConst();
            lit.assign(lamps.bounce(pos, normal));
            out.addAssign(s.rgb.mul(probes.irradiance(pos, normal).add(probes.sunlight(pos, normal)).add(lit)).mul(s.a));
          });
        });
        textureStore(target, uvec3(cell), finite(vec4(out, s.a)));
        textureStore(probes.lampLight, uvec3(cell), finite(vec4(lit, 1)));
      }),
      [8, 8, 4],
      'gi.glow',
    );
    const mips = Array.from({ length: LEVELS - 1 }, (_, i) => {
      const width = 4 >> i;
      return kernel(
        Fn(() => {
          const source: N = new MipNode(this.glow, 'readOnly', i);
          const target: N = new MipNode(this.glow, 'writeOnly', i + 1);
          const { at } = jobs.read();
          const cell: N = at.mul(width).add(ivec3(localId)).toConst();
          const sum: N = vec4(0).toVar();
          for (let k = 0; k < 8; k++) sum.addAssign(source.load(cell.mul(2).add(ivec3(k & 1, (k >> 1) & 1, k >> 2))));
          textureStore(target, uvec3(cell), sum.div(8));
        }),
        [width, width, width],
        `gi.glowMip${i + 1}`,
      );
    });
    this.kernels = [{ node: light, groups: 2 }, ...mips.map((node) => ({ node, groups: 1 }))];
  }

  /** Glossy radiance along a ray: a cone march that widens with distance and roughness. */
  readonly cone: N = Fn(([pos, dir, roughness]: N[]) => {
    const dims: N = vec3(VOX_X, VOX_Y, VOX_Z);
    const o: N = pos.sub(vec3(...VOX_MIN)).div(VOXEL).toConst();
    const spread: N = roughness.mul(roughness).mul(1.6).clamp(0.06, 1).toConst();
    const t: N = float(1.3).toVar();
    const through: N = float(1).toVar();
    const sum: N = vec3(0).toVar();
    Loop(24, () => {
      const p: N = o.add(dir.mul(t)).toConst();
      const width: N = spread.mul(t).max(1).toConst();
      const k: N = inside(p).toConst();
      If(k.lessThanEqual(0).or(p.y.lessThan(0)).or(through.lessThan(0.03)), () => {
        Break();
      });
      const s: N = texture3D(this.glow, p.div(dims), log2(width).min(LEVELS - 1)).mul(k).toConst();
      sum.addAssign(s.rgb.mul(through).mul(0.85));
      through.mulAssign(s.a.mul(0.85).oneMinus());
      t.addAssign(width.mul(0.85));
    });
    return sum.add(skyRadiance(dir).mul(through));
  }, { pos: 'vec3', dir: 'vec3', roughness: 'float', return: 'vec3' });
}
