// Water: Aquaclysm's liquid, cut down. COPIED from ~/projects/water/src/liquid.js at commit
// e17899e2401d12651649b76b10f0442a385a5b04 (its SPLAT, SMOOTH and UPDATE passes, and the shape of its BODY, which is
// in water.wgsl), with its numbers from src/tuning.js (src/effects/water.ts). It is a rough liquid, not a solver: each
// substep the particles are counted into a grid of 2 px cells (splat), the counts are blurred into a density and an
// average velocity (blur), and every particle is pushed away from where the density is over its resting value,
// pulled down, and stopped by the mask (update). That is enough for it to pour, pool, level out and run over edges.
//
// LEFT OUT of what it was copied from: the tags of particles and the three liquids with their mixing and colour words,
// the table of sources with their rates and budgets, ice and its freezing, named drains, the sensors and their reading
// back, the window of density, the player and the jetpack, and the lens for the post pass. What replaces the sources:
// a particle that leaves the view waits one to three seconds and is poured again at one of two streams at the top of
// the view, or, while the pointer is held down, at the pointer. The mask is the page's: a cell is solid where the
// page has content (solid.wgsl). The top of the view is a wall; the sides and the bottom are the way out, so that water
// that runs along a rule or a ledge falls off its end and is poured again.
// A module of its own; one uniform slot a substep, read at a dynamic offset.

const CELL: f32 = 2.0;
struct Sim {
  grid: vec2u,
  count: u32,
  frame: u32,
  dt: f32,
  gravity: f32,
  stiffness: f32,
  rest: f32,
  visc: f32,
  pour: u32,      // 1 while the pointer is held down and pours
  shift: vec2f,   // CSS pixels to move the particles by, for shift_particles
};
struct Particle { pos: vec2f, vel: vec2f, dry: f32, alive: f32 };
// A cell's counts are three words: the weight (in sixty-fourths of a particle) and the sums of velocity.
const WORDS: u32 = 3u;
@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var<storage, read_write> parts: array<Particle>;
@group(0) @binding(2) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read_write> grid: array<vec4f>;
@group(0) @binding(4) var mask: texture_2d<u32>;
// Where water is poured: for each of the two streams and the pointer, its box (x, y, width, height) and its velocity.
@group(0) @binding(5) var<uniform> inlets: array<vec4f, 6>;
@group(0) @binding(6) var<storage, read_write> tally: array<atomic<u32>, 16>;
@group(0) @binding(7) var<uniform> census_rects: array<vec4f, 4>;

fn outside(c: vec2i) -> bool {
  return c.x < 0 || c.y < 0 || c.x >= i32(sim.grid.x) || c.y >= i32(sim.grid.y);
}
// The mask of a cell: 1 is solid. The top is a wall, and beyond the sides and the bottom (4) is the way out.
fn maskAt(c: vec2i) -> u32 {
  if (c.y < 0) { return 1u; }
  if (outside(c)) { return 4u; }
  return textureLoad(mask, c, 0).r;
}
fn walled(pos: vec2f) -> bool {
  return (maskAt(vec2i(floor(pos / CELL))) & 1u) != 0u;
}
fn hash(n: u32) -> f32 {
  var x = n * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return f32((x >> 22u) ^ x) / 4294967295.0;
}

// Counts every particle into the four cells around it, weighted by how close it is. A share that would land in a wall
// is given to the particle's own cell, so no liquid is lost to walls.
@compute @workgroup_size(64)
fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.count) { return; }
  let p = parts[id.x];
  if (p.alive < 0.5) { return; }
  let own = vec2i(floor(p.pos / CELL));
  if (outside(own)) { return; }
  let g = p.pos / CELL - 0.5;
  let b = vec2i(floor(g));
  let f = g - floor(g);
  var cells: array<u32, 4>;
  for (var j = 0; j < 4; j++) {
    let c = b + vec2i(j & 1, j >> 1u);
    cells[j] = 1u;
    if (!outside(c)) { cells[j] = textureLoad(mask, c, 0).r; }
  }
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1u);
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    var c = b + o;
    if ((cells[j] & 1u) != 0u) { c = own; }
    let k = (u32(c.y) * sim.grid.x + u32(c.x)) * WORDS;
    atomicAdd(&acc[k], i32(round(w * 64.0)));
    atomicAdd(&acc[k + 1u], i32(round(p.vel.x * w * 4.0)));
    atomicAdd(&acc[k + 2u], i32(round(p.vel.y * w * 4.0)));
  }
}

// Blurs the counts into a density and an average velocity for each cell. Walls are left out of the blur and the rest
// reweighted, so liquid against a wall does not read as thin.
@compute @workgroup_size(8, 8)
fn blur(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.grid.x || id.y >= sim.grid.y) { return; }
  let c = vec2i(id.xy);
  let m = textureLoad(mask, c, 0).r;
  var wsum = 0.0;
  var dsum = 0.0;
  var vsum = vec2f(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let n = c + vec2i(dx, dy);
      if (outside(n)) { continue; }
      if ((textureLoad(mask, n, 0).r & 1u) != 0u) { continue; }
      let w = f32((2 - abs(dx)) * (2 - abs(dy)));
      let k = (u32(n.y) * sim.grid.x + u32(n.x)) * WORDS;
      dsum += w * f32(atomicLoad(&acc[k])) / 64.0;
      vsum += w * vec2f(f32(atomicLoad(&acc[k + 1u])), f32(atomicLoad(&acc[k + 2u]))) / 4.0;
      wsum += w;
    }
  }
  var rho = 0.0;
  var vel = vec2f(0.0);
  if (wsum > 0.0) { rho = dsum / wsum; }
  if (dsum > 0.001) { vel = vsum / dsum; }
  grid[id.y * sim.grid.x + id.x] = vec4f(rho, vel, f32(m));
}

fn cellAt(c: vec2i) -> vec4f {
  let cc = clamp(c, vec2i(0), vec2i(sim.grid) - vec2i(1));
  return grid[u32(cc.y) * sim.grid.x + u32(cc.x)];
}
// The pressure in a cell. A wall has none of its own and takes the asking particle's, so pressure never pushes liquid
// into or out of a wall.
fn pressure(c: vec2i, own: f32) -> f32 {
  let g = cellAt(c);
  if ((u32(g.w) & 1u) != 0u) { return own; }
  return max(0.0, g.x / sim.rest - 1.0);
}
fn pressureAt(g: vec2f, own: f32) -> f32 {
  let b = vec2i(floor(g));
  let f = g - floor(g);
  let top = mix(pressure(b, own), pressure(b + vec2i(1, 0), own), f.x);
  let bottom = mix(pressure(b + vec2i(0, 1), own), pressure(b + vec2i(1, 1), own), f.x);
  return mix(top, bottom, f.y);
}

// A particle that has left the view, or dried on a floor, waits to be poured again: one to three seconds, each its own.
fn retire(p: ptr<function, Particle>, i: u32) {
  (*p).alive = -1.0;
  (*p).dry = 1.0 + 2.0 * hash(i ^ 0x5bd1e995u);
  (*p).pos = vec2f(-64.0);
  (*p).vel = vec2f(0.0);
}

// Moves every particle one substep: pressure, gravity, a little of its neighbours' velocity, then the walls. And pours
// again those whose wait is over, at a stream or at the pointer.
@compute @workgroup_size(64)
fn update(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.count) { return; }
  var p = parts[i];

  if (p.alive < -0.5) {
    // While the pointer pours the wait runs faster, so that the water answers it.
    p.dry = max(0.0, p.dry - sim.dt * select(1.0, 4.0, sim.pour != 0u));
    if (p.dry > 0.0) {
      parts[i].dry = p.dry;
      return;
    }
    // Which inlet: the pointer's, for most of the water while it pours; else one of the two streams.
    let roll = hash(i ^ (sim.frame * 0x27d4eb2fu));
    var which = select(0u, 1u, hash(i ^ 0x9e3779b9u) < 0.5);
    if (sim.pour != 0u && roll < 0.7) { which = 2u; }
    let box = inlets[which * 2u];
    let vel = inlets[which * 2u + 1u];
    let r = vec2f(hash(i ^ (sim.frame * 0x9e3779b9u)), hash(i ^ (sim.frame * 0x85ebca6bu) ^ 0xc2b2ae35u));
    let at = box.xy + r * box.zw;
    if (walled(at)) {
      // Nothing is poured into the page's content: it tries again a moment later.
      parts[i].dry = 0.02 + 0.08 * roll;
      return;
    }
    p.pos = at;
    p.vel = vel.xy + (r - vec2f(0.5)) * vec2f(30.0, 20.0);
    p.dry = 0.0;
    p.alive = 1.0;
    parts[i] = p;
    return;
  }
  if (p.alive < 0.5) { return; }

  let own = vec2i(floor(p.pos / CELL));
  let m = maskAt(own);
  let lost = outside(own) || (m & 4u) != 0u;
  if (lost) {
    retire(&p, i);
    parts[i] = p;
    return;
  }

  // A solid that moved onto a particle puts it in the nearest free cell, looking up first.
  if ((m & 1u) != 0u) {
    var dirs = array<vec2i, 4>(vec2i(0, -1), vec2i(-1, 0), vec2i(1, 0), vec2i(0, 1));
    var found = false;
    for (var r = 1; r <= 20 && !found; r++) {
      for (var d = 0; d < 4; d++) {
        let c = own + dirs[d] * r;
        if ((maskAt(c) & 1u) == 0u) {
          // Each somewhere of its own in the free cell, and not all at its middle: particles at one exact place get the
          // same forces for ever and never part.
          p.pos = (vec2f(c) + 0.1 + 0.8 * vec2f(hash(i ^ (sim.frame * 0x9e3779b9u)), hash(i ^ (sim.frame * 0x85ebca6bu) ^ 0xc2b2ae35u))) * CELL;
          p.vel = vec2f(dirs[d]) * 10.0;
          found = true;
          break;
        }
      }
    }
    parts[i] = p;
    return;
  }

  let here = cellAt(own);
  let mine = max(0.0, here.x / sim.rest - 1.0);
  let g = p.pos / CELL - 0.5;
  let grad = vec2f(
    pressureAt(g + vec2f(1.0, 0.0), mine) - pressureAt(g - vec2f(1.0, 0.0), mine),
    pressureAt(g + vec2f(0.0, 1.0), mine) - pressureAt(g - vec2f(0.0, 1.0), mine)
  ) / (2.0 * CELL);

  var v = mix(p.vel, here.yz, sim.visc);
  v += sim.dt * (vec2f(0.0, sim.gravity) - sim.stiffness * grad);

  // No particle may cross more than most of a cell in a substep, or it could skip a wall.
  let limit = 0.8 * CELL / sim.dt;
  let speed = length(v);
  if (speed > limit) { v *= limit / speed; }

  var pos = p.pos;
  let nx = vec2f(pos.x + v.x * sim.dt, pos.y);
  if (walled(nx)) { v.x = -v.x * 0.15; } else { pos = nx; }
  let ny = vec2f(pos.x, pos.y + v.y * sim.dt);
  if (walled(ny)) {
    if (v.y > 0.0) { v.x *= 0.985; }
    v.y = -v.y * 0.15;
  } else {
    pos = ny;
  }

  // A thin film lying still on a floor dries up, so spills do not litter the page for ever. Only liquid resting on
  // something solid counts: the top of a pool is thin too, and must stay.
  let onFloor = (maskAt(own + vec2i(0, 1)) & 1u) != 0u;
  if (onFloor && here.x < 0.6 * sim.rest && dot(v, v) < 144.0) {
    p.dry += sim.dt;
  } else {
    p.dry = max(0.0, p.dry - 2.0 * sim.dt);
  }
  p.pos = pos;
  p.vel = v;
  if (p.dry > 3.0 * (0.7 + 0.6 * hash(i))) { retire(&p, i); }
  parts[i] = p;
}

// The page scrolled: the particles in the view move with it, by whole cells' worth of CSS pixels. Those that go off
// the top or the bottom are lost to the view, and are poured again.
@compute @workgroup_size(64)
fn shift_particles(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.count) { return; }
  if (parts[id.x].alive < 0.5) { return; }
  parts[id.x].pos += sim.shift;
}

// What a test asks: how many particles there are, how many are poured and how many wait, how many are in a solid cell,
// and, for up to four rectangles of the view, how many are in each and how many of those are slow.
@compute @workgroup_size(64)
fn census(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.count) { return; }
  let p = parts[id.x];
  atomicAdd(&tally[0], 1u);
  if (p.alive < -0.5) {
    atomicAdd(&tally[2], 1u);
    return;
  }
  if (p.alive < 0.5) { return; }
  atomicAdd(&tally[1], 1u);
  if ((maskAt(vec2i(floor(p.pos / CELL))) & 1u) != 0u) { atomicAdd(&tally[3], 1u); }
  for (var r = 0u; r < 4u; r++) {
    let box = census_rects[r];
    if (p.pos.x >= box.x && p.pos.x < box.x + box.z && p.pos.y >= box.y && p.pos.y < box.y + box.w) {
      atomicAdd(&tally[4u + r * 2u], 1u);
      if (dot(p.vel, p.vel) < 1600.0) { atomicAdd(&tally[5u + r * 2u], 1u); }
    }
  }
}
