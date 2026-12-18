(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.palettes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function hexToRgb(hex) {
    const clean = hex.replace('#', '').trim();
    const full = clean.length === 3
      ? clean.split('').map(c => c + c).join('')
      : clean;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(rgb) {
    return (
      '#' +
      rgb
        .map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function luminance(rgb) {
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  }

  function hslToRgb(h, s, l) {
    const hue = (((h % 360) + 360) % 360) / 360;
    const sat = Math.max(0, Math.min(1, s));
    const lig = Math.max(0, Math.min(1, l));
    if (sat === 0) {
      const v = Math.round(lig * 255);
      return [v, v, v];
    }
    const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
    const p = 2 * lig - q;
    function hue2rgb(t) {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    }
    return [
      Math.round(hue2rgb(hue + 1 / 3) * 255),
      Math.round(hue2rgb(hue) * 255),
      Math.round(hue2rgb(hue - 1 / 3) * 255),
    ];
  }

  function rgbToHsl(rgb) {
    const r = rgb[0] / 255;
    const g = rgb[1] / 255;
    const b = rgb[2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
  }

  function lerpHue(h1, h2, t) {
    let diff = ((h2 - h1 + 540) % 360) - 180;
    return (h1 + diff * t + 360) % 360;
  }

  /**
   * Generate a color-theory-harmonized N-color palette (2..10 stops, dark -> light)
   * tuned for crisp retro Bayer-dithered landscapes.
   */
  function generateHarmonicPalette(count = 3) {
    const n = Math.max(2, Math.min(10, count | 0));
    const baseHue = Math.random() * 360;
    const shadowHue = 215 + (Math.random() - 0.5) * 35;
    const midHue = (baseHue + 360) % 360;
    const lightHue = 25 + (Math.random() - 0.5) * 45;

    const harmonies = [
      {
        name: 'Complementary',
        hueAt: t => lerpHue(baseHue, baseHue + 180, Math.pow(t, 1.15)),
        satRange: [0.22, 0.62],
      },
      {
        name: 'Split-Complementary',
        hueAt: t =>
          t < 0.5
            ? lerpHue(baseHue, baseHue + 150, t * 2)
            : lerpHue(baseHue + 150, baseHue + 215, (t - 0.5) * 2),
        satRange: [0.20, 0.58],
      },
      {
        name: 'Analogous',
        hueAt: t => (baseHue + (t - 0.2) * 58 + 360) % 360,
        satRange: [0.20, 0.55],
      },
      {
        name: 'Triadic',
        hueAt: t =>
          t < 0.5
            ? lerpHue(baseHue, baseHue + 120, t * 2)
            : lerpHue(baseHue + 120, baseHue + 240, (t - 0.5) * 2),
        satRange: [0.22, 0.56],
      },
      {
        name: 'Hue-Shifted Dusk',
        hueAt: t =>
          t < 0.5
            ? lerpHue(shadowHue, midHue, t * 2)
            : lerpHue(midHue, lightHue, (t - 0.5) * 2),
        satRange: [0.22, 0.64],
      },
      {
        name: 'Monochromatic',
        hueAt: t => (baseHue + t * 14 + 360) % 360,
        satRange: [0.16, 0.48],
      },
    ];

    const pick = harmonies[Math.floor(Math.random() * harmonies.length)];
    const minL = 0.14 + Math.random() * 0.05; // Deep moody shadow anchor
    const maxL = 0.64 + Math.random() * 0.18; // Luminous highlight stop
    const colors = [];

    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      // Slight ease curve keeps shadow anchor crisp and midtones rich
      const l = minL + Math.pow(t, 0.92) * (maxL - minL);
      // Mid-to-high stops carry richest saturation; deepest shadow stays grounded
      const satCurve = Math.sin(Math.pow(t, 0.75) * Math.PI * 0.78);
      const s =
        pick.satRange[0] +
        satCurve * (pick.satRange[1] - pick.satRange[0]) +
        (Math.random() - 0.5) * 0.05;
      const h = pick.hueAt(t);
      colors.push(rgbToHex(hslToRgb(h, s, l)));
    }

    // Ensure strict dark -> light ordering by perceptual luminance
    colors.sort((a, b) => luminance(hexToRgb(a)) - luminance(hexToRgb(b)));
    return { name: pick.name, colors };
  }

  // Exact palettes sampled from the 9 panels of the reference image (dark -> light)
  const PALETTES = [
    {
      id: 'ember-slate',
      name: 'Ember Slate',
      colors: ['#262c35', '#62593c', '#dd8447'],
    },
    {
      id: 'tangerine-dusk',
      name: 'Tangerine Dusk',
      colors: ['#262c35', '#61593e', '#e08344'],
    },
    {
      id: 'granite-night',
      name: 'Granite Night',
      colors: ['#272d36', '#625b3d', '#cfa473'],
    },
    {
      id: 'sage-relic',
      name: 'Sage Relic',
      colors: ['#252c34', '#5d5c3b', '#6f936d'],
    },
    {
      id: 'orchid-twilight',
      name: 'Orchid Twilight',
      colors: ['#272c33', '#5e5a44', '#d37cb6'],
    },
    {
      id: 'sonoran-gold',
      name: 'Sonoran Gold',
      colors: ['#292b33', '#8f5739', '#d79f67', '#efc097'],
    },
    {
      id: 'amethyst-sunset',
      name: 'Amethyst Sunset',
      colors: ['#292b3c', '#75487f', '#e18449'],
    },
    {
      id: 'amber-coast',
      name: 'Amber Coast',
      colors: ['#252d36', '#62593a', '#d5a068'],
    },
    {
      id: 'frost-slate',
      name: 'Frost Slate',
      colors: ['#292b32', '#5f5a3e', '#9cacb3'],
    },
    // Bonus curated palettes in the same aesthetic
    {
      id: 'crimson-mesa',
      name: 'Crimson Mesa',
      colors: ['#242633', '#7a3f46', '#e07b53'],
    },
    {
      id: 'jade-mist',
      name: 'Jade Mist',
      colors: ['#212b31', '#486258', '#a7c4a0'],
    },
    {
      id: 'cobalt-aurora',
      name: 'Cobalt Aurora',
      colors: ['#212636', '#465878', '#8fc3c7'],
    },
  ];

  const PALETTE_MAP = Object.fromEntries(PALETTES.map(p => [p.id, p]));

  const FRAME_BG = '#262c35';
  const STORAGE_KEY = 'ditherscape.savedPalettes.v1';

  function loadSavedPalettes() {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        p =>
          p &&
          typeof p.id === 'string' &&
          typeof p.name === 'string' &&
          Array.isArray(p.colors) &&
          p.colors.length >= 2 &&
          p.colors.length <= 10
      );
    } catch {
      return [];
    }
  }

  function persistSavedPalettes(list) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore storage quota / privacy mode errors
    }
  }

  function getPalette(idOrColors, extraPalettes = []) {
    if (Array.isArray(idOrColors)) {
      return idOrColors.map(c => (typeof c === 'string' ? hexToRgb(c) : c));
    }
    const p =
      PALETTE_MAP[idOrColors] ||
      extraPalettes.find(x => x.id === idOrColors) ||
      PALETTES[0];
    return p.colors.map(hexToRgb);
  }

  return {
    PALETTES,
    PALETTE_MAP,
    FRAME_BG,
    hexToRgb,
    rgbToHex,
    hslToRgb,
    rgbToHsl,
    luminance,
    generateHarmonicPalette,
    getPalette,
    loadSavedPalettes,
    persistSavedPalettes,
  };
});
