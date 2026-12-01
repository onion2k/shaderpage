// Caustics: the moving net of light that water throws on a floor, made from layered noise on the ground alone. It leaves
// content as the page draws it and moves no pixels. The net's formula is the tileable water caustic that Dave Hoskins
// published on Shadertoy, itself after Joltz0r's; it is run twice, at two sizes and speeds, and the two are summed.
// Near content the light is held to LIGHT_NEAR_MAX, which test/tokens.test.ts reads from here.

// The most light, as a share of the tint laid on the ground's colour (added on a dark ground, shaded on a light one), within the halo's reach of content.
const LIGHT_NEAR_MAX = 0.05;
// The most light in the open, where the net is brightest.
const LIGHT_FAR_MAX = 0.5;
// The most light within 2 CSS px of a pale slab's edge: what keeps the slab at 3:1 against the ground (test/tokens.test.ts).
const SLAB_NEAR_MAX = 0.33;
// The settings (settings.ts) are in u.params[0]: x scales LIGHT_FAR_MAX (the caps still apply last), y is how wide one tile of
// the net is, CSS pixels, and z scales the net's speed.
const TAU = 6.28318530718;

fn net(uv: vec2f, time: f32) -> f32 {
  let p = (uv * TAU) % TAU - 250.0;
  var i = p;
  var c = 1.0;
  let inten = 0.005;
  for (var n = 0; n < 5; n++) {
    let t = time * (1.0 - 3.5 / f32(n + 1));
    i = p + vec2f(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2f(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let px = v.uv * u.res;
  let uv = px / (u.scale * u.params[0].y);
  // Two layers: a broad slow net, and a finer quicker one drifting the other way, so that the pattern never repeats
  // the same way twice.
  let broad = net(uv, u.time * u.params[0].z * 0.5 + 23.0);
  let fine = net(uv * 1.7 + vec2f(0.37, 0.61), u.time * u.params[0].z * 0.8 + 71.0);
  let n = clamp(0.7 * broad + 0.45 * fine, 0.0, 1.0);

  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(LIGHT_FAR_MAX * u.params[0].x * n, LIGHT_NEAR_MAX, d);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(px / u.scale));
  let lit = lay(gnd, tint_at(ip), k, ip);
  return over(c, lit);
}
