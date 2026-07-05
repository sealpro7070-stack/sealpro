// =============================================================================
// Agent 28 — Deterministic Tree Placement Module
// Part of: Minecraft-style voxel game (Three.js)
//
// Responsibility:
//   Given a procedurally generated heightmap + surface block info, deterministically
//   select scattered grass surface positions ABOVE SEA LEVEL to host trees, while
//   AVOIDING OVERCROWDING. Output is a stable list of trunk-base positions plus a
//   canopy/trunk voxel layout, so the rest of the world generator can stamp trees
//   into the chunk meshes.
//
// Design goals:
//   - 100% deterministic given (worldSeed, x, z). Re-running on any chunk produces the
//     same trees -> chunk boundaries are seamless and trees never "pop" differently.
//   - No global RNG state. Every random value is derived from a hash of (seed,x,z,salt).
//   - Density driven by a low-frequency "forest noise" field so trees naturally cluster
//     into forests and clearings instead of being uniformly sprinkled.
//   - Minimum spacing enforced via a deterministic Poisson-disk-style rejection using
//     the same per-cell hash, so no two trunks sit on top of each other.
//
// Public API (attached to window.TreePlacement):
//   makeTreePlacer(opts) -> placer
//   placer.shouldPlaceTree(x, z, surfaceY, surfaceBlock) -> bool
//   placer.getTreesForArea(minX, minZ, maxX, maxZ, sampleSurface) -> [{x,y,z,height,...}]
//   placer.buildTreeVoxels(tree) -> { logs:[{x,y,z}], leaves:[{x,y,z}] }
//   placer.getTreeVoxelsForArea(...) -> merged {logs, leaves} ready to stamp
// =============================================================================

(function (global) {
  'use strict';

  // ---------------------------------------------------------------------------
  // Deterministic hashing / PRNG
  // ---------------------------------------------------------------------------
  // 32-bit integer hash (variant of MurmurHash3 finalizer mixed with coords).
  // Returns an unsigned 32-bit int.
  function hash3(seed, x, z, salt) {
    let h = seed | 0;
    h = Math.imul(h ^ (x | 0), 0x27d4eb2d);
    h = Math.imul(h ^ (z | 0), 0x85ebca6b);
    h = Math.imul(h ^ (salt | 0), 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    h = Math.imul(h, 0x297a2d39);
    h ^= h >>> 15;
    return h >>> 0;
  }

  // Map a hash to a float in [0,1).
  function rand01(seed, x, z, salt) {
    return hash3(seed, x, z, salt) / 4294967296;
  }

  // Cheap value-noise: hash four lattice corners and bilinearly interpolate.
  // Used as the low-frequency "forest density" field. Smoothstep for soft edges.
  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  function valueNoise2D(seed, fx, fz, salt) {
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = x0 + 1;
    const z1 = z0 + 1;
    const tx = smooth(fx - x0);
    const tz = smooth(fz - z0);

    const v00 = rand01(seed, x0, z0, salt);
    const v10 = rand01(seed, x1, z0, salt);
    const v01 = rand01(seed, x0, z1, salt);
    const v11 = rand01(seed, x1, z1, salt);

    const a = v00 + (v10 - v00) * tx;
    const b = v01 + (v11 - v01) * tx;
    return a + (b - a) * tz; // [0,1)
  }

  // ---------------------------------------------------------------------------
  // The placer
  // ---------------------------------------------------------------------------
  function makeTreePlacer(opts) {
    opts = opts || {};
    const cfg = {
      seed: (opts.seed | 0) || 1337,
      seaLevel: opts.seaLevel != null ? opts.seaLevel : 32,
      // The block id/name that counts as a valid grass surface to plant on.
      grassBlock: opts.grassBlock != null ? opts.grassBlock : 'grass',
      // Minimum world Y a surface must be above sea level to qualify.
      minHeightAboveSea: opts.minHeightAboveSea != null ? opts.minHeightAboveSea : 1,
      // Don't plant on extreme peaks (treeline). null = no cap.
      maxSurfaceY: opts.maxSurfaceY != null ? opts.maxSurfaceY : 200,
      // Base probability a qualifying cell gets a tree, before density modulation.
      baseDensity: opts.baseDensity != null ? opts.baseDensity : 0.06,
      // Forest-noise scale: smaller => larger forests/clearings.
      forestScale: opts.forestScale != null ? opts.forestScale : 0.012,
      // Density multiplier range driven by forest noise (clearings .. dense forest).
      minDensityMul: opts.minDensityMul != null ? opts.minDensityMul : 0.0,
      maxDensityMul: opts.maxDensityMul != null ? opts.maxDensityMul : 2.4,
      // Minimum spacing (in blocks) between any two trunks. Overcrowding guard.
      minSpacing: opts.minSpacing != null ? opts.minSpacing : 4,
      // Tree size range.
      minTrunkHeight: opts.minTrunkHeight != null ? opts.minTrunkHeight : 4,
      maxTrunkHeight: opts.maxTrunkHeight != null ? opts.maxTrunkHeight : 7,
      // Voxel ids the stamper will use.
      logBlock: opts.logBlock != null ? opts.logBlock : 'wood',
      leafBlock: opts.leafBlock != null ? opts.leafBlock : 'leaves',
    };

    // Salts keep the different noise/random channels independent.
    const SALT = {
      candidate: 0x1a2b,   // per-cell "is this a candidate trunk?"
      jitterX: 0x2c3d,
      jitterZ: 0x3e4f,
      forest: 0x5061,      // low-freq forest density field
      height: 0x7283,      // trunk height
      shape: 0x94a5,       // canopy shape variation
      priority: 0xb6c7,    // tie-break priority for spacing rejection
    };

    // -------------------------------------------------------------------------
    // Forest density at a world position -> probability multiplier in
    // [minDensityMul, maxDensityMul]. Two octaves for natural-looking forests.
    // -------------------------------------------------------------------------
    function forestDensityMul(x, z) {
      const s = cfg.forestScale;
      const n1 = valueNoise2D(cfg.seed, x * s, z * s, SALT.forest);
      const n2 = valueNoise2D(cfg.seed, x * s * 2.7 + 100, z * s * 2.7 + 100, SALT.forest + 1);
      let n = n1 * 0.7 + n2 * 0.3; // [0,1)
      // Bias toward clearings a bit so worlds aren't wall-to-wall forest.
      n = Math.pow(n, 1.35);
      return cfg.minDensityMul + (cfg.maxDensityMul - cfg.minDensityMul) * n;
    }

    // -------------------------------------------------------------------------
    // Does a single cell qualify + roll a candidate trunk? (pre-spacing)
    // surfaceY is the world Y of the top solid block; surfaceBlock is its id.
    // -------------------------------------------------------------------------
    function isCandidate(x, z, surfaceY, surfaceBlock) {
      // Must be grass.
      if (surfaceBlock !== cfg.grassBlock) return false;
      // Must be sufficiently above sea level (no beach/underwater trees).
      if (surfaceY < cfg.seaLevel + cfg.minHeightAboveSea) return false;
      // Treeline cap.
      if (cfg.maxSurfaceY != null && surfaceY > cfg.maxSurfaceY) return false;

      // Probability roll, modulated by local forest density.
      const p = cfg.baseDensity * forestDensityMul(x, z);
      const r = rand01(cfg.seed, x, z, SALT.candidate);
      return r < Math.min(p, 1);
    }

    // Per-candidate deterministic priority used to resolve spacing conflicts
    // (higher priority wins, lower is culled).
    function candidatePriority(x, z) {
      return rand01(cfg.seed, x, z, SALT.priority);
    }

    function trunkHeight(x, z) {
      const r = rand01(cfg.seed, x, z, SALT.height);
      const span = cfg.maxTrunkHeight - cfg.minTrunkHeight + 1;
      return cfg.minTrunkHeight + Math.floor(r * span);
    }

    // -------------------------------------------------------------------------
    // Public per-cell predicate. Note: this does NOT enforce spacing across
    // neighbors by itself (a single cell can't know its neighbors cheaply with
    // full guarantee). For spacing-correct results use getTreesForArea, which
    // runs the rejection pass. shouldPlaceTree is the quick "would this cell
    // like a tree" check.
    // -------------------------------------------------------------------------
    function shouldPlaceTree(x, z, surfaceY, surfaceBlock) {
      return isCandidate(x, z, surfaceY, surfaceBlock);
    }

    // -------------------------------------------------------------------------
    // Collect spacing-correct trees over an inclusive world-area rectangle.
    //
    // sampleSurface(x, z) must return { y, block } describing the top solid
    // surface at that column (or null/undefined to skip).
    //
    // We over-scan by `minSpacing` on every side so trees near the requested
    // border are still validated against neighbors that fall just outside the
    // rectangle -> seamless across chunk boundaries.
    // -------------------------------------------------------------------------
    function getTreesForArea(minX, minZ, maxX, maxZ, sampleSurface) {
      const pad = Math.max(1, cfg.minSpacing);
      const sx = minX - pad, sz = minZ - pad;
      const ex = maxX + pad, ez = maxZ + pad;

      // 1) Gather raw candidates in the padded region.
      const candidates = [];
      for (let z = sz; z <= ez; z++) {
        for (let x = sx; x <= ex; x++) {
          const surf = sampleSurface(x, z);
          if (!surf) continue;
          if (!isCandidate(x, z, surf.y, surf.block)) continue;
          candidates.push({
            x: x,
            z: z,
            y: surf.y,
            prio: candidatePriority(x, z),
          });
        }
      }

      // 2) Deterministic Poisson-disk-style rejection.
      //    Sort by priority (desc), then by coords for a stable, deterministic
      //    order. Greedily accept a candidate only if no already-accepted tree
      //    lies within minSpacing (Chebyshev distance keeps it grid-friendly
      //    and cheap; swap for Euclidean if you prefer rounder spacing).
      candidates.sort(function (a, b) {
        if (b.prio !== a.prio) return b.prio - a.prio;
        if (a.x !== b.x) return a.x - b.x;
        return a.z - b.z;
      });

      const accepted = [];
      // Spatial bucketing for O(n) acceptance instead of O(n^2).
      const cell = pad;
      const buckets = new Map();
      const key = (cx, cz) => cx + ',' + cz;

      function tooClose(x, z) {
        const bx = Math.floor(x / cell);
        const bz = Math.floor(z / cell);
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const arr = buckets.get(key(bx + dx, bz + dz));
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const t = arr[i];
              const ddx = Math.abs(t.x - x);
              const ddz = Math.abs(t.z - z);
              // Chebyshev distance < minSpacing => overcrowded.
              if (Math.max(ddx, ddz) < cfg.minSpacing) return true;
            }
          }
        }
        return false;
      }

      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (tooClose(c.x, c.z)) continue;
        const tree = {
          x: c.x,
          z: c.z,
          baseY: c.y,            // surface block Y; trunk starts at baseY+1
          height: trunkHeight(c.x, c.z),
        };
        accepted.push(tree);
        const bx = Math.floor(c.x / cell);
        const bz = Math.floor(c.z / cell);
        const k = key(bx, bz);
        let arr = buckets.get(k);
        if (!arr) { arr = []; buckets.set(k, arr); }
        arr.push(c);
      }

      // 3) Keep only trees whose TRUNK BASE is inside the originally requested
      //    rectangle (the padding was only for spacing validation). This makes
      //    adjacent chunks tile perfectly with no double-placement.
      return accepted.filter(function (t) {
        return t.x >= minX && t.x <= maxX && t.z >= minZ && t.z <= maxZ;
      });
    }

    // -------------------------------------------------------------------------
    // Turn one tree descriptor into log + leaf voxels (relative -> absolute).
    // A classic Minecraft oak-ish canopy: a couple of wide leaf layers, then a
    // narrower top, with deterministic corner-trimming for an organic look.
    // -------------------------------------------------------------------------
    function buildTreeVoxels(tree) {
      const logs = [];
      const leaves = [];
      const x = tree.x, z = tree.z;
      const trunkTop = tree.baseY + tree.height; // y of highest log
      const shapeR = rand01(cfg.seed, x, z, SALT.shape);

      // Trunk: from baseY+1 up to trunkTop inclusive.
      for (let y = tree.baseY + 1; y <= trunkTop; y++) {
        logs.push({ x: x, y: y, z: z, block: cfg.logBlock });
      }

      const occupied = new Set();
      const put = (lx, ly, lz) => {
        const k = lx + '|' + ly + '|' + lz;
        if (occupied.has(k)) return;
        occupied.add(k);
        leaves.push({ x: lx, y: ly, z: lz, block: cfg.leafBlock });
      };

      // Two wide layers (radius 2) just below the top, corners deterministically
      // trimmed; then two narrow layers (radius 1) and a single cap leaf.
      const wideTop = trunkTop - 1;       // highest wide layer
      for (let dy = 0; dy < 2; dy++) {
        const ly = wideTop - dy - 1;
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const isCorner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
            if (isCorner) {
              // Trim corners ~50% deterministically for a rounder canopy.
              const r = rand01(cfg.seed, x + dx * 31, z + dz * 17, SALT.shape + dy);
              if (r < 0.55 + shapeR * 0.2) continue;
            }
            if (dx === 0 && dz === 0) continue; // trunk occupies center
            put(x + dx, ly, z + dz);
          }
        }
      }

      // Narrow layers (radius 1) at and just above trunk top.
      for (let dy = 0; dy < 2; dy++) {
        const ly = trunkTop + dy;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const isCorner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
            if (isCorner && dy === 1) {
              const r = rand01(cfg.seed, x + dx * 13, z + dz * 7, SALT.shape + 10 + dy);
              if (r < 0.5) continue;
            }
            if (dx === 0 && dz === 0 && ly <= trunkTop) continue; // keep top log clear-ish
            put(x + dx, ly, z + dz);
          }
        }
      }

      // Single cap leaf above the very top.
      put(x, trunkTop + 2, z);

      return { logs: logs, leaves: leaves };
    }

    // -------------------------------------------------------------------------
    // Convenience: spacing-correct trees -> merged voxel sets for an area.
    // -------------------------------------------------------------------------
    function getTreeVoxelsForArea(minX, minZ, maxX, maxZ, sampleSurface) {
      const trees = getTreesForArea(minX, minZ, maxX, maxZ, sampleSurface);
      const logs = [];
      const leaves = [];
      for (let i = 0; i < trees.length; i++) {
        const v = buildTreeVoxels(trees[i]);
        for (let j = 0; j < v.logs.length; j++) logs.push(v.logs[j]);
        for (let j = 0; j < v.leaves.length; j++) leaves.push(v.leaves[j]);
      }
      return { trees: trees, logs: logs, leaves: leaves };
    }

    return {
      cfg: cfg,
      forestDensityMul: forestDensityMul,
      shouldPlaceTree: shouldPlaceTree,
      isCandidate: isCandidate,
      trunkHeight: trunkHeight,
      getTreesForArea: getTreesForArea,
      buildTreeVoxels: buildTreeVoxels,
      getTreeVoxelsForArea: getTreeVoxelsForArea,
      // expose primitives for other agents who want the same RNG
      _rand01: rand01,
      _valueNoise2D: valueNoise2D,
      _hash3: hash3,
    };
  }

  global.TreePlacement = { makeTreePlacer: makeTreePlacer };
})(typeof window !== 'undefined' ? window : this);
