import { CLUSTER, CLUSTER_WORDS, FINE, FREE } from './clusters';
import { HIDDEN_WGSL } from './hidden.wgsl';

/** Clusters listed per row of the copying dispatch. */
export const ROW = 256;
/** Bytes of the View uniform. */
export const VIEW_BYTES = 224;
/** Words per indirect draw; the arguments of the copying dispatch and the number of clusters follow the draws. */
export const ARGS = 5;

/** Picks the clusters of one view: level of detail by unit, then frustum, size, facing and last frame's depth by cluster. `draws` is the number of streams, `stable` the one drawn in a fixed order. */
export const pickShader = (draws: number, stable: number): string => /* wgsl */ `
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
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> units: array<vec4f>;
@group(0) @binding(2) var<storage, read> clusters: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> picked: array<vec2u>;
@group(0) @binding(5) var<storage, read> depths: array<f32>;

const DISPATCH = ${draws * ARGS}u;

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

  let triangles = ((head >> 24u) & 63u) + 1u;
  var slot = clusters[at + 6u] * 3u;
  if (stream != ${stable}u) { slot = atomicAdd(&args[stream * ${ARGS}u], triangles * 3u); }
  let n = atomicAdd(&args[DISPATCH + 3u], 1u);
  if (n % ${ROW}u == 0u) { atomicMax(&args[DISPATCH + 1u], n / ${ROW}u + 1u); }
  picked[n] = vec2u(id.x, slot);
}

fn unpack2x16i(v: u32) -> vec2i { return vec2i(i32(v << 16u) >> 16u, i32(v) >> 16u); }
${HIDDEN_WGSL}
`;

/** Copies the indices of picked clusters to where each stream's draw reads them. */
export const copyShader = (draws: number): string => /* wgsl */ `
@group(0) @binding(0) var<storage, read> clusters: array<u32>;
@group(0) @binding(1) var<storage, read> args: array<u32>;
@group(0) @binding(2) var<storage, read> picked: array<vec2u>;
@group(0) @binding(3) var<storage, read> shorts: array<u32>;
@group(0) @binding(4) var<storage, read_write> indices: array<u32>;

@compute @workgroup_size(${CLUSTER})
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) triangle: u32) {
  let n = group.y * ${ROW}u + group.x;
  if (n >= args[${draws * ARGS + 3}u]) { return; }
  let entry = picked[n];
  let at = entry.x * ${CLUSTER_WORDS}u;
  let head = clusters[at];
  if (triangle > ((head >> 24u) & 63u)) { return; }
  let start = args[((head >> 21u) & 7u) * ${ARGS}u + 2u];
  let first = clusters[at + 1u] + triangle * 3u;
  let base = clusters[at + 2u];
  for (var k = 0u; k < 3u; k++) {
    let i = first + k;
    indices[start + entry.y + triangle * 3u + k] = base + ((shorts[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu);
  }
}
`;
