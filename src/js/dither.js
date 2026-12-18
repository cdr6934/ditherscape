(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.dither = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function buildBayer(size) {
    if (size === 2) {
      return [
        [0, 2],
        [3, 1],
      ];
    }
    const half = size >> 1;
    const prev = buildBayer(half);
    const mat = Array.from({ length: size }, () => new Array(size));
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const v = prev[y][x] * 4;
        mat[y][x] = v;
        mat[y][x + half] = v + 2;
        mat[y + half][x] = v + 3;
        mat[y + half][x + half] = v + 1;
      }
    }
    return mat;
  }

  // Classic 8x8 Void-and-Cluster inspired Blue-Noise threshold tile (0..63)
  const BLUE_NOISE_8 = [
    [34, 29, 17, 21, 30, 35, 12, 6],
    [60, 46, 50, 40, 14, 4, 45, 54],
    [23, 8, 2, 57, 26, 62, 19, 37],
    [42, 52, 33, 10, 47, 31, 56, 15],
    [18, 27, 61, 44, 22, 5, 41, 25],
    [55, 1, 38, 13, 58, 49, 11, 63],
    [9, 48, 20, 51, 3, 36, 28, 43],
    [39, 32, 59, 16, 45, 24, 53, 7],
  ];

  // Classic 8x8 Clustered-Dot Halftone (newspaper / silkscreen circle dots)
  const CLUSTERED_8 = [
    [24, 10, 12, 26, 35, 47, 49, 37],
    [8, 0, 2, 14, 45, 59, 61, 51],
    [22, 6, 4, 16, 43, 57, 63, 53],
    [30, 20, 18, 28, 33, 41, 55, 39],
    [34, 46, 48, 36, 25, 11, 13, 27],
    [44, 58, 60, 50, 9, 1, 3, 15],
    [42, 56, 62, 52, 23, 7, 5, 17],
    [32, 40, 54, 38, 31, 21, 19, 29],
  ];

  // 8x8 Diagonal Engraving Crosshatch matrix
  const HATCH_8 = [
    [0, 16, 32, 48, 8, 24, 40, 56],
    [57, 1, 17, 33, 49, 9, 25, 41],
    [42, 58, 2, 18, 34, 50, 10, 26],
    [27, 43, 59, 3, 19, 35, 51, 11],
    [12, 28, 44, 60, 4, 20, 36, 52],
    [53, 13, 29, 45, 61, 5, 21, 37],
    [38, 54, 14, 30, 46, 62, 6, 22],
    [23, 39, 55, 15, 31, 47, 63, 7],
  ];

  // 6x6 Diamond Screen
  const DIAMOND_6 = [
    [18, 12, 6, 13, 19, 25],
    [11, 5, 1, 7, 14, 20],
    [4, 0, 2, 8, 15, 21],
    [10, 3, 9, 16, 22, 28],
    [17, 23, 29, 33, 31, 26],
    [24, 30, 34, 35, 32, 27],
  ];

  const MATRICES = {
    bayer16: buildBayer(16),
    bayer8: buildBayer(8),
    bayer4: buildBayer(4),
    bayer2: buildBayer(2),
    bluenoise8: BLUE_NOISE_8,
    clustered4: [
      [12, 5, 6, 13],
      [4, 0, 1, 7],
      [11, 3, 2, 8],
      [15, 10, 9, 14],
    ],
    clustered8: CLUSTERED_8,
    hatch: HATCH_8,
    diamond: DIAMOND_6,
  };

  // Error-diffusion kernels: [dx, dy, weight], normalized by divisor
  const DIFFUSION_KERNELS = {
    floyd: {
      divisor: 16,
      taps: [
        [1, 0, 7],
        [-1, 1, 3],
        [0, 1, 5],
        [1, 1, 1],
      ],
    },
    atkinson: {
      // Classic 1984 Mac HyperCard dithering (diffuses 6/8 of error for punchy crisp contrast)
      divisor: 8,
      taps: [
        [1, 0, 1],
        [2, 0, 1],
        [-1, 1, 1],
        [0, 1, 1],
        [1, 1, 1],
        [0, 2, 1],
      ],
    },
    stucki: {
      divisor: 42,
      taps: [
        [1, 0, 8],
        [2, 0, 4],
        [-2, 1, 2],
        [-1, 1, 4],
        [0, 1, 8],
        [1, 1, 4],
        [2, 1, 2],
        [-2, 2, 1],
        [-1, 2, 2],
        [0, 2, 4],
        [1, 2, 2],
        [2, 2, 1],
      ],
    },
    jjn: {
      divisor: 48,
      taps: [
        [1, 0, 7],
        [2, 0, 5],
        [-2, 1, 3],
        [-1, 1, 5],
        [0, 1, 7],
        [1, 1, 5],
        [2, 1, 3],
        [-2, 2, 1],
        [-1, 2, 3],
        [0, 2, 5],
        [1, 2, 3],
        [2, 2, 1],
      ],
    },
  };

  function getThreshold(mode, x, y) {
    if (mode === 'none') return 0.5;
    if (mode === 'ign') {
      // Interleaved Gradient Noise (organic filmic stipple)
      const f = (0.06711056 * x + 0.00583715 * y) % 1;
      return (52.9829189 * f) % 1;
    }
    if (mode === 'hatch-diag') {
      // Crisp continuous 45° parallel diagonal line hatching
      const d = (((x + y) % 4) + 4) % 4;
      return [0.18, 0.72, 0.48, 0.90][d];
    }
    if (mode === 'hatch-cross') {
      // True multi-pass pen-and-ink crosshatching (45° -> 135° -> dense 45° -> dense 135°)
      const a = (((x + y) % 4) + 4) % 4;
      const b = (((x - y) % 4) + 4) % 4;
      if (a === 0) return 0.16;
      if (b === 0) return 0.38;
      if (a === 2) return 0.60;
      if (b === 2) return 0.78;
      return 0.92;
    }
    if (mode === 'hatch-horiz') {
      // Continuous horizontal woodcut line hatching
      const r = ((y % 4) + 4) % 4;
      return [0.18, 0.72, 0.48, 0.90][r];
    }
    if (mode === 'hatch-vert') {
      // Continuous vertical copperplate etching lines
      const c = ((x % 4) + 4) % 4;
      return [0.18, 0.72, 0.48, 0.90][c];
    }
    if (mode === 'hatch-wave') {
      // Undulating banknote / hand-etched wavy contour lines
      const wy = y + Math.sin(x * 0.24) * 1.45;
      const phase = ((wy % 4) + 4) % 4;
      const tri = Math.abs(phase - 2) * 0.5; // 0..1 smooth line thickness ramp
      return 0.10 + tri * 0.82;
    }
    if (mode === 'scanlines') {
      // Horizontal woodcut / CRT scanline screen (4-row band)
      const row = ((y % 4) + 4) % 4;
      const colJitter = ((x & 1) ? 0.08 : -0.08);
      const base = [0.15, 0.42, 0.72, 0.90][row];
      return Math.max(0.02, Math.min(0.98, base + colJitter));
    }
    if (mode === 'vlines') {
      // Vertical engraving screen (4-col band)
      const col = ((x % 4) + 4) % 4;
      const rowJitter = ((y & 1) ? 0.08 : -0.08);
      const base = [0.15, 0.42, 0.72, 0.90][col];
      return Math.max(0.02, Math.min(0.98, base + rowJitter));
    }
    const mat = MATRICES[mode] || MATRICES.bayer8;
    const n = mat.length;
    const val = mat[((y % n) + n) % n][((x % n) + n) % n];
    return (val + 0.5) / (n * n);
  }

  /**
   * Error-diffusion quantization on a scalar tone buffer [0..1] using serpentine scanning.
   */
  function quantizeDiffusionTone(toneBuf, overrideBuf, width, height, paletteRgb, mode, spread, contrast) {
    const kernel = DIFFUSION_KERNELS[mode];
    const numColors = paletteRgb.length;
    const maxIdx = numColors - 1;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const buf = new Float32Array(width * height);

    for (let i = 0; i < buf.length; i++) {
      let v = toneBuf[i];
      if (contrast !== 1.0) v = (v - 0.5) * contrast + 0.5;
      buf[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }

    const errScale = Math.max(0, Math.min(1.5, spread));
    const invDiv = errScale / kernel.divisor;
    const taps = kernel.taps;

    for (let y = 0; y < height; y++) {
      const serpentine = (y & 1) === 1;
      const dir = serpentine ? -1 : 1;
      const rowOff = y * width;

      for (let xi = 0; xi < width; xi++) {
        const x = serpentine ? width - 1 - xi : xi;
        const i = rowOff + x;
        let idx;

        if (overrideBuf && overrideBuf[i] >= 0) {
          idx = Math.min(maxIdx, overrideBuf[i]);
        } else {
          const oldVal = buf[i];
          const clamped = oldVal < 0 ? 0 : oldVal > 1 ? 1 : oldVal;
          idx = Math.round(clamped * maxIdx);
          const quantVal = idx / maxIdx;
          const err = oldVal - quantVal;

          for (let t = 0; t < taps.length; t++) {
            const nx = x + taps[t][0] * dir;
            const ny = y + taps[t][1];
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              buf[ny * width + nx] += err * taps[t][2] * invDiv;
            }
          }
        }

        const c = paletteRgb[idx];
        const o = i * 4;
        rgba[o] = c[0];
        rgba[o + 1] = c[1];
        rgba[o + 2] = c[2];
        rgba[o + 3] = 255;
      }
    }
    return rgba;
  }

  /**
   * Quantize a float tone buffer [0..1] (with optional hard palette-index overrides)
   * into an RGBA Uint8ClampedArray using ordered or error-diffusion dithering.
   */
  function quantizeToRGBA(toneBuf, overrideBuf, width, height, paletteRgb, options = {}) {
    const mode = options.ditherMode || 'bayer8';
    const spread = options.spread != null ? options.spread : 1.0;
    const contrast = options.contrast != null ? options.contrast : 1.0;

    if (DIFFUSION_KERNELS[mode]) {
      return quantizeDiffusionTone(toneBuf, overrideBuf, width, height, paletteRgb, mode, spread, contrast);
    }

    const numColors = paletteRgb.length;
    const maxIdx = numColors - 1;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const invSpread = 1 / Math.max(0.08, spread);

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const i = rowOff + x;
        let idx;

        if (overrideBuf && overrideBuf[i] >= 0) {
          idx = overrideBuf[i];
          if (idx > maxIdx) idx = maxIdx;
        } else {
          let v = toneBuf[i];
          if (contrast !== 1.0) {
            v = (v - 0.5) * contrast + 0.5;
          }
          if (v <= 0) {
            idx = 0;
          } else if (v >= 1) {
            idx = maxIdx;
          } else {
            const scaled = v * maxIdx;
            const base = Math.floor(scaled);
            let frac = scaled - base;
            if (spread !== 1.0) {
              frac = (frac - 0.5) * invSpread + 0.5;
              if (frac < 0) frac = 0;
              else if (frac > 1) frac = 1;
            }
            const thresh = getThreshold(mode, x, y);
            idx = frac > thresh ? Math.min(maxIdx, base + 1) : base;
          }
        }

        const c = paletteRgb[idx];
        const o = i * 4;
        rgba[o] = c[0];
        rgba[o + 1] = c[1];
        rgba[o + 2] = c[2];
        rgba[o + 3] = 255;
      }
    }
    return rgba;
  }

  /**
   * Nearest-neighbor integer upscaling for crisp pixel art export.
   */
  function upscaleRGBA(src, w, h, scale) {
    if (scale <= 1) return src;
    const outW = w * scale;
    const outH = h * scale;
    const dst = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (y * w + x) * 4;
        const r = src[si];
        const g = src[si + 1];
        const b = src[si + 2];
        const a = src[si + 3];
        for (let sy = 0; sy < scale; sy++) {
          const dy = (y * scale + sy) * outW;
          for (let sx = 0; sx < scale; sx++) {
            const di = (dy + x * scale + sx) * 4;
            dst[di] = r;
            dst[di + 1] = g;
            dst[di + 2] = b;
            dst[di + 3] = a;
          }
        }
      }
    }
    return dst;
  }

  /**
   * Convert an RGBA image (already resampled to target pixel grid) into a
   * normalized float tone buffer [0..1] suitable for ordered dithering.
   */
  function rgbaToToneBuffer(rgba, width, height, options = {}) {
    const brightness = options.brightness != null ? options.brightness : 0;
    const gamma = options.gamma != null ? options.gamma : 1.0;
    const autoLevels = options.autoLevels !== false;
    const invert = Boolean(options.invert);
    const n = width * height;
    const raw = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const a = rgba[o + 3] / 255;
      // Perceptual Rec. 709 luminance, composited over dark slate if transparent
      const lum = (0.2126 * rgba[o] + 0.7152 * rgba[o + 1] + 0.0722 * rgba[o + 2]) / 255;
      raw[i] = lum * a;
    }

    let lo = 0;
    let hi = 1;
    if (autoLevels && n > 16) {
      // Build 256-bin histogram to find 2nd and 98th percentile bounds
      const hist = new Uint32Array(256);
      for (let i = 0; i < n; i++) {
        const b = Math.max(0, Math.min(255, (raw[i] * 255) | 0));
        hist[b]++;
      }
      const lowCut = n * 0.02;
      const highCut = n * 0.98;
      let acc = 0;
      let loBin = 0;
      let hiBin = 255;
      for (let b = 0; b < 256; b++) {
        acc += hist[b];
        if (acc >= lowCut) {
          loBin = b;
          break;
        }
      }
      acc = 0;
      for (let b = 0; b < 256; b++) {
        acc += hist[b];
        if (acc >= highCut) {
          hiBin = b;
          break;
        }
      }
      if (hiBin > loBin + 6) {
        lo = loBin / 255;
        hi = hiBin / 255;
      }

      // Optional temporal smoothing for video playback (prevents frame-to-frame exposure pumping)
      const smooth = options.autoLevelsState;
      if (smooth) {
        if (!smooth.ready) {
          smooth.lo = lo;
          smooth.hi = hi;
          smooth.ready = true;
        } else {
          smooth.lo += (lo - smooth.lo) * 0.14;
          smooth.hi += (hi - smooth.hi) * 0.14;
          lo = smooth.lo;
          hi = smooth.hi;
        }
      }
    }

    const span = Math.max(0.01, hi - lo);
    const invGamma = 1 / Math.max(0.2, gamma);
    const tone = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      let v = (raw[i] - lo) / span;
      if (v < 0) v = 0;
      else if (v > 1) v = 1;
      if (invert) v = 1 - v;
      if (gamma !== 1.0) v = Math.pow(v, invGamma);
      v += brightness;
      if (v < 0) v = 0;
      else if (v > 1) v = 1;
      tone[i] = v;
    }

    return tone;
  }

  function findNearestPaletteIndex(r, g, b, paletteRgb) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let p = 0; p < paletteRgb.length; p++) {
      const pc = paletteRgb[p];
      const dr = r - pc[0];
      const dg = g - pc[1];
      const db = b - pc[2];
      const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = p;
      }
    }
    return bestIdx;
  }

  /**
   * Direct RGB ordered or error-diffusion dithering to a palette.
   */
  function quantizeRGBToPalette(rgba, width, height, paletteRgb, options = {}) {
    const mode = options.ditherMode || 'bayer8';
    const spread = options.spread != null ? options.spread : 1.0;
    const brightness = (options.brightness != null ? options.brightness : 0) * 255;
    const contrast = options.contrast != null ? options.contrast : 1.0;
    const out = new Uint8ClampedArray(width * height * 4);

    if (DIFFUSION_KERNELS[mode]) {
      const kernel = DIFFUSION_KERNELS[mode];
      const invDiv = Math.max(0, Math.min(1.5, spread)) / kernel.divisor;
      const taps = kernel.taps;
      const n = width * height;
      const rBuf = new Float32Array(n);
      const gBuf = new Float32Array(n);
      const bBuf = new Float32Array(n);

      for (let i = 0; i < n; i++) {
        const o = i * 4;
        rBuf[i] = (rgba[o] - 127.5) * contrast + 127.5 + brightness;
        gBuf[i] = (rgba[o + 1] - 127.5) * contrast + 127.5 + brightness;
        bBuf[i] = (rgba[o + 2] - 127.5) * contrast + 127.5 + brightness;
      }

      for (let y = 0; y < height; y++) {
        const serpentine = (y & 1) === 1;
        const dir = serpentine ? -1 : 1;
        const rowOff = y * width;
        for (let xi = 0; xi < width; xi++) {
          const x = serpentine ? width - 1 - xi : xi;
          const i = rowOff + x;
          const r = rBuf[i];
          const g = gBuf[i];
          const b = bBuf[i];
          const bestIdx = findNearestPaletteIndex(r, g, b, paletteRgb);
          const c = paletteRgb[bestIdx];
          const er = r - c[0];
          const eg = g - c[1];
          const eb = b - c[2];

          for (let t = 0; t < taps.length; t++) {
            const nx = x + taps[t][0] * dir;
            const ny = y + taps[t][1];
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const ni = ny * width + nx;
              const w = taps[t][2] * invDiv;
              rBuf[ni] += er * w;
              gBuf[ni] += eg * w;
              bBuf[ni] += eb * w;
            }
          }

          const o = i * 4;
          out[o] = c[0];
          out[o + 1] = c[1];
          out[o + 2] = c[2];
          out[o + 3] = 255;
        }
      }
      return out;
    }

    const ditherAmp = 54 * spread;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const o = i * 4;
        const t = (getThreshold(mode, x, y) - 0.5) * ditherAmp;
        const r = (rgba[o] - 127.5) * contrast + 127.5 + brightness + t;
        const g = (rgba[o + 1] - 127.5) * contrast + 127.5 + brightness + t;
        const b = (rgba[o + 2] - 127.5) * contrast + 127.5 + brightness + t;
        const bestIdx = findNearestPaletteIndex(r, g, b, paletteRgb);
        const c = paletteRgb[bestIdx];
        out[o] = c[0];
        out[o + 1] = c[1];
        out[o + 2] = c[2];
        out[o + 3] = 255;
      }
    }
    return out;
  }

  /**
   * Render a resampled RGBA image through the palette dithering pipeline.
   */
  function ditherImageRGBA(rgba, width, height, paletteRgb, options = {}) {
    if (options.colorMode === 'rgb') {
      return quantizeRGBToPalette(rgba, width, height, paletteRgb, options);
    }
    const tone = rgbaToToneBuffer(rgba, width, height, options);
    return quantizeToRGBA(tone, null, width, height, paletteRgb, options);
  }

  return {
    MATRICES,
    getThreshold,
    quantizeToRGBA,
    upscaleRGBA,
    rgbaToToneBuffer,
    quantizeRGBToPalette,
    ditherImageRGBA,
  };
});
