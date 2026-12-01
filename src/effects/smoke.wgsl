// Smoke and fire: flames lick up from the tops of the headings and smoke rises from them, curling and thinning (the fluid
// is smoke-step.wgsl's, on a grid of CELL CSS px cells, run by src/canvas/smoke-gpu.ts; here it is drawn). Both are light
// laid on the ground, so they obey the same cap as every lit effect: within the halo's reach of content the light is held
// to LIGHT_NEAR_MAX, which test/tokens.test.ts reads from here, and it rises to its full strength away from the type
// (common.wgsl's near_content, over the content's distance field). Content is drawn as the page draws it; fire and
// smoke are on the ground only. The flame is the `--flame` token, pushed to white-hot where it is hottest, and the
// smoke is the `--smoke` token. The flames rise from the letters of the headings in tongues; the fire's heat is carried
// as a soft glow round them, and the smoke is sampled smoothly, across several taps, so that it reads as wisps and not as
// the grid's blocks. Page content is never moved: the shimmer above the flames is in the smoke and the glow, not in the
// type.

// A cell's side, CSS pixels: the same number as SMOKE_CELL in src/effects/smoke.ts, which a test holds.
const CELL = 4.0;
// The most light, as a share of the tint laid on the ground's colour (added on a dark ground, shaded on a light one), within the halo's reach of content. Under the
// cap that keeps the dimmest text and the edges at their ratios.
const LIGHT_NEAR_MAX = 0.05;
// The most light in the open: flames are bright, smoke is a veil.
const LIGHT_FAR_MAX = 0.95;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.5;
const FLAME_STRENGTH = 1.0;
// How much light the flames' glow lays on the ground round them.
const GLOW_STRENGTH = 0.32;
const SMOKE_STRENGTH = 0.32;
// The settings (settings.ts) are in u.params[0]: x scales the smoke's density, so that more of it shows and what shows is thicker.

@group(2) @binding(0) var fluid: texture_2d<f32>;

fn cell(c: vec2i) -> vec4f {
  let d = vec2i(textureDimensions(fluid));
  if (c.x < 0 || c.y < 0 || c.x >= d.x || c.y >= d.y) { return vec4f(0.0); }
  return textureLoad(fluid, c, 0);
}
// The fluid at a point in cell space, blended from the four cells about it.
fn at(p: vec2f) -> vec4f {
  let g = p - vec2f(0.5);
  let b = vec2i(floor(g));
  let f = fract(g);
  // Smoothed, so that the blend has no creases at the cells' edges.
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(cell(b), cell(b + vec2i(1, 0)), s.x), mix(cell(b + vec2i(0, 1)), cell(b + vec2i(1, 1)), s.x), s.y);
}
// The same, softened across five taps half a cell to a side: what is drawn as smoke and as glow.
fn at_soft(p: vec2f) -> vec4f {
  return 0.4 * at(p) + 0.15 * (at(p + vec2f(0.7, 0.0)) + at(p - vec2f(0.7, 0.0)) + at(p + vec2f(0.0, 0.7)) + at(p - vec2f(0.0, 0.7)));
}
fn value_noise(p: vec2f, z: f32) -> f32 {
  let b = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(b, z), hash(b + vec2f(1.0, 0.0), z), s.x), mix(hash(b + vec2f(0.0, 1.0), z), hash(b + vec2f(1.0, 1.0), z), s.x), s.y);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  // Painted opaque: the page's own pixel, exactly.
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let q = css / CELL;
  let t = u.time;
  // The grid is coarse, so the flames' edges are broken up with moving noise that rises with the heat: the tongues are
  // pulled sideways and licked upwards.
  let flick = vec2f(value_noise(q * vec2f(3.2, 1.1) + vec2f(0.0, -t * 5.0), 1.0), value_noise(q * vec2f(3.2, 1.1) + vec2f(7.0, -t * 4.2), 2.0)) - vec2f(0.5);
  let near = at(q);
  let s = at(q + flick * vec2f(2.2, 3.4));
  let heat = s.w;
  // Streaks that rise with the heat: tongues.
  let streak = value_noise(vec2f(q.x * 1.3, q.y * 0.2 + t * 4.0), 6.0);
  let tongue = heat * (0.4 + 1.2 * streak);

  // Heat shimmer above the flames: the air over them wavers, so the glow and the smoke are drawn through a moving ripple.
  let hot_above = at(q + vec2f(0.0, 4.0)).w;
  let ripple = vec2f(value_noise(css * vec2f(0.09, 0.06) + vec2f(0.0, -t * 6.0), 8.0), value_noise(css * vec2f(0.09, 0.06) + vec2f(5.0, -t * 5.0), 9.0)) - vec2f(0.5);
  let soft = at_soft(q + ripple * (0.6 + 4.0 * min(hot_above, 1.0)));
  let smoke = soft.z * (0.75 + 0.5 * value_noise(q * 0.8 + vec2f(3.0, -t * 0.7), 4.0)) * u.params[0].x;
  // The glow: heat spread wide, flickering a little, so that the flames light the ground round them.
  let wide = 0.25 * (at(q + vec2f(3.0, 0.0)).w + at(q - vec2f(3.0, 0.0)).w + at(q + vec2f(0.0, 3.0)).w + at(q - vec2f(0.0, 3.0)).w);
  let glow = smoothstep(0.02, 0.7, wide + 0.3 * near.w) * (0.8 + 0.4 * value_noise(vec2f(t * 7.0, q.x * 0.3), 11.0));

  let flame = smoothstep(0.18, 0.72, tongue);
  let core = smoothstep(0.62, 1.1, tongue);
  let veil = 1.0 - exp(-2.6 * smoke);
  let kf = min(FLAME_STRENGTH * flame + GLOW_STRENGTH * glow, 1.0);
  let ks = SMOKE_STRENGTH * smoothstep(0.02, 0.8, veil);
  let total = min(kf + ks, LIGHT_FAR_MAX);
  if (total <= 0.0) { return over_ground(c, ip); }

  // The flame's colour, all from the token: red where it is cool, the token itself in the body of the tongue, and a hot
  // yellow-white at its heart.
  let t1 = tint_at(ip);
  let peak = max(t1.r, max(t1.g, t1.b));
  let red = vec3f(t1.r, t1.g * 0.32, t1.b * 0.25);
  let yellow = vec3f(peak, mix(t1.g, peak, 0.9), mix(t1.b, peak, 0.55));
  let fire = mix(mix(red, tint_at(ip), smoothstep(0.12, 0.5, tongue)), yellow, core);
  let share = kf / max(kf + ks, 1e-4);
  let colour = mix(tint2_at(ip), fire, share);

  let dsolid = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(total, LIGHT_NEAR_MAX, dsolid);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));
  // Laid over the ground, not added to it: where the cap holds the light the ground only loses to the colour.
  let lit = mix(gnd, colour, k);
  return over(c, lit);
}
