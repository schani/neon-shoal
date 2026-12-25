/** Cells across and down. */
export const WIDE = 64;
export const HIGH = 36;

/**
 * Whether a sphere lies behind everything last frame showed around it. `was`: world to clip space then. `lens`: scale of the projection, 0 when nobody
 * knows; then cells of slack on all sides for what has moved since.
 */
export const HIDDEN_WGSL = /* wgsl */ `
fn isHidden(was: mat4x4f, lens: vec3f, centre: vec3f, radius: f32, depths: ptr<storage, array<f32>, read>) -> bool {
  let clip = was * vec4f(centre, 1.0); let near = clip.w - radius;
  if (lens.x == 0.0 || near < 1.0) { return false; }
  let size = vec2f(${WIDE}.0, ${HIGH}.0); let at = (clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5) * size; let reach = lens.xy * (0.5 * radius / near) * size + lens.z;
  let lo = vec2i(floor(at - reach)); let hi = vec2i(floor(at + reach));
  if (any(lo < vec2i(0)) || any(hi >= vec2i(size)) || any(hi - lo > vec2i(9))) { return false; }
  var far = 0.0;
  for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) { far = max(far, depths[y * ${WIDE} + x]); } }
  return far * 1.02 + 0.3 < near;
}`;
