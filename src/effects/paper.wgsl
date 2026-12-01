// Paper: a faint grain and a few long fibres on the ground, as in a sheet of good paper (plans/quiet-effects.md, part 3).
// It is worked out from the page's own coordinates in CSS px, so it is fixed to the page, scrolls with it, and is the same
// at every pixel ratio; nothing is kept. Ground only: a painted pixel is drawn as the page draws it. It is still, so it is
// drawn only when the page is uploaded or scrolled.
// Near text the change is held to LIGHT_NEAR_MAX, and beside a slab's edge to SLAB_NEAR_MAX: test/tokens.test.ts reads both.

// The most the ground may move, either way, within the halo's reach of text: about 2 of 255 levels.
const LIGHT_NEAR_MAX = 0.008;
// The most within 2 CSS px of a slab's edge.
const SLAB_NEAR_MAX = 0.016;
// The grain's and the fibres' most at ×1: about 2.3 and 1.5 of 255 levels, so that the two together are under 4, and
// under 8 at the highest setting (plans/quiet-effects.md, criterion 10).
const GRAIN_MAX = 0.009;
const FIBRE_MAX = 0.006;
// The fibres: so many strands in each tile of this many CSS px, each so long and so wide.
const FIBRE_TILE = 200.0;
const FIBRES = 4;
const FIBRE_LONG = 110.0;
const FIBRE_WIDE = 0.7;
// The settings (settings.ts) are in u.params[0]: x scales the grain, y the fibres, z is the grain's size in CSS px.

// Value noise, smoothly joined between cells: -1..1.
fn grain(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let s = f * f * (3.0 - 2.0 * f);
  let a = hash(i, 11.0);
  let b = hash(i + vec2f(1.0, 0.0), 11.0);
  let c = hash(i + vec2f(0.0, 1.0), 11.0);
  let d = hash(i + vec2f(1.0, 1.0), 11.0);
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y) * 2.0 - 1.0;
}

// How much of a fibre lies on this point of the page, 0..1. A strand's middle is inside its tile and it reaches at most
// half of FIBRE_LONG from it, under half a tile, so only the tile the point is in and the three nearest it can reach it:
// the 2 by 2 block of tiles round the nearest tile corner.
fn fibre(p: vec2f) -> f32 {
  let first = floor(p / FIBRE_TILE - 0.5);
  var most = 0.0;
  for (var y = 0; y <= 1; y++) {
    for (var x = 0; x <= 1; x++) {
      let t = first + vec2f(f32(x), f32(y));
      for (var n = 0; n < FIBRES; n++) {
        let k = f32(n) * 4.0;
        let mid = (t + vec2f(hash(t, k + 1.0), hash(t, k + 2.0))) * FIBRE_TILE;
        let turn = hash(t, k + 3.0) * 3.14159265;
        let half = FIBRE_LONG * (0.3 + 0.7 * hash(t, k + 4.0)) * 0.5;
        let dir = vec2f(cos(turn), sin(turn));
        // A strand bows a little along its length, so that it reads as a fibre and not a ruled line.
        let q = p - mid;
        let along = clamp(dot(q, dir), -half, half);
        let bow = (1.0 - (along * along) / (half * half)) * 3.0 * (hash(t, k + 5.0) - 0.5);
        let off = abs(dot(q, vec2f(-dir.y, dir.x)) - bow);
        let ends = length(vec2f(dot(q, dir) - along, 0.0));
        let line = (1.0 - smoothstep(0.0, FIBRE_WIDE, off)) * (1.0 - smoothstep(0.0, 2.0, ends));
        most = max(most, line * (0.5 + 0.5 * hash(t, k + 6.0)));
      }
    }
  }
  return most;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let p = css + u.page;
  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  let slab = slab_distance(css);

  var g = near_content(GRAIN_MAX * u.params[0].x, LIGHT_NEAR_MAX, d);
  g = near_slab(g, SLAB_NEAR_MAX, slab);
  var f = near_content(FIBRE_MAX * u.params[0].y, LIGHT_NEAR_MAX, d);
  f = near_slab(f, SLAB_NEAR_MAX, slab);
  // A fibre is paler than the sheet on a dark ground and darker on a light one; the grain goes both ways.
  let toward = select(1.0, -1.0, mode > 0.5);
  let change = grain(p / u.params[0].z) * g + fibre(p) * f * toward;
  return over(c, clamp(gnd + vec3f(change), vec3f(0.0), vec3f(1.0)));
}
