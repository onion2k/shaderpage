// Shadows: a soft contact shadow under each painted block of the page, as if each sat a few pixels above the paper
// (plans/quiet-effects.md, part 2). What casts is anything painted, read from the texture's alpha, so a white card on a
// white page casts as well as a pale one on a dark page; text on the ground does not cast, so letters are never given drop
// shadows. The shadow is drawn on the ground alone: a painted pixel is drawn as the page draws it. It is still: nothing in
// it moves but the page, so it is drawn only when the page is uploaded or scrolled.
// Near text the shade is held to LIGHT_NEAR_MAX, and beside a slab's edge to SLAB_NEAR_MAX: test/tokens.test.ts reads both.

// The most shade within the halo's reach of text: none.
const LIGHT_NEAR_MAX = 0.0;
// The most shade within 2 CSS px of a slab's edge, as a share taken from the ground.
const SLAB_NEAR_MAX = 0.3;
// The darkest the shadow is, at Strength ×1, as a share taken from the ground.
const SHADOW_MAX = 0.22;
// A dark ground has little to take from: the shadow is that much deeper there, so that it shows at all.
const DARK_GAIN = 2.5;
// Taps of the blur, on a fixed spiral: the same at every pixel, so the picture is exact and has no noise.
const TAPS = 16;
const GOLDEN = 2.39996323;
const DEG = 0.0174532925;
// The settings (settings.ts) are in u.params[0]: x is Depth and y Softness, CSS px; z scales SHADOW_MAX; w is the angle
// the light comes from, degrees from straight above.

// How much of a tap is a caster: its paint, less what is text on the ground (halo_text is 0 on a letter's pixel).
fn caster(uv: vec2f) -> f32 {
  let a = textureSampleLevel(tex, smp, uv, 0.0).a;
  let d_text = textureSampleLevel(halo_text, smp, uv, 0.0).r * FIELD_MAX;
  return a * smoothstep(0.5, 1.5, d_text);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let px = v.uv * u.res;
  let css = px / u.scale;
  let depth = u.params[0].x;
  let soft = u.params[0].y;
  let angle = u.params[0].w * DEG;
  // The shadow falls away from the light: straight down at 0°, down and to the right with the light from the upper left.
  let fall = vec2f(-sin(angle), cos(angle)) * depth;
  let centre = css - fall;

  var sum = 0.0;
  var weights = 0.0;
  for (var i = 0; i < TAPS; i++) {
    let r = sqrt((f32(i) + 0.5) / f32(TAPS));
    let t = f32(i) * GOLDEN;
    let w = exp(-2.0 * r * r);
    let at = centre + vec2f(cos(t), sin(t)) * r * soft;
    sum += w * caster(at * u.scale / u.res);
    weights += w;
  }
  let cover = sum / weights;

  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(SHADOW_MAX * u.params[0].z * cover, LIGHT_NEAR_MAX, d);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));
  // On a light ground the shade is taken from it, as `lay` does with a black tint; on a dark one it is deepened.
  let shade = select(min(k * DARK_GAIN, 0.9), k, mode > 0.5);
  return over(c, gnd * (1.0 - shade));
}
