// Dissolve's grains, drawn (plans/dissolve-ink-garden.md, part 4): one instance a record, in index order, each a square
// of its cell's size in its own colour, into a layer of the canvas's size that dissolve.wgsl lays over the page. A grain
// at home is not drawn here: the page itself is drawn there. Blending follows the order of the instances, which is fixed,
// so where two squares overlap (a grain flying home over another) the picture is the same every run.

struct Grain {
  pos: vec2f,      // page cells
  vel: vec2f,
  colour: u32,
  state: u32,
  t: f32,
  row: i32,
};
struct Draw {
  res: vec2f,      // the canvas, device px
  page: vec2f,     // the page's scroll offset, CSS px
  cell: f32,       // a cell's side, CSS px
  scale: f32,      // device px a CSS px
  cols: u32,
  rows: u32,
};
@group(0) @binding(0) var<storage, read> grains: array<Grain>;
@group(0) @binding(1) var<uniform> draw: Draw;

struct Out { @builtin(position) pos: vec4f, @location(0) colour: vec4f };

@vertex fn grain_vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  var o: Out;
  let g = grains[i];
  if (g.state == 0u) {
    o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
    o.colour = vec4f(0.0);
    return o;
  }
  var corner = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let css = (g.pos + corner[v] - 0.5) * draw.cell - draw.page;
  let px = css * draw.scale;
  o.pos = vec4f(px.x / draw.res.x * 2.0 - 1.0, 1.0 - px.y / draw.res.y * 2.0, 0.0, 1.0);
  o.colour = unpack4x8unorm(g.colour);
  return o;
}

@fragment fn grain_fs(i: Out) -> @location(0) vec4f {
  return vec4f(i.colour.rgb, 1.0);
}
