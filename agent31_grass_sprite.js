// ============================================================================
// Agent 31/46 — Cross-Plane Grass Sprite Geometry
// ----------------------------------------------------------------------------
// Builds a reusable "X-shaped" grass sprite: two intersecting vertical quads
// that read as a tuft of tall grass from any horizontal viewing angle.
//
// Designed as a TEMPLATE: build the geometry + material ONCE, then clone the
// resulting mesh and position it on top of grass blocks. Cloning a Mesh shares
// the geometry and material by reference (cheap), so thousands of tufts cost
// almost nothing in memory.
//
// Integrates with the rest of the team's game via two globals it expects to
// find (with graceful fallbacks if run standalone):
//   - THREE                  : the Three.js module (loaded via CDN)
//   - window.GameTextures     : a registry of procedurally-generated textures.
//                               We look for `grassSprite` (a THREE.Texture).
//
// Exposes on window.GrassSprite:
//   - makeGrassSpriteGeometry(size?)      -> BufferGeometry (the X shape)
//   - makeGrassSpriteMaterial(texture?)   -> MeshLambertMaterial (alpha-tested)
//   - createGrassSpriteTemplate(opts?)    -> Mesh (the reusable template)
//   - spawnGrassSprite(template, x,y,z, opts?) -> Mesh (a positioned clone)
//   - makeProceduralGrassSpriteTexture()  -> CanvasTexture (fallback art)
// ============================================================================

(function (global) {
  'use strict';

  var THREE = global.THREE;
  if (!THREE) {
    console.warn('[GrassSprite] THREE is not loaded yet. Geometry builders ' +
      'will throw until THREE is available.');
  }

  // --------------------------------------------------------------------------
  // 1. GEOMETRY — two intersecting vertical quads forming an X (plan view).
  // --------------------------------------------------------------------------
  // The sprite is centered on its own local origin in X/Z, and rises from
  // y = 0 (base, sits on the block top) to y = size (tip). That makes
  // positioning trivial: place the clone at the world coordinate of the block
  // top surface and it stands upright on the ground.
  //
  // Each quad is built from 2 triangles (6 indices). Two quads => 8 unique
  // vertices, 4 triangles. We give every quad full UVs (0..1) so the grass
  // texture maps cleanly, and we DOUBLE-side the material so both faces of
  // each plane are visible (you never see the "back" of a grass blade as a
  // hole).
  //
  // We also rotate the two planes 45° relative to the cardinal axes so the X
  // diagonals run corner-to-corner of the block — this looks better than
  // axis-aligned planes and matches the classic Minecraft cross sprite.
  // --------------------------------------------------------------------------
  function makeGrassSpriteGeometry(size) {
    size = (typeof size === 'number' && size > 0) ? size : 1.0;

    var h = size;              // height of the sprite
    var r = (size * 0.5) * Math.SQRT2 * 0.92; // half-diagonal reach (~block diag)
    // (0.92 keeps the planes a hair inside the block footprint.)

    // Two diagonal directions in the XZ plane forming the X.
    // Plane A runs along (+r,+r) <-> (-r,-r).
    // Plane B runs along (+r,-r) <-> (-r,+r).
    var ax = r, az = r;   // plane A direction
    var bx = r, bz = -r;  // plane B direction

    var positions = new Float32Array([
      // ---- Plane A (vertical quad along the (ax,az) diagonal) ----
      -ax, 0, -az,   // 0 bottom-left
       ax, 0,  az,   // 1 bottom-right
       ax, h,  az,   // 2 top-right
      -ax, h, -az,   // 3 top-left

      // ---- Plane B (vertical quad along the (bx,bz) diagonal) ----
      -bx, 0, -bz,   // 4 bottom-left
       bx, 0,  bz,   // 5 bottom-right
       bx, h,  bz,   // 6 top-right
      -bx, h, -bz    // 7 top-left
    ]);

    // UVs: V increases upward so the texture's roots sit at the base.
    var uvs = new Float32Array([
      0, 0,  1, 0,  1, 1,  0, 1,   // Plane A
      0, 0,  1, 0,  1, 1,  0, 1    // Plane B
    ]);

    // Two triangles per quad (CCW winding for the "front"; DoubleSide handles
    // the rest so both faces render).
    var indices = [
      0, 1, 2,  0, 2, 3,   // Plane A
      4, 5, 6,  4, 6, 7    // Plane B
    ];

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals(); // gives the planes sane lighting normals

    // A small upward bias on normals so flat grass catches the sun nicely
    // rather than going pitch black when the directional light is overhead.
    var n = geo.getAttribute('normal');
    for (var i = 0; i < n.count; i++) {
      var ny = n.getY(i) + 0.6;
      n.setXYZ(i, n.getX(i), ny, n.getZ(i));
    }
    n.needsUpdate = true;
    geo.normalizeNormals && geo.normalizeNormals();

    geo.name = 'GrassSpriteX';
    return geo;
  }

  // --------------------------------------------------------------------------
  // 2. FALLBACK TEXTURE — procedural tall-grass tuft on a canvas.
  // --------------------------------------------------------------------------
  // Used only if the team's shared `GameTextures.grassSprite` isn't present.
  // Transparent background + a few green blades, pixel-art crisp.
  // --------------------------------------------------------------------------
  function makeProceduralGrassSpriteTexture() {
    var S = 16;
    var cv = (typeof document !== 'undefined')
      ? document.createElement('canvas') : null;
    if (!cv) return null;
    cv.width = S; cv.height = S;
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S); // transparent

    function blade(x0, greens) {
      var x = x0;
      for (var y = S - 1; y >= 2; y--) {
        // sway as it rises
        if (Math.random() < 0.35) x += (Math.random() < 0.5 ? -1 : 1);
        x = Math.max(0, Math.min(S - 1, x));
        var c = greens[(S - 1 - y) % greens.length];
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
        // occasional thickening near the base
        if (y > S - 6 && Math.random() < 0.5) {
          ctx.fillRect(Math.max(0, x - 1), y, 1, 1);
        }
      }
    }

    var palette = ['#3f7d20', '#4f9a2a', '#5fae33', '#6fbf3a', '#357018'];
    var darks   = ['#2f5e16', '#357018', '#3f7d20'];
    // a clump of blades across the tile
    blade(3, darks);
    blade(6, palette);
    blade(8, palette);
    blade(10, palette);
    blade(13, darks);

    var tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if ('encoding' in tex && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.name = 'grassSpriteFallback';
    return tex;
  }

  // --------------------------------------------------------------------------
  // 3. MATERIAL — alpha-tested, double-sided, crisp grass sprite material.
  // --------------------------------------------------------------------------
  // We use alphaTest (not blending) so the cross sprites depth-sort correctly
  // against terrain and each other without transparency artifacts. Lambert so
  // they respond to the scene's ambient + directional sun lighting.
  // --------------------------------------------------------------------------
  function resolveGrassTexture(explicit) {
    if (explicit) return explicit;
    var reg = global.GameTextures || global.gameTextures || {};
    var t = reg.grassSprite || reg.tallGrass || reg.grassDetail;
    if (t) return t;
    return makeProceduralGrassSpriteTexture();
  }

  function makeGrassSpriteMaterial(texture) {
    var map = resolveGrassTexture(texture);
    if (map) {
      map.magFilter = THREE.NearestFilter;
      map.minFilter = THREE.NearestFilter;
      map.generateMipmaps = false;
    }
    var mat = new THREE.MeshLambertMaterial({
      map: map,
      transparent: true,
      alphaTest: 0.5,        // hard cutout — keeps edges crisp, no sort glitches
      side: THREE.DoubleSide,// see both faces of each plane
      depthWrite: true
    });
    mat.name = 'GrassSpriteMaterial';
    return mat;
  }

  // --------------------------------------------------------------------------
  // 4. TEMPLATE — the reusable Mesh you clone everywhere.
  // --------------------------------------------------------------------------
  // Build this ONCE. Geometry and material are shared across every clone, so
  // spawning a tuft is just `template.clone()` + a position set.
  //
  // opts:
  //   size     : sprite height in world units (default 1.0 — one block tall)
  //   texture  : explicit THREE.Texture override
  //   material : explicit material override (skips texture handling)
  // --------------------------------------------------------------------------
  function createGrassSpriteTemplate(opts) {
    opts = opts || {};
    var geo = makeGrassSpriteGeometry(opts.size || 1.0);
    var mat = opts.material || makeGrassSpriteMaterial(opts.texture);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'GrassSpriteTemplate';
    mesh.frustumCulled = true;
    mesh.castShadow = false;   // tufts don't need to cast shadows (perf)
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false; // clones set their matrix once; cheap
    mesh.userData.isGrassSprite = true;
    return mesh;
  }

  // --------------------------------------------------------------------------
  // 5. SPAWN — clone the template and stand it on a grass block.
  // --------------------------------------------------------------------------
  // (x, y, z) is the world position of the TOP-CENTER of the grass block the
  // tuft sits on (i.e. the surface the player walks on). The sprite's base is
  // at local y=0, so it rises out of the ground from there.
  //
  // opts:
  //   yaw       : extra Y rotation in radians (default: random for variety)
  //   scale     : uniform scale jitter (default 1.0)
  //   jitter    : max horizontal offset within the block (default 0.18)
  // --------------------------------------------------------------------------
  function spawnGrassSprite(template, x, y, z, opts) {
    opts = opts || {};
    var m = template.clone();

    var jitter = (opts.jitter != null) ? opts.jitter : 0.18;
    var ox = (Math.random() * 2 - 1) * jitter;
    var oz = (Math.random() * 2 - 1) * jitter;

    var yaw = (opts.yaw != null) ? opts.yaw : (Math.random() * Math.PI);
    var scale = (opts.scale != null) ? opts.scale
      : (0.85 + Math.random() * 0.35); // subtle size variation

    m.position.set(x + ox, y, z + oz);
    m.rotation.set(0, yaw, 0);
    m.scale.set(scale, scale, scale);
    if (m.matrixAutoUpdate === false) m.updateMatrix();
    m.userData.isGrassSprite = true;
    return m;
  }

  // --------------------------------------------------------------------------
  // 6. Export
  // --------------------------------------------------------------------------
  global.GrassSprite = {
    makeGrassSpriteGeometry: makeGrassSpriteGeometry,
    makeGrassSpriteMaterial: makeGrassSpriteMaterial,
    makeProceduralGrassSpriteTexture: makeProceduralGrassSpriteTexture,
    createGrassSpriteTemplate: createGrassSpriteTemplate,
    spawnGrassSprite: spawnGrassSprite
  };

})(typeof window !== 'undefined' ? window : this);
