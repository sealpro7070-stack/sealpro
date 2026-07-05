/* Node test harness for agent41_collision.js — verifies the AABB math
 * without needing a browser or THREE.js. We stub a minimal Vector3 and
 * a flat-floor + wall world. */

const Collision = require('./agent41_collision.js');

// Minimal Vector3 stub (index by axis name works because it's an object).
function Vec3(x, y, z) { return { x, y, z }; }

// World: solid floor at y=0..0 (block layer y=0 occupies space [0,1)),
// a wall of solid blocks at x=5 for y in [1..3), all z.
const world = {
  isSolid(x, y, z) {
    if (y < 0) return true;          // bedrock below
    if (y === 0) return true;         // floor layer -> top surface at y=1
    if (x === 5 && y >= 1 && y <= 2) return true; // wall
    return false;
  }
};

let pass = 0, fail = 0;
function assert(name, cond) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name); }
}
function approx(a, b, t = 0.05) { return Math.abs(a - b) < t; }

console.log('--- Test 1: gravity lands player on top of floor ---');
{
  const player = { position: Vec3(2, 5, 2), velocity: Vec3(0, -10, 0), onGround: false };
  for (let i = 0; i < 120; i++) Collision.update(world, player, 1 / 60);
  // Floor top surface is y=1; feet should rest at ~1.
  assert('player rests on floor (y~1)', approx(player.position.y, 1, 0.01));
  assert('onGround flag set', player.onGround === true);
  assert('vertical velocity zeroed', player.velocity.y === 0);
}

console.log('--- Test 2: player cannot walk through a wall ---');
{
  // Start on the floor at x=3, walk +x toward wall at x=5.
  const player = { position: Vec3(3, 1, 2), velocity: Vec3(8, 0, 0), onGround: true };
  for (let i = 0; i < 120; i++) {
    player.velocity.x = 8; // keep pushing into the wall
    Collision.update(world, player, 1 / 60);
  }
  // Wall block occupies [5,6); player half-width 0.3 -> max x ~ 5 - 0.3.
  assert('player stopped before wall (x < 5)', player.position.x < 5);
  assert('player flush against wall (x ~ 4.7)', approx(player.position.x, 4.7, 0.05));
}

console.log('--- Test 3: free movement when nothing blocks ---');
{
  const player = { position: Vec3(2, 1, 2), velocity: Vec3(2, 0, 0), onGround: true };
  Collision.update(world, player, 1 / 60);
  assert('player moved freely +x', player.position.x > 2);
}

console.log('--- Test 4: head bonk on ceiling ---');
{
  // ceiling block at x=2, y=5
  const ceilWorld = {
    isSolid(x, y, z) {
      if (y < 0) return true;
      if (y === 0) return true;
      if (x === 2 && y === 5 && z === 2) return true;
      return false;
    }
  };
  const player = { position: Vec3(2, 2.9, 2), velocity: Vec3(0, 12, 0), onGround: false };
  for (let i = 0; i < 30; i++) { player.velocity.y = 12; Collision.update(ceilWorld, player, 1/60); }
  // Head (y+1.8) must not pass into block bottom at y=5 -> feet < 3.2
  assert('head blocked below ceiling (feet < 3.2)', player.position.y < 3.2);
}

console.log('--- Test 5: slide along wall (diagonal into corner) ---');
{
  const player = { position: Vec3(3, 1, 2), velocity: Vec3(8, 0, 8), onGround: true };
  for (let i = 0; i < 60; i++) { player.velocity.x = 8; player.velocity.z = 8; Collision.update(world, player, 1/60); }
  assert('blocked in x by wall', player.position.x < 5);
  assert('still slid freely in z', player.position.z > 2.5);
}

console.log('\n=====================================');
console.log(`RESULT: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
