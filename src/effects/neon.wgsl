// Neon: a room at night with tubes lit in it. Tubes run above the section rules, outside the cards' left edges and round
// the hero button (light.ts's placeTubes sets each at least 8 CSS px off the content, so that a tube is a light on open
// ground; at most six in view, handed in as u.tubes, each with how lit it is, which light.ts works out from the clock:
// struck one by one, then a hum with a stutter now and then). Each tube is a white-hot core in its own colour with a bloom
// round it that falls off over a couple of hundred CSS pixels, and a pixel marches 8 samples towards the nearest point
// on each tube over the content's distance field, so that the content in the way casts a soft shadow (six tubes, 48
// samples). The ground is dark overall. Content is drawn as the page draws it, under the readability cap: within 6 CSS
// px of content the light is held to LIGHT_NEAR_MAX, which test/tokens.test.ts reads from here.

// The most light, as a share of the tint laid on the ground's colour (added on a dark ground, shaded on a light one), within 6 CSS px of content.
const LIGHT_NEAR_MAX = 0.05;
// The most light in the open, in the bloom close to a lit tube.
const LIGHT_FAR_MAX = 0.95;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.34;
// How much of the ground's own colour is left: it is night.
const NIGHT = 0.3;
// Samples marched towards each tube.
const PER_TUBE = 8;
// The share of a tube's light one fully solid sample takes away.
const SHADOW = 0.55;
// How far the bloom carries, CSS pixels: a tight halo round the tube, and the long fall-off, which is lost by about 220.
const TIGHT = 9.0;
// The settings (settings.ts) are in u.params[0]: x scales LIGHT_FAR_MAX (the caps still apply last), and y is the long
// fall-off's width, CSS pixels.
// How thick the tube's glowing core is, CSS pixels (its width is twice this).
const CORE = 1.3;

// The nearest point to p on the segment from a to b.
fn nearest(a: vec2f, b: vec2f, p: vec2f) -> vec2f {
  let ab = b - a;
  let t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return a + ab * t;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let px = v.uv * u.res;
  let start = hash(px, 0.0);
  var strength = 0.0;
  var colour = vec3f(0.0);
  // The bloom's tint, and how much of the core's white-hot centre reaches this pixel.
  var core = 0.0;
  var core_colour = vec3f(0.0);
  var near_tube = 0.0;
  let tubes = i32(u.counts.y);
  let wide = u.params[0].y;
  for (var i = 0; i < tubes; i++) {
    let level = u.tubeState[i].x;
    if (level <= 0.0) { continue; }
    let t = u.tubes[i];
    let a = (t.xy - u.page) * u.scale;
    let b = (t.zw - u.page) * u.scale;
    let q = nearest(a, b, px);
    let d = distance(px, q) / u.scale;
    if (d > 4.0 * wide) { continue; }
    // The set for this ground, by a mix on `mode` (0 or 1) and not tint_at's select: on the brochure's look picture a select
    // here moved levels (the compiler's rounding), a mix with mode 0 is the dark set exactly.
    let hue = mix(mix(u.tint.rgb, u.tint_light.rgb, mode), mix(u.tint2.rgb, u.tint2_light.rgb, mode), u.tubeState[i].y);

    var through = 1.0;
    for (var j = 0; j < PER_TUBE; j++) {
      let f = (f32(j) + start) / f32(PER_TUBE);
      let s = mix(px, q, f);
      through *= 1.0 - SHADOW * occupancy(textureSampleLevel(halo, smp, s / u.res, 0.0).r * FIELD_MAX);
    }

    let glow = 0.6 * exp(-d / TIGHT) + 0.4 * exp(-d / wide);
    let w = level * glow * through;
    strength += w;
    colour += hue * w;
    // The core: a thin bright line, lit with the tube, and a little soft at its edge.
    let line = level * (1.0 - smoothstep(CORE * 0.6, CORE * 1.6, d));
    if (line > core) {
      core = line;
      core_colour = hue;
    }
    near_tube = max(near_tube, level * (1.0 - smoothstep(2.0, 14.0, d)));
  }

  let dsolid = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  let hue = colour / max(strength, 1e-4);
  // Within 6 CSS px of content the light is held to the cap, as in every lit effect. A tube is set 8 px or more off the
  // content, so its own glow, close to it, is let through once the pixel is clear of content.
  var k = near_content(LIGHT_FAR_MAX * u.params[0].x * (1.0 - exp(-strength * 1.5)), LIGHT_NEAR_MAX, dsolid);
  let bright = LIGHT_FAR_MAX * u.params[0].x * (1.0 - exp(-strength * 1.5));
  k = max(k, bright * near_tube * smoothstep(7.4, 8.4, dsolid));
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(px / u.scale));
  // It is night on a dark ground. A light ground is not darkened: the tubes shade it as they are, there being no night to lay them on.
  let night = mix(NIGHT, 1.0, mode);
  var lit = lay(gnd * night, hue, k, ip);
  // The white-hot centre: the tube's colour pushed to its brightest channel, over the bloom. On a light ground the core is the
  // tube's own colour, since a paler centre would be lost against the ground.
  let hot = mix(mix(core_colour, vec3f(max(core_colour.r, max(core_colour.g, core_colour.b))), 0.7), core_colour, mode);
  lit = mix(lit, hot, core * smoothstep(7.4, 8.4, dsolid));
  return over(c, lit);
}
