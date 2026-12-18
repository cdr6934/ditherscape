(function (root, factory) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const rngMod = isNode ? require('./rng') : root.DitherScape.rng;
  const palMod = isNode ? require('./palettes') : root.DitherScape.palettes;
  const ditherMod = isNode ? require('./dither') : root.DitherScape.dither;
  const painterMod = isNode ? require('./painter') : root.DitherScape.painter;
  const api = factory(rngMod, palMod, ditherMod, painterMod);
  if (isNode) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.scenes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rngMod, palMod, ditherMod, painterMod) {
  'use strict';

  const { createRNG, createNoise, clamp, lerp, smoothstep } = rngMod;
  const { createSurface } = painterMod;

  const BIOMES = [
    {
      id: 'coastal-cliffs',
      name: 'Coastal Cliffs',
      defaultPalette: 'ember-slate',
      defaultRunes: true,
      description: 'Sunlit stepped sea cliffs over a glowing cove with shooting star and ancient stele.',
    },
    {
      id: 'sunset-canyon',
      name: 'Sunset Canyon',
      defaultPalette: 'tangerine-dusk',
      defaultRunes: false,
      description: 'Fiery twilight sky, hovering cloud bank, dark canyon arch, and winding sunlit river.',
    },
    {
      id: 'moonlit-dome',
      name: 'Moonlit Dome',
      defaultPalette: 'granite-night',
      defaultRunes: false,
      description: 'Towering moonlit granite monolith rising above dark pines and a misty alpine lake.',
    },
    {
      id: 'rune-monolith',
      name: 'Rune Monolith',
      defaultPalette: 'sage-relic',
      defaultRunes: true,
      description: 'Jagged rune-carved spire, misty twin peaks, dark sage moon, and relic pillar.',
    },
    {
      id: 'orchid-valley',
      name: 'Orchid Valley',
      defaultPalette: 'orchid-twilight',
      defaultRunes: false,
      description: 'Dreamy magenta sky, silhouetted hillside tree, rolling meadows, and winding river.',
    },
    {
      id: 'saguaro-desert',
      name: 'Saguaro Desert',
      defaultPalette: 'sonoran-gold',
      defaultRunes: false,
      description: 'Ribbed saguaro silhouettes against a low desert sun, sweeping clouds, and warm horizon.',
    },
    {
      id: 'violet-ridge',
      name: 'Violet Ridge',
      defaultPalette: 'amethyst-sunset',
      defaultRunes: false,
      description: 'Orange-to-violet Bayer-dithered sky over jagged layered mountain ridges.',
    },
    {
      id: 'golden-bay',
      name: 'Golden Bay',
      defaultPalette: 'amber-coast',
      defaultRunes: false,
      description: 'Calm amber sea reflecting a golden sun beside a pine-crowned coastal headland.',
    },
    {
      id: 'winter-pines',
      name: 'Winter Pines',
      defaultPalette: 'frost-slate',
      defaultRunes: false,
      description: 'Snow-dusted firs along frost-blue hillsides above a dark winter thaw.',
    },
  ];

  const BIOME_MAP = Object.fromEntries(BIOMES.map(b => [b.id, b]));

  // ---------------------------------------------------------------------------
  // 1. COASTAL CLIFFS (Panel 1 inspired)
  // ---------------------------------------------------------------------------
  function renderCoastalCliffs(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.35);
    const mx = x => (flip ? W - 1 - x : x);
    const horizonY = Math.round(H * rng.range(0.66, 0.72));
    const haze = opts.haze;

    // Night-to-mist sky: deep dark top dithering down to olive haze at horizon
    surf.fillSky((nx, ny) => {
      const t = clamp((ny - 0.22 + (1 - haze) * 0.08) / 0.48, 0, 1);
      const mistWave = noise.fbm2D(nx * 3.5, ny * 2.5, 3) * 0.14;
      return clamp(Math.pow(t, 1.45) * 0.54 + mistWave * t, 0, 0.56);
    });

    // Shooting star in upper corner opposite the left cliff
    const starX = mx(Math.round(W * rng.range(0.76, 0.88)));
    const starY = Math.round(H * rng.range(0.08, 0.16));
    surf.drawShootingStar(starX, starY, rng.int(7, 11), flip ? Math.PI * 0.25 : Math.PI * 0.75, opts.maxIdx);

    // Glowing cove water on the lower left side
    for (let y = horizonY; y < H; y++) {
      const ny = (y - horizonY) / Math.max(1, H - horizonY);
      for (let x = 0; x < W; x++) {
        const rip = noise.noise2D(x * 0.09, y * 0.45);
        let v = lerp(0.96, 0.78, ny * 0.6) + (rip - 0.5) * 0.24;
        if (rip < 0.28 && (y % 2 === 0)) v -= 0.35;
        surf.setTone(mx(x), y, v);
      }
    }

    // Distant left sea-stack / steep cliff silhouette
    const leftPeakW = W * rng.range(0.22, 0.30);
    for (let x = 0; x < W * 0.42; x++) {
      const u = x / leftPeakW;
      const ridge =
        horizonY -
        H * Math.max(0, 1 - Math.pow(u, 1.65)) * rng.range(0.32, 0.38) -
        noise.fbm1D(x * 0.07 + 3.1, 3) * 10;
      const rY = Math.round(ridge);
      for (let y = rY; y < horizonY + 2; y++) {
        if (y < 0 || y >= H) continue;
        const depth = (y - rY) / Math.max(1, horizonY - rY);
        const crag = noise.ridged2D(x * 0.08, y * 0.1, 3);
        const litEdge = y - rY < 2 ? 0.55 : 0;
        const val = clamp(lerp(0.18, 0.42, depth) + (crag - 0.5) * 0.28 + litEdge, 0.02, 0.62);
        surf.setTone(mx(x), y, val);
      }
    }

    // Hero dramatic stepped coastal cliffs on right side with 3 staggered sunlit promontories
    const cliffStartX = W * rng.range(0.32, 0.40);
    // Paint 3 overlapping rocky promontory tiers from top-back to bottom-front
    const promontories = [
      {
        xStart: W * 0.52,
        yTop: H * rng.range(0.28, 0.34),
        yBot: H * 0.72,
        capDepth: 15,
        seed: 2.1,
      },
      {
        xStart: W * 0.38,
        yTop: H * rng.range(0.51, 0.56),
        yBot: H * 0.88,
        capDepth: 11,
        seed: 8.7,
      },
      {
        xStart: W * 0.24,
        yTop: H * rng.range(0.70, 0.75),
        yBot: H + 2,
        capDepth: 10,
        seed: 15.3,
      },
    ];

    for (let pi = 0; pi < promontories.length; pi++) {
      const pr = promontories[pi];
      for (let x = Math.floor(pr.xStart); x < W; x++) {
        const u = clamp((x - pr.xStart) / Math.max(1, W - pr.xStart), 0, 1);
        // Smooth organic domed cliff crown sloping gently down toward the left tip
        const arch = Math.pow(u, 0.52);
        const ridge =
          lerp(pr.yTop + 26, pr.yTop, arch) +
          (noise.fbm1D(x * 0.045 + pr.seed, 3) - 0.5) * 11;
        const topY = Math.round(ridge);

        for (let y = Math.max(0, topY); y < Math.min(H, Math.round(pr.yBot)); y++) {
          const depth = y - topY;
          // Left cliff overhang tapers inward organically
          const edgeNoise = (noise.fbm1D(y * 0.09 + pr.seed, 3) - 0.5) * 14;
          const leftBound = pr.xStart + Math.max(0, 10 - depth * 0.4) + edgeNoise;
          if (x < leftBound) continue;

          const rock = noise.fbm2D(x * 0.09 + pr.seed, y * 0.11, 3);
          const cap = pr.capDepth * (0.65 + 0.55 * arch) + (rock - 0.5) * 6;
          let val;
          if (depth < cap) {
            // Sunlit glowing orange crown dithering smoothly down into warm olive
            const tCap = depth / Math.max(1, cap);
            val = lerp(0.99, 0.44, Math.pow(tCap, 1.15)) + (rock - 0.5) * 0.22;
          } else if (depth < cap + 9) {
            // Crisp dark undercut shadow directly beneath the lit cliff terrace!
            val = lerp(0.02, 0.18, rock * 0.7);
          } else {
            // Craggy olive & deep slate cliff wall below
            val = lerp(0.06, 0.46, clamp(rock * 1.1 - 0.1, 0, 1));
          }
          if (pi === 2 && y > H * 0.85) {
            val *= lerp(1.0, 0.45, (y - H * 0.85) / (H * 0.15));
          }
          surf.setTone(mx(x), y, val);
        }
      }
    }

    // Optional ancient rune stele on the upper-left edge
    if (opts.runes) {
      const px = flip ? W - 11 : 4;
      const py = Math.round(H * 0.06);
      surf.drawRunePillar(px, py, 7, Math.round(H * 0.28), rng, {
        bgIdx: 0,
        glyphTone: 0.52,
        borderTone: 0.54,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. SUNSET CANYON (Panel 2 inspired)
  // ---------------------------------------------------------------------------
  function renderSunsetCanyon(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const horizonY = Math.round(H * rng.range(0.39, 0.45));
    const haze = opts.haze;

    // Vibrant glowing orange twilight sky
    surf.fillSky((nx, ny) => {
      const topGlow = lerp(0.98, 0.88, ny);
      const cornerDither = Math.max(0, 1 - Math.hypot(nx * 1.6, ny * 2.2)) * (0.28 + haze * 0.18);
      return clamp(topGlow - cornerDither, 0.5, 1.0);
    });

    // Dramatic dark-olive floating cloud bank across mid-upper sky
    surf.drawCloudBank(noise, {
      yMin: H * 0.08,
      yMax: H * 0.34,
      xMin: W * rng.range(0.10, 0.22),
      xMax: W * rng.range(0.88, 1.04),
      scaleX: 0.042,
      scaleY: 0.095,
      threshold: 0.46,
      baseTone: 0.44,
      rimTone: 0.72,
      lightFromBottom: true,
      softness: 0.11,
      seedOffX: rng.range(0, 30),
      seedOffY: rng.range(0, 30),
    });

    // Distant dark mesa / horizon ridge
    const mesaH = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const bump = noise.fbm1D(x * 0.045 + 1.7, 3) * 10;
      mesaH[x] = horizonY - bump;
      for (let y = Math.round(mesaH[x]); y < H; y++) {
        const ny = (y - horizonY) / Math.max(1, H - horizonY);
        if (y < horizonY + 11) {
          // Crisp dark horizon band
          surf.setTone(x, y, 0.03);
        } else {
          // Canyon floor slopes in olive & dark shadows
          const slope = noise.fbm2D(x * 0.07, y * 0.11, 3);
          const v = lerp(0.36, 0.16, ny) + (slope - 0.5) * 0.38;
          surf.setTone(x, y, v);
        }
      }
    }

    // Winding glowing sunset canyon river curving cleanly from mid-left to lower-right,
    // plus a second glowing foreground creek bend at the bottom
    const riverStartX = W * rng.range(0.16, 0.30);
    const riverEndX = W * rng.range(0.84, 0.98);
    const meanderAmp = W * rng.range(0.08, 0.16);
    for (let y = horizonY + 10; y < H; y++) {
      const t = (y - (horizonY + 10)) / Math.max(1, H - (horizonY + 10));
      const cx = lerp(riverStartX, riverEndX, Math.pow(t, 0.85)) + Math.sin(t * Math.PI * 1.4) * meanderAmp;
      const halfW = lerp(4, W * 0.22, Math.pow(t, 0.78));

      for (let x = 0; x < W; x++) {
        const dist = Math.abs(x - cx) / Math.max(1, halfW);
        if (dist < 1.35) {
          const rip = noise.noise2D(x * 0.12, y * 0.45);
          if (dist < 0.85) {
            const centerGlow = lerp(0.98, 0.62, dist / 0.85) + (rip - 0.5) * 0.24;
            surf.setTone(x, y, centerGlow);
          } else {
            const bank = lerp(0.65, 0.24, (dist - 0.85) / 0.5) + (rip - 0.5) * 0.20;
            surf.blendTone(x, y, bank, 0.85);
          }
        }
      }
    }

    // Dramatic foreground dark silhouette stone arch / canyon pillar + sloping foreground bank
    const pillarX = W * rng.range(0.18, 0.29);
    const pillarW = W * rng.range(0.10, 0.14);
    const archTop = horizonY + 4;
    const archBottom = H * rng.range(0.75, 0.81);

    for (let y = Math.round(archTop); y < H; y++) {
      const ty = (y - archTop) / Math.max(1, archBottom - archTop);
      const wobble = (noise.noise1D(y * 0.12) - 0.5) * 4;
      const wHalf = pillarW * lerp(0.85, 1.32, clamp(ty, 0, 1));
      for (let x = 0; x < W; x++) {
        const inPillar = y < archBottom && Math.abs(x - (pillarX + wobble)) < wHalf;
        const moundFade = clamp((x - W * 0.58) / (W * 0.36), 0, 1);
        const moundY =
          archBottom -
          Math.cos(clamp((x - pillarX * 1.15) / (W * 0.68), -1, 1) * Math.PI * 0.5) * 14 +
          moundFade * moundFade * 26 +
          noise.fbm1D(x * 0.07, 2) * 7;
        const inMound = y > moundY;
        const ledgeEnd = W * 0.72 + (noise.fbm1D(y * 0.2, 2) - 0.5) * 16;
        const ledgeBot = archTop + 8 + noise.fbm1D(x * 0.08, 2) * 5;
        const inLedge = y < ledgeBot && x < ledgeEnd;

        if (inPillar || inLedge) {
          surf.setHard(x, y, 0);
        } else if (inMound) {
          const depth = (y - moundY) / Math.max(1, H - moundY);
          const grassTex = noise.fbm2D(x * 0.14, y * 0.18, 3);
          surf.setTone(x, y, lerp(0.03, 0.34, Math.pow(depth, 1.35) * grassTex));
        }
      }
    }

    // Smooth curved glowing foreground stream pool near bottom-left/center (like Panel 2!)
    for (let y = Math.round(H * 0.88); y < H; y++) {
      const t = (y - H * 0.88) / Math.max(1, H * 0.12);
      const poolCenter = W * lerp(0.46, 0.24, t) + Math.sin(t * 4.2) * 8;
      const poolHalfW = W * lerp(0.18, 0.30, Math.sin(t * Math.PI * 0.85));
      for (let x = 0; x < W; x++) {
        const u = Math.abs(x - poolCenter) / Math.max(1, poolHalfW);
        if (u < 1.0) {
          const rip = noise.noise2D(x * 0.14, y * 0.55);
          const v = lerp(0.98, 0.45, Math.pow(u, 1.1)) + (rip - 0.5) * 0.22;
          if (v > 0.35) surf.setTone(x, y, v);
        }
      }
    }

    // Foreground reeds/grass on lower left
    surf.drawReeds(2, W * 0.62, H - 1, 20, rng, { minH: 4, maxH: 12, lean: 0.22 });
  }

  // ---------------------------------------------------------------------------
  // 3. MOONLIT DOME (Panel 3 inspired - Yosemite Half-Dome night)
  // ---------------------------------------------------------------------------
  function renderMoonlitDome(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.35);
    const mx = x => (flip ? W - 1 - x : x);
    const lakeY = Math.round(H * rng.range(0.68, 0.74));
    const haze = opts.haze;

    // Deep starry night sky dithering softly toward misty olive glow near valley
    surf.fillSky((nx, ny) => {
      const grad = Math.pow(clamp(ny / 0.72, 0, 1), 1.6) * (0.44 + haze * 0.14);
      const glow = Math.max(0, 1 - Math.hypot((nx - (flip ? 0.65 : 0.35)) * 1.4, (ny - 0.62) * 1.8)) * 0.22;
      return clamp(grad + glow, 0, 0.56);
    });
    surf.drawStars(rng, 22, lakeY * 0.55, 0.68, opts.maxIdx);

    // Distant left mountain shoulder in muted olive
    for (let x = 0; x < W * 0.58; x++) {
      const u = x / (W * 0.58);
      const crest = lakeY - Math.sin(u * Math.PI) * H * 0.20 - noise.fbm1D(x * 0.06, 3) * 8;
      for (let y = Math.round(crest); y < lakeY; y++) {
        const d = (y - crest) / Math.max(1, lakeY - crest);
        surf.setTone(mx(x), y, lerp(0.46, 0.24, d));
      }
    }

    // Massive towering granite monolith / dome on the right-center
    const domeLeftX = W * rng.range(0.24, 0.32);
    const domePeakX = W * rng.range(0.66, 0.80);
    const domeTopY = H * rng.range(0.05, 0.11);

    for (let x = Math.floor(domeLeftX); x < W; x++) {
      const u = clamp((x - domeLeftX) / Math.max(1, W - domeLeftX), 0, 1);
      // Iconic steep left shoulder sweeping up to broad rounded granite crown
      let profile;
      if (x < domePeakX) {
        const t = (x - domeLeftX) / Math.max(1, domePeakX - domeLeftX);
        profile = lerp(lakeY - 6, domeTopY, Math.pow(t, 0.58));
      } else {
        const t = (x - domePeakX) / Math.max(1, W - domePeakX);
        profile = lerp(domeTopY, domeTopY + H * 0.08, t * t);
      }
      profile += (noise.ridged1D(x * 0.06 + 5.2, 3) - 0.5) * 10;
      const topY = Math.round(profile);

      for (let y = Math.max(0, topY); y < lakeY; y++) {
        // Moonlit left face glows warm sand/gold, right face drops to olive & shadow
        const faceT = clamp((x - domeLeftX) / Math.max(1, W * 0.58), 0, 1);
        const vertT = clamp((y - topY) / Math.max(1, lakeY - topY), 0, 1);
        const striation = noise.ridged2D(x * 0.11 + y * 0.03, y * 0.07, 3);
        const litSlope = Math.pow(1 - faceT, 0.72) * lerp(0.95, 0.72, vertT);
        let val = lerp(0.32, 0.96, litSlope) + (striation - 0.5) * 0.26;
        // Bright glowing valley mist hugging the foot of the dome
        if (vertT > 0.75 && faceT < 0.45) {
          val = Math.max(val, lerp(val, 0.98, (vertT - 0.75) / 0.25));
        }
        surf.setTone(mx(x), y, val);
      }
    }

    // Midground dark forested hillside & silhouette pine grove on right slope
    const ridgeYArr = new Int32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const hill =
        lakeY -
        Math.pow(clamp((u - 0.25) / 0.75, 0, 1), 1.35) * H * 0.18 -
        noise.fbm1D(x * 0.08 + 14.1, 3) * 6;
      ridgeYArr[x] = Math.round(hill);
      for (let y = ridgeYArr[x]; y < lakeY; y++) {
        const depth = (y - ridgeYArr[x]) / Math.max(1, lakeY - ridgeYArr[x]);
        surf.setTone(mx(x), y, lerp(0.06, 0.44, Math.pow(depth, 0.8)));
      }
    }

    // Tall pine silhouettes standing along the right ridge
    const pineCount = rng.int(5, 8);
    for (let i = 0; i < pineCount; i++) {
      const px = Math.round(W * rng.range(0.56, 0.95));
      const py = ridgeYArr[clamp(px, 0, W - 1)] + 2;
      const ph = rng.range(18, 36);
      const pw = ph * rng.range(0.34, 0.46);
      surf.drawPineTree(mx(px), py, ph, pw, rng, {
        shadowTone: 0.04,
        midTone: 0.36,
        lightTone: 0.62,
        lightDir: flip ? 1 : -1,
        hardTrunk: true,
      });
    }

    // Misty dark lake with rippled olive/slate reflection below
    for (let y = lakeY; y < H; y++) {
      const ny = (y - lakeY) / Math.max(1, H - lakeY);
      for (let x = 0; x < W; x++) {
        const wave = noise.fbm2D(x * 0.08, y * 0.32, 3);
        const reflectGlow = Math.max(0, 1 - Math.abs(x / W - 0.32) * 2.2) * (1 - ny * 0.65);
        let v = lerp(0.46, 0.16, ny) + (wave - 0.5) * 0.38 + reflectGlow * 0.16;
        if (wave < 0.38) v *= 0.35;
        surf.setTone(mx(x), y, v);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. RUNE MONOLITH (Panel 4 inspired - Sage Relic)
  // ---------------------------------------------------------------------------
  function renderRuneMonolith(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const sunElev = opts.sunElevation;
    const haze = opts.haze;

    // Clean solid sage-green sky (distant peaks dither softly into it)
    surf.fillSky(() => 1.0);

    // Small dark olive moon disk in upper sky
    const moonX = W * rng.range(0.55, 0.72);
    const moonY = H * lerp(0.24, 0.09, sunElev);
    surf.drawDisc(moonX, moonY, rng.range(3.2, 4.6), 0.46, -1);

    // Distant misty twin peaks in background (dithered gently into sky)
    for (let p = 0; p < 2; p++) {
      const peakX = p === 0 ? W * rng.range(0.16, 0.28) : W * rng.range(0.72, 0.86);
      const peakY = H * rng.range(0.25, 0.38);
      const halfSpan = W * rng.range(0.26, 0.38);
      for (let x = 0; x < W; x++) {
        const u = Math.abs(x - peakX) / halfSpan;
        if (u > 1.2) continue;
        const yCrest = peakY + Math.pow(u, 1.15) * (H * 0.36) + (noise.fbm1D(x * 0.09 + p * 7, 3) - 0.5) * 7;
        for (let y = Math.round(yCrest); y < H; y++) {
          const depth = clamp((y - yCrest) / (H * 0.25), 0, 1);
          // Fade softly down into atmospheric mist
          const val = lerp(0.52, 0.94, Math.pow(depth, 0.75) * (0.6 + haze * 0.4));
          surf.blendTone(x, y, val, 1 - depth * 0.75);
        }
      }
    }

    // Hero jagged central spire + flanking rock crags
    const mainX = W * rng.range(0.36, 0.48);
    const mainTop = H * rng.range(0.18, 0.26);
    const mainBaseHalfW = W * rng.range(0.30, 0.38);

    const crags = [
      { cx: mainX, top: mainTop, w: mainBaseHalfW, lean: rng.range(-0.12, 0.12), seed: 1.3 },
      { cx: W * rng.range(0.08, 0.16), top: H * rng.range(0.60, 0.68), w: W * 0.16, lean: 0.05, seed: 8.7 },
      { cx: W * rng.range(0.72, 0.82), top: H * rng.range(0.54, 0.64), w: W * 0.18, lean: -0.05, seed: 15.2 },
    ];

    const spireMask = new Uint8Array(W * H);

    for (const c of crags) {
      for (let y = Math.max(0, Math.floor(c.top)); y < H; y++) {
        const ty = (y - c.top) / Math.max(1, H - c.top);
        const center = c.cx + c.lean * ty * W * 0.3 + (noise.fbm1D(y * 0.08 + c.seed, 3) - 0.5) * 7;
        const halfW = c.w * Math.pow(ty, 0.68) + (noise.ridged1D(y * 0.12 + c.seed, 2) - 0.5) * 6;
        const x0 = Math.max(0, Math.round(center - halfW));
        const x1 = Math.min(W - 1, Math.round(center + halfW));

        for (let x = x0; x <= x1; x++) {
          const u = (x - center) / Math.max(1, halfW); // -1..1
          const cragTex = noise.ridged2D(x * 0.12 + c.seed, y * 0.10, 4);
          // Central vertical ridge line catches olive highlights, lower face darkens so runes pop
          const ridgeLight = 1 - Math.abs(u + 0.15);
          let val = lerp(0.03, 0.48, clamp(ridgeLight * 0.58 + cragTex * 0.48 - 0.28, 0, 1));
          if (ty > 0.45) val *= lerp(1.0, 0.42, (ty - 0.45) / 0.55);
          surf.setTone(x, y, val);
          if (c === crags[0] && Math.abs(u) < 0.72 && ty > 0.35) {
            spireMask[y * W + x] = 1;
          }
        }
      }
    }

    // Carved mystic rock runes across lower face of monolith + tall glyph pillar
    if (opts.runes) {
      surf.drawRockRunes(
        Math.round(mainX - mainBaseHalfW * 0.6),
        Math.round(mainX + mainBaseHalfW * 0.6),
        Math.round(H * 0.52),
        Math.round(H * 0.90),
        (x, y) => x >= 0 && x < W && y >= 0 && y < H && spireMask[y * W + x] === 1,
        rng,
        0.58
      );
      surf.drawRunePillar(W - 12, Math.round(H * 0.63), 8, Math.round(H * 0.34), rng, {
        bgIdx: 0,
        glyphTone: 0.55,
        borderTone: 0.56,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. ORCHID VALLEY (Panel 5 inspired - Magenta Twilight)
  // ---------------------------------------------------------------------------
  function renderOrchidValley(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.4);
    const mx = x => (flip ? W - 1 - x : x);
    const sunElev = opts.sunElevation;
    const haze = opts.haze;

    // Luminous orchid-pink twilight sky dithering softly from subtle olive top into rich pink
    surf.fillSky((nx, ny) => {
      const topFade = lerp(0.76 - haze * 0.06, 0.98, clamp(ny / 0.34, 0, 1));
      return clamp(topFade, 0.55, 1.0);
    });

    // Dark olive moon disk framed cleanly in upper sky above the far ridge
    const moonX = mx(W * rng.range(0.70, 0.82));
    const moonY = H * lerp(0.14, 0.07, sunElev);
    surf.drawDisc(moonX, moonY, rng.range(4.2, 5.4), 0.45, -1);

    // Far crisp dark mountain range across upper third
    const farBaseY = H * 0.25;
    for (let x = 0; x < W; x++) {
      const ridge = farBaseY - noise.ridged1D(x * 0.042 + 2.1, 3) * 14 + Math.sin(x * 0.05) * 4;
      for (let y = Math.round(ridge); y < H; y++) {
        if (y < farBaseY + 12) {
          surf.setTone(mx(x), y, y - ridge < 5 ? 0.04 : 0.42);
        }
      }
    }

    // Glowing pink misty valley basin nestled below the far ridge
    const mistTop = H * 0.30;
    const mistBot = H * 0.54;
    for (let x = 0; x < W; x++) {
      const topCurve = mistTop + Math.sin(x * 0.065 + 0.5) * 6 + noise.fbm1D(x * 0.05, 2) * 5;
      for (let y = Math.round(topCurve); y < Math.round(mistBot); y++) {
        const d = (y - topCurve) / Math.max(1, mistBot - topCurve);
        surf.setTone(mx(x), y, lerp(0.98, 0.72, d * 0.5));
      }
    }

    // Layered rolling olive hills sweeping down from right and left
    const hillLayers = [
      { yBase: H * 0.46, slopeDir: -1, amp: 18, baseTone: 0.34, darkCrest: true, seed: 4.1 },
      { yBase: H * 0.58, slopeDir: 1, amp: 14, baseTone: 0.44, darkCrest: false, seed: 9.8 },
      { yBase: H * 0.70, slopeDir: -0.6, amp: 11, baseTone: 0.38, darkCrest: false, seed: 16.4 },
    ];

    const treeHillY = new Int32Array(W);
    for (let li = 0; li < hillLayers.length; li++) {
      const hl = hillLayers[li];
      for (let x = 0; x < W; x++) {
        const nx = x / W;
        const slope = hl.slopeDir * (nx - 0.5) * hl.amp * 1.4;
        const hillY = hl.yBase + slope + (noise.fbm1D(x * 0.035 + hl.seed, 3) - 0.5) * hl.amp;
        if (li === 1) treeHillY[x] = Math.round(hillY);
        for (let y = Math.round(hillY); y < H; y++) {
          const d = (y - hillY) / Math.max(1, H - hillY);
          const grass = noise.fbm2D(x * 0.14, y * 0.22, 3);
          let val;
          if (hl.darkCrest && y - hillY < 4) {
            val = 0.05;
          } else {
            val = lerp(hl.baseTone + 0.10, hl.baseTone - 0.16, d) + (grass - 0.5) * 0.26;
          }
          surf.setTone(mx(x), y, val);
        }
      }
    }

    // Winding orchid-glowing river curving from mid-right to lower-left foreground
    for (let y = Math.round(H * 0.56); y < H; y++) {
      const t = (y - H * 0.56) / Math.max(1, H * 0.44);
      const riverX =
        lerp(W * 0.56, W * 0.32, Math.pow(t, 0.85)) +
        Math.sin(t * Math.PI * 1.9 - 0.4) * W * 0.22;
      const halfW = lerp(1.5, W * 0.24, Math.pow(t, 1.05));
      for (let x = 0; x < W; x++) {
        const u = Math.abs(x - riverX) / Math.max(1, halfW);
        if (u < 1.2) {
          const rip = noise.noise2D(x * 0.15, y * 0.42);
          if (u < 0.85) {
            let v = lerp(0.98, 0.68, u / 0.85) + (rip - 0.5) * 0.24;
            if (rip < 0.28 && (y % 2 === 0)) v -= 0.32;
            surf.setTone(mx(x), y, v);
          } else {
            // Dark shoreline undercut
            surf.setTone(mx(x), y, lerp(0.06, 0.36, rip));
          }
        }
      }
    }

    // Iconic umbrella hillside tree standing on left-mid ridge
    const treeX = Math.round(W * rng.range(0.16, 0.28));
    const treeBase = treeHillY[clamp(treeX, 0, W - 1)] + 10;
    surf.drawUmbrellaTree(mx(treeX), treeBase, rng.range(26, 34), rng.range(28, 38), rng, {
      lean: flip ? -0.06 : 0.06,
      shadowTone: 0.03,
      midTone: 0.48,
      lightTone: 0.86,
      lightDir: flip ? -1 : 1,
    });

    // Foreground reeds & tall marsh grass in both bottom corners
    surf.drawReeds(mx(W * 0.58), mx(W * 0.96), H - 1, 22, rng, { minH: 8, maxH: 22, lean: -0.15 });
    surf.drawReeds(mx(2), mx(W * 0.22), H - 1, 14, rng, { minH: 5, maxH: 14, lean: 0.2 });
  }

  // ---------------------------------------------------------------------------
  // 6. SAGUARO DESERT (Panel 6 inspired - 4-color Sonoran Gold)
  // ---------------------------------------------------------------------------
  function renderSaguaroDesert(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.4);
    const mx = x => (flip ? W - 1 - x : x);
    const horizonY = Math.round(H * rng.range(0.84, 0.89));
    const sunElev = opts.sunElevation;
    const haze = opts.haze;

    // 4-color warm desert sunset sky: terracotta-amber top -> solid golden amber -> soft horizon
    surf.fillSky((nx, ny) => {
      const topGrad = lerp(0.42, 0.68, smoothstep(clamp(ny / 0.42, 0, 1)));
      const horizonBoost = Math.pow(clamp(ny / 0.86, 0, 1), 3.0) * (0.10 + haze * 0.08);
      return clamp(topGrad + horizonBoost, 0.35, 0.85);
    });

    // Sweeping pale peach sunlit desert cloud streaks across upper third
    for (let y = Math.round(H * 0.06); y < Math.round(H * 0.34); y++) {
      for (let x = 0; x < W; x++) {
        const nx = x / W;
        const sweepY = H * 0.24 - Math.sin(nx * Math.PI * 0.85) * H * 0.13;
        const dist = Math.abs(y - sweepY) / (H * 0.09);
        const wisp = noise.fbm2D(x * 0.055 + 4.1, y * 0.16, 4);
        if (dist < 1.3 && wisp > 0.44 + dist * 0.22) {
          const alpha = clamp((wisp - (0.44 + dist * 0.22)) / 0.24, 0, 1);
          surf.blendTone(mx(x), y, 0.96, alpha * 0.92);
        }
      }
    }

    // Large glowing pale-peach setting sun dipping behind the right horizon
    const sunX = W * rng.range(0.73, 0.84);
    const sunR = rng.range(10.5, 13.5);
    const sunY = horizonY - sunR * lerp(0.15, 0.85, sunElev);
    surf.drawDisc(mx(sunX), sunY, sunR, 1.0, opts.maxIdx, sunR * 1.9, 0.16);

    // Flat distant shimmer sea / desert playa right below horizon
    for (let y = horizonY; y < H; y++) {
      const ny = (y - horizonY) / Math.max(1, H - horizonY);
      for (let x = 0; x < W; x++) {
        const rip = noise.noise2D(x * 0.14, y * 0.6);
        let v = lerp(0.18, 0.04, ny);
        const sunDist = Math.abs(x - sunX);
        if (sunDist < sunR * 1.5 && rip > 0.38) {
          const col = 1 - sunDist / (sunR * 1.5);
          v = lerp(v, 0.92, col * (1 - ny * 0.6));
        } else if (rip > 0.62 && (y % 2 === 0)) {
          v = Math.max(v, 0.48);
        }
        surf.setTone(mx(x), y, v);
      }
    }

    // Rocky sloping desert bluff in foreground (left-to-right descending)
    const groundY = new Int32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const bluff =
        horizonY -
        Math.pow(clamp(1 - u / 0.88, 0, 1), 1.45) * H * 0.14 -
        noise.ridged1D(x * 0.09 + 2.3, 3) * 6;
      groundY[x] = Math.round(bluff);
      for (let y = groundY[x]; y < H; y++) {
        const d = (y - groundY[x]) / Math.max(1, H - groundY[x]);
        const rock = noise.fbm2D(x * 0.15, y * 0.2, 3);
        const val = lerp(0.46, 0.06, Math.pow(d, 0.72)) + (rock - 0.5) * 0.26;
        surf.setTone(mx(x), y, val);
      }
    }

    // Iconic ribbed Saguaro cacti (hero tall one + 2 supporting saguaros of varying depth)
    const c1x = Math.round(W * rng.range(0.22, 0.30));
    const c2x = Math.round(W * rng.range(0.36, 0.46));
    const c3x = Math.round(W * rng.range(0.09, 0.16));

    // Distant mid-tone saguaro first
    surf.drawSaguaro(mx(c2x), groundY[c2x] + 6, rng.range(42, 54), rng.range(2.2, 2.8), rng, {
      shadowTone: 0.28,
      midTone: 0.42,
      lightTone: 0.56,
      lightDir: flip ? -1 : 1,
    });
    // Small left saguaro
    surf.drawSaguaro(mx(c3x), groundY[c3x] + 4, rng.range(18, 26), rng.range(1.5, 2.0), rng, {
      shadowTone: 0.22,
      midTone: 0.44,
      lightTone: 0.62,
      lightDir: flip ? -1 : 1,
    });
    // Hero foreground saguaro
    surf.drawSaguaro(mx(c1x), groundY[c1x] + 10, rng.range(64, 78), rng.range(2.9, 3.6), rng, {
      shadowTone: 0.03,
      midTone: 0.36,
      lightTone: 0.68,
      lightDir: flip ? -1 : 1,
    });

    // Desert scrub & thorny foreground silhouettes along bluff
    surf.drawReeds(mx(2), mx(W * 0.72), H - 1, 20, rng, { minH: 4, maxH: 12, lean: 0.15 });
  }

  // ---------------------------------------------------------------------------
  // 7. VIOLET RIDGE (Panel 7 inspired - Amethyst Sunset)
  // ---------------------------------------------------------------------------
  function renderVioletRidge(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const sunElev = opts.sunElevation;
    const haze = opts.haze;

    // Classic violet-to-orange Bayer-dithered sunset gradient!
    surf.fillSky((nx, ny) => {
      const t = clamp(ny / 0.58, 0, 1);
      // Starts around 0.46 (violet) at top, smoothly sweeps through checkerboard to 0.98 (orange) at horizon
      return lerp(0.46 - haze * 0.06, 0.99, Math.pow(t, 0.92));
    });

    // Crisp glowing orange sun disk hovering in the dithered sky
    const sunX = W * rng.range(0.24, 0.42);
    const sunY = H * lerp(0.26, 0.12, sunElev);
    const sunR = rng.range(6.8, 8.8);
    surf.drawDisc(sunX, sunY, sunR, 1.0, opts.maxIdx, sunR * 2.2, 0.08);

    // Subtle sunlit horizontal sunset wisps near sun height
    surf.drawCloudBank(noise, {
      yMin: sunY - 4,
      yMax: sunY + 14,
      xMin: W * 0.48,
      xMax: W * 1.02,
      scaleX: 0.04,
      scaleY: 0.18,
      threshold: 0.54,
      baseTone: 0.92,
      rimTone: 0.99,
      lightFromBottom: true,
      softness: 0.18,
      seedOffX: rng.range(0, 20),
      seedOffY: rng.range(0, 20),
    });

    // 4 overlapping sweeping diagonal purple mountain ranges with sunset rim lighting
    const ranges = [
      { baseY: H * 0.56, amp: 14, freq: 0.032, tilt: 6, lit: 0.72, dark: 0.46, seed: 2.1 },
      { baseY: H * 0.64, amp: 20, freq: 0.036, tilt: -18, lit: 0.54, dark: 0.16, seed: 7.4 },
      { baseY: H * 0.74, amp: 22, freq: 0.038, tilt: -22, lit: 0.48, dark: 0.04, seed: 13.8 },
      { baseY: H * 0.87, amp: 15, freq: 0.042, tilt: 12, lit: 0.48, dark: 0.04, seed: 21.3 },
    ];

    for (let ri = 0; ri < ranges.length; ri++) {
      const r = ranges[ri];
      const heights = new Float32Array(W);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        heights[x] =
          r.baseY +
          (u - 0.5) * r.tilt -
          noise.fbm1D(x * r.freq + r.seed, 4) * r.amp;
      }

      for (let x = 0; x < W; x++) {
        const crest = Math.round(heights[x]);
        for (let y = Math.max(0, crest); y < H; y++) {
          const depth = y - crest;
          const dNorm = clamp(depth / (H * 0.16), 0, 1);
          // Diagonal mountain spur shading (sweeps down-left from peaks like real ridges!)
          const spur = noise.fbm2D(x * 0.045 + y * 0.045 + r.seed, y * 0.06, 3);
          const ridgeBand = clamp((1 - dNorm) * 0.52 + (spur - 0.38) * 0.95, 0, 1);
          let val = lerp(r.dark, r.lit, Math.pow(ridgeBand, 1.25));

          // Crisp sunlit orange-violet rim glow along top-most crests of distant ridges
          if (ri === 0 && depth < 3) {
            val = lerp(0.84, 0.56, depth / 3);
          } else if (ri === 1 && depth < 2) {
            val = Math.max(val, 0.58);
          }
          // Subtle wavy sunset valley ribbon peeking between foreground ridges
          if (ri === 2 && x > W * 0.30 && x < W * 0.95) {
            const ribbonY = H * 0.80 + Math.sin(x * 0.09) * 2.5 + noise.noise1D(x * 0.08) * 3;
            const band = 1 - Math.abs(y - ribbonY) / 2.2;
            const glint = noise.noise2D(x * 0.14, y * 0.45);
            if (band > 0.25 && glint > 0.48) val = lerp(0.62, 0.96, band);
          }
          surf.setTone(x, y, val);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. GOLDEN BAY (Panel 8 inspired - Amber Coast)
  // ---------------------------------------------------------------------------
  function renderGoldenBay(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.4);
    const mx = x => (flip ? W - 1 - x : x);
    const horizonY = Math.round(H * rng.range(0.56, 0.62));
    const sunElev = opts.sunElevation;
    const haze = opts.haze;

    // Serene golden dusk sky: olive top smoothly Bayer-dithering into radiant amber horizon
    surf.fillSky((nx, ny) => {
      const t = clamp((ny - 0.14) / (0.45), 0, 1);
      return lerp(0.46 - haze * 0.04, 0.98, Math.pow(t, 1.05));
    });

    // Crisp glowing golden sun in upper right sky
    const sunX = W * rng.range(0.68, 0.80);
    const sunY = H * lerp(0.24, 0.12, sunElev);
    const sunR = rng.range(7.2, 9.2);
    surf.drawDisc(mx(sunX), sunY, sunR, 1.0, opts.maxIdx, sunR * 2.0, 0.08);

    // Delicate wispy cloud near left horizon sky
    surf.drawCloudBank(noise, {
      yMin: sunY - 2,
      yMax: sunY + 8,
      xMin: W * 0.06,
      xMax: W * 0.36,
      scaleX: 0.07,
      scaleY: 0.24,
      threshold: 0.56,
      baseTone: 0.88,
      rimTone: 0.99,
      lightFromBottom: true,
      softness: 0.14,
      seedOffX: rng.range(0, 20),
      seedOffY: rng.range(0, 20),
    });

    // Calm shimmering ocean bay with vertical sun reflection column!
    surf.drawWater(horizonY, {
      sunX: mx(sunX),
      shimmerStrength: 0.92,
      shimmerWidth: 7.5,
      baseDark: 0.44,
      baseLight: 0.84,
      horizonGlow: 0.52,
      noise,
      ripples: true,
    });

    // Rocky coastal headland jutting in from the left + sandy cove curves
    const headBaseY = horizonY + 8;
    const headProfile = new Int32Array(W);
    for (let x = 0; x < W * 0.56; x++) {
      const u = x / (W * 0.56);
      const bluff =
        headBaseY -
        Math.pow(1 - u, 1.4) * H * 0.13 -
        noise.fbm1D(x * 0.09 + 3.1, 3) * 7;
      headProfile[x] = Math.round(bluff);
      const bottomEdge =
        headBaseY +
        Math.pow(1 - u, 1.1) * 14 +
        (noise.fbm1D(x * 0.12 + 8.4, 2) - 0.5) * 6;
      for (let y = headProfile[x]; y <= Math.round(bottomEdge); y++) {
        if (y < 0 || y >= H) continue;
        // Crisp dark rocky silhouette headland
        surf.setHard(mx(x), y, 0);
      }
    }

    // Windswept coastal pines / bonsai-like trees perched on the headland!
    const treeSpecs = [
      { x: W * 0.07, h: 16, w: 18 },
      { x: W * 0.21, h: 12, w: 14 },
      { x: W * 0.34, h: 10, w: 12 },
    ];
    for (const ts of treeSpecs) {
      const tx = Math.round(ts.x);
      const ty = headProfile[clamp(tx, 0, Math.floor(W * 0.55))] + 2;
      surf.drawUmbrellaTree(mx(tx), ty, ts.h, ts.w, rng, {
        lean: flip ? -0.14 : 0.14,
        shadowTone: 0.03,
        midTone: 0.42,
        lightTone: 0.65,
        lightDir: flip ? -1 : 1,
      });
    }

    // Lower foreground rocky coves & glowing sandy beach curve framing the bottom
    for (let y = Math.round(H * 0.72); y < H; y++) {
      const t = (y - H * 0.72) / Math.max(1, H * 0.28);
      const shoreX = W * lerp(0.18, 0.56, Math.pow(t, 0.85)) + Math.sin(t * 5.2) * 9;
      for (let x = 0; x < W; x++) {
        if (x < shoreX - 10) {
          // Dark foreground rocky shore
          surf.setTone(mx(x), y, 0.04 + noise.noise2D(x * 0.18, y * 0.18) * 0.16);
        } else if (x < shoreX) {
          // Glowing sunlit sand/foam rim
          const foam = (x - (shoreX - 10)) / 10;
          surf.setTone(mx(x), y, lerp(0.55, 0.96, foam));
        }
        // Subtle rocky point on opposite bottom corner
        const rightRock = W * lerp(1.04, 0.78, Math.pow(t, 1.3));
        if (x > rightRock) {
          surf.setTone(mx(x), y, 0.06 + noise.noise2D(x * 0.2, y * 0.2) * 0.12);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 9. WINTER PINES (Panel 9 inspired - Frost Slate)
  // ---------------------------------------------------------------------------
  function renderWinterPines(surf, rng, noise, opts) {
    const { width: W, height: H } = surf;
    const flip = rng.chance(0.4);
    const mx = x => (flip ? W - 1 - x : x);
    const sunElev = opts.sunElevation;

    // Clean solid olive-slate winter twilight sky
    surf.fillSky(() => 0.50);

    // Tiny icy pale winter moon in upper sky
    const moonX = mx(W * rng.range(0.50, 0.62));
    const moonY = H * lerp(0.22, 0.10, sunElev);
    surf.drawDisc(moonX, moonY, rng.range(1.8, 2.5), 1.0, opts.maxIdx);

    // Distant snow-covered pine forest ridge on the right
    const farRidgeY = new Int32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      farRidgeY[x] = Math.round(H * lerp(0.50, 0.34, Math.pow(u, 0.9)) + noise.fbm1D(x * 0.07, 2) * 5);
    }

    // Distant snowy pine silhouettes on right horizon
    const bgTreeCount = rng.int(5, 7);
    for (let i = 0; i < bgTreeCount; i++) {
      const tx = Math.round(W * lerp(0.64, 0.98, i / Math.max(1, bgTreeCount - 1)) + rng.range(-3, 3));
      const ty = farRidgeY[clamp(tx, 0, W - 1)] + 6;
      surf.drawPineTree(mx(tx), ty, rng.range(20, 32), rng.range(12, 19), rng, {
        snowy: true,
        lightTone: 0.98,
        midTone: 0.50,
        shadowTone: 0.20,
        hardTrunk: false,
        layers: 7,
      });
    }

    // Sweeping snow-blanketed hillsides in icy frost-blue
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const hill1 = H * lerp(0.49, 0.33, Math.pow(u, 0.85)) + Math.sin(u * 4.5) * 3;
      const hill2 = H * lerp(0.64, 0.50, Math.pow(u, 1.05)) + noise.fbm1D(x * 0.05 + 6.1, 2) * 5;
      const creekTop = H * lerp(0.76, 0.84, u) + Math.sin(u * 7.2) * 4;

      for (let y = Math.round(hill1); y < H; y++) {
        const snowTex = noise.fbm2D(x * 0.08, y * 0.14, 3);
        if (y < hill2) {
          // Far snow slope with subtle dithered shadow near base
          const d = (y - hill1) / Math.max(1, hill2 - hill1);
          surf.setTone(mx(x), y, lerp(0.98, 0.72, d * 0.6) + (snowTex - 0.5) * 0.14);
        } else if (y < creekTop) {
          // Near bright snow bank with crisp shadow drift along crest
          const d = (y - hill2) / Math.max(1, creekTop - hill2);
          let v = lerp(0.98, 0.84, d) + (snowTex - 0.5) * 0.12;
          if (y - hill2 < 3 && snowTex < 0.55) v = 0.52;
          surf.setTone(mx(x), y, v);
        } else {
          // Dark thawing winter stream / pond at bottom with sparse icy glints
          const ny = (y - creekTop) / Math.max(1, H - creekTop);
          let v = lerp(0.44, 0.36, ny) + (snowTex - 0.5) * 0.18;
          if (snowTex > 0.74 && (y % 2 === 0)) v = 0.94;
          else if (snowTex < 0.25) v = 0.12;
          surf.setTone(mx(x), y, v);
        }
      }
    }

    // Hero tall snow-laden evergreen pine tree in left foreground!
    const heroX = Math.round(W * rng.range(0.18, 0.28));
    const heroBaseY = Math.round(H * rng.range(0.64, 0.70));
    surf.drawPineTree(mx(heroX), heroBaseY, rng.range(72, 86), rng.range(36, 46), rng, {
      snowy: true,
      trunkTone: 0.28,
      shadowTone: 0.06,
      midTone: 0.46,
      lightTone: 0.98,
      hardTrunk: false,
      layers: 15,
    });
  }

  const RENDERERS = {
    'coastal-cliffs': renderCoastalCliffs,
    'sunset-canyon': renderSunsetCanyon,
    'moonlit-dome': renderMoonlitDome,
    'rune-monolith': renderRuneMonolith,
    'orchid-valley': renderOrchidValley,
    'saguaro-desert': renderSaguaroDesert,
    'violet-ridge': renderVioletRidge,
    'golden-bay': renderGoldenBay,
    'winter-pines': renderWinterPines,
  };

  /**
   * Render a single procedural dithered landscape scene to RGBA pixels.
   */
  function renderScene(config = {}) {
    const biomeId = BIOME_MAP[config.biome] ? config.biome : BIOMES[0].id;
    const biomeMeta = BIOME_MAP[biomeId];
    const width = config.width || 120;
    const height = config.height || 152;
    const seed = config.seed != null ? config.seed : 101;
    const paletteRgb = palMod.getPalette(config.palette || biomeMeta.defaultPalette);

    const rng = createRNG(`${biomeId}:${seed}`);
    const noise = createNoise(`noise:${biomeId}:${seed}`);
    const surf = createSurface(width, height);

    const sceneOpts = {
      sunElevation: config.sunElevation != null ? clamp(config.sunElevation, 0, 1) : 0.5,
      haze: config.haze != null ? clamp(config.haze, 0, 1) : 0.5,
      runes: config.runes != null ? Boolean(config.runes) : biomeMeta.defaultRunes,
      maxIdx: paletteRgb.length - 1,
    };

    const fn = RENDERERS[biomeId];
    fn(surf, rng, noise, sceneOpts);

    const rgba = ditherMod.quantizeToRGBA(surf.tone, surf.override, width, height, paletteRgb, {
      ditherMode: config.ditherMode || 'bayer8',
      spread: config.spread != null ? config.spread : 1.0,
      contrast: config.contrast != null ? config.contrast : 1.0,
    });

    return { width, height, rgba, biome: biomeId, seed, paletteRgb };
  }

  /**
   * Render a 3x3 showcase poster matching the reference image layout.
   */
  function renderGrid(panelConfigs, options = {}) {
    const cols = 3;
    const rows = 3;
    const panelW = options.panelWidth || 120;
    const panelH = options.panelHeight || 152;
    const scale = options.scale || 4;
    const margin = options.margin != null ? options.margin : 4 * scale;
    const gutter = options.gutter != null ? options.gutter : 8 * scale;
    const bgRgb = palMod.hexToRgb(options.frameBg || palMod.FRAME_BG);

    const tileW = panelW * scale;
    const tileH = panelH * scale;
    const totalW = margin * 2 + cols * tileW + (cols - 1) * gutter;
    const totalH = margin * 2 + rows * tileH + (rows - 1) * gutter;
    const out = new Uint8ClampedArray(totalW * totalH * 4);

    // Fill dark matte background
    for (let i = 0; i < totalW * totalH; i++) {
      const o = i * 4;
      out[o] = bgRgb[0];
      out[o + 1] = bgRgb[1];
      out[o + 2] = bgRgb[2];
      out[o + 3] = 255;
    }

    for (let idx = 0; idx < 9; idx++) {
      const cfg = panelConfigs[idx] || { biome: BIOMES[idx].id, seed: 100 + idx };
      const rendered = renderScene({
        ...cfg,
        width: panelW,
        height: panelH,
        ditherMode: cfg.ditherMode || options.ditherMode || 'bayer8',
        spread: cfg.spread != null ? cfg.spread : options.spread,
        contrast: cfg.contrast != null ? cfg.contrast : options.contrast,
      });
      const up = ditherMod.upscaleRGBA(rendered.rgba, panelW, panelH, scale);
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const ox = margin + c * (tileW + gutter);
      const oy = margin + r * (tileH + gutter);

      for (let y = 0; y < tileH; y++) {
        const srcRow = y * tileW * 4;
        const dstRow = ((oy + y) * totalW + ox) * 4;
        out.set(up.subarray(srcRow, srcRow + tileW * 4), dstRow);
      }
    }

    return { width: totalW, height: totalH, rgba: out };
  }

  return { BIOMES, BIOME_MAP, renderScene, renderGrid };
});
