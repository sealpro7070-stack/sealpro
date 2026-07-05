// Agent 15 — Procedural stone texture generator
// Returns a THREE.CanvasTexture with nearest-neighbor filtering for the
// classic Minecraft pixel-art look. Self-contained: paste into the main
// HTML file and call createStoneTexture(THREE) when building materials.

/**
 * Generate a pixel-art stone texture on an offscreen canvas.
 * Uses layered gray tones with per-pixel noise and a few darker
 * "crack"/speckle accents so the surface reads as detailed rock
 * rather than a flat solid color.
 *
 * @param {object} THREE  The Three.js namespace (must expose CanvasTexture).
 * @param {number} [size=16]  Texture resolution in pixels (16 = classic MC).
 * @returns {THREE.CanvasTexture}
 */
function createStoneTexture(THREE, size = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // --- Base gray fill -----------------------------------------------------
  // Mid gray base so the whole tile never goes pure white/black.
  const baseR = 128, baseG = 128, baseB = 132; // very slight cool tint

  // Small deterministic PRNG so the texture is stable per-call but varied.
  let seed = 0x9e3779b9 >>> 0;
  const rand = () => {
    // xorshift32
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >> 17;
    seed ^= seed << 5;  seed >>>= 0;
    return (seed >>> 0) / 0xffffffff;
  };

  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;

      // Per-pixel noise: gentle +/- variation around the base gray.
      // Two octaves of value noise for a slightly clumpy grain.
      const fine = (rand() - 0.5) * 34;          // fine grain
      const coarse = (rand() - 0.5) * 18;         // broader mottling
      let v = fine + coarse;

      let r = baseR + v;
      let g = baseG + v;
      let b = baseB + v;

      // Occasional darker speckles to suggest cracks / pits in the rock.
      if (rand() < 0.06) {
        const dark = 28 + rand() * 22;
        r -= dark; g -= dark; b -= dark;
      }
      // Rare lighter flecks (mineral glints).
      else if (rand() < 0.03) {
        const light = 20 + rand() * 18;
        r += light; g += light; b += light;
      }

      data[i]     = Math.max(0, Math.min(255, r | 0));
      data[i + 1] = Math.max(0, Math.min(255, g | 0));
      data[i + 2] = Math.max(0, Math.min(255, b | 0));
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // --- Subtle edge shading for depth -------------------------------------
  // Darken the bottom/right edge a touch so adjacent blocks read separately.
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, size - 1, size, 1);
  ctx.fillRect(size - 1, 0, 1, size);
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, 1);
  ctx.fillRect(0, 0, 1, size);
  ctx.globalAlpha = 1.0;

  // --- Build the Three.js texture ----------------------------------------
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;   // crisp pixels, no blur
  texture.minFilter = THREE.NearestFilter;   // keep it sharp when minified
  texture.generateMipmaps = false;           // avoid mip blur on a 16px tile
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in texture) {
    // r152+ : ensure correct sRGB handling so grays look right under lights.
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  texture.needsUpdate = true;
  return texture;
}

// Export for both module and global usage.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createStoneTexture };
}
