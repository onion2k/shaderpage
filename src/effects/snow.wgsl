// Snow: flakes fall onto the page, lie on its content (solid cells, from solid.wgsl), heap up, slide off slopes and melt
// (snow-step.wgsl does that, in cells of CELL CSS pixels, and src/canvas/snow-gpu.ts runs it). Here the grid is drawn: each
// cell's flake spreads to its neighbours a little, so a heap is a soft surface and not a block of squares, and a few
// larger, softer flakes far behind drift down and never land. Only the ground is drawn on, in the --snow token;
// content is drawn as the page draws it.

// A cell's side, CSS pixels. The same number as SNOW_CELL in src/effects/snow.ts, which a test holds.
const CELL = 2.0;
// The most the snow covers the ground it lies on.
const OPACITY = 0.94;
// How much of the far flakes' snow shows.
const FAR_OPACITY = 0.34;

@group(2) @binding(0) var snow: texture_2d<u32>;

fn occupied(c: vec2i) -> f32 {
  let d = vec2i(textureDimensions(snow));
  if (c.x < 0 || c.y < 0 || c.x >= d.x || c.y >= d.y) { return 0.0; }
  return select(0.0, 1.0, textureLoad(snow, c, 0).r != 0u);
}

// How much of the cell-space point is flake: the four cells about it, blended.
fn cover(p: vec2f) -> f32 {
  let g = p - vec2f(0.5);
  let b = vec2i(floor(g));
  let f = fract(g);
  return mix(
    mix(occupied(b), occupied(b + vec2i(1, 0)), f.x),
    mix(occupied(b + vec2i(0, 1)), occupied(b + vec2i(1, 1)), f.x),
    f.y);
}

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

  let css = v.uv * u.res / u.scale;
  var lit = u.ground.rgb;
  lit = mix(lit, u.tint.rgb, FAR_OPACITY * far_flakes(css, u.time));

  // The settled and falling flakes: a soft surface where the blended cover passes a threshold.
  let p = css / CELL;
  let m = cover(p);
  let body = smoothstep(0.32, 0.62, m);
  // The top of a heap is brighter than its body: the cover a little above is lower there.
  let above = cover(p - vec2f(0.0, 1.6));
  let shade = mix(0.82, 1.0, smoothstep(0.0, 0.5, m - above + 0.25));
  lit = mix(lit, u.tint.rgb * shade, OPACITY * body);
  return over(c, lit);
}
