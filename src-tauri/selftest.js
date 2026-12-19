// Injected by src-tauri/src/selftest.rs in debug self-test mode only.
// Drives the real UI: imports an image via the file input (and via drag & drop),
// then exports every format through the Export button and the native save path.
(async () => {
  if (window.__ditherSelftestStarted) return;
  window.__ditherSelftestStarted = true;

  const core = window.__TAURI__.core;
  const t0 = performance.now();
  const log = msg => core.invoke('selftest_log', { message: `[${((performance.now() - t0) / 1000).toFixed(1)}s] ${msg}` });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = id => document.getElementById(id);
  let failures = 0;
  const pass = msg => log('PASS ' + msg);
  const fail = msg => { failures++; return log('FAIL ' + msg); };

  // Surface page errors in the test output.
  window.addEventListener('error', e => log('page error: ' + e.message + ' @ ' + (e.filename || '') + ':' + e.lineno + ' ' + ((e.error && e.error.stack) || '')));
  window.addEventListener('unhandledrejection', e => log('unhandled rejection: ' + (e.reason && e.reason.message || e.reason)));
  const origError = console.error.bind(console);
  console.error = (...args) => { log('console.error: ' + args.map(a => (a && a.message) || a).join(' ')); origError(...args); };

  // window.__TAURI__.core is frozen, so saves are recorded on the Rust side instead.
  const savedList = async () => (await core.invoke('selftest_saved')).map(([name, bytes]) => ({ name, bytes, ok: true }));
  let lastSaveError = null;
  const origConsoleError = console.error;
  console.error = (...args) => {
    if (String(args[0]).includes('save failed')) lastSaveError = args.map(a => (a && a.message) || a).join(' ');
    origConsoleError(...args);
  };

  async function waitFor(pred, timeoutMs, what) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (pred()) return true;
      await sleep(100);
    }
    throw new Error('timed out waiting for ' + what);
  }

  async function waitForSave(prevCount, timeoutMs) {
    const t0 = Date.now();
    lastSaveError = null;
    while (Date.now() - t0 < timeoutMs) {
      const list = await savedList();
      if (list.length > prevCount) return list[list.length - 1];
      if (lastSaveError) return { err: lastSaveError };
      await sleep(200);
    }
    throw new Error('timed out waiting for save');
  }


  // --- 3D model fixtures, built here so the test needs no extra files ---
  function cubeGLB() {
    const pos = [], nrm = [], idx = [];
    const faces = [[[1,0,0],[0,1,0],[0,0,1]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[0,0,1],[1,0,0]],
                   [[0,-1,0],[1,0,0],[0,0,1]],[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[0,1,0],[1,0,0]]];
    for (const [n, u, v] of faces) {
      const base = pos.length / 3;
      for (const [a, b] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        pos.push(n[0] + a * u[0] + b * v[0], n[1] + a * u[1] + b * v[1], n[2] + a * u[2] + b * v[2]);
        nrm.push(...n);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const bin = new Uint8Array(24 * 12 * 2 + 36 * 2);
    new Float32Array(bin.buffer, 0, 72).set(pos);
    new Float32Array(bin.buffer, 288, 72).set(nrm);
    new Uint16Array(bin.buffer, 576, 36).set(idx);
    const json = JSON.stringify({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, rotation: [0.2, 0.3, 0, 0.93] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.9, 0.55, 0.3, 1], metallicFactor: 0, roughnessFactor: 0.6 } }],
      buffers: [{ byteLength: bin.length }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 288 }, { buffer: 0, byteOffset: 288, byteLength: 288 }, { buffer: 0, byteOffset: 576, byteLength: 72 }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] },
        { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
        { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
      ],
    });
    let jb = new TextEncoder().encode(json);
    const jpad = (4 - (jb.length % 4)) % 4;
    const jsonChunk = new Uint8Array(jb.length + jpad).fill(0x20); jsonChunk.set(jb);
    const total = 12 + 8 + jsonChunk.length + 8 + bin.length;
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonChunk.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jsonChunk, 20);
    const o = 20 + jsonChunk.length;
    dv.setUint32(o, bin.length, true); dv.setUint32(o + 4, 0x004e4942, true); out.set(bin, o + 8);
    return new File([out], 'cube.glb', { type: 'model/gltf-binary' });
  }
  const OBJ_TEXT = 'v -1 -1 -1\nv 1 -1 -1\nv 1 1 -1\nv -1 1 -1\nv 0 0 1.5\nf 1 2 3 4\nf 1 2 5\nf 2 3 5\nf 3 4 5\nf 4 1 5\n';
  const STL_TEXT = 'solid t\n' + [
    [[0,0,0],[1,0,0],[0,1,0]], [[0,0,0],[0,0,1],[1,0,0]], [[0,0,0],[0,1,0],[0,0,1]], [[1,0,0],[0,0,1],[0,1,0]],
  ].map(t => 'facet normal 0 0 0\nouter loop\n' + t.map(v => `vertex ${v.join(' ')}\n`).join('') + 'endloop\nendfacet\n').join('') + 'endsolid t\n';
  const canvasHash = c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0;
    return h;
  };
  const pick = (input, file) => {
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const dragOn = async node => {
    const r = node.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const opts = { bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: 1, isPrimary: true };
    node.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: x, clientY: y }));
    for (let i = 1; i <= 6; i++) {
      node.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: x + i * 12, clientY: y + i * 4 }));
      await sleep(16);
    }
    node.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: x + 72, clientY: y + 24, buttons: 0 }));
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x + 72, clientY: y + 24 }));
  };
  async function exportAs(fmt, ext, timeout, prefix) {
    const sel = $('exportFormatSelect');
    sel.value = fmt;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const before = (await savedList()).length;
    $('exportBtn').click();
    try {
      const s = await waitForSave(before, timeout);
      if (s.err || !s.ok) await fail(`${prefix} export ${fmt}: ${s.err || 'not saved'}`);
      else if (!s.name.endsWith('.' + ext)) await fail(`${prefix} export ${fmt}: saved as ${s.name}`);
      else pass(`${prefix} export ${fmt} -> ${s.name} (${s.bytes} bytes)`);
    } catch (e) {
      await fail(`${prefix} export ${fmt}: ${e.message}`);
    }
    await waitFor(() => !$('exportBtn').disabled, 10000, 'export button re-enabled').catch(() => {});
  }

  // Heartbeat: export progress + whether animation frames are being delivered.
  let rafCount = 0;
  (function tick() { rafCount++; requestAnimationFrame(tick); })();
  setInterval(() => {
    const lbl = $('exportProgressLabel');
    log(`  ... rAF=${rafCount} visibility=${document.visibilityState} progress="${lbl ? lbl.textContent : ''}"`);
  }, 15000);

  try {
    await waitFor(() => $('exportBtn') && $('imageFileInput'), 10000, 'app UI');
    log('webview: ' + navigator.userAgent);

    // --- Import via the file input (same path as the "choose file" picker) ---
    const buf = await core.invoke('selftest_input');
    const file = new File([buf], 'selftest-input.jpeg', { type: 'image/jpeg' });
    const compare = $('originalCompareImg');
    const input = $('imageFileInput');
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => compare.src.startsWith('data:image/jpeg'), 15000, 'image import');
    await sleep(500);
    const canvas = $('imageCanvas');
    pass(`import via file input (${buf.byteLength} bytes in, canvas ${canvas.width}x${canvas.height}, mode=${$('viewModeSelect').value})`);

    // --- Import via drag & drop onto the window ---
    compare.src = 'about:blank';
    const dropData = new DataTransfer();
    dropData.items.add(new File([buf], 'dropped.jpeg', { type: 'image/jpeg' }));
    $('imageCanvas').dispatchEvent(new DragEvent('drop', { dataTransfer: dropData, bubbles: true, cancelable: true }));
    try {
      await waitFor(() => compare.src.startsWith('data:image/jpeg'), 15000, 'drop import');
      pass('import via drag & drop');
    } catch (e) {
      await fail('import via drag & drop: ' + e.message);
    }
    await sleep(500);

    // --- Still-image exports ---
    const expectType = { png: 'png', webp: 'webp', jpeg: 'jpg', svg: 'svg' };
    for (const fmt of ['png', 'webp', 'jpeg', 'svg']) {
      const sel = $('exportFormatSelect');
      sel.value = fmt;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const before = (await savedList()).length;
      $('exportBtn').click();
      try {
        const s = await waitForSave(before, 60000);
        if (s.err || !s.ok) await fail(`export ${fmt}: ${s.err || 'not saved'}`);
        else if (!s.name.endsWith('.' + expectType[fmt])) await fail(`export ${fmt}: saved as ${s.name} (${s.bytes} bytes)`);
        else pass(`export ${fmt} -> ${s.name} (${s.bytes} bytes)`);
      } catch (e) {
        await fail(`export ${fmt}: ${e.message}`);
      }
      await waitFor(() => !$('exportBtn').disabled, 10000, 'export button re-enabled').catch(() => {});
    }

    // --- Animated GIF (3 s, 2x) ---
    $('videoDurationSelect').value = '3';
    $('videoScaleSelect').value = '2';
    {
      const sel = $('exportFormatSelect');
      sel.value = 'gif';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const before = (await savedList()).length;
      $('exportBtn').click();
      try {
        const s = await waitForSave(before, 180000);
        if (s.err || !s.ok || !s.name.endsWith('.gif')) await fail(`export gif: ${s.err || s.name}`);
        else pass(`export gif -> ${s.name} (${s.bytes} bytes)`);
      } catch (e) {
        await fail('export gif: ' + e.message);
      }
      await waitFor(() => !$('exportBtn').disabled, 10000, 'export button re-enabled').catch(() => {});
    }

    // --- Video recording (start, record ~3 s, stop) ---
    {
      log('MediaRecorder available: ' + (typeof MediaRecorder !== 'undefined'));
      const sel = $('exportFormatSelect');
      sel.value = 'mp4';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const before = (await savedList()).length;
      $('exportBtn').click();
      await sleep(3000);
      if ($('exportBtn').classList.contains('recording')) $('exportBtn').click();
      try {
        const s = await waitForSave(before, 60000);
        if (s.err || !s.ok) await fail(`export video: ${s.err || 'not saved'}`);
        else pass(`export video -> ${s.name} (${s.bytes} bytes)`);
      } catch (e) {
        await fail('export video: ' + e.message);
      }
    }

    // --- Block count CSV ---
    {
      const before = (await savedList()).length;
      $('blockCsvBtn').click();
      try {
        const s = await waitForSave(before, 10000);
        if (s.err || !s.ok) await fail(`export csv: ${s.err || 'not saved'}`);
        else pass(`export csv -> ${s.name} (${s.bytes} bytes)`);
      } catch (e) {
        await fail('export csv: ' + e.message);
      }
    }


    // --- 3D models in image mode ---
    {
      const ic = $('imageCanvas');
      pick($('imageFileInput'), cubeGLB());
      try {
        await waitFor(() => $('imgMetaHint').textContent === '3D MODEL' && !$('modelBar').classList.contains('hidden'), 15000, 'GLB load');
        pass(`3D model loads: GLB (canvas ${ic.width}x${ic.height}, "${$('dropMiniLabel').textContent}")`);
      } catch (e) {
        await fail('3D GLB load: ' + e.message + ' label="' + $('dropMiniLabel').textContent + '" progress="' + $('exportProgressLabel').textContent + '"');
      }
      const px = ic.getContext('2d').getImageData(0, 0, ic.width, ic.height).data;
      const tones = new Set();
      for (let i = 0; i < px.length; i += 4) tones.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
      if (tones.size >= 3) pass(`3D model is dithered (${tones.size} palette colours on screen)`);
      else await fail(`3D model dither: only ${tones.size} colours`);

      const h1 = canvasHash(ic);
      await sleep(700);
      if (canvasHash(ic) !== h1) pass('3D model turns on its own');
      else await fail('3D model: canvas did not change while spinning');

      $('modelSpinBtn').click();
      await sleep(150);
      const h2 = canvasHash(ic);
      await sleep(500);
      if (canvasHash(ic) === h2 && $('modelSpinBtn').textContent === '▶') pass('3D spin button stops the turntable');
      else await fail(`3D spin stop: hash ${h2} -> ${canvasHash(ic)}, button "${$('modelSpinBtn').textContent}"`);

      await dragOn(ic);
      await sleep(150);
      const h3 = canvasHash(ic);
      if (h3 !== h2 && !$('modelBar').classList.contains('hidden')) pass('3D drag orbits the model');
      else await fail('3D drag: canvas unchanged after drag');
      ic.dispatchEvent(new WheelEvent('wheel', { deltaY: -400, bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      await sleep(100);
      if (canvasHash(ic) !== h3) pass('3D scroll zooms');
      else await fail('3D scroll: canvas unchanged');
      $('modelResetBtn').click();
      $('modelSpinBtn').click(); // turning again for the animated exports

      await exportAs('png', 'png', 30000, '3D');
      await exportAs('svg', 'svg', 60000, '3D');
      $('videoDurationSelect').value = '3';
      $('videoScaleSelect').value = '2';
      await exportAs('gif', 'gif', 120000, '3D');

      for (const [name, text] of [['pyramid.obj', OBJ_TEXT], ['tetra.stl', STL_TEXT]]) {
        pick($('imageFileInput'), new File([text], name, { type: '' }));
        try {
          await waitFor(() => $('dropMiniLabel').textContent.includes(name), 15000, name);
          pass(`3D model loads: ${name.split('.').pop().toUpperCase()}`);
        } catch (e) {
          await fail(`3D ${name}: ${e.message} progress="${$('exportProgressLabel').textContent}"`);
        }
      }

      pick($('imageFileInput'), new File([new Uint8Array([1, 2, 3, 4, 5])], 'broken.glb', { type: '' }));
      try {
        await waitFor(() => $('exportProgressLabel').textContent.includes('Could not open broken.glb'), 10000, 'error message');
        if ($('dropMiniLabel').textContent.includes('tetra.stl')) pass(`3D broken file shows an error and keeps the current model ("${$('exportProgressLabel').textContent}")`);
        else await fail('3D broken file replaced the loaded model: ' + $('dropMiniLabel').textContent);
      } catch (e) {
        await fail('3D broken file: ' + e.message);
      }

      // Loading a normal image again replaces the model and hides its controls.
      pick($('imageFileInput'), new File([buf], 'back-to-photo.jpeg', { type: 'image/jpeg' }));
      try {
        await waitFor(() => $('dropMiniLabel').textContent.includes('back-to-photo') && $('modelBar').classList.contains('hidden'), 15000, 'image after model');
        pass('loading an image after a model switches back cleanly');
      } catch (e) {
        await fail('image after model: ' + e.message);
      }
    }

    // --- Glyph Transitions mode ---
    {
      const sel = $('viewModeSelect');
      sel.value = 'glyph';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(1500);
      const gc = $('glyphCanvas');
      const visible = !$('glyphStage').classList.contains('hidden') && !$('glyphSection').classList.contains('hidden');
      const stats = $('glyphStats').textContent;
      // Count distinct colours to make sure glyphs are actually being drawn.
      const px = gc.getContext('2d').getImageData(0, 0, gc.width, gc.height).data;
      const colors = new Set();
      for (let i = 0; i < px.length; i += 4 * 97) colors.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
      if (visible && gc.width === 960 && colors.size > 2 && stats.includes('regions')) {
        pass(`glyph mode renders (${gc.width}x${gc.height}, ${colors.size} sampled colours, "${stats}")`);
      } else {
        await fail(`glyph mode: visible=${visible} size=${gc.width} colours=${colors.size} stats="${stats}"`);
      }
      const svgOpt = $('exportSvgOption');
      if (!svgOpt.hidden && !svgOpt.disabled) pass('glyph mode offers AxiDraw SVG export');
      else await fail('glyph mode: SVG export option is hidden');
      const controls = $('glyphControls').querySelectorAll('input,select').length;
      if (controls >= 20) pass(`glyph controls built (${controls} inputs)`);
      else await fail(`glyph controls: only ${controls} inputs`);

      // Keyboard: space pauses, N forces a transition.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
      const pausedLabel = $('glyphPauseLabel').textContent;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
      if (pausedLabel.includes('Play') && $('glyphPauseLabel').textContent.includes('Pause')) pass('glyph space toggles pause');
      else await fail(`glyph pause toggle: "${pausedLabel}" -> "${$('glyphPauseLabel').textContent}"`);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', bubbles: true }));
      await sleep(300);
      if ($('glyphStats').textContent.includes('→')) pass('glyph N starts a transition');
      else await fail('glyph N: no transition in stats: ' + $('glyphStats').textContent);

      // Pictures: add the test image through the picture file input, check it shows up.
      {
        const pin = $('glyphPicInput');
        const pdt = new DataTransfer();
        pdt.items.add(new File([buf], 'glyph-pic.jpeg', { type: 'image/jpeg' }));
        pin.files = pdt.files;
        pin.dispatchEvent(new Event('change', { bubbles: true }));
        try {
          await waitFor(() => $('glyphPicList').children.length === 1, 10000, 'picture thumbnail');
          // Adding a picture starts a transition; wait for it to finish.
          await waitFor(() => !$('glyphStats').textContent.includes('→') && /[1-9]\d* picture regions/.test($('glyphStats').textContent), 20000, 'picture regions on screen');
          pass(`glyph picture added (${$('glyphPicCount').textContent}; "${$('glyphStats').textContent}")`);
        } catch (e) {
          await fail('glyph picture add: ' + e.message + ' stats="' + $('glyphStats').textContent + '"');
        }
        // Dropping an image in glyph mode adds a picture instead of leaving the mode.
        const ddt = new DataTransfer();
        ddt.items.add(new File([buf], 'glyph-drop.jpeg', { type: 'image/jpeg' }));
        $('glyphCanvas').dispatchEvent(new DragEvent('drop', { dataTransfer: ddt, bubbles: true, cancelable: true }));
        try {
          await waitFor(() => $('glyphPicList').children.length === 2, 10000, 'second picture');
          if ($('viewModeSelect').value === 'glyph') pass('glyph drop adds picture and stays in glyph mode');
          else await fail('glyph drop switched mode to ' + $('viewModeSelect').value);
        } catch (e) {
          await fail('glyph drop picture: ' + e.message);
        }
        // Remove one via its ✕ button.
        $('glyphPicList').querySelector('.glyph-pic button').click();
        await sleep(200);
        if ($('glyphPicList').children.length === 1) pass('glyph picture remove');
        else await fail('glyph picture remove: ' + $('glyphPicList').children.length + ' left');

        // 3D model as a live glyph picture; dragging the canvas orbits it instead of
        // jumping to the next scene.
        {
          const n0 = $('glyphPicList').children.length;
          pick($('glyphPicInput'), cubeGLB());
          try {
            await waitFor(() => $('glyphPicList').children.length === n0 + 1, 15000, 'model picture');
            await waitFor(() => !$('glyphStats').textContent.includes('→'), 20000, 'transition end');
            pass(`glyph 3D model added as a picture ("${$('glyphStats').textContent}")`);
          } catch (e) {
            await fail('glyph 3D model add: ' + e.message);
          }
          await dragOn($('glyphCanvas'));
          await sleep(100);
          if (!$('glyphStats').textContent.includes('→')) pass('glyph drag orbits models without changing scene');
          else await fail('glyph drag started a scene transition');
          const spin = [...$('glyphControls').querySelectorAll('.glyph-field span')].some(n => n.textContent === '3D model spin');
          if (spin) pass('glyph has a 3D model spin control');
          else await fail('glyph: no 3D model spin control');
        }
        // Make the picture fill the scene for the export screenshots below.
        await waitFor(() => !$('glyphStats').textContent.includes('→'), 20000, 'transition end').catch(() => {});
        const setControl = (label, value) => {
          const field = [...$('glyphControls').querySelectorAll('.glyph-field')]
            .find(f => f.querySelector('span') && f.querySelector('span').textContent === label);
          const input = field && field.querySelector('input,select');
          if (!input) throw new Error('no control ' + label);
          input.value = value;
          input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        };
        setControl('picture regions', '1');
        setControl('pattern blend', '0');
        setControl('pan / zoom', '0');
        setControl('picture fit', 'canvas');
        setControl('mutation', '0');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true }));
        await sleep(300);
        const st = $('glyphStats').textContent;
        const m = st.match(/(\d+) regions · .*?(\d+) picture regions/);
        if (m && m[1] === m[2]) pass(`glyph picture fills every region at 100% ("${st}")`);
        else await fail('glyph picture fill: ' + st);
      }

      const glyphExports = [
        { fmt: 'png', ext: 'png', timeout: 30000 },
        { fmt: 'webp', ext: 'webp', timeout: 30000 },
        { fmt: 'jpeg', ext: 'jpg', timeout: 30000 },
        { fmt: 'svg', ext: 'svg', timeout: 60000 },
        { fmt: 'gif', ext: 'gif', timeout: 240000 },
        { fmt: 'mp4', ext: 'mp4', timeout: 60000, record: true },
      ];
      for (const x of glyphExports) {
        const fsel = $('exportFormatSelect');
        fsel.value = x.fmt;
        fsel.dispatchEvent(new Event('change', { bubbles: true }));
        const before = (await savedList()).length;
        $('exportBtn').click();
        if (x.record) {
          await sleep(3000);
          if ($('exportBtn').classList.contains('recording')) $('exportBtn').click();
        }
        try {
          const s = await waitForSave(before, x.timeout);
          if (s.err || !s.ok) await fail(`glyph export ${x.fmt}: ${s.err || 'not saved'}`);
          else if (!s.name.startsWith('ditherscape-glyphs-') || !s.name.endsWith('.' + x.ext)) await fail(`glyph export ${x.fmt}: saved as ${s.name}`);
          else pass(`glyph export ${x.fmt} -> ${s.name} (${s.bytes} bytes)`);
        } catch (e) {
          await fail(`glyph export ${x.fmt}: ${e.message}`);
        }
        await waitFor(() => !$('exportBtn').disabled, 10000, 'export button re-enabled').catch(() => {});
      }

      // Leaving the mode stops the engine; dropping an image switches back to image mode.
      sel.value = 'image';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(300);
      const s1 = $('glyphStats').textContent;
      await sleep(600);
      if (s1 === $('glyphStats').textContent && $('glyphStage').classList.contains('hidden') && !document.body.classList.contains('mode-glyph')) {
        pass('leaving glyph mode stops the animation and restores the panels');
      } else {
        await fail('leaving glyph mode: engine still running or panels not restored');
      }
    }

    // --- Updater banner (only when the runner says what to expect) ---
    const expectUpdate = await core.invoke('selftest_expect_update');
    if (expectUpdate) {
      const banner = $('updateBanner');
      const shown = await waitFor(() => !banner.classList.contains('hidden'), 15000, 'update banner').then(() => true, () => false);
      const text = $('updateBannerText').textContent;
      if (expectUpdate === 'none') {
        if (!shown) pass('no update banner for a rejected/absent update');
        else await fail('update banner shown unexpectedly: ' + text);
      } else if (shown && text.includes(expectUpdate)) {
        pass(`update banner: "${text}"`);
      } else {
        await fail(`update banner: shown=${shown} text="${text}"`);
      }
    }
  } catch (e) {
    await fail('aborted: ' + (e && e.stack || e));
  }

  await core.invoke('selftest_done', { failures });
})();
