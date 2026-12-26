import { STREAMS } from '../geometry/meshWriter';
import { CLUSTER, CLUSTER_WORDS, DRAWS, FINE, FREE } from './clusters';
import { HIDDEN_WGSL } from './hidden.wgsl';

/** Clusters per row of the copying dispatch. */
const ROW = 256;
/** Bytes of the View uniform. */
export const VIEW_BYTES = 320;
/** Words per indirect draw. */
export const ARGS = 5;
/** Words of `rows`: arguments of the copying dispatch, number of clusters, and at most how many triangles for each draw. */
export const ROWS = 4 + DRAWS.length;
const MADE = STREAMS.length;
const at = (draw: (typeof DRAWS)[number]): number => DRAWS.indexOf(draw);

const VIEW = /* wgsl */ `
struct View {
  planes: array<vec4f, 6>,
  eye: vec3f,
  zoom: f32,
  ortho: u32,
  streams: u32,
  oneSided: u32,
  clusters: u32,
  tolerance: f32,
  least: f32,
  lens: vec3f,
  was: mat4x4f,
  clip: mat4x4f,
  size: vec2f,
  still: u32,
  whole: u32,
  bands: vec2f,
  fixed: u32,
}`;

/**
 * Picks the clusters of one view: level of detail by unit, then frustum, size, facing and last frame's depth by cluster. Notes the draw of each:
 * what is textured by its distance in `bands`, or all that is solid as the first where the view takes it `whole`.
 */
export const pickShader = /* wgsl */ `
${VIEW}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> units: array<vec4f>;
@group(0) @binding(2) var<storage, read> clusters: array<u32>;
@group(0) @binding(3) var<storage, read_write> rows: array<atomic<u32>, ${ROWS}>;
@group(0) @binding(4) var<storage, read_write> picked: array<u32>;
@group(0) @binding(5) var<storage, read> depths: array<f32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= view.clusters) { return; }
  let at = id.x * ${CLUSTER_WORDS}u;
  let head = clusters[at];
  if (head == ${FREE}u) { return; }
  let stream = (head >> 21u) & 7u;
  if (((view.streams >> stream) & 1u) == 0u) { return; }

  let unit = units[(head & 0xffffu) * 2u];
  let errors = units[(head & 0xffffu) * 2u + 1u];
  let near = select(max(distance(view.eye, unit.xyz) - unit.w, 0.3), 1.0, view.ortho == 1u);
  let coarse = dot(vec4u(errors * view.zoom / near <= vec4f(view.tolerance)), vec4u(1u));
  if (((head >> (16u + coarse)) & 1u) == 0u) { return; }

  let xy = unpack2x16i(clusters[at + 3u]);
  let zr = clusters[at + 4u];
  let centre = unit.xyz + vec3f(vec2f(xy), f32(i32(zr << 16u) >> 16u)) / ${FINE}.0;
  let radius = f32(zr >> 16u) / ${FINE}.0;
  for (var i = 0u; i < 6u; i++) {
    if (dot(view.planes[i], vec4f(centre, 1.0)) < -radius - 0.4) { return; }
  }
  let ray = centre - view.eye;
  let away = length(ray);
  if (view.ortho == 0u) {
    if (radius * view.zoom < view.least * (away - radius)) { return; }
    if (((view.oneSided >> stream) & 1u) == 1u) {
      let cone = unpack4x8snorm(clusters[at + 5u]);
      if (cone.w < 1.0 && dot(ray, cone.xyz) >= cone.w * away + radius) { return; }
    }
  }
  if (isHidden(view.was, view.lens, centre, radius, &depths)) { return; }

  var draw = 0u;
  if (stream == ${STREAMS.indexOf('foliage')}u) { draw = ${at('foliage')}u; } else if (stream == ${STREAMS.indexOf('decal')}u) { draw = ${at('decal')}u; } else if (stream == ${STREAMS.indexOf('holo')}u) { draw = ${at('holo')}u; }
  else if (view.whole == 0u) { draw = select(u32(away - radius > view.bands.x) + u32(away - radius > view.bands.y), ${at('made')}u, stream >= ${MADE}u); }
  atomicAdd(&rows[4u + draw], ((head >> 24u) & 63u) + 1u);
  let n = atomicAdd(&rows[3], 1u);
  if (n % ${ROW}u == 0u) { atomicMax(&rows[1], n / ${ROW}u + 1u); }
  picked[n] = id.x | (draw << 29u);
}

fn unpack2x16i(v: u32) -> vec2i { return vec2i(i32(v << 16u) >> 16u, i32(v) >> 16u); }
${HIDDEN_WGSL}
`;

/**
 * Lists the indices of picked clusters for each draw, leaving out triangles that no pixel would show: those that face away,
 * lie outside the picture or between the middles of pixels. Only streams that stand `still` are looked through. Decals come first and keep
 * their order.
 */
export const copyShader = /* wgsl */ `
${VIEW}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> clusters: array<u32>;
@group(0) @binding(2) var<storage, read> rows: array<u32, ${ROWS}>;
@group(0) @binding(3) var<storage, read> picked: array<u32>;
@group(0) @binding(4) var<storage, read> shorts: array<u32>;
@group(0) @binding(5) var<storage, read> positions: array<f32>;
@group(0) @binding(6) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> indices: array<u32>;

var<workgroup> kept: array<atomic<u32>, 2>;
var<workgroup> to: u32;

fn corner(i: u32) -> vec4f { return view.clip * vec4f(positions[i * 3u], positions[i * 3u + 1u], positions[i * 3u + 2u], 1.0); }

/** In steps of the chip's rasteriser, 256 to a pixel. */
fn steps(p: vec4f) -> vec2f { return round((p.xy / p.w * vec2f(0.5, -0.5) + 0.5) * view.size * 256.0); }

fn shows(v: vec3u, oneSided: bool) -> bool {
  let a = corner(v.x); let b = corner(v.y); let c = corner(v.z);
  if (min(a.w, min(b.w, c.w)) < 0.05) { return true; }
  let p = steps(a); let q = steps(b); let r = steps(c);
  let u = q - p; let w = r - p;
  if (oneSided && u.x * w.y >= u.y * w.x) { return false; }
  let low = (min(p, min(q, r)) - 1.0) / 256.0; let high = (max(p, max(q, r)) + 1.0) / 256.0;
  return all(high >= vec2f(0.0)) && all(low <= view.size) && all(ceil(low - 0.5) <= floor(high - 0.5));
}

@compute @workgroup_size(${CLUSTER})
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) triangle: u32) {
  let n = group.y * ${ROW}u + group.x;
  let entry = picked[min(n, rows[3])];
  let at = (entry & 0x1fffffffu) * ${CLUSTER_WORDS}u;
  let draw = entry >> 29u;
  let head = clusters[at];
  let stream = (head >> 21u) & 7u;
  let fixed = draw == ${at('decal')}u;
  var v = vec3u(0u);
  var keep = n < rows[3] && triangle <= ((head >> 24u) & 63u);
  if (keep) {
    let first = clusters[at + 1u] + triangle * 3u;
    for (var k = 0u; k < 3u; k++) { let i = first + k; v[k] = clusters[at + 2u] + ((shorts[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu); }
    keep = ((view.still >> stream) & 1u) == 0u || shows(v, ((view.oneSided >> stream) & 1u) == 1u);
  }
  if (keep) { atomicOr(&kept[triangle >> 5u], 1u << (triangle & 31u)); }
  workgroupBarrier();
  let bits = vec2u(atomicLoad(&kept[0]), atomicLoad(&kept[1]));
  if (triangle == 0u) {
    if (fixed) { to = clusters[at + 6u] * 3u; } else {
      var first = view.fixed;
      for (var d = 0u; d < draw; d++) { first += rows[4u + d] * 3u; }
      atomicStore(&args[draw * ${ARGS}u + 2u], first);
      to = first + atomicAdd(&args[draw * ${ARGS}u], (countOneBits(bits.x) + countOneBits(bits.y)) * 3u);
    }
  }
  let slot = workgroupUniformLoad(&to);
  if (!keep) { return; }
  let below = bits & select(vec2u((1u << (triangle & 31u)) - 1u, 0u), vec2u(0xffffffffu, (1u << (triangle & 31u)) - 1u), triangle > 31u);
  let rank = select(countOneBits(below.x) + countOneBits(below.y), triangle, fixed) * 3u;
  for (var k = 0u; k < 3u; k++) { indices[slot + rank + k] = v[k]; }
}
`;
