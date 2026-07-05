// Agent 17 of 46 — Wood/Log TOP texture (concentric tree rings)
// Procedurally generates a top-face log texture on an offscreen canvas
// and returns a THREE.CanvasTexture with nearest-neighbor (pixel-art) filtering.
//
// Usage in the main game:
//   const logTopTex = createLogTopTexture(THREE);
//   // assign to the +Y and -Y faces of the log block material
//
// Self-contained, no external deps beyond the THREE object passed in.

/**
 * Create a procedural "tree ring" log top texture.
 * @param {object} THREE - the Three.js namespace (from CDN).
 * @param {number} [size=16] - texture resolution in pixels (Minecraft-style 16x16).
 * @returns {THREE.CanvasTexture} a CanvasTexture ready to use on a material.
 */
function createLogTopTexture(THREE, size = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // --- Wood palette (warm browns, classic oak-like) ---
  const palette = [
    '#9c6b3f', // outermost bark-tinted ring
    '#a9764a',
    '#8a5d36', // dark ring
    '#b07e50',
    '#7c5230', // darkest core ring
    '#a06f44',
  ];
  const bark = '#6b4626';       // outer edge / bark
  const coreLight = '#b88a58';   // bright wood between dark rings
  const centerDark = '#5e3f23';  // pith (very center)

  // Fill the whole tile with a mid wood tone first.
  ctx.fillStyle = coreLight;
  ctx.fillRect(0, 0, size, size);

  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const maxR = size / 2;

  // Deterministic pseudo-random so the texture is stable every run.
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  // Per-pixel: compute distance from center, warp it slightly for organic
  // (non-perfectly-circular) rings, then map to a banded color.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      let dist = Math.sqrt(dx * dx + dy * dy);

      // Angular wobble so rings look hand-grown, not geometric.
      const angle = Math.atan2(dy, dx);
      const wobble =
        Math.sin(angle * 3.0) * 0.55 +
        Math.sin(angle * 7.0 + 1.3) * 0.30 +
        (rnd() - 0.5) * 0.35;
      dist += wobble;

      let color;

      if (dist >= maxR - 1.1) {
        // Bark / outer edge
        color = bark;
      } else if (dist < 1.4) {
        // Pith — the dark dot at the very center
        color = centerDark;
      } else {
        // Banded rings: alternate dark/light, with subtle hue variation.
        const ringFreq = 2.05; // spacing between rings
        const band = dist / ringFreq;
        const ringIndex = Math.floor(band);
        const frac = band - ringIndex;

        if (frac < 0.32) {
          // Dark ring line
          color = (ringIndex % 2 === 0) ? '#7c5230' : '#8a5d36';
        } else {
          // Light wood between rings, cycle through warm tones
          color = palette[(ringIndex * 2 + 3) % palette.length];
        }
      }

      // Light per-pixel grain noise for texture.
      if (rnd() < 0.10) {
        color = shade(color, rnd() < 0.5 ? -14 : 12);
      }

      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Helper: nudge a hex color lighter/darker by an amount.
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 0xff;
    let g = (n >> 8) & 0xff;
    let b = n & 0xff;
    r = Math.max(0, Math.min(255, r + amt));
    g = Math.max(0, Math.min(255, g + amt));
    b = Math.max(0, Math.min(255, b + amt));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  // --- Build the CanvasTexture with crisp pixel-art filtering ---
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace; // r152+
  texture.needsUpdate = true;
  return texture;
}

// Export for both module and global usage.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createLogTopTexture };
}
