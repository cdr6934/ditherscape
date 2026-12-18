(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.rng = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
      return (seed >>> 0) || 1;
    }
    const str = String(seed == null ? 'dither' : seed);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }

  function createRNG(seed) {
    let state = hashSeed(seed);

    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function range(min, max) {
      return min + next() * (max - min);
    }

    function int(min, max) {
      return Math.floor(range(min, max + 1));
    }

    function chance(p) {
      return next() < p;
    }

    function pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    }

    function fork(salt) {
      return createRNG((state ^ hashSeed(salt)) >>> 0);
    }

    return { next, range, int, chance, pick, fork };
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function createNoise(seed) {
    const rng = createRNG(seed);
    const perm = new Uint8Array(512);
    const vals = new Float32Array(256);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      p[i] = i;
      vals[i] = rng.next();
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      perm[i] = p[i & 255];
    }

    function hash2(ix, iy) {
      return vals[perm[(perm[ix & 255] + (iy & 255)) & 255]];
    }

    function noise2D(x, y) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = smoothstep(x - ix);
      const fy = smoothstep(y - iy);
      const n00 = hash2(ix, iy);
      const n10 = hash2(ix + 1, iy);
      const n01 = hash2(ix, iy + 1);
      const n11 = hash2(ix + 1, iy + 1);
      return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fy);
    }

    function noise1D(x) {
      return noise2D(x, 0.37);
    }

    function fbm2D(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
      let sum = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += noise2D(x * freq, y * freq) * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }

    function fbm1D(x, octaves = 4, lacunarity = 2.0, gain = 0.5) {
      return fbm2D(x, 0.73, octaves, lacunarity, gain);
    }

    function ridged1D(x, octaves = 4, lacunarity = 2.1, gain = 0.5) {
      let sum = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(noise2D(x * freq, 1.91 + i * 3.17) * 2 - 1);
        sum += n * n * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }

    function ridged2D(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
      let sum = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(noise2D(x * freq, y * freq) * 2 - 1);
        sum += n * n * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }

    return { noise1D, noise2D, fbm1D, fbm2D, ridged1D, ridged2D };
  }

  return { hashSeed, createRNG, createNoise, smoothstep, lerp, clamp };
});
