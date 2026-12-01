// The ground texture's pass (plans/ground-map.md): one quad for each band in view, in its colour, over a texture the
// canvas's size that was cleared to the base ground. Each instance is its rectangle in clip space (x0, y0, x1, y1) and its
// colour. No uniform and no group: the rectangle is made in the script, to whole device pixels, so a band's edge is exact.
struct Band { @builtin(position) pos: vec4f, @location(0) colour: vec4f };

@vertex fn vs(
  @builtin(vertex_index) i: u32,
  @location(0) rect: vec4f,
  @location(1) colour: vec4f,
) -> Band {
  var corner = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
  );
  let c = corner[i];
  var o: Band;
  o.pos = vec4f(mix(rect.x, rect.z, c.x), mix(rect.y, rect.w, c.y), 0.0, 1.0);
  o.colour = colour;
  return o;
}

@fragment fn fs(b: Band) -> @location(0) vec4f {
  return vec4f(b.colour.rgb, 1.0);
}
