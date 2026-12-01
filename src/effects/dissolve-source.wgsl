// Dissolve's source (plans/dissolve-ink-garden.md, part 4): one texel a cell of the view, the cells aligned to the page's
// own (a cell's top is a whole number of cells down the page, so a grain's home does not drift as the page scrolls by a
// part of a cell). Alpha is 1 where the cell is content, by the simulations' rule (solid.wgsl: any of sixteen taps solid
// by the shared mask, or the cell's middle inside a slab), and the colour is the content's own there, the mean of the
// taps that are content: what a grain broken from it is drawn in. Made from the page texture on each upload. Joined
// behind common.wgsl, which gives it the page texture and the uniforms (group 0).

struct Cells {
  size: f32,      // a cell's side, CSS pixels
  dims: vec2u,    // the grid, in cells
};
@group(2) @binding(0) var source_out: texture_storage_2d<rgba32float, write>;
@group(2) @binding(1) var<uniform> cells: Cells;

const KIND_CARD = 1u;
const KIND_BUTTON = 3u;
const KIND_RULE = 6u;
const KIND_FIELD = 8u;

fn is_slab(kind: u32) -> bool {
  return kind == KIND_CARD || kind == KIND_BUTTON || kind == KIND_RULE || kind == KIND_FIELD;
}

@compute @workgroup_size(8, 8)
fn source_cells(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= cells.dims.x || id.y >= cells.dims.y) { return; }
  let top = floor(u.page.y / cells.size);
  // The cell's corner in the view, CSS px: its page row less the scroll.
  let corner = vec2f(f32(id.x) * cells.size, (top + f32(id.y)) * cells.size - u.page.y);
  let span = cells.size * u.scale;
  let last = vec2i(textureDimensions(tex)) - vec2i(1);
  var solid = 0.0;
  var colour = vec3f(0.0);
  var weight = 0.0;
  var all = vec3f(0.0);
  var inside = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let at = corner * u.scale + (vec2f(f32(i), f32(j)) + 0.5) * 0.25 * span;
      if (at.y < 0.0 || at.y > f32(last.y) + 1.0) { continue; }
      let p = clamp(vec2i(at), vec2i(0), last);
      let c = textureLoad(tex, p, 0);
      let m = solid_mask(c, p);
      solid = max(solid, m);
      colour += c.rgb * m;
      weight += m;
      all += mix(ground_at(p), c.rgb, c.a);
      inside += 1.0;
    }
  }
  let centre = corner + vec2f(0.5) * cells.size;
  var slab = false;
  for (var k = 0; k < i32(u.boxCount); k++) {
    let b = u.boxes[k];
    let o = b.xy - u.page;
    if (centre.x >= o.x && centre.x <= o.x + b.z && centre.y >= o.y && centre.y <= o.y + b.w) {
      let ku = u32(k);
      if (is_slab(u32(u.boxKinds[ku >> 2u][ku & 3u]))) { slab = true; }
    }
  }
  let is_solid = inside > 0.0 && (solid >= 0.5 || slab);
  let shown = select(all / max(inside, 1.0), colour / max(weight, 1e-4), weight > 0.5);
  textureStore(source_out, vec2i(id.xy), vec4f(shown, select(0.0, 1.0, is_solid)));
}
