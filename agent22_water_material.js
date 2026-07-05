// =============================================================
// Agent 22 / 46 — WATER MATERIAL MODULE
// Part: Configure the water as a separate semi-transparent,
//       double-sided material for a Minecraft-style voxel game.
//
// Exposes a single factory: createWaterMaterial(THREE, opts)
// Returns a configured THREE.Material ready to assign to water
// geometry / instanced water meshes.
// =============================================================

/**
 * Build a crisp, pixel-art water texture procedurally on a canvas.
 * Nearest-neighbor filtering keeps the classic blocky look.
 * @param {object} THREE - the Three.js namespace
 * @param {number} size  - texture resolution in px (power of two)
 * @returns {THREE.CanvasTexture}
 */
function makeWaterTexture(THREE, size = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base water blue
  ctx.fillStyle = '#2b6ad0';
  ctx.fillRect(0, 0, size, size);

  // Subtle per-pixel shading so it isn't a flat solid color
  const palette = ['#2f74e0', '#2b6ad0', '#2862c2', '#3a82f0'];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // gentle diagonal banding to suggest gentle ripples
      const band = (x + y) % 4;
      if (band === 0) {
        ctx.fillStyle = palette[(x * 3 + y) % palette.length];
        ctx.fillRect(x, y, 1, 1);
      } else if (Math.random() < 0.06) {
        // sparse lighter highlights (foam / glint)
        ctx.fillStyle = '#7fb0ff';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  // Classic Minecraft crispness:
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  if ('colorSpace' in tex && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace; // correct color in r152+
  }
  return tex;
}

/**
 * Create the water material.
 *
 * Per spec this is a SEPARATE material (not shared with opaque blocks),
 * uses MeshLambertMaterial (lit, cheap) OR MeshBasicMaterial (unlit)
 * via opts.lit, with:
 *   - transparency ENABLED
 *   - an appropriate opacity value (default 0.72)
 *   - DOUBLE-SIDED rendering (THREE.DoubleSide)
 * so the surface reads as a distinct semi-transparent body of water
 * whether viewed from above or from below the surface.
 *
 * @param {object} THREE - the Three.js namespace
 * @param {object} [opts]
 * @param {boolean} [opts.lit=true]      use MeshLambert (lit) vs MeshBasic (unlit)
 * @param {number}  [opts.opacity=0.72]  0..1 semi-transparent
 * @param {number|string} [opts.color=0x3a7bd5] tint multiplied over the texture
 * @param {boolean} [opts.textured=true] apply procedural water texture
 * @param {number}  [opts.textureSize=16]
 * @returns {THREE.Material}
 */
function createWaterMaterial(THREE, opts = {}) {
  const {
    lit = true,
    opacity = 0.72,
    color = 0x3a7bd5,
    textured = true,
    textureSize = 16,
  } = opts;

  const params = {
    color: color,
    transparent: true,          // <-- transparency enabled
    opacity: opacity,           // <-- appropriate semi-transparent value
    side: THREE.DoubleSide,     // <-- double-sided rendering
    depthWrite: false,          // avoid z-fighting / sorting artifacts on the translucent surface
    fog: true,                  // respect scene fog for depth
  };

  if (textured) {
    params.map = makeWaterTexture(THREE, textureSize);
  }

  const mat = lit
    ? new THREE.MeshLambertMaterial(params)
    : new THREE.MeshBasicMaterial(params);

  // Tag it so the rest of the team can find/identify the water material.
  mat.name = 'WaterMaterial';
  mat.userData.isWater = true;

  return mat;
}

// Export for both module and plain-script usage.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createWaterMaterial, makeWaterTexture };
}
if (typeof window !== 'undefined') {
  window.createWaterMaterial = createWaterMaterial;
  window.makeWaterTexture = makeWaterTexture;
}
