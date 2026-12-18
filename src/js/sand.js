(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.sand = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Match each RGBA pixel back to its nearest palette color index.
   */
  function rgbaToIndexGrid(rgba, width, height, paletteRgb) {
    const n = width * height;
    const grid = new Int8Array(n);
    const numColors = paletteRgb.length;

    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      let best = 0;
      let bestDist = Infinity;
      for (let p = 0; p < numColors; p++) {
        const pc = paletteRgb[p];
        const dr = r - pc[0];
        const dg = g - pc[1];
        const db = b - pc[2];
        const d = dr * dr + dg * dg + db * db;
        if (d === 0) {
          best = p;
          break;
        }
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      grid[i] = best;
    }
    return grid;
  }

  /**
   * Detect the dominant color index across the top sky band of an image.
   */
  function detectSkyIndex(grid, width, height, numColors) {
    const counts = new Uint32Array(numColors);
    const bandH = Math.max(4, Math.min(height, Math.floor(height * 0.14)));
    for (let y = 0; y < bandH; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = grid[row + x];
        if (idx >= 0 && idx < numColors) counts[idx]++;
      }
    }
    let best = 0;
    for (let i = 1; i < numColors; i++) {
      if (counts[i] > counts[best]) best = i;
    }
    return best;
  }

  /**
   * Create a falling-sand cellular automaton simulation from an RGBA pixel buffer.
   *
   * Supported modes:
   * - 'cascade'     : Organic bottom-to-top crumble (sky color acts as air)
   * - 'top-rain'    : Top-down cascade (upper pixels dissolve first and bury lower layers)
   * - 'dark-air'    : Darkest color (index 0) acts as void; lit tones fall through it
   * - 'color-layer' : Color-by-color dissolve (highlights crumble first, then midtones)
   * - 'rise'        : Anti-gravity embers floating upward to the ceiling
   * - 'melt'        : Viscous dripping columns with organic melt rates
   * - 'shatter'     : Fractured Voronoi chunks collapsing in seismic tremors
   * - 'tornado'     : Swirling vortex wind field whipping grains across the frame
   * - 'sinkhole'    : Center-bottom chasm swallows grains from both sides
   * - 'hourglass'   : Center bottom funnel drains the entire image like an hourglass
   * - 'brush'       : Starts intact and frozen until disturbed with the cursor brush
   */
  function createSandSim(rgba, width, height, paletteRgb, options = {}) {
    const n = width * height;
    const mode = options.mode || 'cascade';
    const numColors = paletteRgb.length;

    const origGrid = rgbaToIndexGrid(rgba, width, height, paletteRgb);
    const skyIdx = detectSkyIndex(origGrid, width, height, numColors);

    const grid = new Int8Array(n);
    const locked = new Uint8Array(n);
    const releaseAt = new Float32Array(n);
    const vel = new Float32Array(n);
    const stamp = new Uint32Array(n);

    // Which palette color represents empty void/air when rendering
    let airIdx = 0;
    if (
      mode === 'cascade' ||
      mode === 'top-rain' ||
      mode === 'color-layer' ||
      mode === 'rise' ||
      mode === 'melt' ||
      mode === 'shatter' ||
      mode === 'tornado'
    ) {
      airIdx = skyIdx;
    } else {
      airIdx = 0;
    }

    // Fast deterministic LCG for natural grain randomness
    let rngState = ((width * 73856093) ^ (height * 19349663) ^ 0x9e3779b9) >>> 0;
    function rand() {
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      return rngState / 4294967296;
    }

    // Precompute Voronoi fracture seeds for 'shatter' mode
    const chunkCount = 18;
    const chunks = [];
    for (let k = 0; k < chunkCount; k++) {
      chunks.push({
        x: rand() * width,
        y: rand() * height,
        release: 0.08 + Math.floor(rand() * 6) * 0.24 + rand() * 0.08,
      });
    }

    // Precompute smooth column melt delays for 'melt' mode
    const colMeltDelay = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const wave =
        Math.sin(x * 0.17) * 0.35 +
        Math.sin(x * 0.43 + 1.4) * 0.25 +
        Math.cos(x * 0.08 + 0.5) * 0.30;
      colMeltDelay[x] = Math.max(0, 0.35 + wave * 0.45 + rand() * 0.14);
    }

    function initFromSource() {
      // Collect non-air color order (lightest -> darkest) for color-layer mode
      const activeCols = [];
      for (let c = numColors - 1; c >= 0; c--) {
        if (c !== airIdx) activeCols.push(c);
      }
      const colStage = new Int8Array(numColors);
      activeCols.forEach((c, idx) => {
        colStage[c] = idx;
      });
      const stageSpan = Math.max(1, activeCols.length);

      for (let y = 0; y < height; y++) {
        const row = y * width;
        const ny = y / Math.max(1, height - 1);
        for (let x = 0; x < width; x++) {
          const i = row + x;
          const col = origGrid[i];
          vel[i] = 1.0;
          stamp[i] = 0;

          if (mode === 'hourglass' || mode === 'sinkhole') {
            grid[i] = col;
            locked[i] = 0;
            releaseAt[i] = 0;
          } else if (mode === 'brush') {
            grid[i] = col;
            locked[i] = 1;
            releaseAt[i] = 1e9;
          } else if (col === airIdx) {
            grid[i] = -1;
            locked[i] = 0;
            releaseAt[i] = 0;
          } else {
            grid[i] = col;
            locked[i] = 1;

            if (mode === 'cascade' || mode === 'dark-air') {
              const wave = Math.sin(x * 0.11) * 0.12 + Math.cos(x * 0.04 + y * 0.05) * 0.1;
              releaseAt[i] = Math.max(0, (1 - ny) * 1.15 + wave + rand() * 0.35);
            } else if (mode === 'top-rain') {
              const wave = Math.sin(x * 0.13) * 0.12;
              releaseAt[i] = Math.max(0, ny * 1.25 + wave + rand() * 0.32);
            } else if (mode === 'rise') {
              const wave = Math.sin(x * 0.12 + y * 0.04) * 0.14;
              releaseAt[i] = Math.max(0, ny * 1.05 + wave + rand() * 0.38);
            } else if (mode === 'color-layer') {
              const st = colStage[col] / stageSpan;
              releaseAt[i] = Math.max(0, st * 1.45 + (1 - ny) * 0.25 + rand() * 0.22);
            } else if (mode === 'melt') {
              // Columns melt from the bottom edge upward at staggered column speeds
              releaseAt[i] = Math.max(0, colMeltDelay[x] + (1 - ny) * 0.95 + rand() * 0.08);
            } else if (mode === 'shatter') {
              // Nearest Voronoi fracture chunk determines seismic release burst
              let bestD = Infinity;
              let bestR = 0.2;
              for (let k = 0; k < chunkCount; k++) {
                const dx = x - chunks[k].x;
                const dy = y - chunks[k].y;
                const d = dx * dx + dy * dy;
                if (d < bestD) {
                  bestD = d;
                  bestR = chunks[k].release;
                }
              }
              releaseAt[i] = bestR + rand() * 0.09;
            } else if (mode === 'tornado') {
              const nx = x / Math.max(1, width - 1);
              releaseAt[i] = Math.max(0, Math.abs(nx - 0.5) * 0.9 + (1 - ny) * 0.45 + rand() * 0.25);
            }
          }
        }
      }
    }

    let elapsed = 0;
    let tick = 1;
    let stepAccum = 0;
    initFromSource();

    function swapCells(a, b) {
      const cg = grid[a];
      const cv = vel[a];
      grid[a] = grid[b];
      vel[a] = vel[b];
      grid[b] = cg;
      vel[b] = cv;
      stamp[a] = tick;
      stamp[b] = tick;
    }

    function stepOnce(params = {}) {
      const baseWind = params.wind != null ? params.wind : 0; // -1..+1
      const gravity = params.gravity != null ? params.gravity : 0.22;
      const isRise = mode === 'rise';
      const isHourglass = mode === 'hourglass';
      const isSinkhole = mode === 'sinkhole';
      const isTornado = mode === 'tornado';
      const isMelt = mode === 'melt';
      const vDir = isRise ? -1 : 1; // +1 falls down, -1 rises up

      tick = (tick + 1) >>> 0;
      if (tick === 0) {
        stamp.fill(0);
        tick = 1;
      }

      elapsed += 0.018;

      // Unlock grains progressively according to mode schedule
      if (mode !== 'hourglass' && mode !== 'sinkhole' && mode !== 'brush') {
        for (let i = 0; i < n; i++) {
          if (locked[i] && elapsed >= releaseAt[i]) {
            locked[i] = 0;
          }
        }
      }

      // Sinkhole dynamically carves an expanding center-bottom void pit
      const funnelCenter = width >> 1;
      const funnelHalfW = isSinkhole
        ? Math.min(Math.floor(width * 0.34), Math.max(4, Math.floor(4 + elapsed * 14)))
        : Math.max(5, Math.round(width * 0.11));

      // Tornado sweeping vortex center oscillates smoothly across the image
      const vortexX = isTornado
        ? width * (0.5 + 0.32 * Math.sin(elapsed * 2.1))
        : funnelCenter;

      // Scan opposite to motion direction: bottom-to-top for falling, top-to-bottom for rising
      const yStart = isRise ? 0 : height - 1;
      const yEnd = isRise ? height : -1;
      const yStep = isRise ? 1 : -1;

      for (let y = yStart; y !== yEnd; y += yStep) {
        const leftToRight = ((y + tick) & 1) === 0;
        const row = y * width;

        for (let xi = 0; xi < width; xi++) {
          const x = leftToRight ? xi : width - 1 - xi;
          const idx = row + x;
          const col = grid[idx];
          if (col < 0 || locked[idx] || stamp[idx] === tick) continue;

          // Bottom drain for Hourglass / Sinkhole
          if ((isHourglass || isSinkhole) && y === height - 1) {
            const distC = Math.abs(x - funnelCenter);
            if (distC <= funnelHalfW) {
              const drainProb = isSinkhole ? 0.85 : 0.72;
              if (rand() < drainProb) {
                grid[idx] = -1;
                vel[idx] = 1.0;
                stamp[idx] = tick;
                continue;
              }
            } else {
              const dir = x < funnelCenter ? 1 : -1;
              const nx = x + dir;
              if (nx >= 0 && nx < width && grid[row + nx] < 0) {
                swapCells(idx, row + nx);
                continue;
              }
            }
          }

          // Sinkhole also erodes a thin wedge slightly above the floor so collapse feels dramatic
          if (isSinkhole && y >= height - 6 && Math.abs(x - funnelCenter) <= Math.max(2, funnelHalfW - (height - 1 - y) * 2)) {
            if (rand() < 0.35) {
              grid[idx] = -1;
              vel[idx] = 1.0;
              stamp[idx] = tick;
              continue;
            }
          }

          // Boundary stop
          if ((!isRise && y >= height - 1) || (isRise && y <= 0)) {
            vel[idx] = 1.0;
            continue;
          }

          // Tornado updraft: grains near the sweeping vortex funnel get whipped upward & sideways!
          if (isTornado) {
            const dxV = x - vortexX;
            const funnelR = width * (0.10 + 0.14 * (1 - y / Math.max(1, height)));
            if (Math.abs(dxV) < funnelR && y > 3 && rand() < 0.42) {
              const swirlDir = Math.sin(elapsed * 3.5 + y * 0.18) >= 0 ? 1 : -1;
              const tx = Math.max(0, Math.min(width - 1, x + swirlDir * (rand() < 0.65 ? 2 : 1)));
              const ty = Math.max(0, y - (rand() < 0.65 ? 2 : 1));
              const dst = ty * width + tx;
              if (grid[dst] < 0) {
                swapCells(idx, dst);
                vel[dst] = 1.2;
                continue;
              }
            }
          }

          // Local effective wind (tornado adds oscillating cross-breeze)
          const wind = isTornado
            ? Math.max(-1, Math.min(1, baseWind + Math.sin(elapsed * 2.4 + y * 0.08) * 0.75))
            : baseWind;

          // Melt mode drips slower and sticks more vertically before spreading
          const maxSteps = isMelt ? 1 : 4;
          const fallSteps = Math.min(maxSteps, Math.max(1, Math.floor(vel[idx])));
          let curX = x;
          let curY = y;
          let curIdx = idx;
          let moved = false;

          for (let s = 0; s < fallSteps; s++) {
            const nextY = curY + vDir;
            if (nextY < 0 || nextY >= height) break;
            const nextRow = nextY * width;

            // Optional wind push while airborne
            let targetX = curX;
            if (wind !== 0 && rand() < Math.abs(wind) * 0.58) {
              const wx = curX + (wind > 0 ? 1 : -1);
              if (wx >= 0 && wx < width && grid[nextRow + wx] < 0) {
                targetX = wx;
              }
            }

            // 1. Straight vertical move (or wind-shifted)
            if (grid[nextRow + targetX] < 0) {
              const dst = nextRow + targetX;
              swapCells(curIdx, dst);
              curX = targetX;
              curY = nextY;
              curIdx = dst;
              moved = true;
              continue;
            }

            // In Melt mode, reduce diagonal sliding so viscous columns stretch downward first
            if (isMelt && curY < height - 10 && rand() < 0.72) {
              break;
            }

            // 2. Diagonal slide (sand pile angle of repose)
            const biasRight = wind > 0.08 ? 0.78 : wind < -0.08 ? 0.22 : 0.5;
            const d1 = rand() < biasRight ? 1 : -1;
            const d2 = -d1;
            const x1 = curX + d1;
            const x2 = curX + d2;
            const can1 = x1 >= 0 && x1 < width && grid[nextRow + x1] < 0;
            const can2 = x2 >= 0 && x2 < width && grid[nextRow + x2] < 0;

            if (can1) {
              const dst = nextRow + x1;
              swapCells(curIdx, dst);
              curX = x1;
              curY = nextY;
              curIdx = dst;
              moved = true;
            } else if (can2) {
              const dst = nextRow + x2;
              swapCells(curIdx, dst);
              curX = x2;
              curY = nextY;
              curIdx = dst;
              moved = true;
            } else {
              // Gentle secondary dune leveling
              if (!isMelt && rand() < 0.16) {
                const x1b = curX + d1 * 2;
                const x2b = curX + d2 * 2;
                if (x1b >= 0 && x1b < width && grid[curY * width + x1] < 0 && grid[nextRow + x1b] < 0) {
                  const dst = nextRow + x1b;
                  swapCells(curIdx, dst);
                  curX = x1b;
                  curY = nextY;
                  curIdx = dst;
                  moved = true;
                  break;
                } else if (x2b >= 0 && x2b < width && grid[curY * width + x2] < 0 && grid[nextRow + x2b] < 0) {
                  const dst = nextRow + x2b;
                  swapCells(curIdx, dst);
                  curX = x2b;
                  curY = nextY;
                  curIdx = dst;
                  moved = true;
                  break;
                }
              }
              break;
            }
          }

          if (moved) {
            vel[curIdx] = Math.min(3.5, vel[curIdx] + (isMelt ? 0.05 : gravity));
          } else {
            vel[curIdx] = 1.0;
          }
        }
      }
    }

    /**
     * Advance simulation according to speed multiplier (e.g. 0.25 .. 3.0).
     */
    function update(speed = 1.0, params = {}) {
      stepAccum += Math.max(0.05, speed);
      const count = Math.min(4, Math.floor(stepAccum));
      stepAccum -= count;
      for (let i = 0; i < count; i++) {
        stepOnce(params);
      }
    }

    /**
     * Interactive cursor brush:
     * - 'crumble': carves void in center & loosens surrounding locked pixels so they fall
     * - 'pour': drops new sand grains (cycling non-air palette tones)
     * - 'burst': scatters and tosses sand grains upward/outward
     */
    function applyBrush(cx, cy, radius, tool = 'crumble', paletteLen = numColors) {
      const r = Math.max(2, Math.round(radius));
      const r2 = r * r;
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(width - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(height - 1, Math.ceil(cy + r));

      if (tool === 'crumble') {
        const outerR = Math.round(r * 1.45);
        const ox0 = Math.max(0, Math.floor(cx - outerR));
        const ox1 = Math.min(width - 1, Math.ceil(cx + outerR));
        const oy0 = Math.max(0, Math.floor(cy - outerR));
        const oy1 = Math.min(height - 1, Math.ceil(cy + outerR));
        for (let y = oy0; y <= oy1; y++) {
          for (let x = ox0; x <= ox1; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 > outerR * outerR) continue;
            const i = y * width + x;
            locked[i] = 0;
            if (d2 < r2 * 0.45 && rand() < 0.52) {
              grid[i] = -1;
            } else if (grid[i] >= 0) {
              vel[i] = 1.2 + rand() * 0.8;
            }
          }
        }
      } else if (tool === 'pour') {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            const dy = y - cy;
            if (dx * dx + dy * dy > r2) continue;
            const i = y * width + x;
            if (grid[i] < 0 && rand() < 0.42) {
              let col = Math.floor(rand() * paletteLen);
              if (col === airIdx && paletteLen > 1) {
                col = (col + 1 + Math.floor(rand() * (paletteLen - 1))) % paletteLen;
              }
              grid[i] = col;
              locked[i] = 0;
              vel[i] = 1.0 + rand() * 0.6;
            }
          }
        }
      } else if (tool === 'burst') {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 > r2) continue;
            const i = y * width + x;
            locked[i] = 0;
            if (grid[i] < 0) continue;
            const dist = Math.max(1, Math.sqrt(d2));
            const tx = Math.round(x + (dx / dist) * (r * 0.9) + (rand() - 0.5) * 4);
            const ty = Math.round(y + (dy / dist) * (r * 0.7) - rand() * r * 1.1);
            if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
              const ti = ty * width + tx;
              if (grid[ti] < 0) {
                grid[ti] = grid[i];
                locked[ti] = 0;
                vel[ti] = 1.0;
                grid[i] = -1;
              }
            }
          }
        }
      }
    }

    /**
     * Render current sand grid to RGBA using any live palette (supports live recoloring!).
     */
    function toRGBA(currentPaletteRgb) {
      const pal = currentPaletteRgb || paletteRgb;
      const maxIdx = pal.length - 1;
      const bg = pal[Math.min(airIdx, maxIdx)];
      const out = new Uint8ClampedArray(n * 4);
      for (let i = 0; i < n; i++) {
        const g = grid[i];
        const c = g < 0 ? bg : pal[g > maxIdx ? maxIdx : g];
        const o = i * 4;
        out[o] = c[0];
        out[o + 1] = c[1];
        out[o + 2] = c[2];
        out[o + 3] = 255;
      }
      return out;
    }

    function reset() {
      elapsed = 0;
      stepAccum = 0;
      initFromSource();
    }

    return {
      width,
      height,
      mode,
      airIdx,
      grid,
      update,
      stepOnce,
      applyBrush,
      toRGBA,
      reset,
    };
  }

  return { createSandSim, rgbaToIndexGrid, detectSkyIndex };
});
