// Ink bleed's source (plans/dissolve-ink-garden.md, part 3): one texel a cell of 2 CSS px over the view, made from the
// page texture each time it is uploaded. Alpha is 1 where the cell is solid (by the same rule as the simulations' solid
// grid, solid.wgsl: any of sixteen taps solid by the shared mask, or the cell's middle inside a slab), and its colour is
// the content's own there, the mean of the taps that are content. That colour is what bleeds out into wet paper. Joined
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
  let span = cells.size * u.scale;
  let origin = vec2f(id.xy) * span;
  let last = vec2i(textureDimensions(tex)) - vec2i(1);
  var solid = 0.0;
  var colour = vec3f(0.0);
  var weight = 0.0;
  var all = vec3f(0.0);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let p = clamp(vec2i(origin + (vec2f(f32(i), f32(j)) + 0.5) * 0.25 * span), vec2i(0), last);
      let c = textureLoad(tex, p, 0);
      let m = solid_mask(c, p);
      solid = max(solid, m);
      colour += c.rgb * m;
      weight += m;
      all += mix(ground_at(p), c.rgb, c.a);
    }
  }
  let centre = (vec2f(id.xy) + vec2f(0.5)) * cells.size;
  var slab = false;
  for (var k = 0; k < i32(u.boxCount); k++) {
    let b = u.boxes[k];
    let o = b.xy - u.page;
    if (centre.x >= o.x && centre.x <= o.x + b.z && centre.y >= o.y && centre.y <= o.y + b.w) {
      let ku = u32(k);
      if (is_slab(u32(u.boxKinds[ku >> 2u][ku & 3u]))) { slab = true; }
    }
  }
  let is_solid = solid >= 0.5 || slab;
  // A slab cell with no content tap (the inside of a card is the card's colour, which is content) falls back to the mean.
  let shown = select(all / 16.0, colour / max(weight, 1e-4), weight > 0.5);
  textureStore(source_out, vec2i(id.xy), vec4f(shown, select(0.0, 1.0, is_solid)));
}
