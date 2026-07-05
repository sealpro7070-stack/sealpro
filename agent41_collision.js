/* =====================================================================
 * AGENT 41 — Axis-Aligned Voxel Collision Detection
 * ---------------------------------------------------------------------
 * Provides swept, per-axis AABB collision resolution between the
 * player's bounding box and solid voxels stored in the world.
 *
 * Integration contract (what the rest of the team must provide):
 *   world.isSolid(x, y, z) -> boolean
 *       Returns true if the voxel at integer block coords (x,y,z) is a
 *       SOLID, collidable block. Air, water, tall-grass, leaves-as-
 *       passthrough, etc. should return false (water is non-solid so
 *       you can swim/wade; change WATER handling in isSolid if desired).
 *
 * Player object expected shape:
 *   player.position : THREE.Vector3  (FEET-CENTER position: x,z centered
 *                                     on the body, y at the bottom/feet)
 *   player.velocity : THREE.Vector3  (blocks per second)
 *   player.onGround : boolean        (written by this module each step)
 *
 * Player AABB is derived from PLAYER_WIDTH / PLAYER_HEIGHT below and is
 * centered on player.position in X/Z, rising from feet (y) to head
 * (y + PLAYER_HEIGHT).
 * ===================================================================== */

(function (global) {
  'use strict';

  // ---- Player body dimensions (classic Minecraft-ish) ----------------
  const PLAYER_WIDTH  = 0.6;   // full width (x and z)
  const PLAYER_HEIGHT = 1.8;   // feet to top of head
  const HALF_W = PLAYER_WIDTH / 2;

  // Tiny skin so we never end up perfectly flush (avoids re-collision
  // jitter and floating-point tunnelling at exact block boundaries).
  const EPS = 1e-3;

  /**
   * Build the player's world-space AABB from a feet-center position.
   * @returns {{minX,minY,minZ,maxX,maxY,maxZ}}
   */
  function playerAABB(px, py, pz) {
    return {
      minX: px - HALF_W, maxX: px + HALF_W,
      minY: py,          maxY: py + PLAYER_HEIGHT,
      minZ: pz - HALF_W, maxZ: pz + HALF_W
    };
  }

  /**
   * Does the player AABB at (px,py,pz) overlap ANY solid voxel?
   * Iterates every integer block the box touches.
   */
  function collides(world, px, py, pz) {
    const x0 = Math.floor(px - HALF_W);
    const x1 = Math.floor(px + HALF_W);
    const y0 = Math.floor(py);
    const y1 = Math.floor(py + PLAYER_HEIGHT);
    const z0 = Math.floor(pz - HALF_W);
    const z1 = Math.floor(pz + HALF_W);

    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Resolve movement for ONE axis using a swept, block-by-block scan.
   * We move the requested delta on a single axis, then if the new
   * position collides, we snap the player flush against the offending
   * block face (leaving an EPS gap) and zero the velocity on that axis.
   *
   * Per-axis resolution (X, then Z, then Y — or any fixed order) is the
   * standard robust technique: it lets the player slide along walls
   * instead of sticking, and cleanly handles concave corners.
   *
   * @param {string} axis  'x' | 'y' | 'z'
   * @returns {boolean} true if a collision stopped motion on this axis
   */
  function moveAxis(world, player, axis, delta) {
    if (delta === 0) return false;

    const pos = player.position;
    const oldVal = pos[axis];
    pos[axis] = oldVal + delta;

    if (!collides(world, pos.x, pos.y, pos.z)) {
      return false; // free movement, nothing to resolve
    }

    // Collision occurred — snap flush against the block we hit.
    if (axis === 'y') {
      if (delta < 0) {
        // Moving down: land on top of the floor block.
        pos.y = Math.ceil(pos.y) + EPS;
      } else {
        // Moving up: bonk head on the block above.
        // Top of head must sit just below the block's bottom face.
        const headBlockBottom = Math.floor(pos.y + PLAYER_HEIGHT);
        pos.y = headBlockBottom - PLAYER_HEIGHT - EPS;
      }
    } else if (axis === 'x') {
      if (delta > 0) {
        const wall = Math.floor(pos.x + HALF_W);
        pos.x = wall - HALF_W - EPS;
      } else {
        const wall = Math.floor(pos.x - HALF_W);
        pos.x = (wall + 1) + HALF_W + EPS;
      }
    } else { // 'z'
      if (delta > 0) {
        const wall = Math.floor(pos.z + HALF_W);
        pos.z = wall - HALF_W - EPS;
      } else {
        const wall = Math.floor(pos.z - HALF_W);
        pos.z = (wall + 1) + HALF_W + EPS;
      }
    }

    // Safety: if snapping still leaves us embedded (rare, stacked
    // blocks / sub-EPS geometry), fall back to the pre-move value so we
    // never tunnel through.
    if (collides(world, pos.x, pos.y, pos.z)) {
      pos[axis] = oldVal;
    }

    if (player.velocity) player.velocity[axis] = 0;
    return true;
  }

  /**
   * Main entry point. Call once per fixed timestep AFTER you've applied
   * gravity to player.velocity but BEFORE rendering.
   *
   * Order matters: horizontal axes first (so you slide along walls),
   * then vertical (so landing/ground detection is accurate).
   *
   * @param {object} world   must expose isSolid(x,y,z)
   * @param {object} player  {position, velocity, onGround}
   * @param {number} dt      delta time in seconds
   */
  function update(world, player, dt) {
    const v = player.velocity;

    // Horizontal first.
    moveAxis(world, player, 'x', v.x * dt);
    moveAxis(world, player, 'z', v.z * dt);

    // Vertical last; capture whether we hit the floor.
    const vy = v.y * dt;
    moveAxis(world, player, 'y', vy);

    // Ground state is a direct probe of a thin slab just below the feet.
    // This stays true while resting (velocity.y == 0) and only goes
    // false once the player is genuinely airborne, so jump logic and
    // animations behave correctly frame-to-frame.
    player.onGround = isOnGround(world, player);
  }

  /**
   * Convenience ground probe (e.g. to allow jumping). Checks a thin slab
   * just below the feet rather than relying solely on last-frame state.
   */
  function isOnGround(world, player) {
    const p = player.position;
    return collides(world, p.x, p.y - EPS * 2, p.z);
  }

  // ---- Export ---------------------------------------------------------
  const Collision = {
    PLAYER_WIDTH, PLAYER_HEIGHT, HALF_W, EPS,
    playerAABB, collides, moveAxis, update, isOnGround
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Collision;
  }
  global.VoxelCollision = Collision;
})(typeof window !== 'undefined' ? window : globalThis);
