// Ink bleed: where the pointer has wet the paper, the ink of the content beside it wicks out into the ground along the
// paper's fibres (ink-step.wgsl does that, src/canvas/ink-gpu.ts runs it); here the ink is laid on the ground in the
// content's own colour, faded once it has been dry a while. Only the ground is drawn on, and within the halo of text it
// is held to LIGHT_NEAR_MAX, which test/tokens.test.ts reads from here, as it reads the slab cap. Nothing moves: the
// content is drawn as the page draws it. (A Cockle setting that bent the page where it was wet was tried and dropped at
// Chris's word, 2026-11-29: at 2 CSS px it doubled the words of small text over themselves.)

// The most the ground beside text is moved toward the ink's colour, within the halo's reach of content.
const LIGHT_NEAR_MAX = 0.05;
// The most within 2 CSS px of a pale slab's edge.
const SLAB_NEAR_MAX = 0.35;
// How strongly the ink shows in the open, at its fullest.
const INK_MAX = 0.75;
// As in ink.ts and ink-step.wgsl.
const CELL = 2.0;
const FADE_TIME = 5.0;
// The settings (settings.ts) are in u.params[0]: x is Fades after, seconds.

// The ink and the paper as the last step left them.
@group(2) @binding(0) var ink_field: texture_2d<f32>;
@group(2) @binding(1) var paper_field: texture_2d<f32>;

// The ink in a cell as it shows now: dry ink fades once it has been dry for Fades after.
fn ink_at(c: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(ink_field));
  if (any(c < vec2i(0)) || any(c >= size)) { return vec4f(0.0); }
  let ink = textureLoad(ink_field, c, 0);
  let dried = textureLoad(paper_field, c, 0).y;
  if (dried < 0.0) { return ink; }
  return ink * (1.0 - clamp((u.time - dried - u.params[0].x) / FADE_TIME, 0.0, 1.0));
}

// The ink at a point of the view, CSS pixels, between the four nearest cells.
fn ink_between(css: vec2f) -> vec4f {
  let q = css / CELL - 0.5;
  let b = vec2i(floor(q));
  let f = q - floor(q);
  return mix(mix(ink_at(b), ink_at(b + vec2i(1, 0)), f.x), mix(ink_at(b + vec2i(0, 1)), ink_at(b + vec2i(1, 1)), f.x), f.y);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let ink = ink_between(css);
  if (ink.a <= 0.001) { return over(c, gnd); }
  let colour = clamp(ink.rgb / ink.a, vec3f(0.0), vec3f(1.0));
  // The ink is darker where it pooled and in the paper's weave: a little texture fixed to the page.
  let weave = 0.82 + 0.18 * hash(floor((css + u.page) / 1.5), 3.0);
  let strength = INK_MAX * smoothstep(0.0, 0.8, ink.a) * weave;

  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(strength, LIGHT_NEAR_MAX, d);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));
  return over(c, mix(gnd, colour, k));
}
