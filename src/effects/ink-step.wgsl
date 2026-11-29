// Ink bleed's step (plans/dissolve-ink-garden.md, part 3), run by src/canvas/ink-gpu.ts. Two fields over the view in
// cells of 2 CSS px: the ink, as its colour times its amount and the amount (rgb, a), and the paper, as its wetness (x)
// and the time it last dried (y, the clock's seconds; negative while wet). The source, made from the page on each upload
// (ink-source.wgsl), holds each solid cell's colour and whether it is solid.
//
// Each step: `wet` lays the brush's water down, dries the paper, and clears ink that has faded out; then `bleed`, four
// times, draws ink from the edges of content into wet cells beside them and spreads it between wet cells, faster along
// the paper's fibres, which are fixed to the page. Ink never enters a solid cell. `shift_cells` moves both fields with the
// page as it scrolls. Every rule is a sum over neighbours with no chance in it, so a run is the same every time.

struct Sim {
  grid: vec2u,     // cells
  shift: vec2i,    // cells to move the fields by, for shift_cells
  origin: vec2f,   // how far the page is scrolled, in cells: the fibres are fixed to the page
  wets: u32,       // places the brush wet, this step
  time: f32,       // the clock's seconds at this step
  dt: f32,         // seconds
  spread: f32,     // the Spread setting
  evap: f32,       // wetness lost a second
  fades: f32,      // seconds dry ink stays before it fades
};
@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var ink_in: texture_2d<f32>;
@group(0) @binding(2) var paper_in: texture_2d<f32>;
@group(0) @binding(3) var source: texture_2d<f32>;
@group(0) @binding(4) var ink_out: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var paper_out: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var<uniform> wet: array<vec4f, 64>;   // x, y, radius in cells

// Seconds dry ink takes to fade out (FADE_TIME in ink.ts).
const FADE_TIME = 5.0;
// Wetness under which paper counts as dry.
const DRY = 0.02;
// The most ink a cell beside content holds, and how fast wet paper draws it from the content, a second.
const SOURCE_LEVEL = 1.0;
const DRAW = 6.0;
// The bleed between two wet cells, a substep, at Spread ×1 along the fibre, before how well the paper carries.
const BLEED = 0.16;
const RATE_MAX = 0.24;
// How fast water wicks from wet paper into the paper beside it, a step: the wet patch grows slowly past the brush.
const WICK = 0.05;
// How much slower the bleed is across the fibre than along it.
const ACROSS = 0.3;

fn in_bounds(c: vec2i) -> bool {
  return c.x >= 0 && c.y >= 0 && c.x < i32(sim.grid.x) && c.y < i32(sim.grid.y);
}
fn is_solid(c: vec2i) -> bool {
  return in_bounds(c) && textureLoad(source, c, 0).a > 0.5;
}

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn lattice(x: i32, y: i32) -> f32 {
  return f32(pcg((u32(x) * 73856093u) ^ pcg(u32(y) * 19349663u))) * (1.0 / 4294967295.0);
}
fn noise(p: vec2f) -> f32 {
  let b = vec2i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(b.x, b.y), lattice(b.x + 1, b.y), s.x), mix(lattice(b.x, b.y + 1), lattice(b.x + 1, b.y + 1), s.x), s.y);
}

// The paper's fibre at a cell of the view: a direction that turns across the page in short runs, fixed to the page and
// not to the view, so the same place bleeds the same way wherever it is scrolled to.
fn fibre(c: vec2i) -> vec2f {
  let p = vec2f(c) + floor(sim.origin);
  let angle = 6.28318 * noise(p / 9.0) + 2.0 * noise(p / 3.0);
  return vec2f(cos(angle), sin(angle));
}

// How fast ink passes between two cells along `d` (a unit step): faster along the fibre of both, and by how well that
// stretch of paper carries, which differs from one pair of cells to the next, so the ink runs out in tendrils. The same
// both ways (the pair's sum and the fibres of both), so the bleed moves ink and never makes or loses any; at most
// RATE_MAX, so that four neighbours never take more than a cell holds.
fn conduct(a: vec2i, b: vec2i, d: vec2f) -> f32 {
  let along = 0.5 * (abs(dot(fibre(a), d)) + abs(dot(fibre(b), d)));
  let pair = vec2i(floor(sim.origin)) * 2 + a + b;
  let carries = 0.15 + 1.7 * pow(lattice(pair.x, pair.y), 2.0);
  return min(RATE_MAX, BLEED * sim.spread * mix(ACROSS, 1.0, along) * carries);
}

// How much of dry ink is left, `age` seconds after it dried: all of it until `fades`, then down to none over FADE_TIME.
fn kept(age: f32) -> f32 {
  return 1.0 - clamp((age - sim.fades) / FADE_TIME, 0.0, 1.0);
}

@compute @workgroup_size(8, 8)
fn wet_paper(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  var ink = textureLoad(ink_in, c, 0);
  var paper = textureLoad(paper_in, c, 0);
  if (is_solid(c)) {
    textureStore(ink_out, c, vec4f(0.0));
    textureStore(paper_out, c, vec4f(0.0, -1.0, 0.0, 0.0));
    return;
  }
  // The brush: full wetness under it, falling off to its edge.
  let p = vec2f(c) + vec2f(0.5);
  var w = paper.x;
  for (var k = 0u; k < sim.wets; k++) {
    let at = wet[k];
    let d = distance(p, at.xy);
    w = max(w, 1.0 - smoothstep(at.z * 0.6, at.z, d));
  }
  // Water wicks in from wetter paper beside it; it never makes paper drier.
  var around = 0.0;
  let steps = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  for (var k = 0; k < 4; k++) {
    let n = c + steps[k];
    if (in_bounds(n) && !is_solid(n)) { around += textureLoad(paper_in, n, 0).x - paper.x; }
  }
  w = max(w, paper.x + WICK * max(around, 0.0));
  let was_dry = paper.y >= 0.0;
  if (w > DRY) {
    // Wet again after drying: what had faded stays faded, and the clock of the fade stops.
    if (was_dry) { ink *= kept(sim.time - paper.y); }
    w = max(0.0, w - sim.evap * sim.dt);
    paper = vec4f(w, select(-1.0, sim.time, w <= DRY), 0.0, 0.0);
    if (w <= DRY) { paper.x = 0.0; }
  } else {
    paper.x = 0.0;
    if (!was_dry) { paper.y = sim.time; }
    // Faded out: gone, so that it does not come back if the paper is wet again.
    if (kept(sim.time - paper.y) <= 0.0) { ink = vec4f(0.0); }
  }
  textureStore(ink_out, c, ink);
  textureStore(paper_out, c, paper);
}

@compute @workgroup_size(8, 8)
fn bleed(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  let paper = textureLoad(paper_in, c, 0);
  var ink = textureLoad(ink_in, c, 0);
  if (is_solid(c) || paper.x <= DRY) {
    textureStore(ink_out, c, ink);
    return;
  }
  let wet_here = min(paper.x, 1.0);
  let sub_dt = sim.dt * 0.25;
  var change = vec4f(0.0);
  let steps = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  for (var k = 0; k < 4; k++) {
    let n = c + steps[k];
    if (!in_bounds(n)) { continue; }
    if (is_solid(n)) {
      // Content beside wet paper: its ink is drawn out into the paper, up to SOURCE_LEVEL.
      let content = textureLoad(source, n, 0);
      let room = max(0.0, SOURCE_LEVEL - ink.a);
      let flow = min(room, DRAW * wet_here * sub_dt) * 0.25;
      change += vec4f(content.rgb * flow, flow);
    } else {
      let other = textureLoad(paper_in, n, 0).x;
      if (other <= DRY) { continue; }
      let rate = conduct(c, n, vec2f(steps[k])) * min(wet_here, min(other, 1.0));
      change += rate * (textureLoad(ink_in, n, 0) - ink);
    }
  }
  textureStore(ink_out, c, ink + change);
}

@compute @workgroup_size(8, 8)
fn shift_cells(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  let origin_cell = c - sim.shift;
  var ink = vec4f(0.0);
  var paper = vec4f(0.0, -1.0, 0.0, 0.0);
  if (in_bounds(origin_cell)) {
    ink = textureLoad(ink_in, origin_cell, 0);
    paper = textureLoad(paper_in, origin_cell, 0);
  }
  textureStore(ink_out, c, ink);
  textureStore(paper_out, c, paper);
}
