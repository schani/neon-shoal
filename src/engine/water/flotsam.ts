import type { StorageTexture } from 'three/webgpu';
import { float, Fn, If, mix, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22, tile } from '../sky/noise';

const F = Fn as N;
/** Metres between two pieces of litter where it lies thickest. */
const CELL = 0.62;

/**
 * What a harbour collects along its walls: brown scum drawn out into lines, and litter caught in it.
 * `shore`: metres to land. `pixel`: metres per pixel. rgb: albedo. a: cover.
 */
export const flotsam = (noise: StorageTexture, xz: N, slope: N, shore: N, pixel: N): N =>
  F(() => {
    const out: N = vec4(0.1, 0.095, 0.068, 0).toVar();
    If(shore.lessThan(7).and(pixel.lessThan(0.6)), () => {
      const sway: N = vec2(G.time.mul(0.21).add(xz.y.mul(0.4)).sin(), G.time.mul(0.17).add(xz.x.mul(0.4)).cos()).mul(0.07).add(slope.mul(0.3));
      const p: N = xz.add(sway).toVar();
      // Eddies hold it in some corners and sweep others clean.
      const kept: N = smoothstep(0.42, 0.62, tile(noise, p.div(41)).r).toVar();
      const wander: N = tile(noise, p.div(11)).g.toVar();
      const grain: N = tile(noise, p.div(2.3)).b.toVar();
      const line = (at: number, sweep: number, width: number): N => smoothstep(pixel.add(width), 0, shore.sub(wander.mul(sweep).add(at)).abs());
      const scum: N = line(-0.6, 3.2, 0.34).add(line(0.4, 7, 0.16).mul(0.6)).mul(smoothstep(0.36, 0.62, grain)).add(smoothstep(0.9, 0, shore).mul(smoothstep(0.42, 0.7, grain)).mul(0.6)).mul(kept);
      out.a.assign(scum.mul(0.55).min(0.6));

      const g: N = p.div(CELL).toVar();
      const id: N = g.floor().toVar();
      const r: N = hash22(id).toVar();
      const s: N = hash22(id.add(71)).toVar();
      const turn: N = r.x.mul(40).add(G.time.mul(r.y.sub(0.5)).mul(0.12)).toVar();
      const q: N = g.fract().sub(r.mul(0.5).add(0.25)).mul(CELL).toVar();
      const local: N = vec2(q.x.mul(turn.cos()).sub(q.y.mul(turn.sin())), q.x.mul(turn.sin()).add(q.y.mul(turn.cos()))).toVar();
      // Bottles and planks are long, cartons and leaves are not.
      const half: N = vec2(s.x.mul(s.x).mul(0.13).add(0.035), s.y.mul(0.045).add(0.022));
      const edge: N = local.abs().sub(half);
      const piece: N = smoothstep(pixel.mul(0.6).add(0.006), pixel.mul(-0.6), edge.x.max(edge.y)).mul(smoothstep(0.6, 0.25, pixel));
      const here: N = s.x.mul(7).fract().lessThan(kept.mul(smoothstep(3.4, 0.2, shore)).mul(0.5)).select(piece, float(0)).toVar();
      const kind: N = s.y.mul(13).fract();
      const tint: N = kind.lessThan(0.45).select(vec3(0.16, 0.12, 0.075), kind.lessThan(0.75).select(vec3(0.42, 0.42, 0.39), kind.lessThan(0.88).select(vec3(0.05, 0.12, 0.09), vec3(0.3, 0.09, 0.06))));
      out.assign(vec4(mix(out.rgb, tint, here), out.a.max(here.mul(0.92))));
    });
    return out;
  })();
