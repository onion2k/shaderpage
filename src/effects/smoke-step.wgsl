// The smoke's fluid, on a grid of 4 CSS px cells: a small stable fluid in the manner of Stam and of GPU Gems' fluid chapter.
// A cell holds four numbers: its velocity (cells a second), the smoke's density, and heat. One step is: put in what the
// burning letters, the pointer and the gusts add and lift what is hot (inject); find the curl (curl) and push the velocity
// along it (confine), so that eddies keep their curl; find the divergence (div); about JACOBI rounds of the pressure
// that removes it (jacobi, run an even number of times between two textures); take the pressure's gradient off the
// velocity (project); and carry the velocity, smoke and heat along the velocity, thinning and cooling them (advect).
// A solid cell, from solid.wgsl, is a wall: nothing is made in it, its velocity is none, a neighbour's pressure
// takes its own value against it, and what is carried from it is none, so smoke goes round the page's content and
// never into it. The view's edge is a wall too. A module of its own; one uniform slot a step, read at a dynamic offset.

struct Sim {
  grid: vec2u,     // cells
  step: u32,       // the number of this step, for the flames' flicker
  fuels: u32,      // fuel lines to burn, this step
  shift: vec2i,    // cells to move the fluid by, for shift_cells
  stirs: u32,      // places the pointer stirred, this step
  gusts: u32,      // gusts to blow, this step
  held: vec2f,     // where a gust is held and blown every step; negative for none
  dt: f32,         // seconds
  fire: f32,       // how hard the fuel burns, 0..1.3
  rise: f32,       // the Rise setting: scales the lift from heat (1 at the default)
};
@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var src_a: texture_2d<f32>;
@group(0) @binding(2) var src_b: texture_2d<f32>;
@group(0) @binding(3) var solid: texture_2d<u32>;
@group(0) @binding(4) var out: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var<uniform> fuel: array<vec4f, 8>;    // the boxes of the headings, in cells: x1, y1, x2, y2
@group(0) @binding(6) var<uniform> stir: array<vec4f, 64>;   // x, y in cells; velocity in cells a second
@group(0) @binding(7) var<uniform> gust: array<vec4f, 16>;   // x, y in cells; the power

// Lift from heat and from smoke, cells a second squared.
const BUOYANCY = 170.0;
const SMOKE_LIFT = 9.0;
// How much of the flame's heat is made smoke each second as it cools, and how thick fresh smoke is at the fuel line.
const SOOT = 0.8;
const FRESH = 0.1;
// Cooling, thinning and drag, a second.
const COOL = 1.35;
const THIN = 0.5;
const DRAG = 0.12;
// How hard vorticity confinement pushes.
const CONFINE = 5.0;
// A gust's push, cells a second, its smoke, and the stir's pull towards the pointer's velocity.
const GUST = 70.0;
const PUFF = 1.4;
const STIR = 0.4;
const MAX_SPEED = 70.0;
// How fast a flame leaves a letter, cells a second, at full burn.
const TONGUE = 48.0;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn lattice(x: i32, y: i32, z: u32) -> f32 {
  return f32(pcg((u32(x) * 73856093u) ^ pcg((u32(y) * 19349663u) ^ pcg(z)))) * (1.0 / 4294967295.0);
}
// Value noise, smooth between whole numbers.
fn noise(p: vec2f, z: u32) -> f32 {
  let b = vec2i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(b.x, b.y, z), lattice(b.x + 1, b.y, z), s.x),
             mix(lattice(b.x, b.y + 1, z), lattice(b.x + 1, b.y + 1, z), s.x), s.y);
}

fn in_bounds(c: vec2i) -> bool {
  return c.x >= 0 && c.y >= 0 && c.x < i32(sim.grid.x) && c.y < i32(sim.grid.y);
}
// A wall: the page's content. The only place that says what is one, so that every pass agrees.
fn is_solid(c: vec2i) -> bool {
  if (!in_bounds(c)) { return false; }
  return textureLoad(solid, c, 0).r != 0u;
}
fn edge(c: vec2i) -> vec2i {
  return clamp(c, vec2i(0), vec2i(sim.grid) - vec2i(1));
}
fn velocity_at(c: vec2i) -> vec2f {
  if (!in_bounds(c)) { return vec2f(0.0); }
  return textureLoad(src_a, c, 0).xy;
}
// The pressure of a neighbour: against a wall or the view's edge it is the asking cell's own, so that none is pushed in.
fn pressure_at(c: vec2i, own: f32) -> f32 {
  if (!in_bounds(c) || is_solid(c)) { return own; }
  return textureLoad(src_a, c, 0).x;
}
// The fluid at a point in cell space, blended from the four cells about it, a wall giving none: the value carried
// along by advect.
fn sample_fluid(p: vec2f) -> vec4f {
  let g = clamp(p, vec2f(0.5), vec2f(sim.grid) - vec2f(0.5)) - vec2f(0.5);
  let b = vec2i(floor(g));
  let f = fract(g);
  var total = vec4f(0.0);
  for (var j = 0; j < 2; j++) {
    for (var i = 0; i < 2; i++) {
      let c = b + vec2i(i, j);
      if (is_solid(c) || !in_bounds(c)) { continue; }
      let w = select(1.0 - f.x, f.x, i == 1) * select(1.0 - f.y, f.y, j == 1);
      total += w * textureLoad(src_a, c, 0);
    }
  }
  return total;
}

fn blow(s: ptr<function, vec4f>, p: vec2f, at: vec2f, power: f32) {
  let d = p - at;
  let w = exp(-dot(d, d) / 32.0);
  // Mostly up, spreading to the sides as it leaves the point.
  let dir = normalize(vec2f(d.x * 0.5, d.y * 0.5 - 4.0));
  (*s).x += dir.x * GUST * power * w;
  (*s).y += dir.y * GUST * power * w;
  (*s).z = min((*s).z + PUFF * power * w, 1.5);
}

@compute @workgroup_size(8, 8)
fn inject(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  if (is_solid(c)) {
    textureStore(out, c, vec4f(0.0));
    return;
  }
  var s = textureLoad(src_a, c, 0);
  let p = vec2f(c) + vec2f(0.5);

  // The fuel is the letters of the headings: a cell with a solid cell directly under it, inside a heading's box, burns.
  // Each column flickers on its own, in place and in time, so that tongues of different heights rise from the letters.
  let under = c + vec2i(0, 1);
  if (is_solid(under)) {
    let u = vec2f(under) + vec2f(0.5);
    for (var k = 0u; k < sim.fuels; k++) {
      let f = fuel[k];
      if (u.x >= f.x && u.x <= f.z && u.y >= f.y && u.y <= f.w) {
        let n = noise(vec2f(p.x * 0.55, f32(sim.step) * 0.14 + f32(k) * 9.0), 3u);
        let m = noise(vec2f(p.x * 1.3, f32(sim.step) * 0.33), 5u);
        let burn = sim.fire * clamp(0.2 + 1.3 * n * (0.55 + 0.9 * m), 0.0, 1.6);
        s.w = max(s.w, burn);
        s.z = min(s.z + FRESH * burn, 1.5);
        // A kick up, in proportion, so that the taller tongues leave the letters fast.
        s.y = min(s.y, -TONGUE * burn);
      }
    }
  }

  // Heat lifts, and so does a little of the smoke; heat that cools leaves smoke behind.
  s.y -= sim.dt * (BUOYANCY * sim.rise * s.w + SMOKE_LIFT * s.z);
  s.z = min(s.z + sim.dt * SOOT * s.w, 1.5);

  for (var k = 0u; k < sim.stirs; k++) {
    let t = stir[k];
    let d = p - t.xy;
    let w = exp(-dot(d, d) / 72.0);
    s.x = mix(s.x, t.z, STIR * w);
    s.y = mix(s.y, t.w, STIR * w);
  }
  for (var k = 0u; k < sim.gusts; k++) {
    blow(&s, p, gust[k].xy, gust[k].z);
  }
  if (sim.held.x >= 0.0) {
    blow(&s, p, sim.held, 0.12);
  }

  let speed = length(s.xy);
  if (speed > MAX_SPEED) { s = vec4f(s.xy * (MAX_SPEED / speed), s.zw); }
  textureStore(out, c, s);
}

@compute @workgroup_size(8, 8)
fn curl(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  let w = 0.5 * ((velocity_at(c + vec2i(1, 0)).y - velocity_at(c - vec2i(1, 0)).y)
                - (velocity_at(c + vec2i(0, 1)).x - velocity_at(c - vec2i(0, 1)).x));
  textureStore(out, c, vec4f(w, 0.0, 0.0, 0.0));
}

fn curl_at(c: vec2i) -> f32 {
  return textureLoad(src_b, edge(c), 0).x;
}

// Pushes the velocity along the curl's gradient, so that small eddies are not smoothed away.
@compute @workgroup_size(8, 8)
fn confine(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  var s = textureLoad(src_a, c, 0);
  if (is_solid(c)) {
    textureStore(out, c, vec4f(0.0));
    return;
  }
  let eta = 0.5 * vec2f(abs(curl_at(c + vec2i(1, 0))) - abs(curl_at(c - vec2i(1, 0))),
                        abs(curl_at(c + vec2i(0, 1))) - abs(curl_at(c - vec2i(0, 1))));
  let len = length(eta);
  if (len > 1e-4) {
    let n = eta / len;
    let w = curl_at(c);
    s.x += sim.dt * CONFINE * n.y * w;
    s.y -= sim.dt * CONFINE * n.x * w;
  }
  textureStore(out, c, s);
}

@compute @workgroup_size(8, 8)
fn div(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  let d = 0.5 * ((velocity_at(c + vec2i(1, 0)).x - velocity_at(c - vec2i(1, 0)).x)
               + (velocity_at(c + vec2i(0, 1)).y - velocity_at(c - vec2i(0, 1)).y));
  textureStore(out, c, vec4f(d, 0.0, 0.0, 0.0));
}

// One Jacobi round: src_a is the pressure so far, src_b the divergence.
@compute @workgroup_size(8, 8)
fn jacobi(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  if (is_solid(c)) {
    textureStore(out, c, vec4f(0.0));
    return;
  }
  let own = textureLoad(src_a, c, 0).x;
  let sum = pressure_at(c + vec2i(1, 0), own) + pressure_at(c - vec2i(1, 0), own)
          + pressure_at(c + vec2i(0, 1), own) + pressure_at(c - vec2i(0, 1), own);
  textureStore(out, c, vec4f((sum - textureLoad(src_b, c, 0).x) * 0.25, 0.0, 0.0, 0.0));
}

// Takes the pressure's gradient (src_b) off the velocity (src_a), keeping smoke and heat.
@compute @workgroup_size(8, 8)
fn project(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  if (is_solid(c)) {
    textureStore(out, c, vec4f(0.0));
    return;
  }
  let s = textureLoad(src_a, c, 0);
  let own = textureLoad(src_b, c, 0).x;
  let gx = 0.5 * (pressure_b(c + vec2i(1, 0), own) - pressure_b(c - vec2i(1, 0), own));
  let gy = 0.5 * (pressure_b(c + vec2i(0, 1), own) - pressure_b(c - vec2i(0, 1), own));
  textureStore(out, c, vec4f(s.x - gx, s.y - gy, s.z, s.w));
}
fn pressure_b(c: vec2i, own: f32) -> f32 {
  if (!in_bounds(c) || is_solid(c)) { return own; }
  return textureLoad(src_b, c, 0).x;
}

// Carries velocity, smoke and heat back along the velocity, thinning smoke and cooling heat.
@compute @workgroup_size(8, 8)
fn advect(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (!in_bounds(c)) { return; }
  if (is_solid(c)) {
    textureStore(out, c, vec4f(0.0));
    return;
  }
  let here = textureLoad(src_a, c, 0);
  let back = vec2f(c) + vec2f(0.5) - here.xy * sim.dt;
  let s = sample_fluid(back);
  textureStore(out, c, vec4f(s.xy * exp(-DRAG * sim.dt), s.z * exp(-THIN * sim.dt), s.w * exp(-COOL * sim.dt)));
}

// The fluid moved with the page: each cell takes what was `shift` cells away. Also a copy, with no shift.
@compute @workgroup_size(8, 8)
fn shift_cells(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= sim.grid.x || id.y >= sim.grid.y) { return; }
  let source = vec2i(id.xy) - sim.shift;
  var s = vec4f(0.0);
  if (in_bounds(source)) { s = textureLoad(src_a, source, 0); }
  textureStore(out, vec2i(id.xy), s);
}
