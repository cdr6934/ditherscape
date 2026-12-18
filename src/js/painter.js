(function (root, factory) {
  const rngMod = typeof module !== 'undefined' && module.exports
    ? require('./rng')
    : root.DitherScape.rng;
  const api = factory(rngMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.painter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rngMod) {
  'use strict';

  const { clamp, lerp, smoothstep } = rngMod;

  function createSurface(width, height) {
    const size = width * height;
    const tone = new Float32Array(size);
    const override = new Int8Array(size);
    override.fill(-1);

    function inBounds(x, y) {
      return x >= 0 && x < width && y >= 0 && y < height;
    }

    function setTone(x, y, val) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
      const idx = iy * width + ix;
      tone[idx] = clamp(val, 0, 1);
      override[idx] = -1;
    }

    function blendTone(x, y, val, alpha) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
      const idx = iy * width + ix;
      tone[idx] = clamp(lerp(tone[idx], val, alpha), 0, 1);
      override[idx] = -1;
    }

    function addTone(x, y, delta) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
      const idx = iy * width + ix;
      tone[idx] = clamp(tone[idx] + delta, 0, 1);
      override[idx] = -1;
    }

    function getTone(x, y) {
      const ix = clamp(x | 0, 0, width - 1);
      const iy = clamp(y | 0, 0, height - 1);
      return tone[iy * width + ix];
    }

    function setHard(x, y, paletteIdx) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
      override[iy * width + ix] = paletteIdx;
    }

    function fillSky(fn) {
      for (let y = 0; y < height; y++) {
        const ny = y / (height - 1);
        for (let x = 0; x < width; x++) {
          const nx = x / (width - 1);
          const idx = y * width + x;
          tone[idx] = clamp(fn(nx, ny, x, y), 0, 1);
          override[idx] = -1;
        }
      }
    }

    function drawDisc(cx, cy, r, val, hardIdx = -1, haloRadius = 0, haloStrength = 0) {
      const rx = Math.ceil(Math.max(r, haloRadius));
      const x0 = Math.max(0, Math.floor(cx - rx));
      const x1 = Math.min(width - 1, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - rx));
      const y1 = Math.min(height - 1, Math.ceil(cy + rx));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy);
          if (d <= r) {
            if (hardIdx >= 0) {
              setHard(x, y, hardIdx);
            } else {
              setTone(x, y, val);
            }
          } else if (haloRadius > r && d <= haloRadius && haloStrength !== 0) {
            const t = 1 - (d - r) / (haloRadius - r);
            addTone(x, y, t * t * haloStrength);
          }
        }
      }
    }

    function drawShootingStar(x0, y0, len, angleRad, maxIdx) {
      const dx = Math.cos(angleRad);
      const dy = Math.sin(angleRad);
      for (let i = 0; i < len; i++) {
        const x = Math.round(x0 + dx * i);
        const y = Math.round(y0 + dy * i);
        const t = 1 - i / len;
        if (i === 0) {
          setHard(x, y, maxIdx);
        } else if (t > 0.45) {
          setTone(x, y, 0.72 * t + 0.25);
        } else {
          setTone(x, y, 0.45 * t + 0.12);
        }
      }
    }

    function drawStars(rng, count, maxY, minTone = 0.75, maxIdx = 2) {
      for (let i = 0; i < count; i++) {
        const x = rng.int(2, width - 3);
        const y = rng.int(2, Math.max(4, Math.floor(maxY)));
        if (rng.chance(0.35)) {
          setHard(x, y, maxIdx);
        } else {
          setTone(x, y, Math.max(getTone(x, y), minTone));
        }
      }
    }

    function drawCloudBank(noise, opts) {
      const {
        yMin,
        yMax,
        xMin = 0,
        xMax = width,
        scaleX = 0.045,
        scaleY = 0.11,
        threshold = 0.54,
        baseTone = 0.32,
        rimTone = 0.75,
        lightFromBottom = true,
        softness = 0.16,
        seedOffX = 0,
        seedOffY = 0,
      } = opts;

      const x0 = Math.max(0, Math.floor(xMin));
      const x1 = Math.min(width - 1, Math.ceil(xMax));
      const y0 = Math.max(0, Math.floor(yMin));
      const y1 = Math.min(height - 1, Math.ceil(yMax));
      const midY = (yMin + yMax) * 0.5;
      const halfH = Math.max(1, (yMax - yMin) * 0.5);
      const midX = (xMin + xMax) * 0.5;
      const halfW = Math.max(1, (xMax - xMin) * 0.5);

      for (let y = y0; y <= y1; y++) {
        const vy = (y - midY) / halfH;
        const envY = Math.max(0, 1 - vy * vy);
        for (let x = x0; x <= x1; x++) {
          const vx = (x - midX) / halfW;
          const envX = Math.max(0, 1 - Math.pow(Math.abs(vx), 2.4));
          const n = noise.fbm2D(x * scaleX + seedOffX, y * scaleY + seedOffY, 4);
          const density = n * (0.45 + 0.55 * envY * envX);
          if (density > threshold) {
            const alpha = clamp((density - threshold) / softness, 0, 1);
            // Edge lighting (underside or top)
            const edgeFactor = lightFromBottom
              ? clamp((y - yMin) / Math.max(1, yMax - yMin), 0, 1)
              : clamp((yMax - y) / Math.max(1, yMax - yMin), 0, 1);
            const lit = edgeFactor > 0.65 ? (edgeFactor - 0.65) / 0.35 : 0;
            const cTone = lerp(baseTone, rimTone, lit * 0.85 * (1 - alpha * 0.45));
            blendTone(x, y, cTone, smoothstep(alpha));
          }
        }
      }
    }

    /**
     * Draw a pine / evergreen tree with layered drooping boughs and directional shading.
     */
    function drawPineTree(cx, baseY, treeH, treeW, rng, opts = {}) {
      const {
        trunkTone = 0.05,
        shadowTone = 0.04,
        midTone = 0.42,
        lightTone = 0.92,
        lightDir = -1, // -1 left lit, +1 right lit, 0 top snow-dusted
        snowy = false,
        hardTrunk = true,
        layers = Math.max(5, Math.floor(treeH / 4.2)),
      } = opts;

      const topY = Math.round(baseY - treeH);
      const trunkTop = Math.round(baseY - treeH * 0.82);
      const trunkHalfW = Math.max(0.5, treeW * 0.08);

      // Trunk
      for (let y = trunkTop; y <= baseY; y++) {
        const wAtY = trunkHalfW * lerp(0.5, 1.25, (y - trunkTop) / Math.max(1, baseY - trunkTop));
        for (let x = Math.round(cx - wAtY); x <= Math.round(cx + wAtY); x++) {
          if (hardTrunk) {
            setHard(x, y, 0);
          } else {
            setTone(x, y, trunkTone);
          }
        }
      }

      // Layered organic drooping boughs from top to bottom
      const foliageBottom = baseY - Math.max(3, Math.round(treeH * 0.16));
      const foliageH = Math.max(6, foliageBottom - topY);

      // Crown tip
      for (let y = topY - 2; y <= topY + 2; y++) {
        setTone(Math.round(cx), y, snowy ? lightTone : shadowTone);
      }

      for (let i = 0; i < layers; i++) {
        const t = i / Math.max(1, layers - 1);
        const jitterY = (rng.next() - 0.5) * (foliageH / layers) * 0.55;
        const tierY = topY + t * foliageH + jitterY;
        const baseSpan = lerp(treeW * 0.14, treeW * 0.55, Math.pow(t, 0.72));
        const tierDepth = lerp(2.2, Math.max(4.0, treeH * 0.12), Math.pow(t, 0.7));

        const leftSpan = baseSpan * rng.range(0.72, 1.24);
        const rightSpan = baseSpan * rng.range(0.72, 1.24);
        const boughTiltL = rng.range(0.45, 0.95);
        const boughTiltR = rng.range(0.45, 0.95);

        const minX = Math.round(cx - leftSpan);
        const maxX = Math.round(cx + rightSpan);
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const span = dx < 0 ? leftSpan : rightSpan;
          const tilt = dx < 0 ? boughTiltL : boughTiltR;
          const u = Math.min(1, Math.abs(dx) / Math.max(1, span));
          // Organic needle clumps along the bough
          const clump = Math.sin(x * 0.9 + i * 2.1) * 0.9 + (rng.next() - 0.5) * 1.1;
          const droop = Math.pow(u, 1.35) * tierDepth * tilt * 1.25;
          const topEdge = tierY + droop + clump * 0.55;
          const thickness = (1 - u * 0.55) * tierDepth * (0.75 + 0.35 * Math.sin(u * Math.PI * 2 + i));
          const y0 = Math.round(topEdge);
          const y1 = Math.round(topEdge + Math.max(1.2, thickness));

          for (let y = y0; y <= y1; y++) {
            const v = (y - y0) / Math.max(1, y1 - y0);
            if (snowy) {
              // Thick snow blanket on top of needles, dark olive/shadow needles underneath
              const snowCut = 0.52 - u * 0.12 + (rng.next() - 0.5) * 0.14;
              if (v < snowCut) {
                setTone(x, y, lightTone - v * 0.12);
              } else if (v < snowCut + 0.25) {
                setTone(x, y, midTone);
              } else {
                setTone(x, y, shadowTone);
              }
            } else {
              const side = lightDir === 0 ? 0.5 : (dx * lightDir > 0 ? 1 : 0);
              if (v < 0.30 && (side > 0 || lightDir === 0) && rng.chance(0.7)) {
                setTone(x, y, lerp(midTone, lightTone, 0.65 * (1 - v)));
              } else if (v < 0.55 && rng.chance(0.35)) {
                setTone(x, y, midTone);
              } else {
                setTone(x, y, shadowTone);
              }
            }
          }
        }
      }
    }

    /**
     * Draw an umbrella / acacia / coastal hillside tree (like Panel 5 & Panel 8).
     */
    function drawUmbrellaTree(cx, baseY, treeH, canopyW, rng, opts = {}) {
      const {
        lean = 0,
        shadowTone = 0.03,
        midTone = 0.48,
        lightTone = 0.82,
        lightDir = 1,
      } = opts;

      const topY = baseY - treeH;
      const splitY = baseY - treeH * 0.52;

      // Gently curved trunk
      for (let y = Math.round(splitY); y <= Math.round(baseY); y++) {
        const t = (baseY - y) / Math.max(1, treeH);
        const tx = cx + lean * t * t * treeH * 0.6 + Math.sin(t * 3.1) * 0.9;
        const halfW = lerp(Math.max(1.0, treeH * 0.055), 0.6, t);
        for (let x = Math.round(tx - halfW); x <= Math.round(tx + halfW); x++) {
          setTone(x, y, x - tx > 0 && lightDir > 0 ? midTone * 0.7 : shadowTone);
        }
      }

      // 3-4 spreading branches + canopy pads
      const branchCount = rng.int(3, 4);
      const pads = [];
      for (let b = 0; b < branchCount; b++) {
        const bt = branchCount === 1 ? 0 : (b / (branchCount - 1)) * 2 - 1;
        const endX = cx + lean * treeH * 0.35 + bt * canopyW * 0.42 + rng.range(-2, 2);
        const endY = topY + Math.abs(bt) * treeH * 0.24 + rng.range(-1, 2);
        const startX = cx + lean * treeH * 0.18;
        const startY = splitY;
        const steps = Math.max(6, Math.ceil(Math.hypot(endX - startX, endY - startY)));
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const bx = lerp(startX, endX, u);
          const by = lerp(startY, endY, Math.pow(u, 0.85));
          setTone(Math.round(bx), Math.round(by), shadowTone);
        }
        pads.push({
          x: endX,
          y: endY,
          rx: canopyW * rng.range(0.24, 0.38),
          ry: Math.max(2.5, treeH * rng.range(0.11, 0.16)),
        });
      }
      // Crown pad on top
      pads.push({
        x: cx + lean * treeH * 0.32,
        y: topY - 1,
        rx: canopyW * 0.36,
        ry: Math.max(2.5, treeH * 0.14),
      });

      for (const pad of pads) {
        const x0 = Math.floor(pad.x - pad.rx - 1);
        const x1 = Math.ceil(pad.x + pad.rx + 1);
        const y0 = Math.floor(pad.y - pad.ry - 1);
        const y1 = Math.ceil(pad.y + pad.ry * 0.65);
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const nx = (x - pad.x) / Math.max(1, pad.rx);
            const ny = (y - pad.y) / Math.max(1, pad.ry);
            // Flattened bottom, rounded puffy top
            const yScale = ny > 0 ? 1.55 : 1.0;
            const d = nx * nx + (ny * yScale) * (ny * yScale) + (rng.next() - 0.5) * 0.28;
            if (d <= 1.0) {
              const topLit = clamp(-ny * 0.6 + nx * lightDir * 0.3 + 0.35, 0, 1);
              if (topLit > 0.62) {
                setTone(x, y, lerp(midTone, lightTone, (topLit - 0.62) / 0.38));
              } else if (topLit > 0.28) {
                setTone(x, y, midTone);
              } else {
                setTone(x, y, shadowTone);
              }
            }
          }
        }
      }
    }

    /**
     * Draw a detailed Saguaro cactus with fluted body, curving arms, and directional desert sunset shading.
     */
    function drawSaguaro(cx, baseY, h, radius, rng, opts = {}) {
      const {
        shadowTone = 0.04,
        midTone = 0.36,
        lightTone = 0.72,
        lightDir = 1, // sun on right (+1) or left (-1)
      } = opts;

      function paintSegment(x0, y0, x1, y1, rStart, rEnd) {
        const steps = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = lerp(x0, x1, t);
          const py = lerp(y0, y1, t);
          const r = lerp(rStart, rEnd, t);
          const ir = Math.ceil(r);
          for (let dy = -ir; dy <= ir; dy++) {
            for (let dx = -ir; dx <= ir; dx++) {
              if (dx * dx + dy * dy <= r * r + 0.25) {
                const gx = Math.round(px + dx);
                const gy = Math.round(py + dy);
                const side = (dx / Math.max(0.5, r)) * lightDir;
                // Ribbed vertical flute pattern
                const rib = Math.abs(Math.round(dx)) % 2 === 0 ? 0.06 : -0.05;
                if (side > 0.35) {
                  setTone(gx, gy, clamp(lightTone + rib, 0, 1));
                } else if (side > -0.25) {
                  setTone(gx, gy, clamp(midTone + rib, 0, 1));
                } else {
                  setTone(gx, gy, shadowTone);
                }
              }
            }
          }
        }
      }

      // Main trunk
      const topY = baseY - h;
      paintSegment(cx, baseY, cx, topY, radius * 1.08, radius * 0.88);

      // Arms (1 to 3)
      const armSpecs = [];
      if (h > 18) {
        const firstSide = rng.chance(0.5) ? -1 : 1;
        armSpecs.push({
          side: firstSide,
          attachY: baseY - h * rng.range(0.36, 0.56),
          outLen: radius * rng.range(2.2, 3.2),
          upLen: h * rng.range(0.24, 0.42),
        });
        if (rng.chance(0.82)) {
          armSpecs.push({
            side: -firstSide,
            attachY: baseY - h * rng.range(0.45, 0.68),
            outLen: radius * rng.range(2.0, 2.9),
            upLen: h * rng.range(0.2, 0.38),
          });
        }
        if (h > 36 && rng.chance(0.35)) {
          armSpecs.push({
            side: firstSide,
            attachY: baseY - h * rng.range(0.62, 0.74),
            outLen: radius * rng.range(1.7, 2.3),
            upLen: h * rng.range(0.14, 0.22),
          });
        }
      }

      for (const arm of armSpecs) {
        const elbowX = cx + arm.side * arm.outLen;
        const elbowY = arm.attachY - radius * 0.5;
        const tipY = elbowY - arm.upLen;
        const armR = Math.max(1.2, radius * 0.76);
        // Smooth quadratic curve from trunk out & up into vertical arm
        const curveEndY = elbowY - arm.outLen * 0.55;
        const steps = 6;
        let prevX = cx;
        let prevY = arm.attachY;
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          const omt = 1 - u;
          const nx = omt * omt * cx + 2 * omt * u * elbowX + u * u * elbowX;
          const ny = omt * omt * arm.attachY + 2 * omt * u * arm.attachY + u * u * curveEndY;
          paintSegment(prevX, prevY, nx, ny, armR, armR * 0.94);
          prevX = nx;
          prevY = ny;
        }
        paintSegment(elbowX, curveEndY, elbowX, tipY, armR * 0.94, armR * 0.82);
      }
    }

    /**
     * Draw an ancient vertical rune stele / glyph column (inspired by Panels 1 & 4).
     */
    function drawRunePillar(x0, y0, pillarW, pillarH, rng, opts = {}) {
      const {
        bgIdx = 0,
        glyphTone = 0.52,
        borderTone = 0.55,
      } = opts;

      const w = Math.max(5, pillarW | 0);
      const h = Math.max(18, pillarH | 0);
      const x1 = x0 + w - 1;
      const y1 = y0 + h - 1;

      // Dark stone backing
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          setHard(x, y, bgIdx);
        }
      }

      // Outer 1px engraved border
      for (let x = x0; x <= x1; x++) {
        setTone(x, y0, borderTone);
        setTone(x, y1, borderTone);
      }
      for (let y = y0; y <= y1; y++) {
        setTone(x0, y, borderTone);
        setTone(x1, y, borderTone);
      }

      // Horizontal glyph cells inside
      const innerW = w - 2;
      const cellH = 4;
      for (let cy = y0 + 2; cy <= y1 - 3; cy += cellH) {
        const pattern = rng.int(0, 5);
        const mx = x0 + 1 + (innerW >> 1);
        if (pattern === 0) {
          // Horizontal bar
          for (let x = x0 + 2; x <= x1 - 2; x++) setTone(x, cy + 1, glyphTone);
        } else if (pattern === 1) {
          // Cross / plus
          for (let x = x0 + 2; x <= x1 - 2; x++) setTone(x, cy + 1, glyphTone);
          setTone(mx, cy, glyphTone);
          setTone(mx, cy + 2, glyphTone);
        } else if (pattern === 2) {
          // Double parallel bars
          for (let x = x0 + 2; x <= x1 - 2; x++) {
            setTone(x, cy, glyphTone);
            setTone(x, cy + 2, glyphTone);
          }
        } else if (pattern === 3) {
          // Hollow diamond / eye
          setTone(mx, cy, glyphTone);
          setTone(mx - 1, cy + 1, glyphTone);
          setTone(mx + 1, cy + 1, glyphTone);
          setTone(mx, cy + 2, glyphTone);
        } else if (pattern === 4) {
          // Twin vertical pillars
          setTone(x0 + 2, cy, glyphTone);
          setTone(x0 + 2, cy + 1, glyphTone);
          setTone(x0 + 2, cy + 2, glyphTone);
          setTone(x1 - 2, cy, glyphTone);
          setTone(x1 - 2, cy + 1, glyphTone);
          setTone(x1 - 2, cy + 2, glyphTone);
        } else {
          // T-sigil
          for (let x = x0 + 2; x <= x1 - 2; x++) setTone(x, cy, glyphTone);
          setTone(mx, cy + 1, glyphTone);
          setTone(mx, cy + 2, glyphTone);
        }
      }
    }

    /**
     * Draw carved rock runes scattered across a steep monolith face (like Panel 4).
     */
    function drawRockRunes(xMin, xMax, yMin, yMax, maskFn, rng, glyphTone = 0.55) {
      const count = rng.int(10, 18);
      for (let i = 0; i < count; i++) {
        const cx = rng.int(xMin, xMax);
        const cy = rng.int(yMin, yMax);
        if (!maskFn(cx, cy)) continue;
        const kind = rng.int(0, 4);
        const pts = [];
        if (kind === 0) {
          // Triangle glyph
          pts.push([0, -2], [-1, 0], [1, 0], [-2, 2], [0, 2], [2, 2]);
        } else if (kind === 1) {
          // Staff + circle
          pts.push([0, -2], [-1, -1], [1, -1], [0, 0], [0, 1], [0, 2]);
        } else if (kind === 2) {
          // Chevron
          pts.push([-2, -1], [-1, 0], [0, 1], [1, 0], [2, -1], [0, -2]);
        } else if (kind === 3) {
          // Forked rune
          pts.push([0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [-1, -1], [1, 0], [2, -1]);
        } else {
          // Zigzag
          pts.push([-1, -2], [0, -1], [1, 0], [0, 1], [-1, 2]);
        }
        for (const [dx, dy] of pts) {
          if (maskFn(cx + dx, cy + dy)) {
            setTone(cx + dx, cy + dy, glyphTone);
          }
        }
      }
    }

    /**
     * Draw foreground grass blades / marsh reeds for crisp framing.
     */
    function drawReeds(x0, x1, baseY, count, rng, opts = {}) {
      const {
        minH = 5,
        maxH = 16,
        lean = 0.25,
        hardIdx = 0,
        toneVal = 0.04,
        useHard = true,
      } = opts;
      for (let i = 0; i < count; i++) {
        const bx = rng.range(x0, x1);
        const h = rng.range(minH, maxH);
        const curve = (rng.next() - 0.5) * 0.7 + lean;
        for (let step = 0; step <= h; step++) {
          const t = step / h;
          const x = Math.round(bx + curve * t * t * h);
          const y = Math.round(baseY - step);
          if (useHard) setHard(x, y, hardIdx);
          else setTone(x, y, toneVal);
        }
      }
    }

    /**
     * Draw water plane with sky reflection, horizontal wave ripples, and shimmering sun column.
     */
    function drawWater(horizonY, opts = {}) {
      const {
        sunX = width * 0.5,
        shimmerStrength = 0.85,
        shimmerWidth = 10,
        baseDark = 0.22,
        baseLight = 0.72,
        noise = null,
        ripples = true,
        horizonGlow = 0.75,
        shorelineFn = null, // optional (x, y) => boolean: true if water is visible here
      } = opts;

      const yStart = Math.max(0, Math.floor(horizonY));
      const spanY = Math.max(1, height - yStart);

      for (let y = yStart; y < height; y++) {
        const ny = (y - yStart) / spanY; // 0 at horizon, 1 at bottom
        // Perspective wave frequency increases near horizon, widens toward viewer
        const waveRow = noise
          ? noise.noise2D(0.4, y * lerp(0.85, 0.28, ny))
          : Math.sin(y * 1.7) * 0.5 + 0.5;
        const shimmerW = shimmerWidth * lerp(0.35, 1.5, ny);

        for (let x = 0; x < width; x++) {
          if (shorelineFn && !shorelineFn(x, y)) continue;
          const ripple = noise
            ? noise.noise2D(x * 0.09, y * lerp(0.75, 0.25, ny))
            : 0.5;
          let v = lerp(horizonGlow, baseDark, Math.pow(ny, 0.75));
          v = lerp(baseDark, baseLight, clamp(v + (ripple - 0.5) * 0.26, 0, 1));

          // Sun shimmer column broken into horizontal glints
          if (shimmerStrength > 0) {
            const dist = Math.abs(x - sunX + (ripple - 0.5) * (3 + ny * 6));
            if (dist < shimmerW) {
              const colEnv = 1 - dist / shimmerW;
              const sparkle = ripples
                ? (waveRow > 0.36 ? 1 : 0.15) * (ripple > 0.35 ? 1 : 0.35)
                : 1;
              v = Math.max(v, lerp(v, 0.98, colEnv * shimmerStrength * sparkle));
            }
          }

          // Occasional crisp dark wave streaks near foreground
          if (ripples && ny > 0.18 && ripple < 0.22 && (y % 2 === 0)) {
            v *= 0.45;
          }

          setTone(x, y, v);
        }
      }
    }

    return {
      width,
      height,
      tone,
      override,
      inBounds,
      setTone,
      blendTone,
      addTone,
      getTone,
      setHard,
      fillSky,
      drawDisc,
      drawShootingStar,
      drawStars,
      drawCloudBank,
      drawPineTree,
      drawUmbrellaTree,
      drawSaguaro,
      drawRunePillar,
      drawRockRunes,
      drawReeds,
      drawWater,
    };
  }

  return { createSurface };
});
