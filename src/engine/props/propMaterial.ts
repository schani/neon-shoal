import { DoubleSide, type NodeMaterial } from 'three/webgpu';
import {
  atan, attribute, bitcast, bool, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, cross, float, Fn, If, instanceIndex, interleavedGradientNoise, positionView, positionWorld, property, screenCoordinate, sin,
  storage, texture, unpackHalf2x16, unpackSnorm2x16, unpackUnorm2x16, uvec4, varying, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { FieldLens } from '../materials/fieldLens';
import { SurfaceMaterial, surfaceVars } from '../materials/lit';
import type { PartAnim } from '../materials/partAnim';
import { cutProp, propMask, propView, solidProp } from '../materials/wgsl/prop';
import type { N } from '../nodes';
import type { Roofs } from '../weather/roofs';
import { type PropCull, turn } from './cull';
import { type Instances, STRIDE } from './instances';
import { type Maps, MODEL_STRIDE, type PropLibrary, type PropStream } from './library';

/** Kinds of vertices the shader treats apart (see KIND in tools/assets/props/lods.mjs). */
const LEAF = 2;
const CROWN = 6;
const VIEW = 7;
/** Sides and heights a far tree is pictured from. */
const TURNS = 12;
const HEIGHTS = 5;

/** One material per stream. The vertex shader finds its instance through the list the cull pass wrote. */
export function propMaterial(stream: PropStream, library: PropLibrary, instances: Instances, cull: PropCull, gi: RadianceVolume, anim: PartAnim, lens: FieldLens, roofs: Roofs): NodeMaterial {
  const cut = stream === 'cut';
  const rows: N = storage(instances.attribute, 'uvec4').toReadOnly();
  const models: N = storage(library.models, 'vec4').toReadOnly();
  const layers: N = storage(library.layers, 'uvec4').toReadOnly();
  const entry: N = (storage(cull.visible, 'uint') as N).toReadOnly().element(instanceIndex);
  const at: N = entry.bitAnd(0xffffff).mul(STRIDE);
  const part: N = rows.element(at.add(2)).w;
  const packed: N = attribute('packed', 'uvec4');

  const vNormal: N = varyingProperty('vec3', 'vPropNormal');
  const vUv: N = varyingProperty('vec2', 'vPropUv');
  /** Instance, layer and part; paint and lamp of the layer, daylight or side of a far tree (see wgsl/prop.ts). */
  const vA: N = varyingProperty('uvec4', 'vPropA');
  const vB: N = varyingProperty('uvec4', 'vPropB');

  const s = surfaceVars();
  const glow: N = property('vec3', 'sGlow');
  const m = new SurfaceMaterial(s, gi);
  m.name = `Prop ${stream}`;
  m.side = m.shadowSide = DoubleSide;

  m.positionNode = Fn(() => {
    const e: N = entry.toVar();
    const base: N = e.bitAnd(0xffffff).mul(STRIDE).toVar();
    const place: N = (bitcast as N)(rows.element(base), 'vec4').toVar();
    const q: N = (bitcast as N)(rows.element(base.add(1)), 'vec4').toVar();
    const c: N = rows.element(base.add(2)).toVar();
    const model: N = c.x.bitAnd(1023).mul(MODEL_STRIDE).toVar();
    const lo: N = models.element(model).xyz;
    const size: N = models.element(model.add(1)).xyz.toVar();
    const range: N = models.element(model.add(2)).toVar();
    const half: N = (unpackHalf2x16 as N)(c.z).toVar();

    const yInfo: N = packed.y.toVar();
    const info: N = yInfo.shiftRight(16).toVar();
    const kind: N = info.shiftRight(10).bitAnd(7).toVar();
    const unit: N = vec3((unpackUnorm2x16 as N)(packed.x), yInfo.bitAnd(0xffff).toFloat().div(65535));
    const local: N = lo.add(size.mul(unit)).mul(vec3(1, half.x, 1)).toVar();
    const day: N = float(255).toUint().toVar();

    const o: N = (unpackSnorm2x16 as N)(packed.z).toVar();
    const z: N = float(1).sub(o.x.abs()).sub(o.y.abs()).toVar();
    const fold: N = z.negate().max(0).toVar();
    const n: N = vec3(o.x.sub(o.x.greaterThanEqual(0).select(fold, fold.negate())), o.y.sub(o.y.greaterThanEqual(0).select(fold, fold.negate())), z);
    vNormal.assign(turn(q, n.normalize()));
    vUv.assign(range.xy.add(range.zw.mul((unpackUnorm2x16 as N)(packed.w))));

    const world: N = place.xyz.add(turn(q, local.mul(place.w))).toVar();
    if (cut) {
      If(kind.equal(CROWN), () => {
        day.assign(packed.z.bitAnd(15).bitOr(packed.z.shiftRight(12).bitAnd(240)));
      });
      If(kind.equal(VIEW), () => {
        // A card around the model's middle that faces the viewer.
        const mid: N = lo.add(size.mul(0.5)).mul(vec3(1, half.x, 1)).toVar();
        const at: N = place.xyz.add(turn(q, mid.mul(place.w))).toVar();
        const flat: N = (cameraProjectionMatrix as N).element(3).w.greaterThan(0.5);
        const eye: N = flat.select((cameraWorldMatrix as N).element(2).xyz, (cameraPosition as N).sub(at)).normalize().toVar();
        const l: N = turn(vec4(q.xyz.negate(), q.w), eye).toVar();
        const a: N = (atan as N)(l.x, l.z).toVar();
        const right: N = vec3(a.cos(), 0, a.sin().negate()).toVar();
        const off: N = local.sub(mid).mul(8).toVar();
        world.assign(at.add(turn(q, right.mul(off.x).add((cross as N)(l, right).mul(off.y))).mul(place.w)));
        vNormal.assign(eye);
        const side: N = a.div(Math.PI * 2).add(1).fract().mul(TURNS).toVar();
        const height: N = l.y.clamp().asin().div(Math.PI / 2).mul(HEIGHTS - 1).toVar();
        const below: N = height.floor().min(HEIGHTS - 2).toVar();
        const share = (v: N, at: number): N => v.mul(255).toUint().shiftLeft(at);
        day.assign(side.toUint().min(TURNS - 1).bitOr(below.toUint().shiftLeft(4)).bitOr(share(side.fract(), 8)).bitOr(share(height.sub(below), 16)).bitOr(0x80000000));
      });
      kind.assign(kind.greaterThanEqual(CROWN).select(LEAF, kind));
    }

    const layer: N = layers.element(info.bitAnd(1023).add(cut ? library.cutLayers : 0)).toVar();
    vA.assign(uvec4(c.x, c.y.bitAnd(0xffffff).bitOr(e.shiftRight(24).shiftLeft(24)), layer.x.bitOr(kind.shiftLeft(11)), c.w));
    vB.assign(uvec4(layer.y, layer.z, layer.w.bitOr(c.z.bitAnd(0xffff0000)), day));

    if (cut) {
      // Leaves sway with the plant and flutter on their own; height sets the reach of both.
      const bend: N = info.shiftRight(13).toFloat().div(7).mul(kind.equal(LEAF).select(float(1), float(0))).toVar();
      const tall: N = size.y.mul(place.w).toVar();
      const phase: N = place.x.mul(0.35).add(place.z.mul(0.27)).toVar();
      const gust: N = sin(G.time.mul(1.3).add(phase)).mul(0.6).add(sin(G.time.mul(3.1).add(phase.mul(2.3))).mul(0.3)).add(0.5);
      const flutter: N = sin(G.time.mul(6.1).add(local.x.mul(7)).add(local.y.mul(5)).add(phase.mul(5))).mul(0.006);
      const push: N = G.wind.mul(gust.mul(tall.mul(0.006).add(0.012)).add(flutter)).mul(bend.mul(bend)).toVar();
      world.addAssign(vec3(push.x, push.length().mul(-0.3), push.y));
    }
    return anim.position(c.w, world);
  })();

  const noise: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
  const seen = (dither: N): N => (cut ? (propView as N)(vUv, vB.w, dither) : vUv);
  // A far tree's picture is all fine leaves, which the smaller mips would smear; TAA settles them.
  const [ux, uy] = [vUv.dFdx(), vUv.dFdy()].map((d: N) => (cut ? d.mul(vB.w.greaterThan(255).select(float(0.5), float(1))) : d)) as [N, N];
  const awake: N = varying(anim.wake(part, part.toFloat().mul(0.6180339887).fract()));
  const state = lens.state(part);
  const maps = (l: Maps): N[] => [l.color, l.normal, l.mask].map((t) => texture(t.map));
  const { large, small, cut: cards } = library.maps;
  const pictures = cut ? [texture(cards.color.map), ...maps(cards)] : [texture(large.color.map), ...maps(large), ...maps(small)];
  m.colorNode = Fn(() => {
    const turnBack = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;
    const away: N = (cameraPosition as N).sub(positionWorld).toVar();
    const dist: N = away.length().toVar();
    const px: N = turnBack((positionView as N).dFdx()).toVar();
    const py: N = turnBack((positionView as N).dFdy()).toVar();
    const args = [
      positionWorld, vNormal, away.div(dist.max(1e-4)), dist, px, py, seen(noise), ux, uy, vNormal.dFdx(), vNormal.dFdy(), vA, vB, state.y,
      vec4(G.night, G.wet, G.rain, 0), vec2(G.time, G.flash), roofs.open(positionWorld, vNormal),
    ];
    const o: N = ((cut ? cutProp : solidProp) as N)(...args, ...pictures).toVar();
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => o.element(i).toVar()) as [N, N, N, N];
    s.albedo.assign(a.xyz);
    s.metal.assign(a.w);
    s.normal.assign(b.xyz);
    s.rough.assign(b.w);
    glow.assign(c.xyz.mul(awake));
    s.ao.assign(c.w);
    s.f0.assign(d.xyz);
    s.soft.assign(d.w);
    lens.apply(state, s.albedo, glow, s.normal, vA.w);
    return vec4(s.albedo, 1);
  })();
  m.normalNode = (cameraViewMatrix as N).mul(vec4(s.normal, 0)).xyz.normalize();
  m.emissiveNode = glow;
  if (cut) {
    const color = library.maps.cut.color.map;
    const mask = (dither: N, fade: N): N => bool((propMask as N)(seen(dither), ux, uy, vA, dither, fade, texture(color), texture(color)));
    m.maskNode = mask(noise, vA.y.shiftRight(24));
    m.maskShadowNode = mask(float(0.5), vA.y.mul(0));
  }
  return m;
}
