// Godrays: a warm light sits behind the page near the top of the view, drifting slowly from side to side (light.ts says
// where, and it arrives as u.light). Rays fan out from it across the ground, and every solid pixel casts a shadow in
// them: each pixel marches 48 samples towards the light over the content's distance field, and what it meets takes
// light away. Content is drawn as the page draws it, and only the ground is lit. Near content the light is held to
// LIGHT_NEAR_MAX, so that text keeps its contrast: test/tokens.test.ts reads that constant from here.

// The most light, as a share of the tint added to the ground's colour, within the halo's reach of content. Under the cap
// that keeps the dimmest text and the edges at their ratios (test/tokens.test.ts works it out and holds this to it).
const LIGHT_NEAR_MAX = 0.05;
// The most light, in the open, at the middle of a ray.
const LIGHT_FAR_MAX = 0.55;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.37;
// Samples marched from each pixel to the light.
const SAMPLES = 48;
// The share of the light one fully solid sample takes away.
const SHADOW = 0.32;
// How far the rays carry, CSS pixels: the distance at which they are half as bright.
const REACH = 640.0;
// How wide the light's own glow is, CSS pixels.
const GLOW = 120.0;

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  // Painted opaque, so there is ground nowhere in it: the page's own pixel, exactly.
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }

  let px = v.uv * u.res;
  let light = u.light * u.res;
  let rel = px - light;
  let d = length(rel) / u.scale;
  let a = atan2(rel.y, rel.x);

  // Shafts: three slow waves round the light, summed, so that the light comes in bands of different widths.
  let s = 0.5 * sin(a * 19.0 + u.time * 0.11) + 0.3 * sin(a * 33.0 - u.time * 0.07 + 1.3)
        + 0.2 * sin(a * 53.0 + u.time * 0.05 + 4.0);
  let shaft = smoothstep(-0.55, 0.8, s);
  let fall = 1.0 / (1.0 + (d / REACH) * (d / REACH));
  let rays = (0.35 + 0.65 * shaft) * fall;
  let glow = exp(-d / GLOW);

  // The march: from this pixel to the light, every sample reading how much of the page is there.
  var through = 1.0;
  let start = hash(px, 0.0);
  for (var i = 0; i < SAMPLES; i++) {
    let f = (f32(i) + start) / f32(SAMPLES);
    let q = mix(px, light, f * 0.97);
    let o = occupancy(textureSampleLevel(halo, smp, q / u.res, 0.0).r * FIELD_MAX);
    through *= 1.0 - SHADOW * o;
    if (through < 0.01) { break; }
  }

  let dsolid = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(LIGHT_FAR_MAX * (rays + glow) * through, LIGHT_NEAR_MAX, dsolid);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(px / u.scale));
  let lit = min(u.ground.rgb + u.tint.rgb * k, vec3f(1.0));
  return over(c, lit);
}
