// The solid grid of a simulation (snow, smoke, water): one u32 a cell, 1 where the page has content and 0 where it is
// ground, made from the page texture each time it is uploaded. A cell is solid if any of sixteen taps across it is
// solid by the shared mask (common.wgsl's solid_mask), so that a thin stroke of text still stops a flake, a puff of
// smoke or a drop. A cell whose middle is inside a slab (a card, the hero button, a form's field or button, a section's
// rule: u.boxes, each with its kind in u.boxKinds) is solid too: a card's dark type is the ground's own colour, so the
// inside of a heavy stroke would else be a hole in a wall. Text that sits on the ground (headings, paragraphs, list
// items, summaries, the nav and the footer) is met by its glyph pixels alone, for every effect. Joined behind
// common.wgsl, which gives it the page texture and the uniforms (group 0).

struct Cells {
  size: f32,      // a cell's side, CSS pixels
  mode: u32,      // which effect: 1 snow, 2 smoke, 3 water
  dims: vec2u,    // the grid, in cells
};
@group(2) @binding(0) var cells_out: texture_storage_2d<r32uint, write>;
@group(2) @binding(1) var<uniform> cells: Cells;

const MODE_SNOW = 1u;
const KIND_CARD = 1u;
const KIND_BUTTON = 3u;
const KIND_RULE = 6u;
const KIND_TEXT = 7u;
const KIND_FIELD = 8u;

// Whether a box of this kind is a slab: a card, the hero button, a form's field or button, or a section's rule. Their
// text is on their own colour, so the whole box is the right shape. A heading's box is not (snow, water and smoke meet
// its letters), and running text never is.
fn is_slab(kind: u32) -> bool {
  return kind == KIND_CARD || kind == KIND_BUTTON || kind == KIND_RULE || kind == KIND_FIELD;
}

@compute @workgroup_size(8, 8)
fn solid_cells(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= cells.dims.x || id.y >= cells.dims.y) { return; }
  let span = cells.size * u.scale;
  let origin = vec2f(id.xy) * span;
  let last = vec2i(textureDimensions(tex)) - vec2i(1);
  var solid = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let p = clamp(vec2i(origin + (vec2f(f32(i), f32(j)) + 0.5) * 0.25 * span), vec2i(0), last);
      solid = max(solid, solid_mask(textureLoad(tex, p, 0)));
    }
  }
  let centre = (vec2f(id.xy) + vec2f(0.5)) * cells.size;
  var slab = false;
  var text = false;
  for (var k = 0; k < i32(u.boxCount); k++) {
    let b = u.boxes[k];
    let o = b.xy - u.page;
    if (centre.x >= o.x && centre.x <= o.x + b.z && centre.y >= o.y && centre.y <= o.y + b.w) {
      let ku = u32(k);
      let kind = u32(u.boxKinds[ku >> 2u][ku & 3u]);
      if (kind == KIND_TEXT) { text = true; } else if (is_slab(kind)) { slab = true; }
    }
  }
  // 1 where solid, else 0. For snow a free cell inside a box of body text is 2: a flake may settle on the letters there,
  // one cell deep (snow-step.wgsl), and never in a heap that would bridge the lines or strike the words through.
  var value = 0u;
  if (solid >= 0.5 || slab) { value = 1u; } else if (cells.mode == MODE_SNOW && text) { value = 2u; }
  textureStore(cells_out, vec2i(id.xy), vec4u(value, 0u, 0u, 0u));
}
