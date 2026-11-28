// Snow's rules: soft particle flakes, as Chris's own snowfall has them and not falling sand. Every flake is one record
// (`Flake`) with a radius, a fall speed and a sway phase of its own for good, and each fixed step it either falls, or
// rests, or fades. A falling flake drops at its speed (40 to 100 CSS px a second) with a gentle sway (a sine of the time
// and its own phase) and a small hashed wander. When the disc of it is clear of the page and the solid grid (solid.wgsl:
// the letters of text on the ground, and cards, the hero button, a form's field and button, and rules) lies within
// LAND_BAND px under its bottom edge, it has an even chance each step of landing there, and sits down on the surface, its
// bottom edge just on it. It rests for 6 to 12 s, fades for a second, and starts again at the top at a random x. A flake
// that falls off the bottom of the view starts again at the top too. A resting flake whose surface has gone (the page
// moved under it, or changed) falls again, and the pointer's brush knocks resting flakes within its radius loose, up and
// aside, and they fall again. Nothing piles: flakes rest one by one, side by side or over one another. A flake
// resting on the page moves with it by `shift`; a falling one does not.
//
// Wind (Chris, 2026-11-28): `wind_at` is src/effects/snow.ts's `windAt` written again (the constants are held equal by
// test/snow.test.ts): a breeze, a gust every 6 to 15 s hashed from its slot, and a divergence-free swirl, plus the
// pointer's own wind. A falling flake takes it with a lag that grows with its size (`vel` eases to the wind's push, the
// small ones pushed more); in a strong gust a resting flake on an exposed edge (the windward end first) may be lifted and
// blown away, and it lands again where the wind is calm. Every chance is a hash of the flake's index and
// the step number, so a stepped test gets the same picture every run. Draw: snow-flakes.wgsl. A module of its own.

struct Flake {
  pos: vec2f,       // the centre, CSS pixels from the view's corner
  kick: vec2f,      // CSS px a second a knocked flake is thrown with, dying away
  timer: f32,       // falling: seconds of grace left after a knock (no landing); resting: seconds rested; fading: seconds faded
  life: f32,        // seconds this flake rests for, chosen as it lands
  mode: u32,        // 0 falling, 1 resting, 2 fading
  gen: u32,         // how many times it has started again, for the hash
  radius: f32,      // CSS pixels, its own for good
  speed: f32,       // CSS px a second it falls at, its own for good
  phase: f32,       // where its sway is, radians
  vel: vec2f,       // falling: CSS px a second it is moving at now, easing to what the wind and its fall ask; 0 at rest
};
struct Sim {
  view: vec2f,      // the view, CSS pixels
  count: u32,
  step: u32,        // the number of this step, for the hash and the sway's time
  shift: vec2f,     // CSS pixels to move resting flakes by, for shift_flakes
  brushes: u32,     // brush points to knock with, this step
  radius: f32,      // the brush's, CSS pixels
  gust: f32,        // a gust held by a test, CSS px a second, signed; 0 for none
  size: f32,        // the Size setting: scales every flake's radius (1 at the default)
  wind: f32,        // the Wind setting: scales the whole wind (1 at the default)
  pointer: vec4f,   // where the pointer is (CSS pixels from the view's corner) and its velocity, CSS px a second
};
@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var<storage, read_write> flakes: array<Flake>;
@group(0) @binding(2) var solid: texture_2d<u32>;
@group(0) @binding(3) var<uniform> brush: array<vec4f, 256>;

// A cell of the solid grid, CSS pixels: the same number as SNOW_CELL in src/effects/snow.ts, which a test holds.
const CELL: f32 = 1.0;
const DT: f32 = 0.016666668;
// A flake within this many CSS px above a surface has this chance each step of landing on it.
const LAND_BAND: f32 = 3.0;
const LAND_CHANCE: f32 = 0.5;
// Seconds a flake rests for (6 to 12, each its own) and then fades for.
const REST_MIN: f32 = 6.0;
const REST_MAX: f32 = 12.0;
const FADE_SECONDS: f32 = 1.0;
// The sway: how fast sideways, CSS px a second, and the wander's half-range, CSS px a step.
const SWAY: f32 = 9.0;
const WANDER: f32 = 0.3;
// A knocked flake may not land for this long, seconds, and its throw dies away by this share each step.
const GRACE: f32 = 0.6;
const KICK_DRAG: f32 = 0.95;
// How far past its disc a flake looks for what it may not overlap, and how far down for what it rests on, CSS px.
const PAD: f32 = 0.25;
const SUPPORT: f32 = 2.5;
// The samples that look a disc over are this far apart: under a cell, so that no cell the disc touches is missed.
const STRIDE: f32 = 0.8;

// The wind: the same numbers as snow.ts's (GUST_*, LIFT_*, POINTER_REACH, WIND_CONSTANTS, SWIRL_WAVES).
const GUST_FIRST: f32 = 5.0;
const GUST_SLOT: f32 = 10.5;
const GUST_JITTER: f32 = 4.5;
const GUST_LENGTH_MIN: f32 = 1.5;
const GUST_LENGTH_MAX: f32 = 4.0;
const GUST_PEAK_MIN: f32 = 70.0;
const GUST_PEAK_MAX: f32 = 170.0;
const BREEZE_A: f32 = 12.0;
const BREEZE_B: f32 = 7.0;
const BREEZE_Y: f32 = 2.5;
const SWIRL_CALM: f32 = 5.0;
const SWIRL_GUST: f32 = 60.0;
const GUST_SPREAD: f32 = 0.4;
const POINTER_REACH: f32 = 80.0;
const POINTER_GAIN: f32 = 0.3;
const POINTER_CAP: f32 = 260.0;
const WAVES_ANGLE = array<f32, 3>(0.35, 2.1, 4.0);
const WAVES_LENGTH = array<f32, 3>(210.0, 130.0, 80.0);
const WAVES_RATE = array<f32, 3>(0.9, -1.3, 1.9);
const WAVES_PHASE = array<f32, 3>(0.4, 2.0, 4.1);
const WAVES_WEIGHT = array<f32, 3>(0.5, 0.3, 0.2);
const TAU: f32 = 6.2831855;
// A resting flake is lifted from LIFT_FROM CSS px a second of sideways wind, fully by LIFT_FULL, at up to LIFT_RATE a
// second on the windward end of a surface; the wind looks LIFT_REACH px along it. A lifted flake may not land for
// LIFT_GRACE seconds, and cannot land while it is blown sideways faster than LAND_SPEED.
const LIFT_FROM: f32 = 95.0;
const LIFT_FULL: f32 = 150.0;
const LIFT_RATE: f32 = 1.8;
const LIFT_REACH: f32 = 24.0;
const LIFT_GRACE: f32 = 0.4;
const LAND_SPEED: f32 = 70.0;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn chance(a: u32, b: u32) -> f32 {
  return f32(pcg(a ^ pcg(b))) * (1.0 / 4294967295.0);
}

// Whether the cell under a point of the view is solid. Beyond the grid there is nothing.
fn solid_at(css: vec2f) -> bool {
  let c = vec2i(floor(css / CELL));
  let d = vec2i(textureDimensions(solid));
  if (c.x < 0 || c.y < 0 || c.x >= d.x || c.y >= d.y) { return false; }
  return textureLoad(solid, c, 0).r != 0u;
}
// Whether any solid cell lies within a disc of radius `r` about `p` (and a little more: PAD).
fn blocked(p: vec2f, r: f32) -> bool {
  let reach = r + PAD;
  let n = i32(ceil(reach / STRIDE));
  for (var dy = -n; dy <= n; dy++) {
    for (var dx = -n; dx <= n; dx++) {
      let o = vec2f(f32(dx), f32(dy)) * STRIDE;
      if (dot(o, o) <= reach * reach && solid_at(p + o)) { return true; }
    }
  }
  return false;
}
// The place a flake that has landed at `p` sits: down from there until another step would put it into the page.
fn seated(p: vec2f, r: f32) -> vec2f {
  var q = p;
  for (var k = 0; k < 16; k++) {
    let n = q + vec2f(0.0, 0.25);
    if (blocked(n, r)) { break; }
    q = n;
  }
  return q;
}

// The strength of the gust at time t, CSS px a second, signed: 0 before the first gust and between gusts.
fn gust_level(t: f32) -> f32 {
  if (t < GUST_FIRST) { return 0.0; }
  let k = u32(floor((t - GUST_FIRST) / GUST_SLOT));
  let start = GUST_FIRST + GUST_SLOT * f32(k) + GUST_JITTER * chance(k, 21u);
  let length = GUST_LENGTH_MIN + (GUST_LENGTH_MAX - GUST_LENGTH_MIN) * chance(k, 22u);
  let u = (t - start) / length;
  if (u < 0.0 || u >= 1.0) { return 0.0; }
  let peak = GUST_PEAK_MIN + (GUST_PEAK_MAX - GUST_PEAK_MIN) * chance(k, 23u);
  let s = sin(3.1415927 * u);
  return select(peak, -peak, chance(k, 24u) < 0.5) * s * s;
}

// The wind at a place and a time, CSS px a second: the breeze, the gust (stronger here than there) and the swirl.
fn wind_at(p: vec2f, t: f32) -> vec2f {
  var level = gust_level(t);
  if (sim.gust != 0.0) { level = sim.gust; }
  let breeze = vec2f(
    BREEZE_A * sin(TAU * t / 53.0 + 0.6) + BREEZE_B * sin(TAU * t / 31.0 + 2.2),
    BREEZE_Y * sin(TAU * t / 41.0 + 1.1));
  let amp = SWIRL_CALM + SWIRL_GUST * min(1.0, abs(level) / GUST_PEAK_MAX);
  var swirl = vec2f(0.0);
  for (var w = 0; w < 3; w++) {
    let d = vec2f(cos(WAVES_ANGLE[w]), sin(WAVES_ANGLE[w]));
    let c = cos(TAU / WAVES_LENGTH[w] * dot(d, p) + WAVES_RATE[w] * t + WAVES_PHASE[w]) * amp * WAVES_WEIGHT[w];
    swirl += vec2f(d.y, -d.x) * c;
  }
  let spread = 1.0 + GUST_SPREAD * sin(0.021 * p.x + 0.013 * p.y - 0.7 * t);
  return (breeze + vec2f(level * spread, 0.0) + swirl) * sim.wind;
}

// The wind the pointer makes at a place: along its velocity, fading to nothing POINTER_REACH px away.
fn pointer_wind(p: vec2f) -> vec2f {
  let d = distance(p, sim.pointer.xy);
  if (d >= POINTER_REACH) { return vec2f(0.0); }
  let fall = (1.0 - d / POINTER_REACH) * (1.0 - d / POINTER_REACH);
  var w = sim.pointer.zw * POINTER_GAIN * fall;
  let m = length(w);
  if (m > POINTER_CAP) { w *= POINTER_CAP / m; }
  return w;
}

// How exposed a resting flake is to a wind blowing along `dir` (-1 or 1): 1 at the windward end of what it rests on, less
// the further along the surface it is, down to 0.15 deep in it. Looks upwind for the surface under the flake.
fn exposure(p: vec2f, dir: f32, r: f32) -> f32 {
  var run = 0.0;
  for (var k = 1; k <= 6; k++) {
    let q = p + vec2f(-dir * LIFT_REACH / 6.0 * f32(k), r + 1.0);
    if (!solid_at(q)) { break; }
    run += 1.0;
  }
  return 1.0 - 0.85 * run / 6.0;
}

// The flake starting again: at the top, at a random x, a little above the view and each its own distance, so that they
// do not come in a row.
fn restarted(old: Flake, i: u32) -> Flake {
  var f = old;
  f.gen = old.gen + 1u;
  let a = i * 2654435761u + f.gen * 40503u;
  f.pos = vec2f(chance(a, 11u) * sim.view.x, -f.radius * sim.size - 40.0 * chance(a, 12u));
  f.kick = vec2f(0.0);
  f.vel = vec2f(0.0);
  f.timer = 0.0;
  f.life = 0.0;
  f.mode = 0u;
  return f;
}

@compute @workgroup_size(64)
fn update(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.count) { return; }
  var f = flakes[i];
  let r = f.radius * sim.size;

  if (f.mode == 0u) {
    // Falling: the wind, with a lag that grows with the flake's size, the sway, the wander and (after a knock) the throw.
    let t = f32(sim.step) * DT;
    let rate = 0.5 + 0.006 * f.speed;
    let push = wind_at(f.pos, t) + pointer_wind(f.pos);
    let blown = 1.3 - 0.15 * r;
    let lag = 0.15 + 0.12 * (r - 2.0);
    let aim = vec2f(SWAY * cos(t * rate + f.phase) + blown * push.x, f.speed + 0.5 * blown * push.y);
    f.vel += (aim - f.vel) * (1.0 - exp(-DT / lag));
    var d = vec2f(
      f.vel.x * DT + (chance(i * 7919u + 3u, sim.step) - 0.5) * 2.0 * WANDER,
      f.vel.y * DT);
    let thrown = f.timer > 0.0;
    if (thrown) {
      d += f.kick * DT;
      f.kick *= KICK_DRAG;
      f.timer -= DT;
      if (f.timer <= 0.0) { f.kick = vec2f(0.0); f.timer = 0.0; }
    }
    var q = f.pos + d;
    // Out at one side comes in at the other.
    let around = sim.view.x + 2.0 * r;
    if (q.x < -r) { q.x += around; } else if (q.x > sim.view.x + r) { q.x -= around; }
    if (q.y - r > sim.view.y) {
      f = restarted(f, i);
    } else {
      f.pos = q;
      if (!thrown && abs(f.vel.x) < LAND_SPEED && !blocked(q, r) && blocked(q + vec2f(0.0, LAND_BAND), r)
          && chance(i * 104729u + 17u, sim.step ^ 0x9e3779b9u) < LAND_CHANCE) {
        f.pos = seated(q, r);
        f.mode = 1u;
        f.vel = vec2f(0.0);
        f.timer = 0.0;
        f.life = REST_MIN + (REST_MAX - REST_MIN) * chance(i * 31u + f.gen, 0x51ed270bu);
      }
    }
  } else {
    // Resting or fading: knocked by the brush, or let go by a surface that has gone.
    var knocked = false;
    for (var k = 0u; k < sim.brushes; k++) {
      if (distance(f.pos, brush[k].xy) < sim.radius) { knocked = true; }
    }
    // A strong gust lifts a resting flake (not a fading one) off an exposed edge, the windward end first.
    var lifted = false;
    var gone = vec2f(0.0);
    if (f.mode == 1u && !knocked) {
      let t = f32(sim.step) * DT;
      gone = wind_at(f.pos, t) + pointer_wind(f.pos);
      let blown = 1.3 - 0.15 * r;
      let force = clamp((abs(gone.x) * blown - LIFT_FROM) / (LIFT_FULL - LIFT_FROM), 0.0, 1.0);
      if (force > 0.0) {
        let odds = force * exposure(f.pos, sign(gone.x), r) * LIFT_RATE * DT;
        lifted = chance(i * 9973u + f.gen, sim.step ^ 0x7f4a7c15u) < odds;
      }
    }
    // Content that has moved onto the flake (a little, for the page's move is not a whole cell), or nothing under it.
    let lost = blocked(f.pos, max(r - 1.5, 0.5)) || !blocked(f.pos + vec2f(0.0, SUPPORT), r);
    if (f.pos.y + r < 0.0 || f.pos.y - r > sim.view.y) {
      f = restarted(f, i);
    } else if (knocked) {
      let h = chance(i * 6151u + f.gen, sim.step ^ 0x2545f491u);
      let side = select(-1.0, 1.0, chance(i * 40503u + 5u, sim.step) < 0.5);
      f.mode = 0u;
      f.timer = GRACE;
      f.kick = vec2f(side * (30.0 + 40.0 * h), -(50.0 + 50.0 * chance(i + 99u, sim.step)));
    } else if (lifted) {
      f.mode = 0u;
      f.timer = LIFT_GRACE;
      f.kick = vec2f(0.0);
      f.vel = vec2f(gone.x * 0.5, -(30.0 + 50.0 * chance(i + 7u, sim.step)));
    } else if (lost) {
      f.mode = 0u;
      f.timer = 0.0;
      f.kick = vec2f(0.0);
    } else {
      f.timer += DT;
      if (f.mode == 1u && f.timer >= f.life) {
        f.mode = 2u;
        f.timer = 0.0;
      } else if (f.mode == 2u && f.timer >= FADE_SECONDS) {
        f = restarted(f, i);
      }
    }
  }
  flakes[i] = f;
}

// The page moved: the flakes resting on it (and fading) move with it. Falling ones are in the air and do not.
@compute @workgroup_size(64)
fn shift_flakes(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.count) { return; }
  if (flakes[id.x].mode == 0u) { return; }
  flakes[id.x].pos += sim.shift;
}
