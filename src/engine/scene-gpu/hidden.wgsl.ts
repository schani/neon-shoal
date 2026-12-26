/** Cells across and down of the finest grid; each further one has half as many both ways and follows in the same buffer. */
export const WIDE = 256;
export const HIGH = 144;
export const GRIDS = 3;
/** First cell of a grid, or where the last one ends. */
export const gridStart = (grid: number): number => ((WIDE * HIGH) / 3) * (4 - 4 ** (1 - grid));

/**
 * Whether a sphere lies behind everything last frame showed around it. `was`: world to clip space then. `lens`: scale of the projection, 0 when nobody
 * knows; then the share of the picture's width by which what stands a metre away has moved since.
 */
export const HIDDEN_WGSL = /* wgsl */ `
fn isHidden(was: mat4x4f, lens: vec3f, centre: vec3f, radius: f32, depths: ptr<storage, array<f32>, read>) -> bool {
  let clip = was * vec4f(centre, 1.0); let near = clip.w - radius;
  if (lens.x == 0.0 || near < 1.0) { return false; }
  // The finest grid of which the sphere covers few cells.
  var size = vec2f(${WIDE}.0, ${HIGH}.0); let spread = lens.xy * (0.5 * radius / near); var start = 0;
  for (var grid = 1; grid < ${GRIDS} && any(spread * size > vec2f(8.0)); grid++) { start += i32(size.x * size.y); size *= 0.5; }
  let at = (clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5) * size; let far = (near - 0.3) / 1.02;
  var reach = spread * size + 1.0; var nearest = far;
  // Then once more as far around as what hides it has moved.
  for (var round = 0; round < 2; round++) {
    let lo = vec2i(floor(at - reach)); let hi = vec2i(floor(at + reach));
    if (any(lo < vec2i(0)) || any(hi >= vec2i(size)) || any(hi - lo > vec2i(24))) { return false; }
    for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
      let depth = depths[start + y * i32(size.x) + x]; nearest = min(nearest, depth);
      if (depth >= far) { return false; }
    } }
    let moved = lens.z / max(nearest, 0.1) * size.x;
    if (moved < 0.1) { return true; }
    reach += moved;
  }
  return true;
}`;
