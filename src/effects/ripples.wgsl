// Ripples: draws the page's texture over the whole canvas, pushing it aside along shockwaves. The scroll's bend is
// Scroll stretch's (stretch.wgsl, plans/scroll-stretch.md). plans/shader-brochure.md says how each number below was
// arrived at. Joined after common.wgsl, which holds the uniforms, the bindings and the vertex shader. The page is
// drawn with its own ground here, so the texture is opaque and the ground helpers are not used.

// The settings (src/effects/settings.ts) are in u.params[0]: x scales PUSH, y scales SPEED, z is how long a ripple lives,
// seconds (the script expires a ripple by the same number).
// How fast a ring's front spreads, CSS pixels per second, at the setting's x1.
const SPEED = 700.0;
// Half the width of the front, CSS pixels: the push is strongest this far either side of it.
const FRONT = 28.0;
// Most a ring moves a pixel, CSS pixels, at full strength. The page folds over itself where summed strength times
// PUSH passes 1.36 times FRONT; a press and a move ripple at one spot sum to 1.45, which stays inside that.
const PUSH = 22.0;

@fragment fn fs(v: V) -> @location(0) vec4f {
  let px = v.uv * u.res;
  var shift = vec2f(0.0);
  let n = i32(u.count);
  let life = u.params[0].z;
  for (var i = 0; i < n; i++) {
    let r = u.ripples[i];
    let age = u.time - r.z;
    if (age < 0.0 || age > life) { continue; }
    let d = px - r.xy * u.res;
    let dist = length(d);
    // Distance from the ring's front, in CSS pixels, so it looks the same on any screen.
    let x = (dist - age * SPEED * u.params[0].y * u.scale) / u.scale;
    // One sharp front, not a train of waves: pixels just outside it are drawn from further out and those just
    // inside from further in, so the page is squeezed along the front and stretched either side, as through a
    // shockwave. The curve peaks at one, FRONT away from the front on each side.
    let pulse = (x / FRONT) * exp(0.5 - (x * x) / (2.0 * FRONT * FRONT));
    let fade = pow(1.0 - age / life, 2.0);
    // A ring moves the page's pixels and leaves their colour alone.
    shift += (d / max(dist, 1.0)) * pulse * fade * r.w * PUSH * u.params[0].x * u.scale;
  }
  let c = textureSampleLevel(tex, smp, (px + shift) / u.res, 0.0);
  return vec4f(c.rgb, 1.0);
}
