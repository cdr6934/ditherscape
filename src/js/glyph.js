// Glyph Transitions: generative ASCII / glyph-field animation with scene wipes.
// Ported from the standalone "Glyph Transitions" sketch. The engine is unchanged;
// it is wrapped in create() so DitherScape can start/stop it as a view mode and
// step it frame-by-frame for GIF export.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.glyph = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * @param {HTMLCanvasElement} canvas  target canvas (set to 960×960)
   * @param {{controlsEl?: HTMLElement, statsEl?: HTMLElement, seedInput?: HTMLInputElement}} opts
   */
  function create(canvas, opts = {}) {
    const { controlsEl, statsEl, seedInput } = opts;
    let running = false;
    let rafId = null;

    const S = {
      chaos: 0.7, mutate: 0.8, glitch: 0.6, tear: 0.35, invert: 0.15,
      cell: 8, depth: 5, maxScale: 3,
      density: 0.08, contrast: 1.1, quant: 0,
      speed: 1, hold: 2.6, trans: 1.3,
      rampMode: 'mix', paletteMode: 'mix', lightBg: false, sidebar: true, header: true,
      layers: { bands: true, boxes: true, noise: true, rings: true, plaid: true, sweep: true },
      wipes: { diagonal: true, scan: true, radial: true, dissolve: true, noise: true, columns: true, spiral: true, blocks: true },
      // Pictures: imported images rendered through the glyph ramps inside regions.
      picChance: 0.5, picBlend: 0.15, picFit: 'region', picDrift: 0.5,
      // 3D models (live pictures): turntable speed relative to the model's own speed.
      modelSpin: 1,
    };
    const SIZE = 960, BASE_BG = '#0b0b0b';

    // =====================================================================
    // pictures: each is stored as a normalized luminance grid (max 320 px side)
    // =====================================================================
    const PIC_MAX = 320;
    const pictures = [];
    let picIdSeq = 1;
    function makePicture(source, name) {
      const sw = source.naturalWidth || source.videoWidth || source.width;
      const sh = source.naturalHeight || source.videoHeight || source.height;
      if (!sw || !sh) throw new Error('picture has no size');
      const k = Math.min(1, PIC_MAX / Math.max(sw, sh));
      const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(source, 0, 0, w, h);
      const d = cx.getImageData(0, 0, w, h).data;
      const lum = new Float32Array(w * h);
      const hist = new Uint32Array(256);
      for (let i = 0; i < w * h; i++) {
        const a = d[i * 4 + 3] / 255;
        // Transparent areas read as background (dark).
        const l = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) * a;
        lum[i] = l; hist[l | 0]++;
      }
      // Auto-levels: stretch the 2nd..98th percentile to 0..1 so dim photos still read.
      const pct = q => { let acc = 0; const target = q * w * h; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; } return 255; };
      const lo = pct(0.02), hi = Math.max(lo + 1, pct(0.98));
      for (let i = 0; i < lum.length; i++) lum[i] = clamp((lum[i] - lo) / (hi - lo));
      const thumb = document.createElement('canvas');
      const tk = 64 / Math.max(w, h); thumb.width = Math.max(1, Math.round(w * tk)); thumb.height = Math.max(1, Math.round(h * tk));
      thumb.getContext('2d').drawImage(c, 0, 0, thumb.width, thumb.height);
      return { id: picIdSeq++, name: name || 'picture', w, h, lum, thumb };
    }
    // A live picture follows a 3D model (js/model3d.js): its luminance grid is
    // re-read from the model's canvas every frame while the model turns.
    function makeLivePicture(model, name) {
      const k = Math.min(1, PIC_MAX / Math.max(model.width, model.height));
      const w = Math.max(1, Math.round(model.width * k)), h = Math.max(1, Math.round(model.height * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const p = { id: picIdSeq++, name: name || model.name || 'model', w, h, lum: new Float32Array(w * h),
        live: model, cx: c.getContext('2d', { willReadFrequently: true }), hi: 0 };
      sampleLive(p);
      const thumb = document.createElement('canvas');
      const tk = 64 / Math.max(w, h); thumb.width = Math.max(1, Math.round(w * tk)); thumb.height = Math.max(1, Math.round(h * tk));
      thumb.getContext('2d').drawImage(c, 0, 0, thumb.width, thumb.height);
      p.thumb = thumb;
      return p;
    }
    function sampleLive(p) {
      const { w, h, lum } = p;
      p.cx.drawImage(p.live.canvas, 0, 0, w, h);
      const d = p.cx.getImageData(0, 0, w, h).data;
      const hist = new Uint32Array(256);
      for (let i = 0; i < w * h; i++) {
        const l = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
        lum[i] = l; hist[l | 0]++;
      }
      // Black background stays 0; stretch so the brightest 2% of the model reads as
      // white. Smoothed over frames so the levels don't pump while it turns.
      let acc = 0, hiNow = 255;
      for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= w * h * 0.02) { hiNow = v; break; } }
      hiNow = Math.max(40, hiNow);
      p.hi = p.hi ? p.hi * 0.85 + hiNow * 0.15 : hiNow;
      const inv = 1 / p.hi;
      for (let i = 0; i < lum.length; i++) lum[i] = clamp(lum[i] * inv);
    }
    // Sample a picture at (u,v) in 0..1, cover-fitted into a box with aspect `boxAsp` (w/h).
    function samplePic(p, u, v, boxAsp, zoom, panX, panY) {
      const picAsp = p.w / p.h;
      let su = 1, sv = 1;
      if (picAsp > boxAsp) su = boxAsp / picAsp; else sv = picAsp / boxAsp;
      su /= zoom; sv /= zoom;
      const pu = clamp(.5 + (u - .5) * su + panX * (1 - su) * .5, 0, .9999);
      const pv = clamp(.5 + (v - .5) * sv + panY * (1 - sv) * .5, 0, .9999);
      return p.lum[((pv * p.h) | 0) * p.w + ((pu * p.w) | 0)];
    }

    const cv = canvas;
    cv.width = SIZE; cv.height = SIZE;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // =====================================================================
    // rng / noise
    // =====================================================================
    let seedVal = (Math.random() * 1e9) >>> 0, rs = seedVal;
    const rnd = () => { rs |= 0; rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = a => a[(rnd() * a.length) | 0];
    const R = Math.random, rpick = a => a[(R() * a.length) | 0];
    const hash = (x, y, s = 0) => {
      let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const sm = t => t * t * (3 - 2 * t);
    const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
    function vnoise(x, y, s) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
      const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
      return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
    }
    const fbm = (x, y, s) => vnoise(x, y, s) * .55 + vnoise(x * 2.1, y * 2.1, s + 7) * .3 + vnoise(x * 4.3, y * 4.3, s + 13) * .15;

    // =====================================================================
    // glyph atlas with ink coverage per glyph (lets us build random ramps)
    // =====================================================================
    const FAMILIES = {
      digits: '0123456789',
      upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      lower: 'abcdefghijklmnopqrstuvwxyz',
      punct: '.,:;!?\'"`^~-_=+*/\\|()[]{}<>@#$%&',
      arrows: '←↑→↓↖↗↘↙«»<>^v',
      blocks: '░▒▓█▀▄▌▐■□▪▫▖▗▘▝▙▛▜▟',
      box: '─│┼├┤┬┴═║╬╱╲╳┌┐└┘',
      symbols: '×÷±§¶¤°·•○●◆◇◢◣◤◥≡≣∞≈≠',
    };
    const PRESET_RAMPS = [
      ' .·:;+=xX#', ' ·←↙↓↘→↗↑↖', ' .:<«[{(|!', ' 0123456789', ' .-=≡≣▒▓█',
      ' ·+×xX&@#', ' .?7?9$&8#', ' :ABCD8BB█', ' ·/\\╱╲╳XX#', ' ._-=+*%@#',
    ];
    const ATLAS = 16;
    const allChars = [...new Set(Object.values(FAMILIES).join('') + PRESET_RAMPS.join(''))].filter(c => c !== ' ');
    const AIDX = new Map(allChars.map((c, i) => [c, i]));
    const COVER = new Map();
    const atlas = document.createElement('canvas');
    atlas.width = allChars.length * ATLAS; atlas.height = ATLAS;
    {
      const a = atlas.getContext('2d');
      a.fillStyle = '#fff'; a.textAlign = 'center'; a.textBaseline = 'middle';
      a.font = `900 ${ATLAS + 2}px Menlo, "DejaVu Sans Mono", ui-monospace, monospace`;
      allChars.forEach((ch, i) => {
        if (ch === '█') { a.fillRect(i * ATLAS + 1, 1, ATLAS - 2, ATLAS - 2); return; }
        const m = a.measureText(ch).width || ATLAS;
        a.save(); a.translate(i * ATLAS + ATLAS / 2, ATLAS / 2 + 1);
        a.scale(Math.min(1.6, (ATLAS - 2) / m), 1); a.fillText(ch, 0, 0); a.restore();
      });
      const id = a.getImageData(0, 0, atlas.width, atlas.height), d = id.data;
      const ink = new Array(allChars.length).fill(0);
      for (let p = 0; p < d.length / 4; p++) {
        const on = d[p * 4 + 3] > 90; d[p * 4 + 3] = on ? 255 : 0;
        if (on) ink[((p % atlas.width) / ATLAS) | 0]++;
      }
      a.putImageData(id, 0, 0);
      allChars.forEach((c, i) => COVER.set(c, ink[i] / (ATLAS * ATLAS)));
    }
    COVER.set(' ', 0);
    const tintCache = new Map();
    function tinted(color) {
      let c = tintCache.get(color);
      if (c) return c;
      if (tintCache.size > 160) tintCache.clear();
      c = document.createElement('canvas'); c.width = atlas.width; c.height = atlas.height;
      const t = c.getContext('2d');
      t.drawImage(atlas, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, c.width, c.height);
      tintCache.set(color, c); return c;
    }
    function glyph(ch, x, y, size, color) {
      const i = AIDX.get(ch); if (i === undefined) return;
      ctx.drawImage(tinted(color), i * ATLAS, 0, ATLAS, ATLAS, x, y, size, size);
    }

    function randomRamp() {
      const fams = Object.keys(FAMILIES);
      let pool = FAMILIES[pick(fams)];
      if (rnd() < S.chaos * 0.6) pool += FAMILIES[pick(fams)];
      const n = 3 + ((rnd() * (4 + S.chaos * 8)) | 0);
      const chars = [...new Set(Array.from({ length: n }, () => pool[(rnd() * pool.length) | 0]))];
      chars.sort((a, b) => COVER.get(a) - COVER.get(b));
      if (rnd() < 0.15 * S.chaos) chars.reverse();
      return (rnd() < 0.6 ? ' ' : '') + chars.join('');
    }
    function getRamp() {
      const m = S.rampMode;
      if (m === 'preset' || (m === 'mix' && rnd() < 0.35)) return pick(PRESET_RAMPS);
      return randomRamp();
    }

    // =====================================================================
    // palettes
    // =====================================================================
    const PRESET_PALS = [
      { bg: BASE_BG, cols: ['#6b4a00', '#a86e00', '#e09200', '#ffb000', '#ffd060'], accent: '#a89bff', inv: '#ffb000' },
      { bg: BASE_BG, cols: ['#4a4a4a', '#777', '#a8a8a8', '#d8d8d8', '#ffffff'], accent: '#ffffff', inv: '#d0d0d0' },
      { bg: BASE_BG, cols: ['#4a3d90', '#7564d0', '#9a8af5', '#c2b6ff', '#ffb000'], accent: '#ffb000', inv: '#9d8cff' },
      { bg: BASE_BG, cols: ['#6b4a00', '#d48a00', '#ffb000', '#a89bff', '#ffffff'], accent: '#ffffff', inv: '#ffb000' },
    ];
    const hsl = (h, s, l) => `hsl(${((h % 360) + 360) % 360 | 0},${s | 0}%,${l | 0}%)`;
    function randomPalette() {
      const h = rnd() * 360, scheme = pick(['mono', 'duo', 'duo', 'split', 'tri']);
      const h2 = scheme === 'mono' ? h : scheme === 'duo' ? h + 180 : scheme === 'split' ? h + 150 : h + 120;
      const sat = 55 + rnd() * 45;
      const light = S.lightBg && rnd() < 0.25 * (0.5 + S.chaos);
      const cols = Array.from({ length: 5 }, (_, i) => {
        const t = i / 4, hh = h + (h2 - h) * (scheme === 'mono' ? 0 : t * t);
        return light ? hsl(hh, sat, 62 - t * 50) : hsl(hh, sat * (0.6 + 0.4 * t), 22 + t * 58);
      });
      if (rnd() < 0.3) cols[4] = light ? '#111' : '#fff';
      return { bg: light ? hsl(h + 30, 15 + rnd() * 25, 86 + rnd() * 8) : BASE_BG, cols,
        accent: hsl(h2 + (rnd() < .5 ? 0 : 60), 80, light ? 40 : 72), inv: cols[3] };
    }
    function getPalette(avoid) {
      let p, n = 0;
      do {
        const m = S.paletteMode;
        p = (m === 'preset' || (m === 'mix' && rnd() < 0.3)) ? pick(PRESET_PALS) : randomPalette();
      } while (p === avoid && n++ < 5);
      return p;
    }

    // =====================================================================
    // field layers (normalized coords 0..1)
    // =====================================================================
    const snapAng = () => rnd() < 0.75 - S.chaos * 0.5 ? pick([1, -1, 3, -3]) * Math.PI / 4 : rnd() * Math.PI * 2;
    function makeLayer(type) {
      const L = { type, ang: snapAng(), spd: (rnd() - .5) * 2, seed: (rnd() * 1e6) | 0 };
      L.c = Math.cos(L.ang); L.s = Math.sin(L.ang);
      switch (type) {
        case 'bands': L.freq = 2 + rnd() * (6 + S.chaos * 14); L.w = .2 + rnd() * .5; break;
        case 'boxes': L.boxes = Array.from({ length: 2 + ((rnd() * (2 + S.chaos * 6)) | 0) }, () => ({
          x: rnd(), y: rnd(), r: .05 + rnd() * .25, asp: .2 + rnd() * .8, rot: snapAng(), ax: (rnd() - .5) * .3, ay: (rnd() - .5) * .3, ph: rnd() * 6 }));
          L.soft = .02 + rnd() * .08; break;
        case 'noise': L.sc = 2 + rnd() * (4 + S.chaos * 10); break;
        case 'rings': L.cx = rnd(); L.cy = rnd(); L.freq = 3 + rnd() * 14; break;
        case 'plaid': L.f1 = 1 + rnd() * 10; L.f2 = 1 + rnd() * 10; break;
        case 'sweep': L.rep = 1 + ((rnd() * 4) | 0); break;
      }
      return L;
    }
    const TAU = Math.PI * 2;
    function evalLayer(L, x, y, t) {
      switch (L.type) {
        case 'bands': { const u = x * L.c + y * L.s; const v = .5 + .5 * Math.sin((u * L.freq + t * L.spd) * TAU);
          return sm(clamp((v - (1 - L.w)) / L.w)); }
        case 'boxes': { let f = 0;
          for (const b of L.boxes) {
            const bx = b.x + Math.sin(t * .4 + b.ph) * b.ax, by = b.y + Math.cos(t * .33 + b.ph) * b.ay;
            const dx = x - bx, dy = y - by, cr = Math.cos(b.rot), sr = Math.sin(b.rot);
            const d = Math.max(Math.abs(dx * cr + dy * sr) - b.r, Math.abs(-dx * sr + dy * cr) - b.r * b.asp);
            f = Math.max(f, 1 - sm(clamp(d / L.soft + .5)));
          }
          return f; }
        case 'noise': return clamp((fbm(x * L.sc + t * L.spd * .5, y * L.sc - t * .1, L.seed) - .2) * 1.6);
        case 'rings': { const d = Math.hypot(x - L.cx, y - L.cy); return .5 + .5 * Math.sin((d * L.freq - t * L.spd) * TAU); }
        case 'plaid': return (.5 + .5 * Math.sin((x * L.f1 + t * L.spd * .3) * TAU)) * (.5 + .5 * Math.sin((y * L.f2 - t * .2) * TAU));
        case 'sweep': { const u = (x * L.c + y * L.s) * L.rep + t * L.spd * .25; return u - Math.floor(u); }
      }
      return 0;
    }
    const COMBINE = {
      max: (a, b) => Math.max(a, b), add: (a, b) => Math.min(1, a + b * .7), mul: (a, b) => a * (.3 + b),
      diff: (a, b) => Math.abs(a - b), screen: (a, b) => 1 - (1 - a) * (1 - b), xor: (a, b) => (a > .5) !== (b > .5) ? Math.max(a, b) : Math.min(a, b) * .5,
    };
    function makeRecipe() {
      let avail = Object.keys(S.layers).filter(k => S.layers[k]);
      if (!avail.length) avail = ['noise'];
      const n = 1 + ((rnd() * (1.5 + S.chaos * 3)) | 0);
      const ops = S.chaos < .3 ? ['max', 'screen'] : Object.keys(COMBINE);
      return { layers: Array.from({ length: n }, () => makeLayer(pick(avail))), ops: Array.from({ length: n }, () => pick(ops)) };
    }

    // =====================================================================
    // scenes: recursive split into regions, each a little world of its own
    // =====================================================================
    let COLS, ROWS, SIDEBAR, HEADER, CELL;
    function layoutGrid() {
      CELL = S.cell; COLS = Math.floor(SIZE / CELL); ROWS = COLS;
      SIDEBAR = S.sidebar ? Math.max(3, Math.round(COLS * 0.07)) : 0;
      HEADER = S.header ? 2 : 0;
    }
    function makeRegions() {
      const leaves = [];
      const split = (x, y, w, h, d) => {
        const pSplit = d < 1 ? 1 : (0.3 + 0.6 * S.chaos) * (1 - d / (S.depth + 1));
        if (d < S.depth && w >= 6 && h >= 6 && rnd() < pSplit) {
          const vert = w > h * 1.3 ? true : h > w * 1.3 ? false : rnd() < .5;
          const span = vert ? w : h, lo = .5 - (.15 + .3 * S.chaos), hi = .5 + (.15 + .3 * S.chaos);
          const k = clamp(Math.round(span * (lo + rnd() * (hi - lo)) / 2) * 2, 2, span - 2);
          if (vert) { split(x, y, k, h, d + 1); split(x + k, y, w - k, h, d + 1); }
          else { split(x, y, w, k, d + 1); split(x, y + k, w, h - k, d + 1); }
        } else {
          let sc = 1; while (sc < S.maxScale && rnd() < .2 + .3 * S.chaos && w >= (sc + 1) * 2 && h >= (sc + 1) * 2) sc++;
          const cx = (x + w / 2) / COLS, cy = (y + h / 2) / ROWS;
          leaves.push({ x, y, w, h, ramp: getRamp(), scale: sc, delay: rnd(), cx, cy,
            flip: rnd() < S.chaos * .25, alt: rnd() < S.chaos * .4, accent: rnd() < .3,
            rot: rnd() < S.chaos * .5 ? snapAng() : 0, zoom: 1 + (rnd() - .5) * 1.5 * S.chaos, tOff: rnd() * 20 * S.chaos,
            tScale: rnd() < S.chaos * .3 ? rnd() * 3 : 1, invProb: S.invert * (rnd() < .4 ? 2 : .5) });
        }
      };
      split(SIDEBAR, HEADER, COLS - SIDEBAR, ROWS - HEADER, 0);
      assignPictures(leaves);
      return leaves;
    }
    // Picks which regions show a picture. Only consumes randomness when pictures
    // exist, so seeds without pictures look exactly as before.
    let picCursor = 0;
    function assignPictures(leaves) {
      if (!pictures.length || S.picChance <= 0) return;
      const canvasPic = rnd() * pictures.length | 0;
      let any = false;
      for (const r of leaves) {
        if (rnd() >= S.picChance || r.w < 4 || r.h < 4) continue;
        any = true;
        setPicRegion(r, S.picFit === 'canvas' ? canvasPic : (picCursor++ % pictures.length));
      }
      if (!any) {
        // Always show at least one picture: use the largest region.
        const big = leaves.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), leaves[0]);
        if (big) setPicRegion(big, S.picFit === 'canvas' ? canvasPic : (picCursor++ % pictures.length));
      }
    }
    function setPicRegion(r, idx) {
      r.pic = pictures[idx].id;
      // Photos need detail: full-resolution cells, upright, not inverted, long ramps.
      r.scale = 1; r.rot = 0; r.zoom = 1; r.flip = false;
      r.ramp = rnd() < .75 ? pick(PRESET_RAMPS) : r.ramp;
      r.picPh = rnd() * TAU; r.picPanX = rnd() * 2 - 1; r.picPanY = rnd() * 2 - 1;
    }
    function picField(r, x, y, t) {
      const p = pictures.find(q => q.id === r.pic);
      if (!p) return null;
      const drift = S.picDrift;
      const zoom = 1 + drift * (.12 + .1 * Math.sin(t * .15 + r.picPh));
      const panX = r.picPanX * Math.cos(t * .11 * drift + r.picPh);
      const panY = r.picPanY * Math.sin(t * .09 * drift + r.picPh);
      if (S.picFit === 'canvas') {
        const u = (x - SIDEBAR) / (COLS - SIDEBAR), v = (y - HEADER) / (ROWS - HEADER);
        return samplePic(p, u, v, (COLS - SIDEBAR) / (ROWS - HEADER), zoom, panX * .3, panY * .3);
      }
      return samplePic(p, (x - r.x) / r.w, (y - r.y) / r.h, r.w / r.h, zoom, panX, panY);
    }

    function makeScene(prevPal) {
      const pal = getPalette(prevPal);
      const regions = makeRegions();
      const lookup = new Int32Array(COLS * ROWS).fill(-1);
      regions.forEach((r, i) => { for (let y = r.y; y < r.y + r.h; y++) lookup.fill(i, y * COLS + r.x, y * COLS + r.x + r.w); });
      return { pal, pal2: getPalette(pal), recipe: makeRecipe(), regions, lookup,
        quant: S.quant || (rnd() < S.chaos * .3 ? 2 + ((rnd() * 5) | 0) : 0),
        sidebar: Array.from({ length: 8 + ((rnd() * 10) | 0) }, () => (rnd() * SB_PATTERNS.length) | 0), sbSeed: (rnd() * 1e6) | 0 };
    }
    function field(sc, r, x, y, t) {
      let nx = x / COLS, ny = y / ROWS;
      if (r.rot || r.zoom !== 1) {
        const dx = (nx - r.cx) * r.zoom, dy = (ny - r.cy) * r.zoom, c = Math.cos(r.rot), s = Math.sin(r.rot);
        nx = r.cx + dx * c - dy * s; ny = r.cy + dx * s + dy * c;
      }
      const tt = t * r.tScale + r.tOff, L = sc.recipe.layers, O = sc.recipe.ops;
      let f = evalLayer(L[0], nx, ny, tt);
      for (let i = 1; i < L.length; i++) f = COMBINE[O[i]](f, evalLayer(L[i], nx, ny, tt));
      if (r.pic) {
        const pf = picField(r, x, y, t);
        if (pf !== null) f = pf * (1 - S.picBlend) + f * S.picBlend;
      }
      f = clamp((f - .5) * S.contrast + .5 + S.density);
      if (sc.quant) f = Math.round(f * sc.quant) / sc.quant;
      return r.flip ? 1 - f : f;
    }

    // =====================================================================
    // transitions
    // =====================================================================
    let wipe = null;
    function makeWipe() {
      let types = Object.keys(S.wipes).filter(k => S.wipes[k]);
      if (!types.length) types = ['dissolve'];
      const w = { type: pick(types), ang: rnd() * TAU, cx: rnd(), cy: rnd(), width: .05 + rnd() * (.1 + .3 * S.chaos),
        block: 2 + ((rnd() * 10) | 0), arms: 1 + ((rnd() * 4) | 0), s: (rnd() * 1e6) | 0, rev: rnd() < .5 };
      w.c = Math.cos(w.ang); w.sn = Math.sin(w.ang);
      return w;
    }
    function edgeOf(w, x, y, reg) {
      const nx = x / COLS, ny = y / ROWS;
      let e;
      switch (w.type) {
        case 'diagonal': e = ((nx - .5) * w.c + (ny - .5) * w.sn) / 1.42 + .5; break;
        case 'scan': e = Math.abs(w.c) > Math.abs(w.sn) ? (w.c > 0 ? nx : 1 - nx) : (w.sn > 0 ? ny : 1 - ny); break;
        case 'radial': e = Math.hypot(nx - w.cx, ny - w.cy) / 1.42; break;
        case 'dissolve': e = reg ? reg.delay : hash(x, y, w.s); break;
        case 'noise': e = fbm(nx * 4, ny * 4, w.s); e = clamp((e - .2) * 1.6); break;
        case 'columns': e = hash((x / w.block) | 0, 0, w.s) * .7 + ny * .3; break;
        case 'spiral': { const a = Math.atan2(ny - w.cy, nx - w.cx) / TAU + .5, d = Math.hypot(nx - w.cx, ny - w.cy);
          e = ((a * w.arms + d * 2) % 1); break; }
        case 'blocks': e = hash((x / w.block) | 0, (y / w.block) | 0, w.s); break;
      }
      return w.rev ? 1 - e : e;
    }
    const progressAt = (k, w, x, y, reg) => (k * (1 + w.width) - edgeOf(w, x, y, reg)) / w.width;

    // =====================================================================
    // chrome: sidebar tiles + header counters
    // =====================================================================
    const SB_PATTERNS = [
      (x, y) => ((x + y) & 1) ? '█' : ' ', (x, y) => (y & 1) ? '▀' : ' ', (x, y) => (x & 1) ? '▌' : '▐',
      (x, y, t) => '0123456789'[(x + y + t) % 10], (x, y) => ((x + y) % 3 === 0) ? '╲' : '/',
      (x, y) => (x % 3 === 1 && y % 2 === 0) ? '█' : '▄', (x, y, t) => '«»'[(x + t) & 1], (x, y, t) => 'ABCD'[(y + t) % 4],
      (x, y) => (y % 3 === 0) ? '═' : '░', (x, y, t) => ((x * 7 + y * 3 + t) % 5 === 0) ? '■' : '·',
    ];
    function drawChrome(sc, t) {
      const P = sc.pal, tick = (t * 6) | 0;
      if (P.bg !== BASE_BG) { ctx.fillStyle = P.bg; ctx.fillRect(0, 0, SIDEBAR * CELL, SIZE); ctx.fillRect(0, 0, SIZE, HEADER * CELL); }
      if (SIDEBAR) {
        const n = sc.sidebar.length, tileH = Math.max(2, Math.floor((ROWS - HEADER) / n));
        sc.sidebar.forEach((pi, i) => {
          const pat = SB_PATTERNS[pi], col = hash(i, 1, sc.sbSeed) < .3 ? P.accent : P.cols[3];
          for (let y = 0; y < tileH - 1; y++) for (let x = 0; x < SIDEBAR - 1; x++)
            glyph(pat(x, y, tick + i), x * CELL, (HEADER + i * tileH + y) * CELL, CELL, col);
        });
      }
      if (HEADER) for (let x = 0; x < COLS; x++) {
        const v = (x * 7 + tick) % 40;
        glyph(x < SIDEBAR ? '»' : (v < 10 ? '█' : String(((x + tick) >> 2) % 10)), x * CELL, 0, CELL, x < SIDEBAR ? P.accent : P.cols[3]);
        glyph((Math.sin(x * .3 + t * 2) > .2) ? '▀' : '0123456789'[(x + (tick >> 1)) % 10], x * CELL, CELL, CELL, P.cols[4]);
      }
    }

    // =====================================================================
    // cell renderer
    // =====================================================================
    let frame = 0;
    const rowShift = new Int16Array(512);
    function drawCell(sc, x, y, t, scramble) {
      const sx = ((x + rowShift[y]) % COLS + COLS) % COLS;
      const ri = sc.lookup[y * COLS + sx]; if (ri < 0) return;
      const r = sc.regions[ri];
      let s = r.scale;
      const lx = sx - r.x, ly = y - r.y;
      if (s > 1 && !scramble && !rowShift[y]) {
        const bx = lx - lx % s, by = ly - ly % s;
        if (bx + s > r.w || by + s > r.h) s = 1;
        else if (lx % s || ly % s) return;
      } else s = 1;
      const P = r.alt ? sc.pal2 : sc.pal, sz = s * CELL, px = x * CELL, py = y * CELL;
      let f = field(sc, r, sx + s / 2, y + s / 2, t), ramp = r.ramp, inv = false;
      if (scramble) {
        if (hash(x, y, frame) < S.glitch) { ramp = (hash(x, y, frame + 1) < .5 ? PRESET_RAMPS : sc.regions.map(q => q.ramp))[(hash(y, x, frame + 2) * 10) | 0] || ramp; f = hash(y, x, frame); }
        if (hash(x, y, frame + 3) < S.glitch * .3) inv = true;
      }
      if (!inv && f > .78 && hash((x / 2) | 0, (y / 2) | 0, ri) < r.invProb) inv = true;
      const ch = ramp[Math.min(ramp.length - 1, (f * ramp.length) | 0)];
      if (P.bg !== BASE_BG || inv) { ctx.fillStyle = inv ? P.inv : P.bg; ctx.fillRect(px, py, sz, sz); }
      if (inv) { glyph(ch === ' ' ? '#' : ch, px, py, sz, P.bg); return; }
      if (ch === ' ') return;
      let col = P.cols[Math.min(4, (f * 5.2) | 0)];
      if (r.accent && f > .6) col = P.accent;
      glyph(ch, px, py, sz, col);
    }

    // =====================================================================
    // state + loop
    // =====================================================================
    let cur, next = null, tScene = 0, tTrans = 0, paused = false, time = 0;
    function rebuild() { layoutGrid(); rs = seedVal; cur = makeScene(null); next = null; tScene = 0; }
    function startTransition() { if (next) return; next = makeScene(cur.pal); wipe = makeWipe(); tTrans = 0; }
    function mutate() {
      const r = rpick(cur.regions);
      const what = R();
      if (what < .4) r.ramp = getRamp();
      else if (what < .6) r.alt = !r.alt;
      else if (what < .75) r.flip = !r.flip;
      else if (what < .9) { r.rot = snapAng(); r.zoom = 1 + (R() - .5) * 1.5 * S.chaos; }
      else r.accent = !r.accent;
    }
    function updateTear(transitioning) {
      const chance = transitioning ? S.tear : S.tear * S.chaos * .08;
      const band = 1 + ((R() * 6) | 0);
      if (frame % 3 === 0) for (let y = 0; y < ROWS; y += band) {
        const v = R() < chance * .25 ? Math.round((R() - .5) * COLS * .3 * S.tear) : 0;
        for (let k = 0; k < band && y + k < ROWS; k++) rowShift[y + k] = y + k < HEADER ? 0 : v;
      }
    }

    function step(dt) {
      if (!paused) {
        time += dt * S.speed; tScene += dt; frame++;
        if (!next && tScene > S.hold) startTransition();
        if (next) { tTrans += dt / S.trans; if (tTrans >= 1) { cur = next; next = null; tScene = 0; } }
        if (R() < S.mutate * dt * 3) mutate();
        updateTear(!!next);
        for (const p of pictures) if (p.live) p.live.advance(dt * S.speed * S.modelSpin);
      }
      render();
    }
    let fps = 0;
    function render() {
      for (const p of pictures) if (p.live) sampleLive(p);
      ctx.fillStyle = BASE_BG; ctx.fillRect(0, 0, SIZE, SIZE);
      drawChrome(next && tTrans > .5 ? next : cur, time);
      for (let y = HEADER; y < ROWS; y++) for (let x = SIDEBAR; x < COLS; x++) {
        if (!next) { drawCell(cur, x, y, time, false); continue; }
        const ri = next.lookup[y * COLS + x];
        const p = progressAt(tTrans, wipe, x, y, next.regions[ri]);
        if (p >= 1) drawCell(next, x, y, time, false);
        else if (p <= 0) drawCell(cur, x, y, time, false);
        else drawCell(hash(x, y, frame >> 1) < p ? next : cur, x, y, time, true);
      }
      if (statsEl) statsEl.textContent = `${COLS}×${ROWS} · ${cur.regions.length} regions · ${cur.recipe.layers.map(l => l.type).join('+')}${pictures.length ? ' · ' + cur.regions.filter(r => r.pic).length + ' picture regions' : ''}${next ? ' → ' + wipe.type : ''}${running ? ' · ' + fps.toFixed(0) + ' fps' : ''}`;
    }
    // =====================================================================
    // controls (same parameters as the original panel, in DitherScape's styles)
    // =====================================================================
    const SPEC = [
      { sec: 'Randomness' },
      { k: 'chaos', min: 0, max: 1, step: .01, apply: 'next' },
      { k: 'mutate', min: 0, max: 4, step: .05, label: 'mutation' },
      { k: 'glitch', min: 0, max: 1, step: .01 },
      { k: 'tear', min: 0, max: 1, step: .01 },
      { k: 'invert', min: 0, max: .6, step: .01, apply: 'next' },
      { sec: 'Grid' },
      { k: 'cell', min: 4, max: 24, step: 1, label: 'cell px', apply: 'rebuild' },
      { k: 'depth', min: 0, max: 8, step: 1, label: 'split depth', apply: 'next' },
      { k: 'maxScale', min: 1, max: 6, step: 1, label: 'max scale', apply: 'next' },
      { sec: 'Tone' },
      { k: 'density', min: -.5, max: .5, step: .01 },
      { k: 'contrast', min: .2, max: 4, step: .05 },
      { k: 'quant', min: 0, max: 8, step: 1, label: 'posterize', apply: 'next' },
      { sec: 'Time' },
      { k: 'speed', min: 0, max: 5, step: .05 },
      { k: 'hold', min: .2, max: 12, step: .1, label: 'hold s' },
      { k: 'trans', min: .1, max: 6, step: .1, label: 'transition s' },
      { sec: 'Style' },
      { k: 'rampMode', options: ['mix', 'random', 'preset'], label: 'glyph sets', apply: 'next' },
      { k: 'paletteMode', options: ['mix', 'random', 'preset'], label: 'palettes', apply: 'next' },
      { checks: ['lightBg', 'sidebar', 'header'], labels: { lightBg: 'light bgs' }, apply: { sidebar: 'rebuild', header: 'rebuild' } },
      { sec: 'Pictures' },
      { k: 'picChance', min: 0, max: 1, step: .05, label: 'picture regions', apply: 'next' },
      { k: 'picBlend', min: 0, max: 1, step: .05, label: 'pattern blend' },
      { k: 'picDrift', min: 0, max: 2, step: .05, label: 'pan / zoom' },
      { k: 'picFit', options: ['region', 'canvas'], label: 'picture fit', apply: 'next' },
      { k: 'modelSpin', min: 0, max: 4, step: .05, label: '3D model spin' },
      { sec: 'Field layers' }, { group: 'layers', apply: 'next' },
      { sec: 'Wipes' }, { group: 'wipes' },
    ];
    const refreshers = [];
    const fmt = v => Math.abs(v) >= 10 || Number.isInteger(v) ? String(v) : v.toFixed(2);
    const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    function onApply(a) { if (a === 'rebuild') { rebuild(); if (!running) render(); } }
    if (controlsEl) {
      controlsEl.innerHTML = '';
      for (const it of SPEC) {
        if (it.sec) { controlsEl.append(mk('div', 'glyph-sec', it.sec)); continue; }
        if (it.k) {
          const name = it.label || it.k;
          if (it.options) {
            const lab = mk('label', 'field glyph-field');
            const sel = document.createElement('select');
            it.options.forEach(o => sel.add(new Option(o, o)));
            sel.addEventListener('change', () => { S[it.k] = sel.value; onApply(it.apply); });
            lab.append(mk('span', 'field-label', name), sel);
            controlsEl.append(lab); refreshers.push(() => { sel.value = S[it.k]; });
          } else {
            const lab = mk('label', 'slider-field glyph-field');
            const headRow = mk('div', 'slider-head');
            const out = mk('span', 'mono-val');
            headRow.append(mk('span', null, name), out);
            const inp = Object.assign(document.createElement('input'), { type: 'range', min: it.min, max: it.max, step: it.step });
            inp.addEventListener('input', () => { S[it.k] = +inp.value; out.textContent = fmt(+inp.value); if (it.apply === 'rebuild') onApply('rebuild'); });
            lab.append(headRow, inp);
            controlsEl.append(lab); refreshers.push(() => { inp.value = S[it.k]; out.textContent = fmt(S[it.k]); });
          }
          continue;
        }
        const box = mk('div', 'glyph-checks');
        const obj = it.group ? S[it.group] : S, keys = it.group ? Object.keys(S[it.group]) : it.checks;
        for (const key of keys) {
          const l = mk('label', 'glyph-check'), cb = Object.assign(document.createElement('input'), { type: 'checkbox' });
          cb.addEventListener('change', () => { obj[key] = cb.checked; if (it.apply && typeof it.apply === 'object') onApply(it.apply[key]); });
          l.append(cb, mk('span', null, (it.labels && it.labels[key]) || key)); box.append(l); refreshers.push(() => { cb.checked = obj[key]; });
        }
        controlsEl.append(box);
      }
    }
    const refreshUI = () => { refreshers.forEach(f => f()); if (seedInput) seedInput.value = seedVal; };

    function shuffleParams() {
      const r = (a, b) => a + R() * (b - a);
      Object.assign(S, {
        chaos: +r(.2, 1).toFixed(2), mutate: +r(0, 3).toFixed(2), glitch: +r(.1, 1).toFixed(2), tear: +(R() < .5 ? r(0, .8) : 0).toFixed(2),
        invert: +r(0, .4).toFixed(2), depth: (r(2, 8)) | 0, maxScale: (r(1, 5)) | 0, density: +r(-.15, .3).toFixed(2),
        contrast: +r(.7, 2.5).toFixed(2), quant: R() < .3 ? (r(2, 7) | 0) : 0, speed: +r(.3, 2.5).toFixed(2),
        hold: +r(.6, 5).toFixed(1), trans: +r(.4, 2.5).toFixed(1), rampMode: rpick(['mix', 'random', 'preset']),
        paletteMode: rpick(['mix', 'random', 'preset']), lightBg: R() < .5,
      });
      for (const g of ['layers', 'wipes']) {
        const ks = Object.keys(S[g]); ks.forEach(k => { S[g][k] = R() < .6; });
        if (!ks.some(k => S[g][k])) S[g][rpick(ks)] = true;
      }
      if (R() < .3) { S.cell = rpick([5, 6, 8, 10, 12, 16]); rebuild(); }
      refreshUI(); tScene = S.hold; startTransition();
    }

    // =====================================================================
    // run loop + public API
    // =====================================================================
    let last = 0, fpsAcc = 0, fpsN = 0;
    function loop(now) {
      if (!running) return;
      const dtReal = Math.min(.05, (now - last) / 1000); last = now;
      fpsAcc += dtReal; fpsN++; if (fpsAcc > .5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
      step(dtReal);
      rafId = requestAnimationFrame(loop);
    }

    rebuild(); refreshUI(); render();

    return {
      canvas: cv,
      size: SIZE,
      start() { if (running) return; running = true; last = performance.now(); rafId = requestAnimationFrame(loop); },
      stop() { running = false; if (rafId) cancelAnimationFrame(rafId); rafId = null; },
      isRunning: () => running,
      /** Advance the animation by dt seconds and draw (used for frame-exact GIF capture). */
      step,
      render,
      nextScene() { tScene = S.hold; startTransition(); },
      reroll() { cur = makeScene(cur.pal); next = null; tScene = 0; if (!running || paused) render(); },
      shuffle() { shuffleParams(); },
      togglePause() { paused = !paused; return paused; },
      isPaused: () => paused,
      getSeed: () => seedVal,
      setSeed(v) { seedVal = (parseInt(v, 10) >>> 0) || 1; rebuild(); refreshUI(); render(); },
      getFrame: () => frame,
      /** Add an image (HTMLImageElement / canvas / ImageBitmap). Returns its id. */
      addPicture(source, name) {
        const p = makePicture(source, name);
        pictures.push(p);
        tScene = S.hold; startTransition();
        if (!running) render();
        return p.id;
      },
      /** Add a 3D model from js/model3d.js as a live picture. Returns its id. */
      addModel(model, name) {
        const p = makeLivePicture(model, name);
        pictures.push(p);
        tScene = S.hold; startTransition();
        if (!running) render();
        return p.id;
      },
      /** The 3D models currently used as pictures (for drag-to-orbit). */
      liveModels: () => pictures.filter(p => p.live).map(p => p.live),
      removePicture(id) {
        const i = pictures.findIndex(p => p.id === id);
        if (i < 0) return;
        const [gone] = pictures.splice(i, 1);
        if (gone.live) gone.live.dispose();
        // Regions still pointing at it fall back to the pattern field; roll a new scene.
        tScene = S.hold; startTransition();
        if (!running) render();
      },
      getPictures: () => pictures.map(p => ({ id: p.id, name: p.name, width: p.w, height: p.h, thumb: p.thumb, is3d: !!p.live })),
      pictureRegionCount: () => [cur, next].filter(Boolean).reduce((n, sc) => n + sc.regions.filter(r => r.pic).length, 0),
      settings: S,
    };
  }

  return { create };
});
