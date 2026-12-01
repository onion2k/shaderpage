// Shared by every effect: the uniform struct, the bindings, the full-screen vertex shader, and the helpers an effect
// draws with. Joined in front of each effect's file (and of halo.wgsl) before it is compiled, so that the layout the
// script packs (uniforms.ts) is said once and a test holds it equal to what WGSL works out for this struct.

struct U {
  res: vec2f,      // canvas grid, in device pixels
  time: f32,
  count: f32,      // live ripples
  scale: f32,      // device pixels per CSS pixel
  scroll: f32,     // -1..1, from scroll speed
  pointer: vec2f,  // device pixels from the canvas's corner; -1, -1 when there is none
  frame: f32,      // frames drawn so far
  boxCount: f32,
  page: vec2f,     // how far the page is scrolled, CSS pixels
  light: vec2f,    // the light's place, 0..1 of the canvas
  ground_mode: f32, // 0 where the ground is dark, 1 where it is light (src/effects/ground-mode.ts)
  ground: vec4f,   // the --ground token
  tint: vec4f,     // the effect's own token colour
  ripples: array<vec4f, 8>,   // x, y as 0..1 of the canvas, start time, strength
  boxes: array<vec4f, 64>,    // x, y, width, height of each block, CSS pixels, page coordinates
  counts: vec4f,   // x: webs, y: tubes
  tint2: vec4f,    // the effect's second token colour (the neon's cool one)
  tubes: array<vec4f, 6>,     // x1, y1, x2, y2 of each neon tube, CSS pixels, page coordinates
  tubeState: array<vec4f, 6>, // x: how lit, 0..1; y: 0 for the warm colour, 1 for the cool one
  webA: array<vec4f, 16>,     // x, y of the corner (page, CSS pixels), the radius drawn out to, a seed
  webB: array<vec4f, 16>,     // the quarter it fans into as signs, how much is drawn 0..1, how far it has sagged 0..1
  boxKinds: array<vec4f, 16>, // what each box is (BOX_KINDS in src/effects/boxes.ts), four to a vec4f
  tint_light: vec4f,  // the effect's first colour on a light ground (a shader picks a set by mode_at, at each pixel)
  tint2_light: vec4f, // the second
  params: array<vec4f, 2>,    // the drawn effect's settings (src/effects/settings.ts says which slot each is), x y z w of each
};
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: U;
// The ground's colour at each pixel (ground-map.wgsl draws it on each upload: the base ground, then each band over it).
// Read by `textureLoad` at the pixel, exactly. Nothing reads it yet (plans/ground-map.md, part 4).
@group(0) @binding(3) var ground_tex: texture_2d<f32>;
// The blurred mask (halo.wgsl), made once each upload. Group 1, so the passes that make it do not bind it.
@group(1) @binding(0) var halo: texture_2d<f32>;
// The same, from text on the ground alone, leaving out the pale slabs (halo.wgsl's fs_seed_text): what the near-content cap
// reads. (binding 1 of group 1 is the jump-flood's seeds, in halo.wgsl.)
@group(1) @binding(2) var halo_text: texture_2d<f32>;

struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) inst: f32 };

@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: V;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
  o.inst = f32(n);
  return o;
}

// How far from the ground's colour (in unit RGB) a pixel must be, and how opaque, to count as content and not
// as the hero's faint chart lines. The lines are about 0.13 from the ground and the lightest edge is 0.62.
const SOLID_FAR_LOW = 0.2;
const SOLID_FAR_HIGH = 0.3;
const SOLID_ALPHA_LOW = 0.5;
const SOLID_ALPHA_HIGH = 0.9;
// How far from solid pixels the halo reaches, CSS pixels.
const HALO_CSS = 6.0;

// The ground at a pixel of the canvas (plans/ground-map.md): the base ground, or the colour of the innermost band over
// it, read exactly. A pixel off the texture takes the nearest one's.
fn ground_at(p: vec2i) -> vec3f {
  let last = vec2i(textureDimensions(ground_tex)) - vec2i(1);
  return textureLoad(ground_tex, clamp(p, vec2i(0), last), 0).rgb;
}

// Whether a ground is light: relative luminance above this. Equal to LIGHT_GROUND_LUMINANCE in src/effects/ground-mode.ts,
// and the weights and the curve below are that file's: test/fx-ground-mode.test.ts reads them from here.
const LIGHT_GROUND_LUMINANCE = 0.4;

fn srgb_to_linear(v: f32) -> f32 {
  return select(pow((v + 0.055) / 1.055, 2.4), v / 12.92, v <= 0.04045);
}

// 0 where a ground is dark, 1 where it is light.
fn mode_at(g: vec3f) -> f32 {
  let lum = 0.2126 * srgb_to_linear(g.r) + 0.7152 * srgb_to_linear(g.g) + 0.0722 * srgb_to_linear(g.b);
  return select(0.0, 1.0, lum > LIGHT_GROUND_LUMINANCE);
}

// The effect's first and second colours at a pixel: the set for the ground there (u.tint and u.tint2 on a dark one,
// the light pair on a light one).
fn tint_at(p: vec2i) -> vec3f {
  return select(u.tint.rgb, u.tint_light.rgb, mode_at(ground_at(p)) > 0.5);
}
fn tint2_at(p: vec2i) -> vec3f {
  return select(u.tint2.rgb, u.tint2_light.rgb, mode_at(ground_at(p)) > 0.5);
}

// 1 where the pixel `p` is content, 0 where it is ground, and between across an edge. Reads the texture's alpha, which a
// masked page leaves at 0 where nothing was painted, and its colour against the ground's at that pixel. Chrome 158 gives the
// texture with straight (not premultiplied) alpha: measured, an edge pixel drawn as rgb + ground * (1 - a) was
// up to 241 levels off the plain page, and as mix(ground, rgb, a) it is within 1.
fn solid_mask(c: vec4f, p: vec2i) -> f32 {
  let far = distance(c.rgb, ground_at(p));
  return smoothstep(SOLID_ALPHA_LOW, SOLID_ALPHA_HIGH, c.a) * smoothstep(SOLID_FAR_LOW, SOLID_FAR_HIGH, far);
}

// A light of colour `tint`, at strength `k` (0..1), laid on `base`, at pixel `p`. On a dark ground it is added: a warm light
// is a warm glow. On a light ground there is nothing to add to, so the light takes away what the tint does not hold: `1 - tint`
// times `k` from each channel, and a warm light is a warm shade. The caps (near_content, near_slab) are applied to `k` before
// this, so they bound the change in either direction. Smoke and Water mix toward their colour instead, which shades a light
// ground by itself when the colour is darker than it, and do not use this.
fn lay(base: vec3f, tint: vec3f, k: f32, p: vec2i) -> vec3f {
  if (mode_at(ground_at(p)) > 0.5) { return max(base - (vec3f(1.0) - tint) * k, vec3f(0.0)); }
  return min(base + tint * k, vec3f(1.0));
}

// The page's pixel (straight alpha, as above) drawn over a ground: what is painted keeps its colour, and what is not
// shows the ground through it. `base` is the ground as the effect has lit it.
fn over(c: vec4f, base: vec3f) -> vec4f {
  return vec4f(mix(base, c.rgb, c.a), 1.0);
}

// The page over the plain ground at pixel `p`.
fn over_ground(c: vec4f, p: vec2i) -> vec4f {
  return over(c, ground_at(p));
}

// A hash of a place and a step number, in 0..1: all chance in an effect comes from here, so a stepped test gets the
// same picture every run.
fn hash(p: vec2f, step: f32) -> f32 {
  var q = fract(vec3f(p.x, p.y, step) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// The distance field of the content mask (halo.wgsl) holds, in each texel, the distance in CSS pixels to the nearest
// solid pixel as a share of FIELD_MAX. Equal to FIELD_MAX in src/canvas/field.ts: a test holds them so.
const FIELD_MAX = 48.0;

// How strongly a light shines at a pixel once the readability halo is allowed for. `k` is the light's strength out in
// the open; `near` is the effect's own LIGHT_NEAR_MAX, the most it may light within 6 CSS px of content (the cap
// test/tokens.test.ts holds it under); `d` is the distance in CSS px from the pixel to the nearest solid pixel. Within
// 7 (6, and a texel for the field's own rounding) the light is held to `near`; from there it rises, by a smoothstep, to
// all of `k` at 24.
fn near_content(k: f32, near: f32, d: f32) -> f32 {
  return mix(min(k, near), k, smoothstep(7.0, 24.0, d));
}

// How much of a light the content in the way takes: 1 on content, falling to 0 at 6 CSS px from it. The marches read
// the field with this, so that shadows have soft edges and the thin gaps between letters still hold some back.
fn occupancy(d: f32) -> f32 {
  return 1.0 - smoothstep(0.0, 6.0, d);
}

// The kinds of box that are pale slabs, whose own edge against the ground is what must stay at 3:1 (src/effects/boxes.ts's
// BOX_KINDS: card 1, button 3, field 8). Details are not: their edge is the page's `--edge`, held as text is.
fn in_slab(kind: u32) -> bool {
  return kind == 1u || kind == 3u || kind == 8u;
}

// CSS pixels from a point of the view to the nearest slab box: 0 inside one, and a large number where there is none.
fn slab_distance(css: vec2f) -> f32 {
  var best = 1e4;
  for (var k = 0; k < i32(u.boxCount); k++) {
    let ku = u32(k);
    if (in_slab(u32(u.boxKinds[ku >> 2u][ku & 3u]))) {
      let b = u.boxes[k];
      let half = b.zw * 0.5;
      let q = abs(css - (b.xy - u.page + half)) - half;
      best = min(best, length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0));
    }
  }
  return best;
}

// How strongly a light shines beside a slab: within 2 CSS px of its edge the light is held to `near`, the effect's own
// SLAB_NEAR_MAX (what keeps the dimmest slab colour at 3:1 against the ground, which test/tokens.test.ts works out), and
// from there it rises to all of `k` by 4. `d` is slab_distance.
fn near_slab(k: f32, near: f32, d: f32) -> f32 {
  return mix(min(k, near), k, smoothstep(2.0, 4.0, d));
}
