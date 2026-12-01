// Godrays: a warm light sits behind the page at the mouse, or drifts near the top of the view while there is no pointer
// (light.ts says where, and it arrives as u.light). Rays fan out from it across the ground, and the page's own solid
// pixels cast shadows in them: each pixel marches 48 samples towards the light over the content's distance field, read
// with a 1 CSS px edge (`letter` below) so that a letter's shadow is the letter's shape, not the 6 px soft outline the
// other effects' `occupancy` gives; and what it meets takes light away. The field is half the canvas's size and one
// byte a texel, which keeps the march as cheap as it was (the page texture itself, read 48 times a pixel, was not:
// 28 to 29 ms at the 95th percentile while scrolling at 2560 by 1600, against a 25 ms budget). Content is drawn as the page draws it,
// and only the ground is lit. The ground beside text is not held dim, at Chris's word (2026-11-28): the visitor sets
// how bright it is there by where they put the mouse. Beside a pale slab the light is still held to SLAB_NEAR_MAX.
// On a light ground (mode) the exemption does not hold (Chris, 2026-11-28): the light is a shade there, which
// darkens the ground under dark text, so beside content it is held to LIGHT_NEAR_MAX as the other lit effects are, and
// text keeps 7:1 (smoke/light.spec.ts). On a dark ground nothing here changes.

// The most light, in the open, at the middle of a ray.
const LIGHT_FAR_MAX = 0.55;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.37;
// The most shade within the halo's reach of content, on a light ground only (the same cap the other lit effects have).
const LIGHT_NEAR_MAX = 0.05;
// Samples marched from each pixel to the light.
const SAMPLES = 48;
// The settings (settings.ts) are in u.params[0]: x scales the light's brightness (the caps below still apply last), y is the
// share of the light one fully solid sample takes away, z is how far the rays carry, CSS pixels: the distance at which
// they are half as bright.
// How wide the light's own glow is, CSS pixels.
const GLOW = 120.0;

// How much of a sample is content: 1 on a letter, 0 one CSS pixel off it.
fn letter(d: f32) -> f32 {
  return 1.0 - smoothstep(0.0, 1.0, d);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  // Painted opaque, so there is ground nowhere in it: the page's own pixel, exactly.
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let px = v.uv * u.res;
  let light = u.light * u.res;
  let rel = px - light;
  let d = length(rel) / u.scale;
  let a = atan2(rel.y, rel.x);

  // Shafts: three slow waves round the light, summed, so that the light comes in bands of different widths.
  let s = 0.5 * sin(a * 19.0 + u.time * 0.11) + 0.3 * sin(a * 33.0 - u.time * 0.07 + 1.3)
        + 0.2 * sin(a * 53.0 + u.time * 0.05 + 4.0);
  let shaft = smoothstep(-0.55, 0.8, s);
  let reach = u.params[0].z;
  let fall = 1.0 / (1.0 + (d / reach) * (d / reach));
  let rays = (0.35 + 0.65 * shaft) * fall;
  let glow = exp(-d / GLOW);

  // The march: from this pixel to the light, every sample reading how much of the page is there.
  var through = 1.0;
  let start = hash(px, 0.0);
  for (var i = 0; i < SAMPLES; i++) {
    let f = (f32(i) + start) / f32(SAMPLES);
    let q = mix(px, light, f * 0.97);
    let o = letter(textureSampleLevel(halo, smp, q / u.res, 0.0).r * FIELD_MAX);
    through *= 1.0 - u.params[0].y * o;
    if (through < 0.01) { break; }
  }

  var k = LIGHT_FAR_MAX * u.params[0].x * (rays + glow) * through;
  if (mode > 0.5) {
    k = near_content(k, LIGHT_NEAR_MAX, textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX);
  }
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(px / u.scale));
  let lit = lay(gnd, tint_at(ip), k, ip);
  return over(c, lit);
}
