// Water: the body of Aquaclysm's liquid, drawn over the page's ground. The density (water-step.wgsl's smoothed counts,
// in a storage buffer, one cell to 2 CSS px) is blurred again here, across a few cells, and then thresholded into a body,
// see-through in the `--water` token so that the ground shows through, with a clear light edge where it meets air (the
// density crosses the threshold) and a lighter line along a surface (the density a few pixels above is thin), and a
// paler band where it is moving fast. Where the density is too thin to make a body it still shows, faintly, as a falling
// stream. Water is light laid on the ground, so it obeys the cap every lit effect does: within the halo's reach of
// content the light is held to LIGHT_NEAR_MAX, which test/tokens.test.ts reads from here, and it rises to its full
// strength away from the type (common.wgsl's near_content, over the content's distance field). Content is drawn as the
// page draws it: the water runs over the ground and the tops of the page's blocks, and is never drawn over content.

// A cell's side, CSS pixels: the same number as CELL in src/effects/water.ts and in water-step.wgsl, which a test holds.
const CELL = 2.0;
// The most light, as a share of the tint laid on the ground's colour (added on a dark ground, shaded on a light one), within the halo's reach of content. Under the
// cap that keeps the dimmest text and the edges at their ratios.
const LIGHT_NEAR_MAX = 0.05;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.58;
// Where the density becomes a body, as a share of the resting density.
const EDGE = 0.34;
// How much of the water's colour the ground shows through, in the open: the body's, the deep body's, the edge's and the
// surface line's. The most any pixel takes is WATER_MAX.
const BODY_MIX = 0.46;
const DEEP_MIX = 0.16;
const EDGE_MIX = 0.8;
const SURFACE_MIX = 0.92;
const WATER_MAX = 0.85;

struct WaterView { grid: vec2u, rest: f32, pad: f32 };
@group(2) @binding(0) var<storage, read> density: array<vec4f>;
@group(2) @binding(1) var<uniform> wv: WaterView;

fn cell_at(c: vec2i) -> vec4f {
  let cc = clamp(c, vec2i(0), vec2i(wv.grid) - vec2i(1));
  return density[u32(cc.y) * wv.grid.x + u32(cc.x)];
}
// The density at a point in CSS pixels, blended from the four cells about it, as a share of the resting density.
fn rho(px: vec2f) -> f32 {
  let g = px / CELL - 0.5;
  let b = vec2i(floor(g));
  let f = fract(g);
  let top = mix(cell_at(b).x, cell_at(b + vec2i(1, 0)).x, f.x);
  let bottom = mix(cell_at(b + vec2i(0, 1)).x, cell_at(b + vec2i(1, 1)).x, f.x);
  return mix(top, bottom, f.y) / wv.rest;
}

// The density blurred again across a few cells, as the body is thresholded from a smooth field and not from the
// counts' own roughness.
fn rho_soft(px: vec2f) -> f32 {
  let r = CELL * 1.5;
  return 0.36 * rho(px) + 0.16 * (rho(px + vec2f(r, 0.0)) + rho(px - vec2f(r, 0.0)) + rho(px + vec2f(0.0, r)) + rho(px - vec2f(0.0, r)));
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  // Painted opaque: the page's own pixel, exactly.
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let d = rho_soft(css);
  if (d < 0.03) { return over_ground(c, ip); }

  // A body where the density passes the edge, and a faint one below it, so that a thin falling stream shows.
  let body = smoothstep(EDGE * 0.85, EDGE * 1.2, d);
  let thin = 0.85 * smoothstep(0.03, 0.2, d);
  let cover = max(body, thin);

  // The edge: a clear line where the density crosses the threshold. The surface: air just above, a lighter line.
  let edge = exp(-pow((d - EDGE) / 0.09, 2.0));
  let above = rho_soft(css - vec2f(0.0, 3.0));
  let surface = body * (1.0 - smoothstep(EDGE * 0.85, EDGE * 1.2, above));
  let deep = select(0.0, 1.0, rho_soft(css - vec2f(0.0, 9.0)) >= EDGE && rho_soft(css - vec2f(0.0, 18.0)) >= EDGE);
  let speed = length(cell_at(vec2i(floor(css / CELL))).yz);
  let foam = smoothstep(150.0, 340.0, speed);

  var k = BODY_MIX + DEEP_MIX * deep;
  k = mix(k, EDGE_MIX, edge);
  k = mix(k, SURFACE_MIX, surface);
  k = max(k, 0.4 * foam);
  k = min(k, WATER_MAX) * cover;
  // Held to the cap near content, over the distance field.
  let dsolid = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  k = near_content(k, LIGHT_NEAR_MAX, dsolid);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));

  // The colour: the token, paler where it is fast.
  let t1 = tint_at(ip);
  let white = vec3f(max(t1.r, max(t1.g, t1.b)));
  // Beside a slab the foam is not paled: the colour stays the token's, which the slab cap is worked out for.
  let colour = mix(tint_at(ip), white, 0.55 * foam * smoothstep(2.0, 4.0, slab_distance(css)));
  return over(c, mix(gnd, colour, k));
}
