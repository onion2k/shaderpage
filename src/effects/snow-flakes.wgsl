// Snow's flakes drawn, in two passes into one layer the size of the canvas (RGBA, snow.wgsl lays it over the ground, and
// then the page over it, so a flake is never drawn over content):
//  - the flakes, one instanced quad each, a soft-edged disc shaded a little (brighter toward the upper left, a soft
//    rim) and stretched along its velocity when it is fast. Red holds coverage and green coverage times shade, so that
//    flakes over one another add up as one over another does; the layer's alpha is the coverage too.
//  - the glints, FACETS to a flake: a small sharp bright core with a short four-point star that comes up and goes again,
//    each facet at its own place on the flake with its own hashed rate and phase. They are added into blue. Resting
//    flakes all glint; falling ones, a share of them. At any moment a few percent of resting flakes are glinting.
// The records are the ones snow-step.wgsl steps. A module of its own, shared with nothing.

struct Flake {
  pos: vec2f,
  kick: vec2f,
  timer: f32,
  life: f32,
  mode: u32,
  gen: u32,
  radius: f32,
  speed: f32,
  phase: f32,
  vel: vec2f,
};
@group(0) @binding(0) var<storage, read> flakes: array<Flake>;
// The view, CSS pixels (x, y), and the snow's time in seconds (z), so that the glints go on and off with the steps.
@group(0) @binding(1) var<uniform> extent: vec4f;
// The Size setting (x: scales every flake's radius) and the Glints setting (y: how bright they are, 0 for none); 1, 1 at the defaults.
@group(0) @binding(2) var<uniform> look: vec4f;

// Seconds a fading flake takes to go: the same number as snow-step.wgsl's, which a test holds.
const FADE_SECONDS: f32 = 1.0;
// The most a flake covers the ground, at its middle.
const PEAK: f32 = 0.96;
// The rim: coverage falls from its full value to nothing between this far inside the radius and this far outside it,
// CSS pixels, so a flake is half there at its radius.
const SOFT: f32 = 0.85;
const REACH: f32 = 0.85;
// The quad is this much wider than the radius, so that the rim is not cut off.
const MARGIN: f32 = 1.0;
// Shading (numbers written in place, to keep the download small): the flake's colour as a share of the token, which is the
// most it is. At its middle it is 0.91; it runs from 1.0 toward the upper left (the light) to 0.82 toward the lower
// right, and the rim is 0.07 darker.
// Stretch: from this speed (CSS px a second) a flake is drawn longer along its velocity, by up to STRETCH_MOST more
// over STRETCH_SPAN more of speed, its area kept the same.

// The glints.
const FACETS: u32 = 2u;
// Each facet is lit for a window of this many seconds out of a period of this many, each its own, so that under a twentieth
// of the facets are lit at once.
// The share of falling flakes that glint at all, and how bright they glint against a resting flake's.
// A star's arms are this long (a share of the flake's radius, and a little more), and as thick as THIN CSS px.
// The core's width, CSS px.
// A facet sits within this share of the radius of the flake's middle.

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn chance(a: u32, b: u32) -> f32 {
  return f32(pcg(a ^ pcg(b))) * (1.0 / 4294967295.0);
}

struct Q {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,                         // CSS px from the flake's centre
  @location(1) @interpolate(flat) shape: vec4f,      // the radius, how much of the flake is left (fading), its stretch, and (as an angle) which way
};

@vertex fn flake_vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Q {
  let f = flakes[n];
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  var stretch = 1.0;
  var angle = 0.0;
  if (f.mode == 0u) {
    let speed = length(f.vel);
    stretch = 1.0 + 0.8 * clamp((speed - 100.0) / 120.0, 0.0, 1.0);
    // Only a flake drawn stretched has a way to point. atan2 of a zero velocity (every flake as it starts) is not a
    // number on some GPUs, and a flake drawn with it filled its whole quad.
    if (stretch > 1.0) { angle = atan2(f.vel.y, f.vel.x); }
  }
  // The quad is wide enough for the long way round, whichever way the flake points.
  let radius = f.radius * look.x;
  let local = corners[i] * (radius + MARGIN) * sqrt(stretch);
  let css = f.pos + local;
  var o: Q;
  o.pos = vec4f(css.x / extent.x * 2.0 - 1.0, 1.0 - css.y / extent.y * 2.0, 0.0, 1.0);
  o.local = local;
  var left = 1.0;
  if (f.mode == 2u) { left = 1.0 - smoothstep(0.0, 1.0, f.timer / FADE_SECONDS); }
  o.shape = vec4f(radius, left, stretch, angle);
  return o;
}

@fragment fn flake_fs(q: Q) -> @location(0) vec4f {
  let r = q.shape.x;
  // Into the flake's own frame: along its velocity, and across. An ellipse of the same area as the disc.
  let c = cos(q.shape.w);
  let s = sin(q.shape.w);
  let along = q.local.x * c + q.local.y * s;
  let across = -q.local.x * s + q.local.y * c;
  let root = sqrt(q.shape.z);
  let d = length(vec2f(along / root, across * root));
  let a = PEAK * q.shape.y * (1.0 - smoothstep(r - SOFT, r + REACH, d));
  // Lit from the upper left: a flake is its brightest there, and the rim is a little darker than its face.
  let n = clamp(q.local / (r * root), vec2f(-1.0), vec2f(1.0));
  let facing = dot(n, vec2f(-0.70710678, -0.70710678));
  let rim = smoothstep(0.55, 1.0, d / r);
  let shade = 0.91 + 0.09 * facing - 0.07 * rim;
  // The layer holds coverage in red and coverage times shade in green; the blend adds this flake as one over the rest.
  return vec4f(a, a * shade, 0.0, a);
}

struct G {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,                         // CSS px from the facet's centre
  @location(1) @interpolate(flat) star: vec3f,       // how lit it is, how long its arms are (CSS px), and the Glints setting
};

// How lit a flake's facet is just now, 0 to 1: a window of its period, up and down smoothly, at its own phase.
fn lit_now(flake: u32, facet: u32, f: Flake, time: f32) -> f32 {
  if (f.mode == 0u && chance(flake, 41u) >= 0.25) { return 0.0; }
  let id = flake * FACETS + facet;
  let period = 4.0 + (9.0 - 4.0) * chance(id, 42u);
  let window = 0.2 + (0.34 - 0.2) * chance(id, 43u);
  let into = fract(time / period + chance(id, 44u)) * period;
  if (into >= window) { return 0.0; }
  let w = sin(3.1415927 * into / window);
  var level = w * w;
  if (f.mode == 0u) { level *= 0.75; }
  if (f.mode == 2u) { level *= 1.0 - smoothstep(0.0, 1.0, f.timer / FADE_SECONDS); }
  return level;
}

@vertex fn glint_vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> G {
  let flake = n / FACETS;
  let facet = n % FACETS;
  let f = flakes[flake];
  let level = lit_now(flake, facet, f, extent.z);
  var o: G;
  // Not lit: a quad out of the view, which costs nothing.
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  o.local = vec2f(0.0);
  o.star = vec3f(0.0);
  if (level <= 0.0 || look.y <= 0.0) { return o; }
  let id = flake * FACETS + facet;
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let radius = f.radius * look.x;
  let arm = (1.4 + (2.2 - 1.4) * chance(id, 47u)) * radius + 1.5;
  var off = vec2f(chance(id, 45u), chance(id, 46u)) * 2.0 - 1.0;
  if (length(off) > 1.0) { off /= length(off); }
  let local = corners[i] * (arm + 1.0);
  let css = f.pos + off * 0.55 * radius + local;
  o.pos = vec4f(css.x / extent.x * 2.0 - 1.0, 1.0 - css.y / extent.y * 2.0, 0.0, 1.0);
  o.local = local;
  o.star = vec3f(level, arm, look.y);
  return o;
}

// A four-point star: a small bright core and two thin arms, one across the other, each tapering to nothing at its tip. The
// arms are as long as the glint is lit, so that a glint grows as it comes up.
@fragment fn glint_fs(g: G) -> @location(0) vec4f {
  let level = g.star.x;
  let arm = g.star.y * (0.45 + 0.55 * level);
  let l = abs(g.local);
  let core = exp(-dot(l, l) / (2.0 * 0.7 * 0.7));
  let across_h = exp(-(l.y * l.y) / (0.6 * 0.6)) * (1.0 - smoothstep(0.0, arm, l.x));
  let across_v = exp(-(l.x * l.x) / (0.6 * 0.6)) * (1.0 - smoothstep(0.0, arm, l.y));
  let shape = min(1.0, core + 0.85 * (across_h + across_v));
  return vec4f(0.0, 0.0, shape * level * g.star.z, 0.0);
}
