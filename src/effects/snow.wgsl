// Snow: soft particle flakes fall onto the page, rest on its content (the solid grid, solid.wgsl), fade and start again, and
// the pointer knocks resting ones loose (snow-step.wgsl does that, src/canvas/snow-gpu.ts runs it). The flakes are drawn
// as instanced quads into a layer of coverage (snow-flakes.wgsl), and here that layer is laid over the ground, in the
// --snow token. A few larger, softer flakes far behind drift down and never land. Only the ground is drawn on: the page's
// own content is drawn over the snow, so no flake is ever over a content pixel.

// How much of the far flakes' snow shows.
const FAR_OPACITY: f32 = 0.34;

// The layer of the nearer flakes, at the canvas's size: red is coverage, green coverage times the flakes' shade (so the
// colour of the flakes is the token times green, as the flakes lie over one another), blue the glints (the second token).
@group(2) @binding(0) var flake_layer: texture_2d<f32>;

// Three layers of large, soft flakes far behind: each is a cell of the layer's size holding one flake, the layer drifting
// down and to the side, the flake a soft dot. Returns how much snow shows at a CSS-pixel point.
fn far_flakes(p: vec2f, time: f32) -> f32 {
  var total = 0.0;
  for (var layer = 0; layer < 3; layer++) {
    let l = f32(layer);
    let size = 150.0 + 70.0 * l;
    let fall = 14.0 + 9.0 * l;
    let q = vec2f(p.x + 18.0 * sin(time * (0.21 + 0.07 * l) + l * 2.0), p.y - time * fall - l * 83.0);
    let cell = floor(q / size);
    let local = q / size - cell;
    let h1 = hash(cell + vec2f(l * 17.0, 3.0), 1.0);
    let h2 = hash(cell + vec2f(l * 17.0, 3.0), 2.0);
    let h3 = hash(cell + vec2f(l * 17.0, 3.0), 3.0);
    // Most cells have one; the flake sits inside, away from the cell's edge, and sways.
    let centre = vec2f(0.22 + 0.56 * h1 + 0.06 * sin(time * 0.6 + h3 * 6.28), 0.22 + 0.56 * h2);
    let radius = (3.5 + 3.5 * h3 + 1.5 * l) / size;
    let r = distance(local, centre) / radius;
    let present = select(0.0, 1.0, h3 > 0.25);
    total += present * (1.0 - smoothstep(0.2, 1.0, r)) * (0.55 + 0.15 * l);
  }
  return min(total, 1.0);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  // Painted opaque: the page's own pixel, exactly.
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  var lit = gnd;
  lit = mix(lit, tint_at(ip), FAR_OPACITY * far_flakes(css, u.time));

  // The flakes: the layer is the canvas's own size, so the pixel being drawn is the pixel to read.
  let seen = textureLoad(flake_layer, vec2i(v.pos.xy), 0);
  lit = lit * (1.0 - seen.r) + tint_at(ip) * seen.g;
  lit = mix(lit, tint2_at(ip), seen.b);
  return over(c, lit);
}
