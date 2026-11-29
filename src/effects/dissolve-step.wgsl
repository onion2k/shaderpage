// Dissolve's step (plans/dissolve-ink-garden.md, part 4), run by src/canvas/dissolve-gpu.ts. Every cell of content in
// the view is a grain, one record each, held as a ring by page row (dissolve.ts's `ringRow`): the record of a row
// scrolled out of view is the record of the row scrolled in. Positions and velocities are in cells of the page (a
// cell's side is `sim.cell` CSS px), so a loose grain rides with the page as it scrolls, and the cell a grain is in is
// `floor` of its position, exactly, on the GPU and in the read-back alike. The source (dissolve-source.wgsl, made on each upload) says which cells of the
// view, aligned to the page's own cells, are content and what colour.
//
// A step: `recycle` gives each record to the page row it now holds and sends grains home on a reform; `breakup` (the
// first step of a frame) breaks grains loose under a fast pointer or a press; the loose ones drift on a slow swirl of
// air, falling too where Gravity is set (Chris chose drifting, 2026-11-29); and the claim rule moves them,
// one cell at most: `clear` empties the claims, `reserve` has every loose grain hold the cell it is in, `claim` has each
// that would move ask for the cell it would move to (atomicMin of its index, after every reservation), and `step_grains` moves
// the ones whose claim won. The lowest index wins whatever order the GPU runs in, so a run is the same every time, and
// two grains never share a cell. Flying home, a grain passes through everything.

struct Sim {
  grid: vec2u,     // records: columns, and rows (a view's rows and one more)
  page: vec2f,     // the page's scroll offset, CSS px
  cell: f32,       // a cell's side, CSS px
  top: i32,        // the page row at the top of the view
  breaks: u32,     // breaks this frame (first step only)
  bursts: u32,     // presses this frame (first step only)
  reform: u32,     // 1: every loose grain flies home
  first: u32,      // 1 on the first step of a frame
  dt: f32,         // seconds
  gravity: f32,    // the Gravity setting
  step: u32,       // the number of this step, for the hashed choices
};

struct Grain {
  pos: vec2f,      // page cells
  vel: vec2f,      // cells a second
  colour: u32,     // rgba8, packed
  state: u32,      // 0 home, 1 loose, 2 resting, 3 flying home
  t: f32,          // seconds since it was sent home
  row: i32,        // the page row this record holds
};

@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var<storage, read_write> grains: array<Grain>;
@group(0) @binding(2) var<storage, read_write> claims: array<atomic<u32>>;
@group(0) @binding(3) var source: texture_2d<f32>;
@group(0) @binding(4) var<uniform> breaks: array<vec4f, 128>;  // two to a break: x, y, radius; vx, vy
@group(0) @binding(5) var<uniform> bursts: array<vec4f, 8>;    // x, y, radius

const HOME = 0u;
const LOOSE = 1u;
const RESTING = 2u;
const RETURNING = 3u;
// Gravity at ×1, CSS px a second squared: what the Gravity setting scales (×0 by default: the grains drift).
const GRAVITY = 1600.0;
// How much of the pointer's speed a grain takes, and the scatter on top, CSS px a second.
const CARRY = 0.35;
const SCATTER = 160.0;
// The drifting air: how wide its swirls are, CSS px; how fast it moves, CSS px a second; how often it
// turns over, a second; and how quickly a grain's push gives way to it, a second.
const DRIFT_SIZE = 90.0;
const DRIFT_SPEED = 26.0;
const DRIFT_TURN = 0.25;
const FOLLOW = 2.2;
// A press's push outward.
const BURST = 380.0;
// A grain blocked to the side keeps this much of its speed.
const BOUNCE = 0.2;
// Under this speed, CSS px a second, a blocked grain is at rest.
const STILL = 30.0;
// Seconds the slowest grain takes to fly home (RETURN_MAX in dissolve.ts).
const RETURN_MAX = 1.3;
const NONE = 0xffffffffu;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn chance(i: u32, salt: u32) -> f32 {
  return f32(pcg(i ^ pcg(salt))) * (1.0 / 4294967295.0);
}

fn count() -> u32 { return sim.grid.x * sim.grid.y; }

fn ring(page_row: i32) -> u32 {
  let rows = i32(sim.grid.y);
  return u32(((page_row % rows) + rows) % rows);
}

// The record of a cell of the view (x, y), and the page row it holds.
fn record_of(x: i32, y: i32) -> u32 {
  return ring(sim.top + y) * sim.grid.x + u32(x);
}

fn in_view(c: vec2i) -> bool {
  return c.x >= 0 && c.y >= 0 && c.x < i32(sim.grid.x) && c.y < i32(sim.grid.y);
}

// The view cell a page position (in cells) is in.
fn cell_of(p: vec2f) -> vec2i {
  return vec2i(floor(p)) - vec2i(0, sim.top);
}

// Content that is still at home, or the edge of the view: what nothing loose may enter.
fn wall(c: vec2i) -> bool {
  if (!in_view(c)) { return true; }
  if (textureLoad(source, c, 0).a < 0.5) { return false; }
  let g = grains[record_of(c.x, c.y)];
  return g.state == HOME || g.row != sim.top + c.y;
}

// The home of a record: the middle of its cell, page cells.
fn home_of(i: u32, row: i32) -> vec2f {
  return vec2f(f32(i % sim.grid.x), f32(row)) + 0.5;
}

// One cell a step: the fastest a grain moves, so that it never passes over a cell.
fn fastest() -> f32 { return 1.0 / sim.dt; }

fn capped(v: vec2f) -> vec2f {
  let s = length(v);
  return select(v, v * (fastest() / s), s > fastest());
}

fn lattice(x: i32, y: i32, z: u32) -> f32 {
  return f32(pcg((u32(x) * 73856093u) ^ pcg((u32(y) * 19349663u) ^ pcg(z)))) * (1.0 / 4294967295.0);
}
fn noise(p: vec2f, z: u32) -> f32 {
  let b = vec2i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(b.x, b.y, z), lattice(b.x + 1, b.y, z), s.x),
             mix(lattice(b.x, b.y + 1, z), lattice(b.x + 1, b.y + 1, z), s.x), s.y);
}

// The air the grains drift in: a slow swirl with no source or sink (the curl of a noise that turns
// over in time), so that grains wander and gather in eddies but are neither drawn to a point nor spread from one.
// CSS px a second.
fn drift(p: vec2f) -> vec2f {
  let t = f32(sim.step) * sim.dt * DRIFT_TURN;
  let q = p * sim.cell / DRIFT_SIZE;
  let z = u32(floor(t));
  let e = 0.05;
  let psi = fn_psi(q, t, z);
  let dx = (fn_psi(q + vec2f(e, 0.0), t, z) - psi) / e;
  let dy = (fn_psi(q + vec2f(0.0, e), t, z) - psi) / e;
  return vec2f(dy, -dx) * DRIFT_SPEED;
}
fn fn_psi(q: vec2f, t: f32, z: u32) -> f32 {
  let f = fract(t);
  return mix(noise(q, z), noise(q, z + 1u), f * f * (3.0 - 2.0 * f));
}

// Where a loose grain would go this step, and with what velocity: it eases from the push it was given into the drifting
// air, and Gravity, where it is set, pulls it down through the air as well (at ×0, the default, it only drifts).
fn intent(g: Grain) -> vec4f {
  let air = drift(g.pos) / sim.cell;
  var v = g.vel + (air - g.vel) * min(1.0, FOLLOW * sim.dt);
  v += vec2f(0.0, GRAVITY * sim.gravity * sim.dt / sim.cell);
  v = capped(v);
  return vec4f(g.pos + v * sim.dt, v);
}

fn moving(state: u32) -> bool { return state == LOOSE || state == RESTING; }

@compute @workgroup_size(64)
fn recycle(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count()) { return; }
  var g = grains[i];
  // The page row this record holds now: the one row of the view's span that falls on it.
  let r = i32(i / sim.grid.x);
  let rows = i32(sim.grid.y);
  let row = sim.top + (((r - sim.top) % rows) + rows) % rows;
  if (g.row != row) {
    g = Grain(home_of(i, row), vec2f(0.0), 0u, HOME, 0.0, row);
  } else if (sim.reform == 1u && moving(g.state)) {
    g.state = RETURNING;
    g.t = 0.0;
  }
  grains[i] = g;
}

@compute @workgroup_size(64)
fn breakup(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count() || sim.first == 0u) { return; }
  var g = grains[i];
  if (g.state != HOME) { return; }
  let c = vec2i(i32(i % sim.grid.x), g.row - sim.top);
  if (!in_view(c)) { return; }
  let content = textureLoad(source, c, 0);
  if (content.a < 0.5) { return; }
  let home = home_of(i, g.row) * sim.cell;
  var hit = false;
  var v = vec2f(0.0);
  for (var k = 0u; k < sim.breaks; k++) {
    let at = breaks[2u * k];
    if (!hit && distance(home, at.xy) <= at.z) {
      hit = true;
      v = breaks[2u * k + 1u].xy * CARRY;
    }
  }
  for (var k = 0u; k < sim.bursts; k++) {
    let at = bursts[k];
    let d = home - at.xy;
    if (!hit && length(d) <= at.z) {
      hit = true;
      v = normalize(d + vec2f(0.0, -0.01)) * BURST + vec2f(0.0, -BURST * 0.5);
    }
  }
  if (!hit) { return; }
  let scatter = vec2f(chance(i, sim.step) - 0.5, chance(i, sim.step + 7u) - 0.5) * 2.0 * SCATTER;
  g.state = LOOSE;
  g.pos = home_of(i, g.row);
  g.vel = capped((v + scatter) / sim.cell);
  g.colour = pack4x8unorm(vec4f(content.rgb, 1.0));
  g.t = 0.0;
  grains[i] = g;
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= count()) { return; }
  atomicStore(&claims[id.x], NONE);
}

@compute @workgroup_size(64)
fn reserve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count()) { return; }
  let g = grains[i];
  if (!moving(g.state)) { return; }
  let c = cell_of(g.pos);
  if (in_view(c)) { atomicMin(&claims[u32(c.y) * sim.grid.x + u32(c.x)], i); }
}

// A cell is taken: content still at home, the edge of the view, or held by a loose grain staying where it is. Read in
// `claim` and in `step_grains` alike, after every reservation and before any grain moves, so both see the same.
fn taken(c: vec2i) -> bool {
  return wall(c) || atomicLoad(&claims[u32(c.y) * sim.grid.x + u32(c.x)]) < count();
}

// The cell a loose grain goes for this step: where its velocity takes it; or, where that is taken and it is falling,
// a free cell diagonally below (the side first tried is chosen by chance), so that a heap runs off its slopes; or its
// own, where there is none.
fn aim(i: u32, g: Grain, next: vec4f) -> vec2i {
  let here = cell_of(g.pos);
  let to = cell_of(next.xy);
  if (all(to == here) || !taken(to)) { return to; }
  if (to.y > here.y) {
    let first_side = select(-1, 1, chance(i, sim.step) < 0.5);
    for (var k = 0; k < 2; k++) {
      let side = select(first_side, -first_side, k == 1);
      let d = here + vec2i(side, 1);
      if (!taken(d)) { return d; }
    }
  }
  return here;
}

@compute @workgroup_size(64)
fn claim(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count()) { return; }
  let g = grains[i];
  if (!moving(g.state)) { return; }
  let to = aim(i, g, intent(g));
  if (all(to == cell_of(g.pos))) { return; }
  atomicMin(&claims[u32(to.y) * sim.grid.x + u32(to.x)], i + count());
}

@compute @workgroup_size(64)
fn step_grains(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count()) { return; }
  var g = grains[i];
  if (g.state == RETURNING) {
    let home = home_of(i, g.row);
    let rate = 4.0 + 3.0 * chance(i, 3u);
    g.t += sim.dt;
    g.pos += (home - g.pos) * min(1.0, rate * sim.dt);
    if (distance(g.pos, home) * sim.cell < 0.5 || g.t >= RETURN_MAX) {
      g = Grain(home, vec2f(0.0), 0u, HOME, 0.0, g.row);
    }
    grains[i] = g;
    return;
  }
  if (!moving(g.state)) { return; }
  let next = intent(g);
  let here = cell_of(g.pos);
  let natural = cell_of(next.xy);
  let to = aim(i, g, next);
  if (all(natural == here)) {
    // Within its own cell, which it holds.
    g.pos = next.xy;
    g.vel = next.zw;
    g.state = select(LOOSE, RESTING, length(next.zw) * sim.cell < STILL);
  } else if (!all(to == here) && atomicLoad(&claims[u32(to.y) * sim.grid.x + u32(to.x)]) == i + count()) {
    if (all(to == natural)) {
      g.pos = next.xy;
      g.vel = next.zw;
    } else {
      // Slid one cell diagonally down, keeping its place within the cell, and slowed. Placed inside the cell it won by
      // its whole cell and its part of one, not by adding 1: a position a hair under a whole number, plus 1, rounds up
      // to the next whole number in 32 bits, and the grain would land a cell past the one it claimed.
      let part = clamp(g.pos - floor(g.pos), vec2f(0.0), vec2f(0.99));
      g.pos = vec2f(to + vec2i(0, sim.top)) + part;
      g.vel = vec2f(0.0, next.w * 0.5);
    }
    g.state = LOOSE;
  } else if (natural.y > here.y) {
    // Blocked below with nowhere to slide, or beaten to the cell: it rests where it is.
    g.vel = vec2f(0.0);
    g.state = RESTING;
  } else {
    // Blocked to the side or above: it loses most of its speed and keeps its place.
    g.vel = next.zw * BOUNCE;
    g.state = select(LOOSE, RESTING, length(g.vel) * sim.cell < STILL);
  }
  grains[i] = g;
}
