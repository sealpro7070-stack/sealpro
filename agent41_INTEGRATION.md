# Agent 41 — Collision Detection: Integration Notes

## What this delivers
Axis-aligned (AABB) voxel collision with swept, per-axis resolution.
The player **cannot walk through blocks**, **stops flush against walls**
(and slides along them), and **lands on top of terrain**. Head-bonk on
ceilings is handled too. 9/9 unit tests pass (`agent41_collision_test.js`,
run with `node`).

## Files
- `agent41_collision.js` — the module. Exposes `window.VoxelCollision`.
- `agent41_collision_test.js` — Node test harness (no browser needed).

## The contract the world must satisfy
The rest of the team must expose **one function**:

```js
world.isSolid(x, y, z) // -> boolean, integer block coords
```

- Return `true` for solid/collidable blocks: grass, dirt, stone, wood, leaves.
- Return `false` for air, tall-grass sprites, and **water** (so the player
  wades/swims instead of standing on it). If you want water to be solid,
  flip that in your `isSolid`.

Typical implementation against a flat/chunked block store:
```js
world.isSolid = (x, y, z) => {
  const id = world.getBlock(x, y, z);      // your lookup
  return id !== undefined && id !== AIR && id !== WATER && id !== TALLGRASS;
};
```

## Player object shape
```js
const player = {
  position: new THREE.Vector3(x, y, z), // FEET-center: x/z centered, y at feet
  velocity: new THREE.Vector3(0, 0, 0), // blocks per second
  onGround: false                        // written by the module
};
```
Body size is `PLAYER_WIDTH = 0.6`, `PLAYER_HEIGHT = 1.8` (tweak in-module).
The camera should sit at roughly `position.y + 1.6` (eye height).

## Game-loop usage
Call **once per fixed timestep, after gravity, before render**:
```js
// 1. apply input to horizontal velocity
// 2. apply gravity:  player.velocity.y -= GRAVITY * dt;
// 3. resolve collisions:
VoxelCollision.update(world, player, dt);
// 4. jump test:
if (jumpPressed && player.onGround) player.velocity.y = JUMP_SPEED;
// 5. camera.position.copy(player.position); camera.position.y += 1.6;
```

`update()` resolves X, then Z, then Y so the player slides along walls
and floor/ground detection stays accurate. For very high speeds keep your
fixed timestep small (e.g. 1/60s, sub-stepping if dt is large) to avoid
tunnelling — the module already clamps embedded states as a safety net.

## Helpers
- `VoxelCollision.isOnGround(world, player)` — direct ground probe.
- `VoxelCollision.collides(world, x, y, z)` — raw AABB-vs-world test.
- `VoxelCollision.playerAABB(x, y, z)` — returns the player's min/max box.

## Inlining into the single HTML file
Paste the entire body of `agent41_collision.js` inside a `<script>` tag
(it's an IIFE, no imports). After it runs, `window.VoxelCollision` is
available everywhere in the game code.
