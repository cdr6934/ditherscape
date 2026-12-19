// Injected by src-tauri/src/selftest.rs in debug self-test mode only.
// Drives the real UI: imports an image via the file input (and via drag & drop),
// then exports every format through the Export button and the native save path.
(async () => {
  if (window.__ditherSelftestStarted) return;
  window.__ditherSelftestStarted = true;

  const core = window.__TAURI__.core;
  const log = msg => core.invoke('selftest_log', { message: String(msg) });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = id => document.getElementById(id);
  let failures = 0;
  const pass = msg => log('PASS ' + msg);
  const fail = msg => { failures++; return log('FAIL ' + msg); };

  // Surface page errors in the test output.
  window.addEventListener('error', e => log('page error: ' + e.message));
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
