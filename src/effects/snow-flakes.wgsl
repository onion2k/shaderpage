// Snow's flakes drawn: one instanced quad a flake, each a soft-edged disc (anti-aliased, a little translucent at the rim)
// into a layer the size of the canvas, one coverage value a pixel, where overlapping flakes add up as one over another
// does. snow.wgsl lays that layer over the ground and then the page over it, so a flake is never drawn over content.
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
};
@group(0) @binding(0) var<storage, read> flakes: array<Flake>;
// The view, CSS pixels, so that a flake's place becomes a place in the layer.
@group(0) @binding(1) var<uniform> extent: vec4f;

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

struct Q {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,                         // CSS px from the flake's centre
  @location(1) @interpolate(flat) shape: vec2f,      // the radius, and how much of the flake is left (fading)
};

@vertex fn flake_vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Q {
  let f = flakes[n];
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let local = corners[i] * (f.radius + MARGIN);
  let css = f.pos + local;
  var o: Q;
  o.pos = vec4f(css.x / extent.x * 2.0 - 1.0, 1.0 - css.y / extent.y * 2.0, 0.0, 1.0);
  o.local = local;
  var left = 1.0;
  if (f.mode == 2u) { left = 1.0 - smoothstep(0.0, 1.0, f.timer / FADE_SECONDS); }
  o.shape = vec2f(f.radius, left);
  return o;
}

@fragment fn flake_fs(q: Q) -> @location(0) vec4f {
  let d = length(q.local);
  let a = PEAK * q.shape.y * (1.0 - smoothstep(q.shape.x - SOFT, q.shape.x + REACH, d));
  // The layer holds coverage in its one channel; the blend adds this flake as one over the rest.
  return vec4f(a, 0.0, 0.0, a);
}
