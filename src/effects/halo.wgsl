// The distance field of the content mask, made once each upload at half the canvas's size by jump flooding: a pass that
// marks each texel that is content with its own place, then passes that each take, from the nine texels a step away,
// the nearest mark seen so far, with the step halving each time (from half the field's longest side down to 1), and a
// last that turns the nearest mark into a distance, in CSS pixels, held as a share of FIELD_MAX in one byte. An effect
// that lights the ground reads it to keep the light under the cap near content and to cast shadows (common.wgsl's
// near_content and occupancy). The seeds are in group 1 at binding 1; binding 0 there is the effect's field, not used here.
@group(1) @binding(1) var seeds: texture_2d<f32>;

// The text field is the distance to text on the ground, to rules, links and the like: the type that has to keep its
// 7:1. The pale slabs (cards, the hero button, a form's fields) do not seed it: what matters beside one is its edge against
// the ground at 3:1, which common.wgsl's near_slab holds. A slab box is taken a couple of CSS px wider than it is, so that
// the edge's own anti-aliased pixels are not left to seed a ring round it.
fn inside_slab(css: vec2f) -> bool {
  for (var k = 0; k < i32(u.boxCount); k++) {
    let ku = u32(k);
    if (in_slab(u32(u.boxKinds[ku >> 2u][ku & 3u]))) {
      let b = u.boxes[k];
      let o = b.xy - u.page - vec2f(2.0);
      if (css.x >= o.x && css.x <= o.x + b.z + 4.0 && css.y >= o.y && css.y <= o.y + b.w + 4.0) { return true; }
    }
  }
  return false;
}

// The field of every solid pixel: what light is blocked by, so that a card casts a shadow.
@fragment fn fs_seed(v: V) -> @location(0) vec4f {
  let solid = solid_mask(textureSampleLevel(tex, smp, v.uv, 0.0), vec2i(v.uv * u.res)) >= 0.5;
  return vec4f(select(vec2f(-1.0), floor(v.pos.xy), solid), 0.0, 1.0);
}

// The field of text on the ground alone: what the near-content cap is measured from. The texel's middle, in CSS pixels of
// the view (the field is at half the canvas's size), says whether it is inside a slab.
@fragment fn fs_seed_text(v: V) -> @location(0) vec4f {
  let css = (floor(v.pos.xy) + vec2f(0.5)) * 2.0 / u.scale;
  let solid = solid_mask(textureSampleLevel(tex, smp, v.uv, 0.0), vec2i(v.uv * u.res)) >= 0.5 && !inside_slab(css);
  return vec4f(select(vec2f(-1.0), floor(v.pos.xy), solid), 0.0, 1.0);
}

@fragment fn fs_jump(v: V) -> @location(0) vec4f {
  let p = vec2i(floor(v.pos.xy));
  let dim = vec2i(textureDimensions(seeds));
  let step = i32(v.inst);
  var best = vec2f(-1.0);
  var nearest = 1e20;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let q = p + vec2i(dx, dy) * step;
      if (q.x < 0 || q.y < 0 || q.x >= dim.x || q.y >= dim.y) { continue; }
      let s = textureLoad(seeds, q, 0).xy;
      if (s.x < 0.0) { continue; }
      let d = dot(s - vec2f(p), s - vec2f(p));
      if (d < nearest) {
        nearest = d;
        best = s;
      }
    }
  }
  return vec4f(best, 0.0, 1.0);
}

@fragment fn fs_dist(v: V) -> @location(0) vec4f {
  let p = vec2i(floor(v.pos.xy));
  let s = textureLoad(seeds, p, 0).xy;
  if (s.x < 0.0) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  // A texel is 2 device pixels across, and the mark stands for the texel's middle, so half a texel is taken off: the
  // distance is to the edge of the content and not to its centre.
  let d = max(distance(s, vec2f(p)) - 0.5, 0.0) * 2.0 / u.scale;
  return vec4f(clamp(d / FIELD_MAX, 0.0, 1.0), 0.0, 0.0, 1.0);
}
