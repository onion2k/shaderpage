// Scroll stretch: draws the page's texture over the whole canvas and, while the page scrolls, lags its middle behind its
// edges and parts its colours along the scroll. It is the scroll half Ripples had (plans/scroll-stretch.md), with the
// same numbers and sums. Joined after common.wgsl, which holds the uniforms, the bindings and the vertex shader. The page
// is drawn with its own ground here, so the texture is opaque and the ground helpers are not used.

// The settings (src/effects/settings.ts) are in u.params[0]: x scales LAG, and y scales FRINGE.
// How far the middle of the view trails its edges at full scroll, as a share of the view's height. A share and
// not a length, because a fixed length was lost in a tall window.
const LAG = 0.04;
// How far the red and blue parts split at full scroll, CSS pixels.
const FRINGE = 8.0;

@fragment fn fs(v: V) -> @location(0) vec4f {
  let px = v.uv * u.res;
  // Scrolling: the middle of the view lags its edges, and the colours part along the scroll direction.
  let lag = u.scroll * LAG * u.params[0].x * u.res.y * sin(3.14159265 * v.uv.y);
  let fringe = u.scroll * FRINGE * u.params[0].y * u.scale;
  let at = px + vec2f(0.0, lag);
  let cr = textureSampleLevel(tex, smp, (at + vec2f(0.0, fringe)) / u.res, 0.0).r;
  let cg = textureSampleLevel(tex, smp, at / u.res, 0.0).g;
  let cb = textureSampleLevel(tex, smp, (at - vec2f(0.0, fringe)) / u.res, 0.0).b;
  return vec4f(cr, cg, cb, 1.0);
}
