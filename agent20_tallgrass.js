// Agent 20 — Tall-grass cross-plane sprite texture generator
// Produces a CanvasTexture with a transparent background and green grass blades,
// nearest-neighbor filtering, and alpha transparency for billboarded grass details.
//
// Usage:
//   const tex = createTallGrassTexture(THREE);          // default 16x16
//   const tex = createTallGrassTexture(THREE, 32);       // higher-res variant
//   const mat = createTallGrassMaterial(THREE, tex);     // ready alpha-cutout material
//   const mesh = createTallGrassSprite(THREE, mat);      // cross-plane (X-shaped) mesh
//
// The texture is designed to read well at 16px (classic Minecraft tall-grass look):
// transparent everywhere except a clump of upward-tapering green blades.

(function (global) {
  'use strict';

  /**
   * Generate a cross-plane tall-grass sprite texture on an offscreen canvas.
   * Transparent background, green grass blades, nearest-neighbor filtering, alpha.
   *
   * @param {object} THREE  - the Three.js namespace (must expose CanvasTexture, etc.)
   * @param {number} [size=16] - square texture resolution in pixels.
   * @param {number} [seed=1337] - deterministic seed so blades are reproducible.
   * @returns {THREE.CanvasTexture}
   */
  function createTallGrassTexture(THREE, size, seed) {
    size = size || 16;
    seed = (seed == null) ? 1337 : seed;

    var canvas = (typeof OffscreenCanvas !== 'undefined')
      ? new OffscreenCanvas(size, size)
      : document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');

    // Fully transparent background.
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    // Tiny deterministic PRNG (mulberry32) so the blade layout is stable.
    var rng = mulberry32(seed >>> 0);

    // A small palette of grass greens (top brighter, base darker) for depth.
    // Each is [r,g,b].
    var greens = [
      [ 90, 150,  55], // mid
      [108, 172,  66], // light
      [ 74, 124,  46], // dark
      [126, 188,  78], // highlight tip
      [ 62, 104,  40]  // shadow base
    ];

    function px(x, y, rgb, a) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (a == null ? 1 : a) + ')';
      ctx.fillRect(x, y, 1, 1);
    }

    // Draw a clump of blades. Blades sprout from the bottom-center area and
    // taper toward the top, leaning slightly left/right for a natural fan.
    var bladeCount = Math.max(4, Math.round(size / 2.5));
    var baseY = size - 1;
    var maxHeight = Math.floor(size * 0.85);
    var minHeight = Math.floor(size * 0.5);
    var centerX = size / 2;
    var spread = Math.max(2, Math.floor(size * 0.42));

    for (var b = 0; b < bladeCount; b++) {
      // Root position spread around the center.
      var rootX = Math.round(centerX + (rng() * 2 - 1) * spread);
      rootX = clamp(rootX, 1, size - 2);

      var height = minHeight + Math.floor(rng() * (maxHeight - minHeight + 1));
      // Horizontal lean accumulates as the blade rises.
      var lean = (rng() * 2 - 1) * 0.6;
      // Pick a base color; tip uses a brighter highlight.
      var baseCol = greens[Math.floor(rng() * 3)];
      var tipCol = greens[3];
      var shadowCol = greens[4];

      var fx = rootX;
      for (var h = 0; h < height; h++) {
        var y = baseY - h;
        var t = h / height; // 0 at root, ~1 at tip
        fx += lean * (0.4 + t * 0.8);
        var ix = Math.round(fx);

        // Color gradient: shadow near base, base color mid, highlight near tip.
        var col;
        if (t > 0.78) col = tipCol;
        else if (t < 0.18) col = shadowCol;
        else col = baseCol;

        px(ix, y, col, 1);

        // Occasionally thicken the blade by one pixel for body (lower half).
        if (t < 0.55 && rng() < 0.35) {
          px(ix + (rng() < 0.5 ? -1 : 1), y, shadowCol, 0.9);
        }
      }
    }

    // A couple of small ground sprigs for fullness at the base.
    var sprigs = Math.max(2, Math.floor(size / 6));
    for (var s = 0; s < sprigs; s++) {
      var sx = clamp(Math.round(centerX + (rng() * 2 - 1) * spread), 1, size - 2);
      px(sx, baseY, greens[4], 1);
      px(sx, baseY - 1, greens[2], 1);
    }

    var texture = new THREE.CanvasTexture(canvas);
    // Classic crisp pixel-art look.
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    if ('colorSpace' in texture && THREE.SRGBColorSpace) {
      texture.colorSpace = THREE.SRGBColorSpace; // r152+
    } else if ('encoding' in texture && THREE.sRGBEncoding) {
      texture.encoding = THREE.sRGBEncoding;     // legacy
    }
    texture.premultiplyAlpha = false;
    texture.needsUpdate = true;
    return texture;
  }

  /**
   * Build an alpha-cutout material suitable for billboarded / cross-plane grass.
   * Uses alphaTest so transparent pixels don't write depth (avoids sorting halos).
   *
   * @param {object} THREE
   * @param {THREE.Texture} texture
   * @returns {THREE.MeshLambertMaterial}
   */
  function createTallGrassMaterial(THREE, texture) {
    var MatClass = THREE.MeshLambertMaterial || THREE.MeshBasicMaterial;
    return new MatClass({
      map: texture,
      transparent: true,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      depthWrite: true
    });
  }

  /**
   * Create a cross-plane (X-shaped) tall-grass mesh from two intersecting quads,
   * so it looks volumetric from any horizontal angle. Sits on a 1x1x1 block top.
   *
   * @param {object} THREE
   * @param {THREE.Material} material
   * @param {number} [scale=1] - world size of the sprite.
   * @returns {THREE.Mesh}
   */
  function createTallGrassSprite(THREE, material, scale) {
    scale = scale || 1;
    var planeA = new THREE.PlaneGeometry(scale, scale);
    var planeB = new THREE.PlaneGeometry(scale, scale);
    planeB.rotateY(Math.PI / 2);

    var geom;
    if (THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeGeometries) {
      geom = THREE.BufferGeometryUtils.mergeGeometries([planeA, planeB], false);
    } else if (THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries) {
      geom = THREE.BufferGeometryUtils.mergeBufferGeometries([planeA, planeB], false);
    } else {
      // Fallback: a group with two child planes.
      var group = new THREE.Group();
      group.add(new THREE.Mesh(planeA, material));
      group.add(new THREE.Mesh(planeB, material));
      // Raise so the base rests on the block surface.
      group.position.y = scale / 2;
      return group;
    }

    var mesh = new THREE.Mesh(geom, material);
    mesh.position.y = scale / 2; // base on the ground
    return mesh;
  }

  // ---- helpers ----
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Export for both module and global usage.
  var api = {
    createTallGrassTexture: createTallGrassTexture,
    createTallGrassMaterial: createTallGrassMaterial,
    createTallGrassSprite: createTallGrassSprite
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TallGrass = api;
})(typeof window !== 'undefined' ? window : this);
