// Rain on the glass: drops gather on the screen in front of the page, bend the page beneath them, and now and then run
// down in trails. All of it is hashed from the cell a drop is in and the time, with no state, so a stepped test sees the
// same rain every run. It moves pixels, by at most the Bend setting (6 CSS pixels at the most), and is the only effect that bends text. The page
// is drawn with its own ground here (the container paints it), so the texture is opaque and no mask is used.
//
// It rains in showers: drops fall for SHOWER seconds of each CYCLE and then the glass dries, so that the last drop has
// dried a few seconds before the next shower begins, and the picture is still for that while.

// The settings (settings.ts) are in u.params[0]: x is the cut a drop's hash must be under to exist (the share of places that
// hold a drop), y scales a drop's radius, and z is the most a pixel is bent, CSS pixels, however many drops overlap there:
// the setting stops at 6, and test/rain.test.ts holds it.
// A drop's biggest and smallest radius, CSS pixels, and how far a drop's lens turns the page over: a pixel is drawn
// from the opposite side of the drop's middle, at 1 / FLIP of the distance (so, magnified, and flipped). Past 6 CSS
// px of bend the sum is clamped, so on a big drop the flip holds in its middle and the rest is carried at 6.
const R_MAX = 9.0;
const R_MIN = 4.0;
const FLIP = 0.6;
// The grid drops are hashed on, CSS pixels. Each cell has at most one drop.
const CELL = 46.0;
// Seconds in a cycle; seconds of it in which drops begin; the longest and shortest a drop lives.
const CYCLE = 16.0;
const SHOWER = 8.5;
const LIFE_MIN = 2.6;
const LIFE_VAR = 1.6;
// The share of drops that run, how long a runner waits before it runs, and how far it goes (CSS pixels per second^1.5).
const RUNNERS = 0.3;
const HOLD = 0.9;
const RUN = 30.0;
// How wide the trail a runner leaves is, CSS pixels.
const TRAIL = 1.7;

struct Bend { shift: vec2f, rim: f32, glint: f32, wet: f32 };

fn add_drop(pc: vec2f, cell: vec2f, cycle: f32, t: f32, bend: ptr<function, Bend>) {
  let k = cycle * 8.0;
  if (hash(cell, k + 1.0) > u.params[0].x) { return; }
  let spawn = hash(cell, k + 2.0) * SHOWER;
  let life = LIFE_MIN + hash(cell, k + 3.0) * LIFE_VAR;
  let age = t - spawn;
  if (age < 0.0 || age > life) { return; }
  let r0 = mix(R_MIN, R_MAX, pow(hash(cell, k + 4.0), 1.5)) * u.params[0].y;
  let home = (cell + vec2f(0.22 + 0.56 * hash(cell, k + 5.0), 0.22 + 0.56 * hash(cell, k + 6.0))) * CELL;
  let runner = hash(cell, k + 7.0) < RUNNERS;

  let grow = smoothstep(0.0, 0.5, age);
  let dry = 1.0 - smoothstep(life - 1.0, life, age);
  var slid = 0.0;
  if (runner) { slid = RUN * pow(max(age - HOLD, 0.0), 1.5); }
  // A runner loses water as it goes.
  let r = r0 * grow * dry * (1.0 - 0.3 * clamp(slid / 90.0, 0.0, 1.0));
  let at = home + vec2f(0.0, slid);

  let rel = pc - at;
  let d = length(rel);
  if (r > 0.3 && d < r * 1.1) {
    let u1 = d / r;
    // A lens: inside, the page is drawn from the other side of the middle, nearer in. Never a fill: what shows is the page.
    let inside = 1.0 - smoothstep(0.94, 1.0, u1);
    (*bend).shift -= rel * (1.0 + FLIP) * inside;
    // A slightly darker rim along the lower edge, and a small bright glint up and to the left.
    let lower = smoothstep(-0.2, 0.9, rel.y / r);
    (*bend).rim = max((*bend).rim, smoothstep(0.75, 0.97, u1) * (1.0 - smoothstep(1.0, 1.1, u1)) * lower);
    (*bend).glint = max((*bend).glint, (1.0 - smoothstep(0.0, 0.4, length(rel / r - vec2f(-0.4, -0.45)))) * inside);
  }
  // The trail: a thin streak from where the runner began to where it is. Each part is wet for a short while after the
  // drop has gone by, and then it is dry.
  if (runner && slid > 2.0) {
    let along = pc.y - home.y;
    let across = abs(pc.x - home.x);
    if (along > 0.0 && along < slid && across < TRAIL * 1.5) {
      let passed = HOLD + pow(along / RUN, 2.0 / 3.0);
      let since = age - passed;
      let wet = (1.0 - smoothstep(0.2, 1.3, since)) * (1.0 - smoothstep(0.0, TRAIL * 1.5, across)) * dry;
      (*bend).shift -= vec2f(sign(pc.x - home.x) * 0.8, 0.0) * wet;
      (*bend).wet = max((*bend).wet, wet);
    }
  }
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let px = v.uv * u.res;
  let pc = px / u.scale;
  let cycle = floor(u.time / CYCLE);
  let t = u.time - cycle * CYCLE;
  let here = floor(pc / CELL);

  var bend = Bend(vec2f(0.0), 0.0, 0.0, 0.0);
  for (var dy = -2; dy <= 0; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      add_drop(pc, here + vec2f(f32(dx), f32(dy)), cycle, t, &bend);
    }
  }
  // However many drops overlap, no pixel is bent further than the setting's most (6 at the highest).
  let len = length(bend.shift);
  if (len > u.params[0].z) { bend.shift *= u.params[0].z / len; }

  let c = textureSampleLevel(tex, smp, (px + bend.shift * u.scale) / u.res, 0.0);
  let ip = vec2i(v.pos.xy);
  let gnd = ground_at(ip);
  let mode = mode_at(gnd);
  // The glint and the wet streak are the page's text colour (the effect's tint) laid over what shows; the rim darkens it.
  var rgb = mix(c.rgb, tint_at(ip), bend.glint * 0.95 + bend.wet * 0.14);
  rgb *= 1.0 - 0.18 * bend.rim;
  return vec4f(rgb, 1.0);
}
