// Dissolve: a fast swipe blows the page's content apart into grains, which fall and pile on what is still in place, and
// fly home once the pointer has been still a while (dissolve-step.wgsl, run by src/canvas/dissolve-gpu.ts). Here the page
// is drawn as it is, but where a cell's grain is away, the cell is the ground (a hole), and over everything the layer of
// loose grains (dissolve-grains.wgsl) is laid. With every grain home this is the masked page exactly, pixel for pixel:
// criterion 6 of plans/dissolve-ink-garden.md. It does not brighten the ground, so it has no cap of its own.

struct Grain {
  pos: vec2f,      // page cells
  vel: vec2f,
  colour: u32,
  state: u32,
  t: f32,
  row: i32,
};
struct Draw {
  res: vec2f,
  page: vec2f,
  cell: f32,
  scale: f32,
  cols: u32,
  rows: u32,
};
@group(2) @binding(0) var<storage, read> grains: array<Grain>;
@group(2) @binding(1) var<uniform> draw: Draw;
@group(2) @binding(2) var layer: texture_2d<f32>;

// Whether the grain whose home is the cell under this page point is away from it.
fn away(page: vec2f) -> bool {
  let col = i32(floor(page.x / draw.cell));
  let row = i32(floor(page.y / draw.cell));
  if (col < 0 || col >= i32(draw.cols) || draw.rows == 0u) { return false; }
  let rows = i32(draw.rows);
  let index = u32(((row % rows) + rows) % rows) * draw.cols + u32(col);
  let g = grains[index];
  return g.row == row && g.state != 0u;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);
  let css = v.uv * u.res / u.scale;
  var shown: vec4f;
  if (away(css + u.page)) {
    shown = vec4f(gnd, 1.0);
  } else if (c.a >= 0.999) {
    shown = vec4f(c.rgb, 1.0);
  } else {
    shown = over(c, gnd);
  }
  let grain = textureLoad(layer, vec2i(v.pos.xy), 0);
  return vec4f(mix(shown.rgb, grain.rgb, grain.a), 1.0);
}
