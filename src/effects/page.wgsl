// The one shader: draws the page's texture over the whole canvas, bending it around ripples and, while the page
// scrolls, lagging its middle and parting its colours. The numbers are those chosen on the mock, and
// plans/shader-brochure.md says how each was arrived at.

// How long a ripple lives, seconds. Equal to RIPPLE_LIFE in ripples.ts: a test holds them so.
const LIFE = 2.2;
// How fast a ring's front spreads, CSS pixels per second.
const SPEED = 700.0;
// Half the width of the front, CSS pixels: the push is strongest this far either side of it.
const FRONT = 28.0;
// Most a ring moves a pixel, CSS pixels, at full strength. The page folds over itself where summed strength times
// PUSH passes 1.36 times FRONT; a press and a move ripple at one spot sum to 1.45, which stays inside that.
const PUSH = 22.0;
// How much a ring brightens its crest. Nothing: a ring moves the page's pixels and leaves their colour alone.
const SHINE = 0.0;
// How far the middle of the view trails its edges at full scroll, as a share of the view's height. A share and
// not a length, because a fixed length was lost in a tall window.
const LAG = 0.04;
// How far the red and blue parts split at full scroll, CSS pixels.
const FRINGE = 8.0;

struct U {
  res: vec2f,      // canvas grid, in device pixels
  time: f32,
  count: f32,
  scale: f32,      // device pixels per CSS pixel
  scroll: f32,     // -1..1, from scroll speed
  ripples: array<vec4f, 8>,   // x, y as 0..1 of the canvas, start time, strength
};
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: U;

struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: V;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
  return o;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let px = v.uv * u.res;
  var shift = vec2f(0.0);
  var shine = 0.0;
  let n = i32(u.count);
  for (var i = 0; i < n; i++) {
    let r = u.ripples[i];
    let age = u.time - r.z;
    if (age < 0.0 || age > LIFE) { continue; }
    let d = px - r.xy * u.res;
    let dist = length(d);
    // Distance from the ring's front, in CSS pixels, so it looks the same on any screen.
    let x = (dist - age * SPEED * u.scale) / u.scale;
    // One sharp front, not a train of waves: pixels just outside it are drawn from further out and those just
    // inside from further in, so the page is squeezed along the front and stretched either side, as through a
    // shockwave. The curve peaks at one, FRONT away from the front on each side.
    let pulse = (x / FRONT) * exp(0.5 - (x * x) / (2.0 * FRONT * FRONT));
    let fade = pow(1.0 - age / LIFE, 2.0);
    let wave = pulse * fade * r.w;
    shift += (d / max(dist, 1.0)) * wave * PUSH * u.scale;
    shine += wave;
  }
  // Scrolling: the middle of the view lags its edges, and the colours part along the scroll direction.
  let lag = u.scroll * LAG * u.res.y * sin(3.14159265 * v.uv.y);
  let fringe = u.scroll * FRINGE * u.scale;
  let at = px + shift + vec2f(0.0, lag);
  let cr = textureSampleLevel(tex, smp, (at + vec2f(0.0, fringe)) / u.res, 0.0).r;
  let cg = textureSampleLevel(tex, smp, at / u.res, 0.0).g;
  let cb = textureSampleLevel(tex, smp, (at - vec2f(0.0, fringe)) / u.res, 0.0).b;
  return vec4f(vec3f(cr, cg, cb) + vec3f(shine * SHINE), 1.0);
}
