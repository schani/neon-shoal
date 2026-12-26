import { StorageBufferAttribute } from 'three/webgpu';
import { exp2, float, Fn, If, ivec3, localId, Loop, mix, storage, texture3DLoad, vec2, vec3, vec4 } from 'three/tsl';
import { DROWNED, DUSK, G } from '../globals';
import { TINTED } from '../lights/light';
import type { N } from '../nodes';
import { PROBE_COUNT, VOXEL } from './grid';
import { brickIndex, type Jobs, kernel } from './jobs';
import { EMIT, shares, type VoxelField } from './voxelField';

/** Metres beyond which emitters fade out. */
export const RANGE = 52;
/** Emitters are treated as spheres of this radius, squared: probes cannot resolve anything smaller. */
const SOFT = 2;
/** Coloured light halves over this many metres on top of its spread, or a few tubes would dye the whole street. */
const TINGE = 3;

/** Clusters 3, 6, 12 and 24 m wide. First index of each level. */
const FIRST = [0, PROBE_COUNT, PROBE_COUNT + PROBE_COUNT / 8, PROBE_COUNT + PROBE_COUNT / 8 + PROBE_COUNT / 64] as const;
const TOTAL = FIRST[3] + PROBE_COUNT / 512;
type Level = 0 | 1 | 2 | 3;

/** Emitter strength at the current time of day, given the share that ignores it. */
export const dimmed = (fixed: N): N => {
  const on: N = (G.night as N).smoothstep(...DUSK);
  return mix(float(DROWNED), mix(G.night, float(1), fixed), on);
};

/**
 * All emitters as a tree of clusters. A point sums near clusters finely and far ones coarsely, each with
 * one shadow ray, so thousands of lights cost a fixed amount and add no noise.
 */
export class LightTree {
  /** Two vec4 per cluster: colour at full night with the fixed share, then the centre in voxel units with the reach of direct light. */
  private readonly attr = new StorageBufferAttribute(TOTAL * 2, 4);
  /** Rebuild the clusters of the first jobs in the list, fine to coarse. */
  readonly kernels: readonly N[];

  constructor(
    private readonly field: VoxelField,
    jobs: Jobs,
  ) {
    const build = (level: Level): N => {
      const width = Math.max(1, 4 >> level);
      return kernel(
        Fn(() => {
          const out: N = storage(this.attr, 'vec4');
          const { at } = jobs.read();
          const cell: N = (level === 3 ? at.shiftRight(ivec3(1)) : at.mul(width).add(ivec3(localId))).toConst();
          const color: N = vec3(0).toVar();
          const where: N = vec4(0).toVar();
          const part: N = vec2(0).toVar();
          (Loop as N)(2, 2, 2, ({ i, j, k }: N) => {
            const child: N = cell.mul(2).add(ivec3(i, j, k)).toConst();
            const e: N = (level === 0 ? texture3DLoad(this.field.emission, child) : out.element(slot((level - 1) as Level, child))).toConst();
            const w: N = e.r.add(e.g).add(e.b).toConst();
            const below: N = (level === 0 ? vec4(vec3(child).add(0.5), 0) : out.element(slot((level - 1) as Level, child).add(1))).toConst();
            color.addAssign(e.rgb);
            where.addAssign(vec4(below.xyz, 1).mul(w));
            part.addAssign((level === 0 ? shares(e.a) : vec2(e.a, below.w)).mul(w));
          });
          const total: N = where.w.max(1e-6).toConst();
          const idx: N = slot(level, cell).toConst();
          out.element(idx).assign(vec4(color, part.x.div(total)));
          out.element(idx.add(1)).assign(vec4(where.xyz.div(total), part.y.div(total)));
        }),
        [width, width, width],
        `gi.lights${level}`,
      );
    };
    this.kernels = [build(0), build(1), build(2), build(3)];
  }

  /**
   * Direct light at full night from all emitters at `pos` (voxel units), added to three SH channels.
   * `cell` is the fine cluster containing it. Returns the part of it that ignores the time of day, and the total.
   */
  gather(pos: N, cell: N, sh: readonly [N, N, N]): { fixed: N; total: N } {
    const tree: N = storage(this.attr, 'vec4').toReadOnly();
    const fixed: N = float(0).toVar();
    const total: N = float(0).toVar();
    // Each level covers the 6³ children of the 3³ parents around the point, minus what the finer level took.
    for (const level of [0, 1, 2, 3] as const) {
      const here: N = cell.shiftRight(ivec3(level)).toConst();
      const start: N = here.shiftRight(ivec3(1)).sub(1).mul(2).toConst();
      (Loop as N)(6, 6, 6, ({ i, j, k }: N) => {
        const c: N = start.add(ivec3(i, j, k)).toConst();
        const inside: N = c.greaterThanEqual(ivec3(0)).all().and(c.lessThan(ivec3(96 >> level, 32 >> level, 96 >> level)).all());
        If(level === 0 ? inside : inside.and(c.sub(here).abs().greaterThan(ivec3(1)).any()), () => {
          const idx: N = slot(level, c).toConst();
          const e: N = tree.element(idx).toConst();
          If(e.r.add(e.g).add(e.b).greaterThan(0), () => {
            const place: N = tree.element(idx.add(1)).toConst();
            const at: N = place.xyz;
            const v: N = at.sub(pos).mul(VOXEL).toConst();
            const d2: N = v.dot(v).toConst();
            const fade: N = float(1).sub(d2.div(RANGE * RANGE)).max(0);
            // The part that surfaces within reach of a lamp take from it directly.
            const share: N = d2.div(place.w.mul(place.w).max(1e-3)).toConst();
            const direct: N = share.mul(share).oneMinus().max(0).toConst();
            const vivid: N = e.r.min(e.g).div(e.r.max(e.g).max(e.b)).smoothstep(...TINTED).oneMinus().toConst();
            const power: N = exp2(d2.sqrt().mul(vivid).div(-TINGE)).mul(direct.mul(direct).oneMinus()).mul(fade).mul(fade).mul(EMIT / (4 * Math.PI)).div(d2.add(SOFT)).toConst();
            If(e.r.max(e.g).max(e.b).mul(power).greaterThan(1e-4), () => {
              const light: N = e.rgb.mul(power).mul(this.field.visibility(pos, at)).toConst();
              const dir: N = vec4(v.div(d2.add(SOFT * 0.5).sqrt()), 1).toConst();
              sh[0].addAssign(dir.mul(light.r));
              sh[1].addAssign(dir.mul(light.g));
              sh[2].addAssign(dir.mul(light.b));
              const sum: N = light.r.add(light.g).add(light.b).toConst();
              total.addAssign(sum);
              fixed.addAssign(sum.mul(e.a));
            });
          });
        });
      });
    }
    return { fixed, total };
  }
}

/** Buffer index of the cluster at `cell`. Clusters of a brick lie together. */
function slot(level: Level, cell: N): N {
  if (level === 3) return cell.x.add(cell.y.add(cell.z.mul(4)).mul(12)).add(FIRST[3]).mul(2);
  const shift = 2 - level;
  const width = 1 << shift;
  const o: N = cell.bitAnd(ivec3(width - 1));
  return brickIndex(cell.shiftRight(ivec3(shift))).mul(width ** 3).add(o.x.add(o.y.mul(width)).add(o.z.mul(width * width))).add(FIRST[level]).mul(2);
}
