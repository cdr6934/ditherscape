(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.gif = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Pure-JS lossless GIF89a encoder optimized for pixel-art indexed palettes
   * (up to 256 colors, infinite loop, crisp nearest-neighbor integer scaling).
   */
  function createByteWriter() {
    let buf = new Uint8Array(65536);
    let len = 0;

    function ensure(extra) {
      if (len + extra <= buf.length) return;
      let next = buf.length * 2;
      while (next < len + extra) next *= 2;
      const grown = new Uint8Array(next);
      grown.set(buf.subarray(0, len));
      buf = grown;
    }

    function u8(v) {
      ensure(1);
      buf[len++] = v & 0xff;
    }

    function u16(v) {
      ensure(2);
      buf[len++] = v & 0xff;
      buf[len++] = (v >> 8) & 0xff;
    }

    function bytes(arr) {
      ensure(arr.length);
      buf.set(arr, len);
      len += arr.length;
    }

    function str(s) {
      ensure(s.length);
      for (let i = 0; i < s.length; i++) {
        buf[len++] = s.charCodeAt(i) & 0xff;
      }
    }

    function result() {
      return buf.subarray(0, len);
    }

    return { u8, u16, bytes, str, result };
  }

  /**
   * Standard GIF LZW compressor (variable code size 3..12 bits, clear-code reset).
   */
  function lzwEncode(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;

    // Flat hash table for fast (prefix << 8 | suffix) -> code lookup
    const TABLE_SIZE = 8192;
    const keys = new Int32Array(TABLE_SIZE);
    const vals = new Int16Array(TABLE_SIZE);
    keys.fill(-1);

    function resetTable() {
      keys.fill(-1);
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    const out = createByteWriter();
    const block = new Uint8Array(255);
    let blockLen = 0;

    let bitBuf = 0;
    let bitCount = 0;

    function flushBlock() {
      if (blockLen > 0) {
        out.u8(blockLen);
        out.bytes(block.subarray(0, blockLen));
        blockLen = 0;
      }
    }

    function writeCode(code) {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        block[blockLen++] = bitBuf & 0xff;
        if (blockLen === 255) flushBlock();
        bitBuf >>>= 8;
        bitCount -= 8;
      }
    }

    writeCode(clearCode);
    if (indices.length === 0) {
      writeCode(eoiCode);
    } else {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const suffix = indices[i];
        const key = (prefix << 8) | suffix;
        // Open-addressing hash lookup
        let slot = ((key * 2654435761) >>> 19) & (TABLE_SIZE - 1);
        let found = -1;
        while (keys[slot] !== -1) {
          if (keys[slot] === key) {
            found = vals[slot];
            break;
          }
          slot = (slot + 1) & (TABLE_SIZE - 1);
        }

        if (found !== -1) {
          prefix = found;
        } else {
          writeCode(prefix);
          if (nextCode < 4096) {
            keys[slot] = key;
            vals[slot] = nextCode;
            if (nextCode === (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
            nextCode++;
          } else {
            writeCode(clearCode);
            resetTable();
          }
          prefix = suffix;
        }
      }
      writeCode(prefix);
      writeCode(eoiCode);
    }

    if (bitCount > 0) {
      block[blockLen++] = bitBuf & 0xff;
    }
    flushBlock();
    out.u8(0); // Sub-block terminator
    return out.result();
  }

  /**
   * Build a deduplicated color table (max 256 colors) from one or more RGBA frames.
   * For our pixel-art palettes (3-36 unique colors), this is 100% exact and lossless.
   */
  function buildPalette(framesRGBA) {
    const map = new Map();
    const palette = [];

    for (const rgba of framesRGBA) {
      for (let i = 0; i < rgba.length; i += 4) {
        const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
        if (!map.has(key)) {
          if (palette.length < 256) {
            map.set(key, palette.length);
            palette.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
          }
        }
      }
    }

    if (palette.length === 0) {
      palette.push([0, 0, 0]);
      map.set(0, 0);
    }

    return { palette, map };
  }

  function mapFrameToIndices(rgba, srcW, srcH, scale, palette, map) {
    const outW = srcW * scale;
    const outH = srcH * scale;
    const indices = new Uint8Array(outW * outH);
    const palLen = palette.length;

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const o = (y * srcW + x) * 4;
        const r = rgba[o];
        const g = rgba[o + 1];
        const b = rgba[o + 2];
        const key = (r << 16) | (g << 8) | b;
        let idx = map.get(key);
        if (idx === undefined) {
          // Nearest fallback if >256 colors ever occurred
          let best = 0;
          let bestDist = Infinity;
          for (let p = 0; p < palLen; p++) {
            const c = palette[p];
            const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
            if (d < bestDist) {
              bestDist = d;
              best = p;
            }
          }
          idx = best;
          map.set(key, idx);
        }

        if (scale === 1) {
          indices[y * outW + x] = idx;
        } else {
          for (let sy = 0; sy < scale; sy++) {
            const rowOff = (y * scale + sy) * outW + x * scale;
            for (let sx = 0; sx < scale; sx++) {
              indices[rowOff + sx] = idx;
            }
          }
        }
      }
    }
    return indices;
  }

  /**
   * Encode an array of RGBA frames into a GIF89a Uint8Array.
   * Supports async yielding via optional onProgress(fraction) callback.
   */
  async function encodeGIF(framesRGBA, srcW, srcH, options = {}) {
    const scale = Math.max(1, options.scale || 1);
    const delayCs = Math.max(2, Math.round(100 / (options.fps || 24)));
    const onProgress = options.onProgress || null;
    const yieldFn = options.yieldFn || null;

    const width = srcW * scale;
    const height = srcH * scale;
    const { palette, map } = buildPalette(framesRGBA);

    // Choose smallest power-of-2 Global Color Table size >= palette.length (min 4 entries)
    let colorBits = 2;
    while ((1 << colorBits) < palette.length && colorBits < 8) {
      colorBits++;
    }
    const tableSize = 1 << colorBits;
    const minCodeSize = Math.max(2, colorBits);

    const w = createByteWriter();

    // Header
    w.str('GIF89a');

    // Logical Screen Descriptor
    w.u16(width);
    w.u16(height);
    // Packed: GCT flag=1, color res=7 (8-bit), sort=0, size=(colorBits - 1)
    w.u8(0x80 | 0x70 | (colorBits - 1));
    w.u8(0); // Background color index
    w.u8(0); // Pixel aspect ratio

    // Global Color Table
    for (let i = 0; i < tableSize; i++) {
      const c = palette[i] || [0, 0, 0];
      w.u8(c[0]);
      w.u8(c[1]);
      w.u8(c[2]);
    }

    // NETSCAPE2.0 Application Extension (loop forever)
    w.u8(0x21);
    w.u8(0xff);
    w.u8(11);
    w.str('NETSCAPE2.0');
    w.u8(3);
    w.u8(1);
    w.u16(0); // 0 = infinite loop
    w.u8(0);

    for (let f = 0; f < framesRGBA.length; f++) {
      // Graphic Control Extension
      w.u8(0x21);
      w.u8(0xf9);
      w.u8(4);
      w.u8(0x04); // Disposal: do not dispose (full frame overwrite)
      w.u16(delayCs);
      w.u8(0); // Transparent index (unused)
      w.u8(0);

      // Image Descriptor
      w.u8(0x2c);
      w.u16(0);
      w.u16(0);
      w.u16(width);
      w.u16(height);
      w.u8(0); // No local color table, not interlaced

      // Image Data (LZW)
      w.u8(minCodeSize);
      const indices = mapFrameToIndices(framesRGBA[f], srcW, srcH, scale, palette, map);
      const lzw = lzwEncode(indices, minCodeSize);
      w.bytes(lzw);

      if (onProgress) onProgress((f + 1) / framesRGBA.length);
      if (yieldFn && (f % 3 === 2)) await yieldFn();
    }

    w.u8(0x3b); // GIF Trailer
    return w.result();
  }

  return { encodeGIF, lzwEncode };
});
