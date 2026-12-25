import { wgsl } from 'three/tsl';
import { Mat } from '../../geometry/meshWriter';
import { BARK_LAYER, GRAIN_LAYER, LAYERS, MACRO_LAYER } from './patterns';
import { commonWgsl } from './common';

interface Look {
  /** Strength of the baked normal. */
  bump?: number;
  metal?: number;
  /** How much water it soaks up and darkens with. */
  porous?: number;
  /** Colour under the finish, linear, revealed by wear. */
  under?: readonly [number, number, number];
  /** A bright metal rim around chips. */
  rim?: number;
  soft?: number;
  /** Relief is ray-marched close up. */
  deep?: number;
}

const RUST = [0.15, 0.052, 0.022] as const;
const LOOKS: Record<number, Look> = {
  [Mat.concrete]: { porous: 0.9, under: [0.12, 0.11, 0.1] },
  [Mat.panel]: { porous: 0.4, under: [0.16, 0.14, 0.12] },
  [Mat.tile]: { porous: 0.15, under: [0.1, 0.09, 0.08] },
  [Mat.stucco]: { porous: 0.9, under: [0.2, 0.13, 0.09] },
  [Mat.metal]: { metal: 0.65, under: RUST, rim: 1 },
  [Mat.corrugated]: { metal: 0.3, under: RUST, rim: 0.6 },
  [Mat.rust]: { metal: 0.15, porous: 0.7, under: [0.24, 0.085, 0.03] },
  [Mat.darkMetal]: { metal: 0.45, under: [0.2, 0.19, 0.18], rim: 0.5 },
  [Mat.wood]: { porous: 0.75, under: [0.19, 0.17, 0.15] },
  [Mat.roofTile]: { porous: 0.35, under: [0.16, 0.1, 0.07], deep: 0.07 },
  [Mat.asphalt]: { porous: 0.7, under: [0.05, 0.05, 0.052] },
  [Mat.paving]: { porous: 0.6, under: [0.07, 0.065, 0.06], deep: 0.03 },
  [Mat.grate]: { metal: 0.6, under: RUST, rim: 0.5, deep: 0.05 },
  [Mat.plastic]: { under: [0.5, 0.48, 0.44] },
  [Mat.fabric]: { porous: 0.8, under: [0.3, 0.28, 0.25], soft: 0.45 },
  [Mat.soil]: { porous: 1, under: [0.05, 0.035, 0.022] },
  [Mat.hazard]: { metal: 0.1, under: RUST, rim: 0.8 },
  [Mat.rock]: { porous: 0.7, under: [0.09, 0.085, 0.08] },
  [Mat.bark]: { porous: 0.8, under: [0.09, 0.065, 0.045] },
};
/** Closest baked pattern of each scanned id. */
const ALIKE: Record<number, number> = {
  [Mat.timber]: Mat.wood, [Mat.castConcrete]: Mat.panel, [Mat.stainedConcrete]: Mat.concrete, [Mat.mossConcrete]: Mat.concrete, [Mat.plaster]: Mat.stucco, [Mat.peelingPlaster]: Mat.stucco,
  [Mat.brick]: Mat.paving, [Mat.paintedBrick]: Mat.paving, [Mat.mosaic]: Mat.tile, [Mat.whiteTile]: Mat.tile, [Mat.grimyTile]: Mat.tile, [Mat.rustCorrugated]: Mat.corrugated, [Mat.boxProfile]: Mat.corrugated,
  [Mat.container]: Mat.corrugated, [Mat.shutter]: Mat.corrugated, [Mat.chippedPaint]: Mat.metal, [Mat.galvanised]: Mat.metal, [Mat.diamondPlate]: Mat.darkMetal, [Mat.planks]: Mat.wood, [Mat.paintedWood]: Mat.wood,
  [Mat.timberWall]: Mat.wood, [Mat.plywood]: Mat.wood, [Mat.clayTile]: Mat.roofTile, [Mat.bitumen]: Mat.asphalt, [Mat.crackedAsphalt]: Mat.asphalt, [Mat.stonePaving]: Mat.paving, [Mat.cobble]: Mat.paving,
  [Mat.terrazzo]: Mat.concrete, [Mat.polishedStone]: Mat.plastic, [Mat.marble]: Mat.plastic, [Mat.moss]: Mat.soil, [Mat.tarp]: Mat.fabric, [Mat.leather]: Mat.plastic, [Mat.rubber]: Mat.plastic, [Mat.gravel]: Mat.soil,
  [Mat.steel]: Mat.metal, [Mat.chrome]: Mat.metal, [Mat.concreteFloor]: Mat.concrete, [Mat.ceiling]: Mat.panel,
};
for (const [id, like] of Object.entries(ALIKE)) LOOKS[Number(id)] = LOOKS[like]!;
const layerOf = (id: number): number => {
  const mat = ALIKE[id] ?? id;
  return mat === Mat.hazard ? 16 : mat === Mat.rock ? 17 : mat === Mat.bark ? BARK_LAYER : mat;
};
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(v));
const cases = Object.entries(LOOKS)
  .map(([id, l]) => {
    const layer = layerOf(Number(id));
    const under = l.under ?? [0.1, 0.1, 0.1];
    return `case ${id}: { return Look(${layer}, ${f(LAYERS[layer]!.size)}, ${f(l.bump ?? 1)}, ${f(l.metal ?? 0)}, ${f(l.porous ?? 0)}, vec3f(${under.map(f).join(', ')}), ${f(l.rim ?? 0)}, ${f(l.soft ?? 0)}, ${f(l.deep ?? 0)}); }`;
  })
  .join('\n    ');

/** Every opaque, texture-mapped surface: layered wear, grime, wetness, puddles and rain. */
export const texturedWgsl = wgsl(
  /* wgsl */ `
struct Look { layer: i32, size: f32, bump: f32, metal: f32, porous: f32, under: vec3f, rim: f32, soft: f32, deep: f32 }
fn lookOf(id: i32) -> Look {
  switch (id) {
    ${cases}
    default: { return Look(0, 3.4, 1.0, 0.0, 0.5, vec3f(0.1), 0.0, 0.0, 0.0); }
  }
}

/** Rings of falling drops: slope of the water surface. */
fn rainRings(p: vec2f, time: f32, rain: f32) -> vec2f {
  var s = vec2f(0);
  for (var k = 0; k < 3; k++) {
    let fk = f32(k); let q = p * (2.1 + fk * 0.9) + fk * 17.3; let i = floor(q); let h = cHash2(i + fk * 7.0);
    let clock = time * (1.1 + h.x * 0.5) + h.y; let age = fract(clock); let on = step(cHash(i + floor(clock) * 1.7), rain * 0.85 + 0.05);
    let c = 0.5 + (cHash2(i + floor(clock) * 3.1) - 0.5) * 0.5; let v = fract(q) - c; let d = length(v); let x = (d - age * 0.42) * 46.0;
    s += on * v / max(d, 1e-3) * cos(x) * exp(-x * x * 0.03) * (1.0 - age) * (1.0 - age) * smoothstep(0.5, 0.38, d);
  }
  return s;
}

/** Colours of an oil film from its thickness and the viewing angle. */
fn oilFilm(t: f32, nv: f32) -> vec3f { return 0.5 + 0.5 * cos(6.2831853 * (t * 2.6 * mix(0.55, 1.0, nv) + vec3f(0.0, 0.33, 0.67))); }

fn textured(f: Frag, e: Env, surf: texture_2d_array<f32>, surfS: sampler, tone: texture_2d_array<f32>, toneS: sampler) -> Surf {
  let k = lookOf(f.id);
  let flat_ = abs(f.N.y) > 0.7;
  var shift = vec2f(0);
  if (!flat_ && f.id != ${Mat.concrete} && f.id != ${Mat.panel}) { shift = floor(cHash2(vec2f(f.part, 3.0)) * 8.0) / 8.0; }
  if (f.id == ${Mat.wood}) { shift.y = 0.0; }
  var q = f.uv / k.size + shift; let gx = f.dx / k.size; let gy = f.dy / k.size;

  // Parallax occlusion on deep surfaces near the camera.
  let nv = max(dot(f.N, f.V), 0.0);
  if (k.deep > 0.0 && f.dist < 16.0 && nv > 0.05) {
    let fade = smoothstep(16.0, 8.0, f.dist); let dir = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(nv, 0.25) * k.deep * fade / k.size;
    let steps = 10.0; var prev = 1.0; var h = 0.0; var t = 0.0; var q0 = q;
    for (var i = 0.0; i < steps; i += 1.0) {
      t = i / steps; h = textureSampleGrad(surf, surfS, q + dir * t, k.layer, gx, gy).a;
      if (h >= 1.0 - t) { break; }
      prev = 1.0 - t - h;
    }
    let over = h - (1.0 - t); q0 = q + dir * (t - over / max(over + prev, 1e-3) / steps); q = q0;
  }
  let a = textureSampleGrad(surf, surfS, q, k.layer, gx, gy);
  let b = textureSampleGrad(tone, toneS, q, k.layer, gx, gy);

  // Metres along the wall and up, or across the ground.
  let H = normalize(select(vec3f(f.N.z, 0.0, -f.N.x), vec3f(1, 0, 0), flat_) + vec3f(1e-5, 0, 0));
  let U = select(vec3f(0, 1, 0), vec3f(0, 0, 1), flat_);
  let w = vec2f(dot(f.P, H), dot(f.P, U)); let wx = vec2f(dot(f.px, H), dot(f.px, U)); let wy = vec2f(dot(f.py, H), dot(f.py, U));
  let m = textureSampleGrad(tone, toneS, w / 13.0, ${MACRO_LAYER}, wx / 13.0, wy / 13.0);

  var n = (a.xy * 2.0 - 1.0) * k.bump;
  var rough = a.z; var metal = k.metal; let height = a.w;
  var alb = f.tint * (b.r * 2.0) * (0.8 + 0.4 * m.r);
  let lum = cLum(alb); let hue = (b.g - 0.5) * 2.0;
  alb = mix(alb, lum * vec3f(1.75, 0.82, 0.38), clamp(hue, 0.0, 1.0) * 0.85);
  alb = mix(alb, lum * vec3f(0.62, 1.2, 0.42), clamp(-hue, 0.0, 1.0) * 0.8);
  var ao = b.b * f.ao;

  // Finish worn through to what lies under it, with a bright rim where the paint just lifted.
  let order = b.a + (m.b - 0.5) * 0.22; let edge = 0.98 - f.wear * 0.55;
  let chip = smoothstep(edge, edge + select(0.045, 0.22, f.id == ${Mat.soil}), order); let rim = smoothstep(edge - 0.05, edge, order) * (1.0 - chip) * k.rim;
  // Rust weeps into the paint around a chip.
  let bleed = smoothstep(edge - 0.2, edge, order) * min(k.rim * 2.0, 1.0) * (1.0 - chip); alb = mix(alb, lum * vec3f(1.5, 0.78, 0.42), bleed * 0.55);
  alb = mix(alb, k.under * (0.55 + b.r), chip); rough = mix(rough, 0.88, chip); metal = metal * (1.0 - chip);
  alb = mix(alb, vec3f(0.42, 0.43, 0.45), rim * 0.7); metal = mix(metal, 0.9, rim); rough = mix(rough, 0.34, rim);

  // Dirt washed down from each floor's ledge, splash-back at the foot, algae at the tide line.
  var streak = 0.0;
  if (!flat_) {
    let ledge = fract((f.P.y - 1.6) / 3.4); let drips = textureSampleGrad(tone, toneS, w / vec2f(5.0, 17.0), ${MACRO_LAYER}, wx / vec2f(5.0, 17.0), wy / vec2f(5.0, 17.0)).g;
    streak = drips * ledge * ledge * smoothstep(1.0, 0.94, ledge) * (0.25 + f.wear * 0.9);
    let foot = smoothstep(1.3, 0.0, f.P.y - 1.6) * step(1.6, f.P.y) * f.wear * (0.4 + 0.6 * m.r);
    alb *= 1.0 - 0.5 * streak - 0.35 * foot; rough = mix(rough, 0.9, max(streak, foot) * 0.4);
    let tide = smoothstep(1.25, 0.1, f.P.y + (m.r - 0.5) * 0.9);
    alb = mix(alb, lum * vec3f(0.24, 0.42, 0.26), tide * 0.75); rough = mix(rough, 0.32, tide * 0.8);
  } else if (f.N.y > 0.0) {
    let moss = smoothstep(0.62, 0.85, f.wear * 0.75 + m.r * 0.35 + (1.0 - b.b) * 0.3 - 0.1) * step(0.1, k.porous) * k.porous;
    alb = mix(alb, vec3f(0.06, 0.095, 0.03) * (0.6 + b.r), moss * 0.6);
  }

  // Close-up grain.
  let near = smoothstep(9.0, 2.5, f.dist);
  if (near > 0.0) {
    let g = textureSampleGrad(surf, surfS, f.uv / 0.3, ${GRAIN_LAYER}, f.dx / 0.3, f.dy / 0.3);
    let s = near * (0.35 + 0.65 * k.porous); n += (g.xy * 2.0 - 1.0) * s * 0.55; alb *= 1.0 + (g.w - 0.5) * 0.35 * s;
  }

  // Water: soaked pores, a thin film, puddles in the lows, rivulets on smooth walls.
  let up = f.N.y; var f0 = mix(vec3f(0.04), alb, metal);
  let open_ = select(0.45 + 0.4 * streak, 1.0, up > 0.7) * smoothstep(-0.5, 0.1, up); let wet = e.wet * open_;
  alb *= mix(vec3f(1), mix(vec3f(0.46), vec3f(1), alb * 0.35), wet * k.porous);
  rough = mix(rough, min(rough, mix(0.2, 0.42, k.porous)), wet * 0.85);
  if (up > 0.8 && k.soft == 0.0) {
    let level = mix(-0.34, 0.5, e.wet) + (m.r - 0.5) * 0.85; let flood = smoothstep(0.0, 0.09, level - height * 0.72) * smoothstep(0.8, 0.97, up) * step(0.02, e.wet);
    var slope = n * (1.0 - flood);
    if (flood > 0.0 && f.dist < 50.0) {
      let calm = smoothstep(50.0, 18.0, f.dist); let g = f.P.xz;
      slope = slope + (rainRings(g, e.time, e.rain) * 0.2 * step(0.02, e.rain) + 0.006 * vec2f(sin(g.x * 9.0 + e.time * 1.9 + g.y * 4.0), cos(g.y * 8.0 - e.time * 1.6 + g.x * 5.0)) * (0.3 + e.rain)) * flood * calm;
      if (f.id == ${Mat.asphalt} || f.id == ${Mat.paving}) {
        let oil = smoothstep(0.66, 0.8, m.b + (m.a - 0.5) * 0.2) * flood;
        f0 = mix(f0, oilFilm(m.r + m.a * 0.35 + height * 0.1, nv) * 0.22, oil * 0.75);
      }
    }
    n = slope; alb *= 1.0 - 0.45 * flood * k.porous; rough = mix(rough, 0.035, flood); metal *= 1.0 - flood; f0 = mix(f0, max(f0 * 0.5, vec3f(0.025)), flood * 0.5); ao = mix(ao, f.ao, flood);
  } else if (k.porous < 0.2 && abs(up) < 0.5 && e.wet > 0.05 && f.dist < 28.0) {
    let r = w / vec2f(2.4, 9.0) + vec2f(0.0, e.time * 0.11 * smoothstep(0.0, 0.2, e.rain)); let d1 = textureSampleGrad(tone, toneS, r, ${MACRO_LAYER}, wx / vec2f(2.4, 9.0), wy / vec2f(2.4, 9.0)).g;
    let d2 = textureSampleGrad(tone, toneS, r + vec2f(0.003, 0.0), ${MACRO_LAYER}, wx / vec2f(2.4, 9.0), wy / vec2f(2.4, 9.0)).g; let run = smoothstep(0.35, 0.8, d1) * e.wet * smoothstep(28.0, 10.0, f.dist);
    n.x += (d1 - d2) * 1.6 * run; rough = mix(rough, 0.09, run * 0.9);
  }

  var o: Surf;
  let nz = sqrt(max(0.05, 1.0 - dot(n, n)));
  o.normal = normalize(f.T * n.x + f.B * n.y + f.N * nz);
  o.albedo = clamp(alb, vec3f(0.0), vec3f(0.9)); o.metal = metal; o.rough = clamp(rough, 0.03, 1.0);
  o.ao = clamp(ao, 0.0, 1.0); o.f0 = mix(f0, o.albedo, metal); o.soft = k.soft; o.glow = vec3f(0);
  // Painted lamps, shades and lanterns: any plain surface may shine.
  if (f.glow > 0.0) { o.glow = cGlow(alb, f.glow * f.glow * 32.0) * mix(0.35, 1.0, e.night) * (0.6 + 0.4 * nv); }
  return o;
}
`,
  [commonWgsl],
);
