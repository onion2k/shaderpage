// Snow's rules: falling sand, stepped as a Margolus neighbourhood. The grid is cut into blocks of 2 by 2 cells, and each
// step every block is made again from what is in it, the blocks' corner moving one cell right and down on every other
// step so that nothing is held at a block's edge. In a block a flake falls into the cell under it if that is free,
// drifts to the cell beside that now and then, and slides to the one under its neighbour when it is held and the
// neighbour's side is open, which is what makes a heap with a slope. A cell is solid where the page has content
// (solid.wgsl), and a flake never goes into one. The side walls are walls, nothing comes in from above, and a flake that
// falls off the bottom of the view is gone. A cell holds 0 for none, or 1 plus the steps the flake has lain still
// (1 while it moves); one that has lain still for `melt` steps, give or take a fifth, melts. A step's snow is
// made again from the grid's top row by chance (a hash of the place and the step number, so a stepped test is
// the same every run), and the pointer's brush clears what it passes. Joined to nothing: it is a module of its own.

struct Sim {
  grid: vec2u,      // cells
  step: u32,        // the number of this step, for the hash
  parity: u32,      // 0 or 1: how far the blocks' corner is moved
  shift: vec2i,     // cells to move the snow by, for shift_cells
  brushes: u32,     // brush points to clear, this step
  melt: u32,        // steps a flake lies before it melts
  radius: f32,      // the brush's, cells
  spawn: f32,       // the chance a top cell makes a flake, a step
};
@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var state_in: texture_2d<u32>;
@group(0) @binding(2) var state_out: texture_storage_2d<r32uint, write>;
@group(0) @binding(3) var solid: texture_2d<u32>;
@group(0) @binding(4) var<uniform> brush: array<vec4f, 256>;

// The chance a falling flake goes sideways as it falls.
const DRIFT = 0.22;
// The chance an empty cell anywhere makes a flake in a step. The page is full of ledges and rules that would catch every
// flake from the top of the view, so snow also begins in the air, and every ledge gets its share.
const AIR = 0.00006;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn chance(a: u32, b: u32) -> f32 {
  return f32(pcg(a ^ pcg(b))) * (1.0 / 4294967295.0);
}
fn in_grid(c: vec2i) -> bool {
  return c.x >= 0 && c.y >= 0 && c.x < i32(sim.grid.x) && c.y < i32(sim.grid.y);
}
// Walls: the sides and the top, and whatever the page has content in (1 in the solid grid; 2 is a free cell in a box of
// body text, see `shallow`). Under the bottom row is open, so that snow leaves.
fn walled(c: vec2i) -> bool {
  if (c.x < 0 || c.y < 0 || c.x >= i32(sim.grid.x)) { return true; }
  if (c.y >= i32(sim.grid.y)) { return false; }
  return textureLoad(solid, c, 0).r == 1u;
}
// A free cell inside a box of body text. Snow may settle on the letters there one cell deep and no more: a flake that
// would lie on a flake that has lain still is not kept, so that a heap never bridges the lines or strikes the words
// through. A flake still falling counts about 1 or 2 (it is 1 as it moves and 2 on the steps it does not), so one that
// has lain still for 3 steps is what holds the others off.
fn shallow(c: vec2i) -> bool {
  return in_grid(c) && textureLoad(solid, c, 0).r == 2u;
}
const LAIN = 3u;

@compute @workgroup_size(8, 8)
fn margolus(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy) * 2 - vec2i(i32(sim.parity));
  if (o.x >= i32(sim.grid.x) || o.y >= i32(sim.grid.y)) { return; }

  var v = array<u32, 4>(0u, 0u, 0u, 0u);
  var wall = array<bool, 4>(false, false, false, false);
  var moved = array<bool, 4>(false, false, false, false);
  for (var i = 0; i < 4; i++) {
    let c = o + vec2i(i & 1, i >> 1u);
    wall[i] = walled(c);
    // A flake that the page's content has moved onto is lost.
    if (in_grid(c) && !wall[i]) { v[i] = textureLoad(state_in, c, 0).r; }
  }

  for (var col = 0; col < 2; col++) {
    let t = col;
    let b = col + 2;
    let side = 1 - col;
    let d = side + 2;
    if (v[t] == 0u) { continue; }
    let c = o + vec2i(col, 0);
    let roll = chance(u32(c.x) * 7919u + u32(c.y) * 104729u, sim.step);
    let below = !wall[b] && v[b] == 0u;
    let diagonal = !wall[d] && v[d] == 0u;
    let beside = !wall[side] && v[side] == 0u;
    if (below && diagonal && beside && roll < DRIFT) {
      v[d] = 1u;
      v[t] = 0u;
      moved[d] = true;
    } else if (below) {
      v[b] = 1u;
      v[t] = 0u;
      moved[b] = true;
    } else if (diagonal && beside) {
      // Held from below: slide off the slope to the other side.
      v[d] = 1u;
      v[t] = 0u;
      moved[d] = true;
    }
  }

  for (var i = 0; i < 4; i++) {
    let c = o + vec2i(i & 1, i >> 1u);
    if (!in_grid(c)) { continue; }
    var value = v[i];
    if (value != 0u && !moved[i]) {
      value = min(value + 1u, 65535u);
      let jitter = 0.8 + 0.4 * chance(u32(c.x) * 31337u + u32(c.y) * 7177u, 0x51ed270bu);
      if (f32(value) > f32(sim.melt) * jitter) { value = 0u; }
    }
    if (value != 0u && shallow(c)) {
      var held = false;
      if (i < 2) {
        held = !wall[i + 2] && v[i + 2] >= LAIN;
      } else {
        let under = c + vec2i(0, 1);
        held = in_grid(under) && !walled(under) && textureLoad(state_in, under, 0).r >= LAIN;
      }
      if (held) { value = 0u; }
    }
    if (value == 0u && !wall[i]) {
      let p = select(AIR, sim.spawn, c.y == 0);
      if (chance(u32(c.x) * 6151u + u32(c.y) * 40503u + 12345u, sim.step ^ 0x9e3779b9u) < p) { value = 1u; }
    }
    for (var k = 0u; k < sim.brushes; k++) {
      if (distance(vec2f(c) + vec2f(0.5), brush[k].xy) < sim.radius) { value = 0u; }
    }
    textureStore(state_out, c, vec4u(value, 0u, 0u, 0u));
  }
}

// The snow moved with the page: each cell takes what was `shift` cells away.
@compute @workgroup_size(8, 8)
fn shift_cells(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.grid.x || id.y >= sim.grid.y) { return; }
  let source = vec2i(id.xy) - sim.shift;
  var value = 0u;
  if (in_grid(source)) { value = textureLoad(state_in, source, 0).r; }
  textureStore(state_out, vec2i(id.xy), vec4u(value, 0u, 0u, 0u));
}
