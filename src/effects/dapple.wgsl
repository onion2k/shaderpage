// Dappled shade: light through the leaves of a tree outside the window, falling on the ground and swaying slowly
// (plans/quiet-effects.md, part 4). On a light ground it is the leaves' shade, laid in the tint2 colour; on a dark one it
// is flecks of sun, in the tint colour. The canopy is thick in places and open in others, and drifts very slowly. The
// pattern is fixed to the view, as light through a window falls on the screen and not on the paper. Ground only: a
// painted pixel is drawn as the page draws it. Hashed from place and time, so a stepped test sees the same picture every
// run. Near text the sun is held to LIGHT_NEAR_MAX, and the shade to SHADE_NEAR_MAX; beside a slab's edge either is held
// to SLAB_NEAR_MAX: test/tokens.test.ts reads all three.

// The most sun within the halo's reach of text, on a dark ground.
const LIGHT_NEAR_MAX = 0.05;
// The most shade within the halo's reach of text, on a light ground: all of it. Shading a light ground only darkens the
// paper under dark type, and a whole view of shade with clearings round every line read as halos.
const SHADE_NEAR_MAX = 0.14;
// The most within 2 CSS px of a slab's edge.
const SLAB_NEAR_MAX = 0.33;
// The most in the open at Strength ×1: the sun through a gap on a dark ground, the leaves' shade on a light one.
const SUN_MAX = 0.16;
const SHADE_MAX = 0.14;
// How broad the thick and open parts of the canopy are, CSS px.
const CLUMP = 700.0;
const TAU = 6.28318530718;
// The settings (settings.ts) are in u.params[0]: x scales SUN_MAX and SHADE_MAX (the caps still apply last), y is the
// leaf's size in CSS px, z scales the breeze.

// One leaf's cover at a point, 0..1: an ellipse with a soft edge, `soft` its share of the leaf's size.
fn leaf(q: vec2f, turn: f32, size: f32, soft: f32) -> f32 {
  let r = vec2f(cos(turn) * q.x + sin(turn) * q.y, -sin(turn) * q.x + cos(turn) * q.y);
  let e = length(r / vec2f(0.5, 0.24)) / size;
  return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, e);
}

// One layer of the canopy: `leaves` to a cell of a jittered lattice, each turning on the breeze, the layer drifting.
fn canopy(p: vec2f, size: f32, soft: f32, seed: f32, t: f32, leaves: i32) -> f32 {
  let drift = vec2f(sin(t * 0.13 + seed), cos(t * 0.11 + seed * 1.7)) * size * 0.15;
  let at = (p + drift) / size;
  let cell = floor(at);
  // The furthest a leaf can reach from its middle, in cells: half its longest axis at the largest leaf (1.2 of `size`),
  // out to the end of its soft edge. A leaf whose middle is further than this covers nothing here, and `leaf` would
  // give exactly 0, so it is skipped before its turn and sway are worked out: most of the nine cells' leaves are.
  let reach = 0.6 * (1.0 + soft) * 1.001;
  var clear = 1.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = cell + vec2f(f32(x), f32(y));
      for (var n = 0; n < leaves; n++) {
        let k = seed + f32(n) * 5.0;
        let mid = c + vec2f(hash(c, k + 1.0), hash(c, k + 2.0));
        if (length(at - mid) > reach) { continue; }
        let sway = 0.3 * sin(t * (0.6 + 0.4 * hash(c, k + 3.0)) + hash(c, k + 4.0) * TAU);
        let turn = hash(c, k + 5.0) * TAU + sway;
        clear *= 1.0 - leaf((at - mid) * size, turn, size * (0.8 + 0.4 * hash(c, k + 6.0)), soft);
      }
    }
  }
  return 1.0 - clear;
}

// Where the canopy is thick, 0..1: value noise as broad as CLUMP, drifting very slowly.
fn clumps(p: vec2f, t: f32) -> f32 {
  let q = p / CLUMP + vec2f(t * 0.004, t * 0.003);
  let i = floor(q);
  let f = q - i;
  let s = f * f * (3.0 - 2.0 * f);
  let n = mix(
    mix(hash(i, 29.0), hash(i + vec2f(1.0, 0.0), 29.0), s.x),
    mix(hash(i + vec2f(0.0, 1.0), 29.0), hash(i + vec2f(1.0, 1.0), 29.0), s.x),
    s.y,
  );
  return smoothstep(0.3, 0.7, n);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let size = u.params[0].y;
  let t = u.time * u.params[0].z;
  // Where the canopy is open there are no leaves to work out: the ground as the page draws it. This is most of the cost
  // saved while scrolling, when every pixel is drawn every frame.
  let thick = clumps(css, t);
  if (thick <= 0.0) { return over(c, gnd); }
  // The near leaves are the sharper, two to a cell; the far ones larger and soft, as their shadows fall from further off.
  let near = canopy(css, size * 0.55, 0.35, 3.0, t, 2);
  let far = canopy(css + vec2f(37.0, 91.0), size, 0.7, 17.0, t * 0.7, 1);
  let cover = (1.0 - (1.0 - near) * (1.0 - far * 0.8)) * thick;
  // Where the canopy is, its gaps let the sun through as soft round spots.
  let shade = smoothstep(0.2, 0.75, cover);
  let sun = thick * (1.0 - shade);

  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  let light = mode > 0.5;
  let open = select(sun * SUN_MAX, shade * SHADE_MAX, light) * u.params[0].x;
  var k = near_content(open, select(LIGHT_NEAR_MAX, SHADE_NEAR_MAX, light), d);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));
  let tint = select(u.tint.rgb, u.tint2_light.rgb, light);
  return over(c, lay(gnd, tint, k, ip));
}
