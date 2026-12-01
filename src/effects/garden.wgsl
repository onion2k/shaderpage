// Garden: where the reader lingers, the ground beside the content grows moss, then sprouts, then flowers. How far each
// place has grown is a texture of the whole page in cells of 8 CSS px (src/effects/garden.ts keeps it, garden-gpu.ts
// writes it), read here at the page place of the pixel. Moss creeps along the ground within 12 CSS px of content,
// patchy. Sprouts and flowers stand at sites on a hashed lattice, one candidate in each 24 CSS px square of the page,
// kept only where the ground has content just below, so that they stand on the letters, the rules and the slabs' tops,
// as snow rests: down each site's column, the first content met in its square is where it stands. Only the ground is drawn on, and within the halo of text it is held to LIGHT_NEAR_MAX, which
// test/tokens.test.ts reads from here, as it reads the slab cap.

// The most the ground beside text is moved toward a plant's colour, within the halo's reach of content.
const LIGHT_NEAR_MAX = 0.05;
// The most within 2 CSS px of a pale slab's edge.
const SLAB_NEAR_MAX = 0.5;
// How strongly each layer shows in the open.
const MOSS_MAX = 0.55;
const STEM_MAX = 0.8;
const PETAL_MAX = 0.92;
// The stages, as in garden.ts.
const MOSS = 0.15;
const SPROUTS = 0.45;
const FLOWERS = 0.75;
// The grid's cell and the lattice's square, CSS pixels.
const CELL = 8.0;
const SITE = 24.0;
// The settings (settings.ts) are in u.params[0]: x scales the sway.

@group(2) @binding(0) var growth: texture_2d<f32>;

// The growth at a page place, CSS pixels, read between the four nearest cells.
fn grown(page: vec2f) -> f32 {
  let size = vec2i(textureDimensions(growth));
  let q = page / CELL - 0.5;
  let base = vec2i(floor(q));
  let f = q - floor(q);
  var v = array<f32, 4>();
  for (var k = 0; k < 4; k++) {
    let at = base + vec2i(k & 1, k >> 1);
    if (any(at < vec2i(0)) || any(at >= size)) { v[k] = 0.0; } else { v[k] = textureLoad(growth, at, 0).r; }
  }
  return mix(mix(v[0], v[1], f.x), mix(v[2], v[3], f.x), f.y);
}

// Smooth noise from the hash, in 0..1, at a scale of one per unit.
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let s = f * f * (3.0 - 2.0 * f);
  let a = hash(i, 7.0);
  let b = hash(i + vec2f(1.0, 0.0), 7.0);
  let c = hash(i + vec2f(0.0, 1.0), 7.0);
  let d = hash(i + vec2f(1.0, 1.0), 7.0);
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

// Whether the page is content at a point of the view, CSS pixels; false outside the view.
fn solid_at(view_css: vec2f) -> bool {
  let uv = view_css * u.scale / u.res;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return false; }
  return solid_mask(textureSampleLevel(tex, smp, uv, 0.0), vec2i(uv * u.res)) > 0.5;
}

// CSS pixels from a point to the segment a..b.
fn to_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let ab = b - a;
  let t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return distance(p, a + ab * t);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let css = v.uv * u.res / u.scale;
  let page = css + u.page;
  let here = grown(page);

  // Moss: a patchy cover that starts along the edges of content and spreads out over open ground as the place grows on.
  // Open ground needs more growth than ground beside content, and the noise moves the threshold, so that a patch's edge
  // is ragged and a band grown evenly (the reading rule's) creeps out from the text rather than filling a rectangle.
  let edge = textureSampleLevel(halo, smp, v.uv, 0.0).r * FIELD_MAX;
  let patches = noise(page / 14.0);
  let far = smoothstep(8.0, 44.0, edge);
  let threshold = MOSS + 0.5 * far + 0.3 * (patches - 0.5);
  // Out in the open the cover is scattered tufts, not a carpet.
  let tufts = smoothstep(0.62, 0.8, noise(page / 5.0));
  let moss = smoothstep(0.0, 0.1, here - threshold) * mix(1.0, tufts, far) * (0.45 + 0.55 * noise(page / 3.0));
  var km = MOSS_MAX * moss;

  // Sprouts and flowers, at the lattice's sites near this pixel. The sprout's stem rises 16 to 30 CSS px, so that a
  // flower's head stands clear of the halo of the content it grows from, where the cap would all but hide it.
  var ks = 0.0;
  var kp = 0.0;
  var petal_shade = 1.0;
  let cell = floor(page / SITE);
  // Plants grow up from their sites, so sites in the two rows below a pixel can reach it.
  for (var j = -1; j <= 2; j++) {
    for (var i = -1; i <= 1; i++) {
      let at = cell + vec2f(f32(i), f32(j));
      let h1 = hash(at, 11.0);
      let h2 = hash(at, 12.0);
      let h3 = hash(at, 13.0);
      // The site's column is hashed; down it, through the lattice's square, the first content met is what the plant
      // stands on, so that every square with the top of some content in it has a plant (where it has grown). The top
      // of the square must be ground: content that runs on above it is not a top.
      let x = (at.x + 0.15 + 0.7 * h1) * SITE;
      let g = grown(vec2f(x, (at.y + 0.5) * SITE));
      if (g < SPROUTS) { continue; }
      let y0 = at.y * SITE - u.page.y;
      if (solid_at(vec2f(x - u.page.x, y0))) { continue; }
      var drop = -1.0;
      for (var k = 1; k <= 8; k++) {
        if (drop < 0.0 && solid_at(vec2f(x - u.page.x, y0 + 3.0 * f32(k)))) { drop = 3.0 * f32(k); }
      }
      if (drop < 0.0) { continue; }
      let base = vec2f(x, at.y * SITE + drop - 1.5);
      let height = (16.0 + 14.0 * h3) * smoothstep(SPROUTS, FLOWERS, g);
      let sway = u.params[0].x * 1.6 * sin(u.time * (1.1 + 0.5 * h1) + h2 * 6.28318);
      let top = base + vec2f(sway, -height);
      // The stem bends with the sway: two segments, through a middle pushed half as far.
      let mid = base + vec2f(sway * 0.35, -height * 0.5);
      let d_stem = min(to_segment(page, base, mid), to_segment(page, mid, top));
      ks = max(ks, 1.0 - smoothstep(0.35, 1.0, d_stem));
      if (g >= FLOWERS) {
        let radius = (5.0 + 3.0 * h2) * mix(0.55, 1.0, smoothstep(FLOWERS, 0.95, g));
        let q = page - top;
        let petals = 4.0 + floor(h3 * 3.0);
        let angle = atan2(q.y, q.x) + u.time * 0.15 * u.params[0].x + h1 * 6.28318;
        let edge_r = radius * (0.62 + 0.38 * abs(cos(angle * petals * 0.5)));
        let cover = 1.0 - smoothstep(edge_r - 0.6, edge_r + 0.6, length(q));
        if (cover > kp) {
          kp = cover;
          // The middle of the flower is the moss's colour; each flower's petals are a little fainter or fuller.
          petal_shade = select(0.8 + 0.2 * h3, 0.0, length(q) < radius * 0.3);
        }
      }
    }
  }

  // One strength and one colour for all three, so that the caps below bound the whole of what is laid on the ground.
  let wm = km;
  let ws = STEM_MAX * ks;
  let wp = PETAL_MAX * kp * select(petal_shade, 1.0, petal_shade == 0.0);
  let strength = 1.0 - (1.0 - wm) * (1.0 - ws) * (1.0 - wp);
  if (strength <= 0.0) { return over(c, gnd); }
  let petal = select(tint2_at(ip), tint_at(ip), petal_shade == 0.0);
  let colour = (tint_at(ip) * (wm + ws) + petal * wp) / max(wm + ws + wp, 1e-4);

  let d = textureSampleLevel(halo_text, smp, v.uv, 0.0).r * FIELD_MAX;
  var k = near_content(strength, LIGHT_NEAR_MAX, d);
  k = near_slab(k, SLAB_NEAR_MAX, slab_distance(css));
  return over(c, mix(gnd, colour, k));
}
