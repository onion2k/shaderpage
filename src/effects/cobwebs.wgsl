// Cobwebs: webs hang in the corners between neighbouring blocks (webs.ts finds them from boxes.ts and works out each
// one's state on the clock: whole, tearing, grown back). Each has radial threads and a spiral, drawn behind the
// content and anchored to the page, so that scrolling carries them. Only the ground is drawn on: content is drawn as the
// page draws it. A web is a quarter of a disc from its corner; its shape is worked out from the pixel's place in it
// (the thread it is nearest, and how far along the spiral it is), with no state.

// Radial threads the quarter is split into (so there are one more thread than sectors, two of them along the blocks).
const SECTORS = 6.0;
// The settings (settings.ts) are in u.params[0]: x is the most a thread covers the ground with the web's colour, and y how far
// apart the turns of the spiral are, CSS pixels, measured along the middle of a sector.
// How wide a thread is, CSS pixels.
const THREAD = 0.55;
// How far a rung sags towards the corner in the middle of a sector, CSS pixels.
const DROOP = 3.0;
// How far a tearing web falls at the end of the tear, CSS pixels (at its outer edge).
const FALL = 38.0;
// The empty middle near the corner, CSS pixels.
const HUB = 10.0;
const HALF_PI = 1.5707963267948966;

// Threads strung across the gap between two cards, from the edge of the one to the edge of the other: the gap is
// a.z wide and b.y tall, its top left corner at a.xy. Strands run across at about STRAND_EVERY apart, each sagging a
// little between the cards, with short cross-links between every other pair. The cards cover the ends.
const STRAND_EVERY = 34.0;
fn bridge(pp: vec2f, a: vec4f, b: vec4f) -> f32 {
  let width = a.z;
  let height = b.y;
  let sway = vec2f(sin(u.time * 0.9 + a.w * 31.0), cos(u.time * 0.7 + a.w * 17.0)) * 0.8;
  var rel = pp - sway - a.xy;
  rel.y -= b.w * FALL * 0.5;
  if (rel.x < -1.0 || rel.x > width + 1.0 || rel.y < -4.0 || rel.y > height + 4.0) { return 0.0; }
  let n = max(floor(height / STRAND_EVERY), 1.0);
  let every = height / n;
  let f = clamp(rel.x / max(width, 1.0), 0.0, 1.0);
  let droop = (2.0 + 4.0 * hash(vec2f(floor(rel.y / every), a.w * 53.0), 2.0)) * sin(3.14159265 * f);
  let y = rel.y - droop;
  let k = clamp(floor(y / every), 0.0, n - 1.0);
  let centre = (k + 0.5) * every;
  let aa = 0.7 / u.scale;
  let strand = 1.0 - smoothstep(THREAD - aa, THREAD + aa, abs(y - centre));
  // A cross-link between this strand and the next, on every other pair, at a place of its own.
  let at = width * (0.25 + 0.5 * hash(vec2f(k, a.w * 29.0), 3.0));
  let linked = select(0.0, 1.0, (u32(k) % 2u) == 0u) * step(centre, y) * (1.0 - step(centre + every, y));
  let link = (1.0 - smoothstep(THREAD * 0.8 - aa, THREAD * 0.8 + aa, abs(rel.x - at))) * linked * 0.8;
  let bead = (1.0 - smoothstep(0.8, 2.0, abs(rel.x - at))) * (1.0 - smoothstep(0.8, 2.0, abs(y - centre))) * linked;
  return clamp(max(max(strand, link), bead), 0.0, 1.0) * b.z;
}

// The share of the ground that one web covers at this pixel, 0 to 1.
fn web(pp: vec2f, i: i32) -> f32 {
  let a = u.webA[i];
  let b = u.webB[i];
  if (b.x == 0.0) { return bridge(pp, a, b); }
  let signs = b.xy;
  let radius = a.z;
  let pitch = u.params[0].y;
  // A slow sway: threads far from the corner stir a little in a draught, a CSS pixel or so.
  let r00 = length(pp - a.xy) / max(radius, 1.0);
  let sway = vec2f(sin(u.time * 0.9 + a.w * 31.0), cos(u.time * 0.7 + a.w * 17.0)) * 1.1 * min(r00, 1.0);
  var rel = (pp - sway - a.xy) * signs;
  // A tear lets the web fall: threads further from the corner fall further.
  let sag = b.w;
  if (sag > 0.0) {
    let r0 = length(rel);
    rel = (pp - sway - a.xy - vec2f(0.0, sag * FALL * min(r0 / max(radius, 1.0), 1.0))) * signs;
  }
  if (rel.x < -1.0 || rel.y < -1.0) { return 0.0; }
  let rho = length(rel);
  if (rho > radius || rho < 0.001) { return 0.0; }

  let phi = clamp(atan2(rel.y, rel.x), 0.0, HALF_PI);
  let f = phi / HALF_PI * SECTORS;
  let j = min(floor(f), SECTORS - 1.0);
  let local = f - j;
  // The threads either side of this pixel. The two along the blocks stay put; the rest are nudged by the seed, so
  // that no two webs are the same.
  var t0 = j / SECTORS * HALF_PI;
  var t1 = (j + 1.0) / SECTORS * HALF_PI;
  if (j > 0.0) { t0 += (hash(vec2f(j, a.w * 91.0), 1.0) - 0.5) * 0.12; }
  if (j + 1.0 < SECTORS) { t1 += (hash(vec2f(j + 1.0, a.w * 91.0), 1.0) - 0.5) * 0.12; }
  let dThread = min(rho * abs(sin(phi - t0)), rho * abs(sin(phi - t1)));
  let edge = select(1.0, 1.35, j == 0.0 || j == SECTORS - 1.0);

  // The spiral: rungs across each sector, turning outward by one pitch for each full turn of the sectors.
  let mid = 0.5 * (t0 + t1);
  let along = rho * cos(phi - mid);
  let turn = (j + local) / SECTORS * pitch;
  let drooped = along + DROOP * sin(3.14159265 * local) - turn - a.w * pitch;
  let m = fract(drooped / pitch);
  let dRung = min(m, 1.0 - m) * pitch;

  let aa = 0.7 / u.scale;
  let thread = (1.0 - smoothstep(THREAD - aa, THREAD + aa, dThread)) * edge;
  let rung = (1.0 - smoothstep(THREAD * 0.8 - aa, THREAD * 0.8 + aa, dRung)) * 0.75 * smoothstep(HUB, HUB * 2.0, rho);
  // A bead of dew where a rung crosses a thread.
  let bead = (1.0 - smoothstep(0.8, 2.2, dThread)) * (1.0 - smoothstep(0.8, 2.2, dRung)) * 0.9 * step(HUB * 2.0, rho);
  let fade = (1.0 - smoothstep(0.7 * radius, radius, rho)) * (1.0 - 0.4 * rho / radius);
  return clamp(max(max(thread, rung), bead) * fade, 0.0, 1.0) * b.z;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = textureSampleLevel(tex, smp, v.uv, 0.0);
  if (c.a >= 0.999) { return vec4f(c.rgb, 1.0); }
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);

  let px = v.uv * u.res;
  let pp = px / u.scale + u.page;
  var cover = 0.0;
  let n = i32(u.counts.x);
  for (var i = 0; i < n; i++) {
    cover = max(cover, web(pp, i));
  }
  let base = mix(gnd, tint_at(ip), cover * u.params[0].x);
  return over(c, base);
}
