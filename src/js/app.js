(function () {
  'use strict';

  const { palettes: palMod, dither: ditherMod, scenes: scenesMod, sand: sandMod, gif: gifMod, svg: svgMod, glyph: glyphMod, model3d: modelMod } = window.DitherScape;
  const { BIOMES, BIOME_MAP, renderScene } = scenesMod;
  const { PALETTES, PALETTE_MAP } = palMod;
  const blocks = window.DitherScape.blocks;

  const DEFAULT_SEEDS = [42, 49, 56, 63, 70, 77, 84, 91, 98];

  function createDefaultPanels() {
    return BIOMES.map((biome, i) => ({
      biome: biome.id,
      paletteId: biome.defaultPalette,
      customColors: [...PALETTE_MAP[biome.defaultPalette].colors],
      seed: String(DEFAULT_SEEDS[i]),
      sunElevation: 0.5,
      haze: 0.5,
      runes: biome.defaultRunes,
      customImage: null, // optional { img, name, brightness, gamma, autoLevels, invert, colorMode }
    }));
  }

  const state = {
    viewMode: 'image', // 'image' | 'grid' | 'single'
    activeIndex: 0,
    panels: createDefaultPanels(),
    savedPalettes: palMod.loadSavedPalettes(),
    editingStopIndex: -1,
    saveDrawerOpen: false,
    gridPaletteId: 'mixed', // 'mixed' | palette id | 'custom'
    gridCustomColors: [...PALETTE_MAP['ember-slate'].colors],
    imageStudio: {
      mediaType: 'none', // 'none' | 'image' | 'video' | 'model'
      img: null,
      model: null, // 3D model source from js/model3d.js when mediaType === 'model'
      modelRafId: null,
      modelLast: 0,
      dataUrl: null,
      videoUrl: null,
      videoDuration: 0,
      videoRafId: null,
      autoLevelsState: { ready: false, lo: 0, hi: 1 },
      name: '',
      srcW: 0,
      srcH: 0,
      fit: 'aspect', // 'aspect' | 'cover'
      colorMode: 'luminance', // 'luminance' | 'rgb'
      brightness: 0,
      gamma: 1.0,
      autoLevels: true,
      invert: false,
      paletteId: 'ember-slate',
      customColors: [...PALETTE_MAP['ember-slate'].colors],
      outW: 120,
      outH: 152,
    },
    ditherMode: 'bayer8',
    spread: 1.0,
    contrast: 1.0,
    width: 120,
    height: 152,
    exportScale: 4,
    sand: {
      running: false,
      mode: 'cascade', // 'cascade' | 'dark-air' | 'hourglass' | 'brush'
      speed: 1.0,
      wind: 0.0,
      brushTool: 'crumble',
      brushRadius: 7,
      panelSims: new Array(9).fill(null),
      imageSim: null,
      rafId: null,
    },
  };

  // Offscreen resampling canvas for custom images
  const sampleCanvas = document.createElement('canvas');
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  // DOM References
  const el = {
    viewModeSelect: document.getElementById('viewModeSelect'),
    proceduralActionsSection: document.getElementById('proceduralActionsSection'),
    randomizeBtn: document.getElementById('randomizeBtn'),
    exportBtn: document.getElementById('exportBtn'),
    exportBtnLabel: document.getElementById('exportBtnLabel'),
    exportFormatSelect: document.getElementById('exportFormatSelect'),
    rasterScaleWrap: document.getElementById('rasterScaleWrap'),
    animExportOptions: document.getElementById('animExportOptions'),
    exportProgressWrap: document.getElementById('exportProgressWrap'),
    exportProgressLabel: document.getElementById('exportProgressLabel'),
    exportProgressPct: document.getElementById('exportProgressPct'),
    exportProgressFill: document.getElementById('exportProgressFill'),
    gridExtraActions: document.getElementById('gridExtraActions'),
    shufflePalettesBtn: document.getElementById('shufflePalettesBtn'),
    resetGridBtn: document.getElementById('resetGridBtn'),

    sandStatusBadge: document.getElementById('sandStatusBadge'),
    sandToggleBtn: document.getElementById('sandToggleBtn'),
    sandToggleLabel: document.getElementById('sandToggleLabel'),
    sandResetBtn: document.getElementById('sandResetBtn'),
    sandModeSelect: document.getElementById('sandModeSelect'),
    sandSpeedSlider: document.getElementById('sandSpeedSlider'),
    sandSpeedVal: document.getElementById('sandSpeedVal'),
    sandWindSlider: document.getElementById('sandWindSlider'),
    sandWindVal: document.getElementById('sandWindVal'),
    sandBrushControls: document.getElementById('sandBrushControls'),
    sandBrushSelect: document.getElementById('sandBrushSelect'),
    sandRadiusSlider: document.getElementById('sandRadiusSlider'),
    sandRadiusVal: document.getElementById('sandRadiusVal'),
    videoDurationSelect: document.getElementById('videoDurationSelect'),
    videoScaleSelect: document.getElementById('videoScaleSelect'),

    sceneSection: document.getElementById('sceneSection'),
    imageSection: document.getElementById('imageSection'),
    glyphSection: document.getElementById('glyphSection'),
    glyphStage: document.getElementById('glyphStage'),
    glyphCanvas: document.getElementById('glyphCanvas'),
    glyphControls: document.getElementById('glyphControls'),
    glyphStats: document.getElementById('glyphStats'),
    glyphSeedInput: document.getElementById('glyphSeedInput'),
    glyphSeedBtn: document.getElementById('glyphSeedBtn'),
    glyphNextBtn: document.getElementById('glyphNextBtn'),
    glyphPauseBtn: document.getElementById('glyphPauseBtn'),
    glyphPauseLabel: document.getElementById('glyphPauseLabel'),
    glyphRerollBtn: document.getElementById('glyphRerollBtn'),
    glyphShuffleBtn: document.getElementById('glyphShuffleBtn'),
    glyphStatusBadge: document.getElementById('glyphStatusBadge'),
    glyphAddPicBtn: document.getElementById('glyphAddPicBtn'),
    glyphPicInput: document.getElementById('glyphPicInput'),
    glyphPicList: document.getElementById('glyphPicList'),
    glyphPicCount: document.getElementById('glyphPicCount'),
    exportSvgOption: document.getElementById('exportSvgOption'),

    activeTileLabel: document.getElementById('activeTileLabel'),
    biomeSelect: document.getElementById('biomeSelect'),
    biomeDesc: document.getElementById('biomeDesc'),
    seedInput: document.getElementById('seedInput'),
    seedPrevBtn: document.getElementById('seedPrevBtn'),
    seedNextBtn: document.getElementById('seedNextBtn'),
    tileCustomImgNotice: document.getElementById('tileCustomImgNotice'),
    clearTileImgBtn: document.getElementById('clearTileImgBtn'),

    imgMetaHint: document.getElementById('imgMetaHint'),
    imageFileInput: document.getElementById('imageFileInput'),
    sidebarDropZone: document.getElementById('sidebarDropZone'),
    dropMiniLabel: document.getElementById('dropMiniLabel'),
    imgFitSelect: document.getElementById('imgFitSelect'),
    imgColorModeSelect: document.getElementById('imgColorModeSelect'),
    imgBrightSlider: document.getElementById('imgBrightSlider'),
    imgBrightVal: document.getElementById('imgBrightVal'),
    imgGammaSlider: document.getElementById('imgGammaSlider'),
    imgGammaVal: document.getElementById('imgGammaVal'),
    imgAutoLevelsToggle: document.getElementById('imgAutoLevelsToggle'),
    imgInvertToggle: document.getElementById('imgInvertToggle'),
    sendToPanelSelect: document.getElementById('sendToPanelSelect'),
    sendToPanelBtn: document.getElementById('sendToPanelBtn'),

    paletteScopeHint: document.getElementById('paletteScopeHint'),
    paletteSelect: document.getElementById('paletteSelect'),
    recyclePaletteBtn: document.getElementById('recyclePaletteBtn'),
    savePaletteToggleBtn: document.getElementById('savePaletteToggleBtn'),
    deletePaletteBtn: document.getElementById('deletePaletteBtn'),
    paletteSwatchBar: document.getElementById('paletteSwatchBar'),
    addStopBtn: document.getElementById('addStopBtn'),
    paletteStopHint: document.getElementById('paletteStopHint'),
    sortStopsBtn: document.getElementById('sortStopsBtn'),
    savePaletteDrawer: document.getElementById('savePaletteDrawer'),
    savePaletteNameInput: document.getElementById('savePaletteNameInput'),
    savePaletteConfirmBtn: document.getElementById('savePaletteConfirmBtn'),
    paletteSaveFeedback: document.getElementById('paletteSaveFeedback'),
    blockSection: document.getElementById('blockSection'),
    blockTotal: document.getElementById('blockTotal'),
    blockDimensions: document.getElementById('blockDimensions'),
    blockRows: document.getElementById('blockRows'),
    blockHint: document.getElementById('blockHint'),
    blockCsvBtn: document.getElementById('blockCsvBtn'),


    colorPopover: document.getElementById('colorPopover'),
    popoverTitle: document.getElementById('popoverTitle'),
    popoverCloseBtn: document.getElementById('popoverCloseBtn'),
    popoverColorInput: document.getElementById('popoverColorInput'),
    popoverHexInput: document.getElementById('popoverHexInput'),
    popoverHueSlider: document.getElementById('popoverHueSlider'),
    popoverHueVal: document.getElementById('popoverHueVal'),
    popoverSatSlider: document.getElementById('popoverSatSlider'),
    popoverSatVal: document.getElementById('popoverSatVal'),
    popoverLitSlider: document.getElementById('popoverLitSlider'),
    popoverLitVal: document.getElementById('popoverLitVal'),
    popoverRemoveBtn: document.getElementById('popoverRemoveBtn'),

    sunElevSlider: document.getElementById('sunElevSlider'),
    sunElevVal: document.getElementById('sunElevVal'),
    hazeSlider: document.getElementById('hazeSlider'),
    hazeVal: document.getElementById('hazeVal'),
    runesToggle: document.getElementById('runesToggle'),

    ditherModeSelect: document.getElementById('ditherModeSelect'),
    spreadSlider: document.getElementById('spreadSlider'),
    spreadVal: document.getElementById('spreadVal'),
    contrastSlider: document.getElementById('contrastSlider'),
    contrastVal: document.getElementById('contrastVal'),
    resolutionSelect: document.getElementById('resolutionSelect'),
    scaleSelect: document.getElementById('scaleSelect'),
    exportDimLabel: document.getElementById('exportDimLabel'),

    gridStage: document.getElementById('gridStage'),
    gridContainer: document.getElementById('gridContainer'),
    singleStage: document.getElementById('singleStage'),
    singleCanvas: document.getElementById('singleCanvas'),
    singleMetaTitle: document.getElementById('singleMetaTitle'),
    singleMetaSeed: document.getElementById('singleMetaSeed'),
    backToGridBtn: document.getElementById('backToGridBtn'),

    imageStage: document.getElementById('imageStage'),
    stageDropZone: document.getElementById('stageDropZone'),
    imagePreviewWrap: document.getElementById('imagePreviewWrap'),
    imageFrame: document.getElementById('imageFrame'),
    imageCanvas: document.getElementById('imageCanvas'),
    originalCompareImg: document.getElementById('originalCompareImg'),
    sourceVideo: document.getElementById('sourceVideo'),
    videoTransportBar: document.getElementById('videoTransportBar'),
    modelBar: document.getElementById('modelBar'),
    modelSpinBtn: document.getElementById('modelSpinBtn'),
    modelSpeedSlider: document.getElementById('modelSpeedSlider'),
    modelSpeedVal: document.getElementById('modelSpeedVal'),
    modelResetBtn: document.getElementById('modelResetBtn'),
    videoPlayBtn: document.getElementById('videoPlayBtn'),
    videoSeekSlider: document.getElementById('videoSeekSlider'),
    videoTimeLabel: document.getElementById('videoTimeLabel'),
    videoMuteBtn: document.getElementById('videoMuteBtn'),
    imageMetaName: document.getElementById('imageMetaName'),
    compareOriginalBtn: document.getElementById('compareOriginalBtn'),
    replaceImageBtn: document.getElementById('replaceImageBtn'),
  };

  const tileCanvases = [];
  const tileNodes = [];
  const tileLabels = [];

  function activePanel() {
    return state.panels[state.activeIndex];
  }

  function activeColorTarget() {
    if (state.viewMode === 'image') return state.imageStudio;
    if (state.viewMode === 'single') return activePanel();
    return {
      get paletteId() {
        return state.gridPaletteId;
      },
      set paletteId(v) {
        state.gridPaletteId = v;
      },
      get customColors() {
        return state.gridCustomColors;
      },
      set customColors(arr) {
        state.gridCustomColors = arr;
      },
    };
  }

  function findPaletteById(id) {
    return PALETTE_MAP[id] || state.savedPalettes.find(p => p.id === id) || null;
  }

  function allPalettes() {
    return [...state.savedPalettes, ...PALETTES];
  }

  function applyColorsToCurrentScope(paletteId, colors) {
    if (state.viewMode === 'grid') {
      state.gridPaletteId = paletteId;
      state.gridCustomColors = [...colors];
      state.panels.forEach(p => {
        p.paletteId = paletteId;
        p.customColors = [...colors];
      });
    } else if (state.viewMode === 'single') {
      const p = activePanel();
      p.paletteId = paletteId;
      p.customColors = [...colors];
      state.gridPaletteId = 'mixed';
    } else {
      state.imageStudio.paletteId = paletteId;
      state.imageStudio.customColors = [...colors];
    }
  }

  function randomSeed() {
    return String(Math.floor(Math.random() * 90000) + 1000);
  }

  function hasLoadedMedia() {
    const s = state.imageStudio;
    if (s.mediaType === 'video') return Boolean(s.videoUrl && el.sourceVideo.readyState >= 2);
    if (s.mediaType === 'image') return Boolean(s.img);
    if (s.mediaType === 'model') return Boolean(s.model);
    return false;
  }

  function getLoadedMediaSource() {
    const s = state.imageStudio;
    if (s.mediaType === 'video') return el.sourceVideo;
    if (s.mediaType === 'model') return s.model.canvas;
    return s.img;
  }

  function formatTimecode(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const whole = Math.floor(sec);
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  let isSeekingVideo = false;

  function updateVideoTransportUI() {
    const s = state.imageStudio;
    const isVid = s.mediaType === 'video' && Boolean(s.videoUrl);
    el.videoTransportBar.classList.toggle('hidden', !isVid);
    if (!isVid) return;

    const v = el.sourceVideo;
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : s.videoDuration || 0;
    const cur = v.currentTime || 0;
    el.videoPlayBtn.textContent = v.paused ? '▶' : '⏸';
    el.videoMuteBtn.textContent = v.muted ? '🔇' : '🔊';
    el.videoTimeLabel.textContent = `${formatTimecode(cur)} / ${formatTimecode(dur)}`;
    if (!isSeekingVideo && dur > 0) {
      el.videoSeekSlider.value = String(Math.round((cur / dur) * 1000));
    }
  }

  function stopVideoLoop() {
    if (state.imageStudio.videoRafId) {
      cancelAnimationFrame(state.imageStudio.videoRafId);
      state.imageStudio.videoRafId = null;
    }
  }

  function videoLoopTick() {
    const s = state.imageStudio;
    if (state.viewMode !== 'image' || s.mediaType !== 'video' || el.sourceVideo.paused || el.sourceVideo.ended) {
      s.videoRafId = null;
      updateVideoTransportUI();
      return;
    }
    if (!state.sand.running && !state.sand.imageSim && el.sourceVideo.readyState >= 2) {
      renderImageStudio(true);
      if (mp4Recorder && mp4Recorder.active) {
        drawCurrentFrameToRecordCanvas();
      }
    }
    updateVideoTransportUI();
    s.videoRafId = requestAnimationFrame(videoLoopTick);
  }

  function startVideoLoop() {
    if (state.imageStudio.mediaType !== 'video') return;
    if (!state.imageStudio.videoRafId) {
      state.imageStudio.videoRafId = requestAnimationFrame(videoLoopTick);
    }
  }

  /**
   * Resample an HTMLImageElement or HTMLVideoElement to a target pixel grid
   * (cover or aspect fit) and dither it with the given palette & options.
   */
  function renderCustomImageData(sourceObj, targetW, targetH, fitMode, paletteColors, imgOpts, useTemporalAuto = false) {
    const srcW = sourceObj.videoWidth || sourceObj.naturalWidth || sourceObj.width;
    const srcH = sourceObj.videoHeight || sourceObj.naturalHeight || sourceObj.height;

    let outW = targetW;
    let outH = targetH;

    if (fitMode === 'aspect' && srcW > 0 && srcH > 0) {
      // Preserve media aspect ratio while keeping pixel density matched to targetW x targetH
      const maxDim = Math.max(targetW, targetH);
      if (srcW >= srcH) {
        outW = maxDim;
        outH = Math.max(24, Math.round((srcH / srcW) * maxDim));
      } else {
        outH = maxDim;
        outW = Math.max(24, Math.round((srcW / srcH) * maxDim));
      }
    }

    sampleCanvas.width = outW;
    sampleCanvas.height = outH;
    sampleCtx.imageSmoothingEnabled = true;
    sampleCtx.imageSmoothingQuality = 'high';
    sampleCtx.clearRect(0, 0, outW, outH);

    if (fitMode === 'cover') {
      const srcAspect = srcW / srcH;
      const dstAspect = outW / outH;
      let sx = 0, sy = 0, sw = srcW, sh = srcH;
      if (srcAspect > dstAspect) {
        sw = srcH * dstAspect;
        sx = (srcW - sw) * 0.5;
      } else {
        sh = srcW / dstAspect;
        sy = (srcH - sh) * 0.5;
      }
      sampleCtx.drawImage(sourceObj, sx, sy, sw, sh, 0, 0, outW, outH);
    } else {
      sampleCtx.drawImage(sourceObj, 0, 0, outW, outH);
    }

    const imgData = sampleCtx.getImageData(0, 0, outW, outH);
    const paletteRgb = palMod.getPalette(paletteColors);
    const rgba = ditherMod.ditherImageRGBA(imgData.data, outW, outH, paletteRgb, {
      ditherMode: state.ditherMode,
      spread: state.spread,
      contrast: state.contrast,
      brightness: imgOpts.brightness,
      gamma: imgOpts.gamma,
      autoLevels: imgOpts.autoLevels,
      autoLevelsState: useTemporalAuto ? imgOpts.autoLevelsState : null,
      invert: imgOpts.invert,
      colorMode: imgOpts.colorMode,
    });

    return { width: outW, height: outH, rgba };
  }

  function loadVideoFile(file) {
    const s = state.imageStudio;
    stopVideoLoop();
    if (s.videoUrl) {
      URL.revokeObjectURL(s.videoUrl);
      s.videoUrl = null;
    }

    const url = URL.createObjectURL(file);
    const v = el.sourceVideo;
    v.pause();
    v.src = url;
    v.muted = true;
    v.loop = true;
    v.load();

    const onReady = () => {
      v.removeEventListener('loadeddata', onReady);
      disposeImageModel();
      s.mediaType = 'video';
      s.img = null;
      s.dataUrl = null;
      s.videoUrl = url;
      s.name = file.name || 'video.mp4';
      s.srcW = v.videoWidth || 640;
      s.srcH = v.videoHeight || 360;
      s.videoDuration = Number.isFinite(v.duration) ? v.duration : 0;
      s.autoLevelsState = { ready: false, lo: 0, hi: 1 };
      state.sand.imageSim = null;

      // Default format to MP4 + Full Video when a video is loaded
      el.exportFormatSelect.value = 'mp4';
      el.videoDurationSelect.value = 'full';

      if (state.viewMode !== 'image') {
        setViewMode('image');
      } else {
        syncControlsToState();
        renderImageStudio();
        updateExportDimLabel();
      }
      updateVideoTransportUI();
      v.play().then(() => {
        updateVideoTransportUI();
        startVideoLoop();
      }).catch(() => {
        renderImageStudio();
        updateVideoTransportUI();
      });
    };

    v.addEventListener('loadeddata', onReady);
  }

  // ---------------------------------------------------------------------------
  // 3D models (js/model3d.js): rendered to a canvas and dithered like video frames
  // ---------------------------------------------------------------------------
  // "Full" length for animated exports of a model: one full turn, capped.
  function modelLoopSeconds(m) {
    return Math.min(12, m.spinSpeed > 0 ? m.period() : 5);
  }

  function stopModelLoop() {
    const s = state.imageStudio;
    if (s.modelRafId) {
      cancelAnimationFrame(s.modelRafId);
      s.modelRafId = null;
    }
  }

  function modelLoopTick(now) {
    const s = state.imageStudio;
    if (state.viewMode !== 'image' || s.mediaType !== 'model' || !s.model) {
      s.modelRafId = null;
      return;
    }
    const dt = s.modelLast ? Math.min(0.1, (now - s.modelLast) / 1000) : 0;
    s.modelLast = now;
    const recording = mp4Recorder && mp4Recorder.active;
    if (!state.sand.running && !state.sand.imageSim && !isExporting && (s.model.spin || recording)) {
      s.model.advance(dt);
      renderImageStudio(true);
      if (recording) drawCurrentFrameToRecordCanvas();
    }
    s.modelRafId = requestAnimationFrame(modelLoopTick);
  }

  function startModelLoop() {
    const s = state.imageStudio;
    if (s.mediaType !== 'model' || !s.model || s.modelRafId) return;
    s.modelLast = 0;
    s.modelRafId = requestAnimationFrame(modelLoopTick);
  }

  function disposeImageModel() {
    const s = state.imageStudio;
    stopModelLoop();
    if (s.model) {
      s.model.dispose();
      s.model = null;
    }
    updateModelUI();
  }

  function updateModelUI() {
    const s = state.imageStudio;
    const m = s.mediaType === 'model' ? s.model : null;
    el.modelBar.classList.toggle('hidden', !m);
    el.imageCanvas.classList.toggle('model-orbit', Boolean(m));
    if (!m) return;
    el.modelSpinBtn.textContent = m.spin ? '⏸' : '▶';
    el.modelSpinBtn.title = m.spin ? 'Stop turning' : 'Start turning';
    el.modelSpeedSlider.value = String(m.spinSpeed);
    el.modelSpeedVal.textContent = m.spinSpeed > 0 ? `${m.period().toFixed(1)}s / turn` : 'still';
  }

  async function loadModelFile(file) {
    const s = state.imageStudio;
    const prevLabel = el.dropMiniLabel.textContent;
    el.dropMiniLabel.textContent = `Loading ${file.name}…`;
    let model;
    try {
      model = await modelMod.load(file, { width: 480, height: 600 });
    } catch (err) {
      console.warn('Could not load 3D model:', err);
      el.dropMiniLabel.textContent = prevLabel;
      clearTimeout(exportHideTimer);
      setExportProgress(0, `Could not open ${file.name}: ${err.message}`, false);
      exportHideTimer = setTimeout(() => el.exportProgressWrap.classList.add('hidden'), 5000);
      return;
    }
    stopVideoLoop();
    el.sourceVideo.pause();
    if (s.videoUrl) {
      URL.revokeObjectURL(s.videoUrl);
      s.videoUrl = null;
    }
    disposeImageModel();
    // A running sand sim would take over the canvas and freeze the model.
    if (state.sand.running) pauseSand();
    s.mediaType = 'model';
    s.model = model;
    s.img = null;
    s.dataUrl = null;
    s.name = file.name || 'model.glb';
    s.srcW = model.width;
    s.srcH = model.height;
    s.videoDuration = 0;
    s.autoLevelsState = { ready: false, lo: 0, hi: 1 };
    state.sand.imageSim = null;
    updateVideoTransportUI();
    if (state.viewMode !== 'image') {
      setViewMode('image');
    } else {
      syncControlsToState();
      renderImageStudio();
      updateExportDimLabel();
    }
    updateModelUI();
    startModelLoop();
  }

  function loadImageFile(file, targetTileIndex = null) {
    if (!file) return;
    if (modelMod.isModelFile(file)) {
      loadModelFile(file);
      return;
    }
    if (file.type && file.type.startsWith('video/')) {
      loadVideoFile(file);
      return;
    }
    if (!file.type || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        if (targetTileIndex != null) {
          const p = state.panels[targetTileIndex];
          p.customImage = {
            img,
            name: file.name || 'image',
            brightness: 0,
            gamma: 1.0,
            autoLevels: true,
            invert: false,
            colorMode: 'luminance',
          };
          state.sand.panelSims[targetTileIndex] = null;
          state.activeIndex = targetTileIndex;
          renderTile(targetTileIndex);
          syncControlsToState();
          highlightSelectedTile();
        } else {
          const s = state.imageStudio;
          stopVideoLoop();
          disposeImageModel();
          el.sourceVideo.pause();
          if (s.videoUrl) {
            URL.revokeObjectURL(s.videoUrl);
            s.videoUrl = null;
          }
          s.mediaType = 'image';
          s.img = img;
          s.dataUrl = dataUrl;
          s.name = file.name || 'pasted-image.png';
          s.srcW = img.naturalWidth;
          s.srcH = img.naturalHeight;
          s.videoDuration = 0;
          s.autoLevelsState = { ready: false, lo: 0, hi: 1 };
          state.sand.imageSim = null;
          el.originalCompareImg.src = dataUrl;
          updateVideoTransportUI();
          if (state.viewMode !== 'image') {
            setViewMode('image');
          } else {
            syncControlsToState();
            renderImageStudio();
            updateExportDimLabel();
          }
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function buildBiomeOptions() {
    el.biomeSelect.innerHTML = '';
    for (const b of BIOMES) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.name;
      el.biomeSelect.appendChild(opt);
    }
  }

  const MAX_PALETTE_STOPS = 10;
  const MIN_PALETTE_STOPS = 2;

  function getDisplayedColors() {
    const target = activeColorTarget();
    return state.viewMode === 'grid' && state.gridPaletteId === 'mixed'
      ? activePanel().customColors
      : target.customColors;
  }

  function renderPaletteSwatchBar() {
    const colors = getDisplayedColors();
    el.paletteSwatchBar.innerHTML = '';

    colors.forEach((hex, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-tile';
      if (state.editingStopIndex === idx) btn.classList.add('editing');
      btn.style.background = hex;
      btn.title = `Stop ${idx + 1}: ${hex.toUpperCase()} — click to edit`;
      btn.dataset.stopIndex = String(idx);
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (state.editingStopIndex === idx && !el.colorPopover.classList.contains('hidden')) {
          closeColorPopover();
        } else {
          openColorPopover(idx, btn);
        }
      });
      el.paletteSwatchBar.appendChild(btn);
    });

    el.addStopBtn.disabled = colors.length >= MAX_PALETTE_STOPS;
    el.paletteStopHint.textContent = `${colors.length} / ${MAX_PALETTE_STOPS} colors · click to edit`;
  }

  function buildPaletteDropdown() {
    const target = activeColorTarget();
    const curId = target.paletteId;
    el.paletteSelect.innerHTML = '';

    if (state.viewMode === 'grid' && curId === 'mixed') {
      const opt = document.createElement('option');
      opt.value = 'mixed';
      opt.textContent = 'Per-Panel Signature (Mixed)';
      el.paletteSelect.appendChild(opt);
    }

    if (curId === 'custom') {
      const opt = document.createElement('option');
      opt.value = 'custom';
      opt.textContent = 'Custom (Unsaved)';
      el.paletteSelect.appendChild(opt);
    }

    if (state.savedPalettes.length > 0) {
      const grpSaved = document.createElement('optgroup');
      grpSaved.label = 'Saved Palettes';
      for (const p of state.savedPalettes) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `★ ${p.name}`;
        grpSaved.appendChild(opt);
      }
      el.paletteSelect.appendChild(grpSaved);
    }

    const grpBuiltIn = document.createElement('optgroup');
    grpBuiltIn.label = 'Built-in Palettes';
    for (const p of PALETTES) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      grpBuiltIn.appendChild(opt);
    }
    el.paletteSelect.appendChild(grpBuiltIn);

    el.paletteSelect.value = curId;
    const isSaved = state.savedPalettes.some(p => p.id === curId);
    el.deletePaletteBtn.classList.toggle('hidden', !isSaved);
    renderPaletteSwatchBar();
  }

  let paletteFeedbackTimer = null;
  function showPaletteFeedback(msg) {
    clearTimeout(paletteFeedbackTimer);
    el.paletteSaveFeedback.textContent = msg;
    el.paletteSaveFeedback.classList.remove('hidden');
    paletteFeedbackTimer = setTimeout(() => {
      el.paletteSaveFeedback.classList.add('hidden');
    }, 2400);
  }

  function setSaveDrawerOpen(open) {
    state.saveDrawerOpen = Boolean(open);
    el.savePaletteDrawer.classList.toggle('hidden', !state.saveDrawerOpen);
    el.savePaletteToggleBtn.classList.toggle('active', state.saveDrawerOpen);
    if (state.saveDrawerOpen) {
      el.savePaletteNameInput.focus();
      el.savePaletteNameInput.select();
    }
  }

  function syncPopoverToStop(idx) {
    const colors = getDisplayedColors();
    if (idx < 0 || idx >= colors.length) {
      closeColorPopover();
      return;
    }
    const hex = colors[idx];
    const [h, s, l] = palMod.rgbToHsl(palMod.hexToRgb(hex));
    el.popoverTitle.textContent = `Color ${idx + 1} / ${colors.length}`;
    el.popoverColorInput.value = hex;
    el.popoverHexInput.value = hex.toUpperCase();
    el.popoverHueSlider.value = String(h);
    el.popoverHueVal.textContent = `${h}°`;
    el.popoverSatSlider.value = String(s);
    el.popoverSatVal.textContent = `${s}%`;
    el.popoverLitSlider.value = String(l);
    el.popoverLitVal.textContent = `${l}%`;
    el.popoverRemoveBtn.disabled = colors.length <= MIN_PALETTE_STOPS;
  }

  function openColorPopover(idx, anchorEl) {
    state.editingStopIndex = idx;
    syncPopoverToStop(idx);
    el.colorPopover.classList.remove('hidden');

    // Position right beside the sidebar/swatch, clamped inside viewport
    const rect = anchorEl.getBoundingClientRect();
    const popW = el.colorPopover.offsetWidth || 224;
    const popH = el.colorPopover.offsetHeight || 250;
    const sidebarRight = document.querySelector('.sidebar')?.getBoundingClientRect().right || rect.right;

    let left = sidebarRight + 10;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
    }
    let top = rect.top - 16;
    if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - popH - 12);
    }
    if (top < 12) top = 12;

    el.colorPopover.style.left = `${Math.round(left)}px`;
    el.colorPopover.style.top = `${Math.round(top)}px`;
    renderPaletteSwatchBar();
  }

  function closeColorPopover() {
    if (state.editingStopIndex === -1 && el.colorPopover.classList.contains('hidden')) return;
    state.editingStopIndex = -1;
    el.colorPopover.classList.add('hidden');
    renderPaletteSwatchBar();
  }

  function updateEditingStopHex(newHex) {
    const idx = state.editingStopIndex;
    const baseColors = [...getDisplayedColors()];
    if (idx < 0 || idx >= baseColors.length) return;
    baseColors[idx] = newHex.toLowerCase();
    applyColorsToCurrentScope('custom', baseColors);
    buildPaletteDropdown();
    renderCurrentView(state.viewMode !== 'grid');
  }

  function buildGridTiles() {
    el.gridContainer.innerHTML = '';
    tileCanvases.length = 0;
    tileNodes.length = 0;
    tileLabels.length = 0;

    for (let i = 0; i < 9; i++) {
      const tile = document.createElement('div');
      tile.className = 'grid-tile';

      const canvas = document.createElement('canvas');
      canvas.width = state.width;
      canvas.height = state.height;

      const overlay = document.createElement('div');
      overlay.className = 'tile-overlay';

      const label = document.createElement('span');
      label.className = 'tile-label';

      const reroll = document.createElement('button');
      reroll.type = 'button';
      reroll.className = 'tile-reroll';
      reroll.textContent = '↻';
      reroll.title = 'Re-roll this panel seed';
      reroll.addEventListener('click', e => {
        e.stopPropagation();
        state.panels[i].customImage = null;
        state.panels[i].seed = randomSeed();
        state.sand.panelSims[i] = null;
        state.activeIndex = i;
        syncControlsToState();
        renderTile(i);
        highlightSelectedTile();
      });

      overlay.appendChild(label);
      overlay.appendChild(reroll);
      tile.appendChild(canvas);
      tile.appendChild(overlay);

      tile.addEventListener('click', () => {
        state.activeIndex = i;
        setViewMode('single');
      });

      // Allow dropping an image file directly onto any 3x3 poster tile
      tile.addEventListener('dragover', e => {
        e.preventDefault();
        e.stopPropagation();
        tile.classList.add('drag-over');
      });
      tile.addEventListener('dragleave', () => tile.classList.remove('drag-over'));
      tile.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        tile.classList.remove('drag-over');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) loadImageFile(file, i);
      });

      el.gridContainer.appendChild(tile);
      tileCanvases.push(canvas);
      tileNodes.push(tile);
      tileLabels.push(label);
    }
  }

  function highlightSelectedTile() {
    tileNodes.forEach((node, idx) => {
      node.classList.toggle('selected', idx === state.activeIndex);
    });
  }

  // Keep the last logical frame for each preview. Export scaling and the
  // decorative margins around poster tiles never enter the block count.
  const blockFrames = new WeakMap();
  let blockTimer = null;

  function updateBlockCounts() {
    clearTimeout(blockTimer);
    blockTimer = null;
    const grid = state.viewMode === 'grid';
    const canvases = grid ? tileCanvases : [state.viewMode === 'image' ? el.imageCanvas : el.singleCanvas];
    const frames = canvases.map(canvas => blockFrames.get(canvas));
    const empty = (state.viewMode === 'image' && !hasLoadedMedia()) || frames.some(frame => !frame);
    el.blockSection.classList.toggle('hidden', empty);
    if (empty) return;

    const result = blocks.inventory(frames);
    const { width, height } = frames[0];
    el.blockTotal.textContent = result.total.toLocaleString() + ' blocks';
    el.blockDimensions.textContent = (grid ? '9 panels × ' : '') + width + ' × ' + height +
      ' · ' + result.rows.length + (result.rows.length === 1 ? ' color' : ' colors');
    el.blockHint.textContent = grid
      ? 'All nine panels, excluding borders and gaps. Save CSV for counts by panel.'
      : 'One block per dithered square, at any export scale.';
    el.blockRows.replaceChildren();
    for (const { hex, count } of result.rows) {
      const row = el.blockRows.insertRow();
      const color = row.insertCell();
      const swatch = document.createElement('span');
      swatch.className = 'block-swatch';
      swatch.style.backgroundColor = hex;
      color.append(swatch, hex);
      row.insertCell().textContent = count.toLocaleString();
    }
    return result;
  }

  function blockProjectName() {
    if (state.viewMode === 'grid') return '3×3 Poster';
    if (state.viewMode === 'image') return state.imageStudio.name;
    const panel = activePanel();
    return panel.customImage ? panel.customImage.name : BIOME_MAP[panel.biome].name + ' · Seed ' + panel.seed;
  }

  function paintRGBA(canvas, rgba, w, h) {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
    blockFrames.set(canvas, { width: w, height: h, rgba });
    // Batch the nine tile paints and limit work during sand/video playback.
    if (blockTimer === null) {
      const playing = state.sand.running || !el.sourceVideo.paused;
      blockTimer = setTimeout(updateBlockCounts, playing ? 250 : 0);
    }
  }

  function renderPanelConfig(panel) {
    if (panel.customImage && panel.customImage.img) {
      return renderCustomImageData(
        panel.customImage.img,
        state.width,
        state.height,
        'cover',
        panel.customColors,
        panel.customImage
      );
    }
    return renderScene({
      biome: panel.biome,
      palette: panel.customColors,
      seed: panel.seed,
      width: state.width,
      height: state.height,
      sunElevation: panel.sunElevation,
      haze: panel.haze,
      runes: panel.runes,
      ditherMode: state.ditherMode,
      spread: state.spread,
      contrast: state.contrast,
    });
  }

  // ---------------------------------------------------------------------------
  // Falling-Sand Physics Engine Integration
  // ---------------------------------------------------------------------------
  function ensurePanelSim(idx, forceMode = null) {
    let sim = state.sand.panelSims[idx];
    if (!sim || sim.width !== state.width || sim.height !== state.height) {
      const panel = state.panels[idx];
      const res = renderPanelConfig(panel);
      const palRgb = palMod.getPalette(panel.customColors);
      sim = sandMod.createSandSim(res.rgba, res.width, res.height, palRgb, {
        mode: forceMode || state.sand.mode,
      });
      state.sand.panelSims[idx] = sim;
    }
    return sim;
  }

  function ensureImageSim(forceMode = null) {
    const s = state.imageStudio;
    if (!hasLoadedMedia()) return null;
    if (s.mediaType === 'video' && !el.sourceVideo.paused) {
      el.sourceVideo.pause();
      stopVideoLoop();
      updateVideoTransportUI();
    }
    let sim = state.sand.imageSim;
    if (!sim || sim.width !== s.outW || sim.height !== s.outH) {
      const res = renderCustomImageData(getLoadedMediaSource(), state.width, state.height, s.fit, s.customColors, s, false);
      s.outW = res.width;
      s.outH = res.height;
      const palRgb = palMod.getPalette(s.customColors);
      sim = sandMod.createSandSim(res.rgba, res.width, res.height, palRgb, {
        mode: forceMode || state.sand.mode,
      });
      state.sand.imageSim = sim;
    }
    return sim;
  }

  function invalidateSand(scope = 'all') {
    if (scope === 'all' || scope === 'grid') {
      state.sand.panelSims.fill(null);
    } else if (scope === 'active') {
      state.sand.panelSims[state.activeIndex] = null;
    }
    if (scope === 'all' || scope === 'image') {
      state.sand.imageSim = null;
    }
  }

  function updateSandUI() {
    const running = state.sand.running;
    const hasAnySim =
      state.viewMode === 'image'
        ? Boolean(state.sand.imageSim)
        : state.viewMode === 'single'
        ? Boolean(state.sand.panelSims[state.activeIndex])
        : state.sand.panelSims.some(Boolean);

    el.sandToggleBtn.classList.toggle('playing', running);
    el.sandToggleLabel.textContent = running ? '⏸ Pause Sand' : '▶ Fall Sand';
    el.sandStatusBadge.textContent = running ? 'Simulating' : hasAnySim ? 'Paused' : 'Ready';
    el.singleCanvas.classList.add('sand-interactive');
    el.imageCanvas.classList.add('sand-interactive');
  }

  function sandTick() {
    if (!state.sand.running) {
      state.sand.rafId = null;
      return;
    }

    const params = { wind: state.sand.wind };
    const speed = state.sand.speed;

    if (state.viewMode === 'grid') {
      for (let i = 0; i < 9; i++) {
        const sim = ensurePanelSim(i);
        sim.update(speed, params);
        const palRgb = palMod.getPalette(state.panels[i].customColors);
        paintRGBA(tileCanvases[i], sim.toRGBA(palRgb), sim.width, sim.height);
      }
    } else if (state.viewMode === 'single') {
      const idx = state.activeIndex;
      const sim = ensurePanelSim(idx);
      sim.update(speed, params);
      const palRgb = palMod.getPalette(state.panels[idx].customColors);
      const rgba = sim.toRGBA(palRgb);
      paintRGBA(el.singleCanvas, rgba, sim.width, sim.height);
      paintRGBA(tileCanvases[idx], rgba, sim.width, sim.height);
    } else if (state.viewMode === 'image') {
      const sim = ensureImageSim();
      if (sim) {
        sim.update(speed, params);
        const palRgb = palMod.getPalette(state.imageStudio.customColors);
        paintRGBA(el.imageCanvas, sim.toRGBA(palRgb), sim.width, sim.height);
      }
    }

    if (mp4Recorder && mp4Recorder.active) {
      drawCurrentFrameToRecordCanvas();
    }

    state.sand.rafId = requestAnimationFrame(sandTick);
  }

  function startSand() {
    if (state.viewMode === 'image' && !hasLoadedMedia()) return;
    state.sand.running = true;
    updateSandUI();
    if (!state.sand.rafId) {
      state.sand.rafId = requestAnimationFrame(sandTick);
    }
  }

  function pauseSand() {
    state.sand.running = false;
    if (state.sand.rafId) {
      cancelAnimationFrame(state.sand.rafId);
      state.sand.rafId = null;
    }
    updateSandUI();
  }

  function resetSand() {
    pauseSand();
    if (state.viewMode === 'image') {
      invalidateSand('image');
      renderImageStudio();
    } else if (state.viewMode === 'single') {
      invalidateSand('active');
      renderSingle();
      renderTile(state.activeIndex);
    } else {
      invalidateSand('grid');
      renderAllGridTiles();
    }
    updateSandUI();
  }

  function renderTile(idx) {
    const panel = state.panels[idx];
    const sim = state.sand.panelSims[idx];
    if (sim && sim.width === state.width && sim.height === state.height) {
      const palRgb = palMod.getPalette(panel.customColors);
      paintRGBA(tileCanvases[idx], sim.toRGBA(palRgb), sim.width, sim.height);
    } else {
      const res = renderPanelConfig(panel);
      paintRGBA(tileCanvases[idx], res.rgba, res.width, res.height);
    }
    if (panel.customImage) {
      tileLabels[idx].textContent = `Photo · ${panel.customImage.name}`;
    } else {
      const meta = BIOME_MAP[panel.biome];
      tileLabels[idx].textContent = `${meta.name} #${panel.seed}`;
    }
  }

  function renderAllGridTiles() {
    for (let i = 0; i < 9; i++) {
      renderTile(i);
    }
    highlightSelectedTile();
  }

  function renderSingle() {
    const panel = activePanel();
    const sim = state.sand.panelSims[state.activeIndex];
    if (sim && sim.width === state.width && sim.height === state.height) {
      const palRgb = palMod.getPalette(panel.customColors);
      paintRGBA(el.singleCanvas, sim.toRGBA(palRgb), sim.width, sim.height);
    } else {
      const res = renderPanelConfig(panel);
      paintRGBA(el.singleCanvas, res.rgba, res.width, res.height);
    }
    if (panel.customImage) {
      el.singleMetaTitle.textContent = panel.customImage.name;
      el.singleMetaSeed.textContent = 'Custom Image';
    } else {
      const meta = BIOME_MAP[panel.biome];
      el.singleMetaTitle.textContent = meta.name;
      el.singleMetaSeed.textContent = `Seed ${panel.seed}`;
    }
  }

  function renderImageStudio(fromVideoTick = false) {
    const s = state.imageStudio;
    const loaded = hasLoadedMedia();
    el.stageDropZone.classList.toggle('hidden', loaded);
    el.imagePreviewWrap.classList.toggle('hidden', !loaded);
    el.sendToPanelBtn.disabled = !loaded;

    if (!loaded) {
      el.blockSection.classList.add('hidden');
      return;
    }

    let outW;
    let outH;
    let rgba;
    const sim = state.sand.imageSim;
    if (sim) {
      outW = sim.width;
      outH = sim.height;
      rgba = sim.toRGBA(palMod.getPalette(s.customColors));
    } else {
      const res = renderCustomImageData(
        getLoadedMediaSource(),
        state.width,
        state.height,
        s.fit,
        s.customColors,
        s,
        (s.mediaType === 'video' || s.mediaType === 'model') && fromVideoTick
      );
      outW = res.width;
      outH = res.height;
      rgba = res.rgba;
    }
    const dimsChanged = s.outW !== outW || s.outH !== outH;
    s.outW = outW;
    s.outH = outH;
    paintRGBA(el.imageCanvas, rgba, outW, outH);

    if (!fromVideoTick || dimsChanged) {
      const maxH = Math.min(window.innerHeight * (s.mediaType === 'video' || s.mediaType === 'model' ? 0.72 : 0.78), 720);
      const maxW = Math.min(window.innerWidth * 0.68, 840);
      const scaleFit = Math.min(maxW / outW, maxH / outH);
      const dispW = Math.max(120, Math.round(outW * scaleFit));
      const dispH = Math.max(120, Math.round(outH * scaleFit));

      el.imageCanvas.style.width = `${dispW}px`;
      el.imageCanvas.style.height = `${dispH}px`;
      el.imageFrame.style.aspectRatio = 'auto';
      const objFit = s.fit === 'cover' ? 'cover' : 'contain';
      el.originalCompareImg.style.objectFit = objFit;
      el.sourceVideo.style.objectFit = objFit;

      el.imageMetaName.textContent = `${s.name} (${outW}×${outH})`;
    }
  }

  function renderCurrentView(onlyActive = false) {
    if (state.viewMode === 'glyph') {
      // The glyph engine draws itself every frame.
    } else if (state.viewMode === 'image') {
      renderImageStudio();
    } else if (state.viewMode === 'single') {
      renderSingle();
      renderTile(state.activeIndex);
    } else if (onlyActive) {
      renderTile(state.activeIndex);
    } else {
      renderAllGridTiles();
    }
    updateExportDimLabel();
  }

  function syncControlsToState() {
    const isGrid = state.viewMode === 'grid';
    const isSingle = state.viewMode === 'single';
    const isImgMode = state.viewMode === 'image';
    const isGlyph = state.viewMode === 'glyph';

    el.viewModeSelect.value = state.viewMode;
    document.body.classList.toggle('mode-glyph', isGlyph);
    el.proceduralActionsSection.classList.toggle('hidden', isImgMode);
    el.sceneSection.classList.toggle('hidden', !isSingle);
    el.imageSection.classList.toggle('hidden', !isImgMode);
    el.glyphSection.classList.toggle('hidden', !isGlyph);
    el.gridExtraActions.classList.toggle('hidden', !isGrid);
    el.sandBrushControls.classList.toggle('hidden', isGrid);

    if (isImgMode) {
      const s = state.imageStudio;
      const loaded = hasLoadedMedia();
      el.imgMetaHint.textContent = loaded
        ? s.mediaType === 'video'
          ? `VIDEO · ${s.srcW}×${s.srcH}`
          : s.mediaType === 'model'
          ? '3D MODEL'
          : `${s.srcW}×${s.srcH}`
        : 'No file';
      el.dropMiniLabel.textContent = loaded
        ? `Loaded: ${s.name} (click to replace)`
        : 'Upload image/video/3D model, drop, or paste (⌘V)';
      el.imgFitSelect.value = s.fit;
      el.imgColorModeSelect.value = s.colorMode;
      el.imgBrightSlider.value = String(s.brightness);
      el.imgBrightVal.textContent = s.brightness.toFixed(2);
      el.imgGammaSlider.value = String(s.gamma);
      el.imgGammaVal.textContent = s.gamma.toFixed(2);
      el.imgAutoLevelsToggle.checked = s.autoLevels;
      el.imgInvertToggle.checked = s.invert;
      el.sendToPanelBtn.disabled = !loaded;
      el.paletteScopeHint.textContent =
        s.mediaType === 'video' ? 'Imported Video' : s.mediaType === 'model' ? 'Imported 3D Model' : 'Imported Image';
      updateVideoTransportUI();
      updateModelUI();
    } else if (isGlyph) {
      el.paletteScopeHint.textContent = 'Glyph Transitions';
    } else if (isSingle) {
      const panel = activePanel();
      const meta = BIOME_MAP[panel.biome];
      el.activeTileLabel.textContent = `Panel ${state.activeIndex + 1} / 9`;
      el.biomeSelect.value = panel.biome;
      el.biomeDesc.textContent = meta.description;
      el.seedInput.value = panel.seed;
      el.tileCustomImgNotice.classList.toggle('hidden', !panel.customImage);

      el.sunElevSlider.value = String(panel.sunElevation);
      el.sunElevVal.textContent = `${Math.round(panel.sunElevation * 100)}%`;
      el.hazeSlider.value = String(panel.haze);
      el.hazeVal.textContent = `${Math.round(panel.haze * 100)}%`;
      el.runesToggle.checked = Boolean(panel.runes);

      const frame = document.querySelector('#singleStage .single-frame');
      if (frame) {
        frame.style.aspectRatio = `${state.width} / ${state.height}`;
        frame.style.height = state.width > state.height ? 'auto' : '';
        frame.style.width = state.width > state.height ? 'min(76vw, 960px)' : '';
      }
      el.paletteScopeHint.textContent = `Panel ${state.activeIndex + 1}`;
    } else {
      el.paletteScopeHint.textContent = 'All 9 Panels';
    }

    const posterFrame = document.querySelector('.poster-frame');
    if (posterFrame) {
      const pw = 8 + 3 * state.width + 16;
      const ph = 8 + 3 * state.height + 16;
      posterFrame.style.aspectRatio = `${pw} / ${ph}`;
      posterFrame.style.height = pw > ph ? 'auto' : '';
      posterFrame.style.width = pw > ph ? 'min(82vw, 980px)' : '';
    }

    buildPaletteDropdown();
    if (state.editingStopIndex >= 0) {
      syncPopoverToStop(state.editingStopIndex);
    }
  }

  // Browser canvas safety limits (prevents blank PNGs on giant 3x3 posters)
  const MAX_EXPORT_DIM = 16000;
  const MAX_EXPORT_AREA = 200_000_000;

  function getEffectiveExportSpec() {
    const requestedScale = state.exportScale;
    let baseW;
    let baseH;
    if (state.viewMode === 'grid') {
      baseW = 8 + 3 * state.width + 16; // margin*2 (8) + 3 tiles + gutter*2 (16)
      baseH = 8 + 3 * state.height + 16;
    } else if (state.viewMode === 'glyph') {
      baseW = GLYPH_BASE;
      baseH = GLYPH_BASE;
    } else if (state.viewMode === 'image') {
      baseW = hasLoadedMedia() ? state.imageStudio.outW : state.width;
      baseH = hasLoadedMedia() ? state.imageStudio.outH : state.height;
    } else {
      baseW = state.width;
      baseH = state.height;
    }

    const maxByDim = Math.floor(Math.min(MAX_EXPORT_DIM / baseW, MAX_EXPORT_DIM / baseH));
    const maxByArea = Math.floor(Math.sqrt(MAX_EXPORT_AREA / (baseW * baseH)));
    const maxSafeScale = Math.max(1, Math.min(maxByDim, maxByArea));
    const scale = Math.min(requestedScale, maxSafeScale);
    return {
      scale,
      capped: scale < requestedScale,
      width: baseW * scale,
      height: baseH * scale,
    };
  }

  function updateExportDimLabel() {
    const fmt = el.exportFormatSelect ? el.exportFormatSelect.value : 'png';
    const isRaster = fmt === 'png' || fmt === 'webp' || fmt === 'jpeg';
    const isAnim = fmt === 'gif' || fmt === 'mp4';

    el.rasterScaleWrap.classList.toggle('hidden', !isRaster);
    el.animExportOptions.classList.toggle('hidden', !isAnim);

    if (isRaster) {
      const spec = getEffectiveExportSpec();
      const dimText = `${spec.width.toLocaleString()} × ${spec.height.toLocaleString()} px`;
      el.exportDimLabel.textContent = spec.capped ? `${dimText} (${spec.scale}× max)` : dimText;
    } else if (fmt === 'svg' && state.viewMode === 'glyph') {
      // The glyph frame is traced at its native 960 px; see exportCurrentSVG.
      const size = getGlyphEngine().size;
      const cell = Math.min(150 / size, 195 / size, 1.25);
      const mm = Math.round(size * cell + 12);
      el.exportDimLabel.textContent = `${mm} × ${mm} mm (SVG)`;
    } else if (fmt === 'svg') {
      const baseW =
        state.viewMode === 'grid'
          ? 24 + 3 * state.width
          : state.viewMode === 'image' && hasLoadedMedia()
          ? state.imageStudio.outW
          : state.width;
      const baseH =
        state.viewMode === 'grid'
          ? 24 + 3 * state.height
          : state.viewMode === 'image' && hasLoadedMedia()
          ? state.imageStudio.outH
          : state.height;
      const maxW = state.viewMode === 'grid' ? 190 : 150;
      const maxH = state.viewMode === 'grid' ? 240 : 195;
      const cell = Math.min(maxW / baseW, maxH / baseH, 1.25);
      const wMm = Math.round(baseW * cell + 12);
      const hMm = Math.round(baseH * cell + 12);
      el.exportDimLabel.textContent = `${wMm} × ${hMm} mm (SVG)`;
    } else {
      const durVal = el.videoDurationSelect.value;
      const clipScale = parseInt(el.videoScaleSelect.value, 10) || 4;
      const durText =
        durVal === 'full'
          ? state.imageStudio.mediaType === 'video' && state.imageStudio.videoDuration > 0
            ? `${Math.ceil(state.imageStudio.videoDuration)}s (Full)`
            : state.viewMode === 'image' && state.imageStudio.mediaType === 'model' && state.imageStudio.model
            ? `${modelLoopSeconds(state.imageStudio.model).toFixed(1)}s (1 turn)`
            : '5s'
          : `${durVal}s`;
      el.exportDimLabel.textContent = `${durText} · ${clipScale}× (${fmt.toUpperCase()})`;
    }

    if (!mp4Recorder || !mp4Recorder.active) {
      const labels = {
        png: 'Download PNG',
        webp: 'Download WebP',
        jpeg: 'Download JPG',
        svg: 'Download AxiDraw SVG',
        gif: 'Download GIF',
        mp4: videoFormat ? `Export ${videoFormat.label}` : 'Export MP4',
      };
      el.exportBtnLabel.textContent = labels[fmt] || 'Download';
    }

    if (state.viewMode === 'grid') {
      el.randomizeBtn.querySelector('span').textContent = 'Randomize All 9';
    } else if (state.viewMode === 'single') {
      el.randomizeBtn.querySelector('span').textContent = 'Randomize Seed';
    }
  }

  // ---------------------------------------------------------------------------
  // Glyph Transitions mode (generative ASCII animation, js/glyph.js)
  // ---------------------------------------------------------------------------
  // Glyph art is drawn on a 960×960 canvas. Exports treat it as 240×240 "logical"
  // pixels so the shared scale pickers mean the same thing: 4× = native 960 px.
  const GLYPH_BASE = 240;
  let glyphEngine = null;

  function getGlyphEngine() {
    if (!glyphEngine) {
      glyphEngine = glyphMod.create(el.glyphCanvas, {
        controlsEl: el.glyphControls,
        statsEl: el.glyphStats,
        seedInput: el.glyphSeedInput,
      });
    }
    return glyphEngine;
  }

  function updateGlyphUI() {
    if (!glyphEngine) return;
    const paused = glyphEngine.isPaused();
    el.glyphPauseLabel.textContent = paused ? '▶ Play' : '⏸ Pause';
    el.glyphStatusBadge.textContent = paused ? 'Paused' : 'Playing';
  }

  function renderGlyphPictureList() {
    const pics = glyphEngine ? glyphEngine.getPictures() : [];
    el.glyphPicCount.textContent = pics.length ? `${pics.length} added` : 'none';
    el.glyphPicList.innerHTML = '';
    for (const p of pics) {
      const tile = document.createElement('div');
      tile.className = 'glyph-pic';
      tile.title = `${p.name} (${p.width}×${p.height})`;
      tile.appendChild(p.thumb);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '✕';
      rm.setAttribute('aria-label', `Remove ${p.name}`);
      rm.addEventListener('click', () => {
        glyphEngine.removePicture(p.id);
        renderGlyphPictureList();
      });
      tile.appendChild(rm);
      el.glyphPicList.appendChild(tile);
    }
  }

  // Decode image files and hand them to the glyph engine as pictures.
  function addGlyphPictureFiles(files) {
    const models = [...files].filter(f => modelMod.isModelFile(f));
    const images = [...files].filter(f => f && f.type && f.type.startsWith('image/') && !modelMod.isModelFile(f));
    const modelJobs = models.map(file =>
      modelMod
        .load(file, { width: 480, height: 480 })
        .then(m => getGlyphEngine().addModel(m, file.name))
        .catch(err => console.warn('Could not add 3D model:', file.name, err))
    );
    return Promise.all([
      ...modelJobs,
      ...images.map(
        file =>
          new Promise(resolve => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
              try {
                getGlyphEngine().addPicture(img, file.name || 'pasted image');
              } catch (err) {
                console.error('Could not add picture:', err);
              }
              URL.revokeObjectURL(url);
              resolve();
            };
            img.onerror = () => {
              console.error('Could not decode picture:', file.name);
              URL.revokeObjectURL(url);
              resolve();
            };
            img.src = url;
          })
      ),
    ]).then(renderGlyphPictureList);
  }

  function toggleGlyphPause() {
    getGlyphEngine().togglePause();
    updateGlyphUI();
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    const isGrid = mode === 'grid';
    const isSingle = mode === 'single';
    const isImage = mode === 'image';
    const isGlyph = mode === 'glyph';

    el.viewModeSelect.value = mode;
    el.gridStage.classList.toggle('hidden', !isGrid);
    el.singleStage.classList.toggle('hidden', !isSingle);
    el.imageStage.classList.toggle('hidden', !isImage);
    el.glyphStage.classList.toggle('hidden', !isGlyph);

    if (isGlyph) {
      if (state.sand.running) pauseSand();
      getGlyphEngine().start();
      updateGlyphUI();
    } else if (glyphEngine) {
      glyphEngine.stop();
    }

    syncControlsToState();
    if (isGlyph) {
      stopVideoLoop();
      if (!el.sourceVideo.paused) el.sourceVideo.pause();
    } else if (isGrid) {
      stopVideoLoop();
      if (!el.sourceVideo.paused) el.sourceVideo.pause();
      renderAllGridTiles();
    } else if (isSingle) {
      stopVideoLoop();
      if (!el.sourceVideo.paused) el.sourceVideo.pause();
      renderSingle();
    } else {
      renderImageStudio();
      if (state.imageStudio.mediaType === 'video' && !el.sourceVideo.paused) {
        startVideoLoop();
      }
      startModelLoop();
    }
    updateExportDimLabel();
    updateSandUI();
  }

  function rgbaToSmallCanvas(rgba, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
    return c;
  }

  let exportHideTimer = null;
  let exportEncodeTimer = null;
  let isExporting = false;

  function setExportProgress(pct, text, encoding = false) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    el.exportProgressWrap.classList.remove('hidden');
    el.exportProgressLabel.textContent = text;
    el.exportProgressPct.textContent = `${clamped}%`;
    el.exportProgressFill.style.width = `${clamped}%`;
    el.exportProgressFill.classList.toggle('encoding', Boolean(encoding));
  }

  function nextFrame() {
    return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  }

  function canvasToBlobWithProgress(canvas, startPct, labelText, mimeType = 'image/png', quality = 0.95) {
    return new Promise(resolve => {
      let current = startPct;
      setExportProgress(current, labelText, true);
      clearInterval(exportEncodeTimer);
      exportEncodeTimer = setInterval(() => {
        // Asymptotically approach 94% while browser encodes image
        current += (94 - current) * 0.14;
        setExportProgress(current, labelText, true);
      }, 120);

      canvas.toBlob(
        blob => {
          clearInterval(exportEncodeTimer);
          exportEncodeTimer = null;
          resolve(blob);
        },
        mimeType,
        mimeType === 'image/png' ? undefined : quality
      );
    });
  }

  function triggerBlobDownload(blob, filename) {
    if (!blob) return;
    // Desktop (Tauri): webviews ignore <a download>, so hand the bytes to the
    // native side, which shows a Save dialog and writes the file.
    const tauri = window.__TAURI__;
    if (tauri && tauri.core) {
      blob.arrayBuffer()
        .then(buf => tauri.core.invoke('save_file', new Uint8Array(buf), {
          headers: { 'x-filename': encodeURIComponent(filename) },
        }))
        .catch(err => console.error('[DitherScape] save failed:', err));
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function exportCurrentRaster(format = 'png') {
    if (isExporting || (mp4Recorder && mp4Recorder.active)) return;
    if (state.viewMode === 'image' && !hasLoadedMedia()) {
      el.imageFileInput.click();
      return;
    }

    const fmtSpec = {
      png: { mime: 'image/png', ext: 'png', label: 'PNG', quality: undefined },
      webp: { mime: 'image/webp', ext: 'webp', label: 'WebP', quality: 0.95 },
      jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG', quality: 0.95 },
    }[format] || { mime: 'image/png', ext: 'png', label: 'PNG', quality: undefined };

    isExporting = true;
    clearTimeout(exportHideTimer);
    clearInterval(exportEncodeTimer);

    const spec = getEffectiveExportSpec();
    const scale = spec.scale;
    const prevLabel = el.exportBtnLabel.textContent;
    el.exportBtnLabel.textContent = 'Saving…';
    el.exportBtn.disabled = true;

    try {
      let outCanvas;
      let filename;

      if (state.viewMode === 'glyph') {
        setExportProgress(20, 'Capturing glyph frame…');
        await nextFrame();
        const g = getGlyphEngine();
        outCanvas = document.createElement('canvas');
        outCanvas.width = GLYPH_BASE * scale;
        outCanvas.height = GLYPH_BASE * scale;
        const ctx = outCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(g.canvas, 0, 0, outCanvas.width, outCanvas.height);
        filename = `ditherscape-glyphs-${g.getSeed()}-${g.getFrame()}-${outCanvas.width}x${outCanvas.height}.${fmtSpec.ext}`;
      } else if (state.viewMode === 'image') {
        setExportProgress(12, 'Preparing frame…');
        await nextFrame();
        const s = state.imageStudio;
        const sim = state.sand.imageSim;
        const res = sim
          ? { width: sim.width, height: sim.height, rgba: sim.toRGBA(palMod.getPalette(s.customColors)) }
          : renderCustomImageData(getLoadedMediaSource(), state.width, state.height, s.fit, s.customColors, s);
        setExportProgress(42, `Upscaling ${res.width * scale}×${res.height * scale}…`);
        await nextFrame();

        const src = rgbaToSmallCanvas(res.rgba, res.width, res.height);
        outCanvas = document.createElement('canvas');
        outCanvas.width = res.width * scale;
        outCanvas.height = res.height * scale;
        const ctx = outCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = palMod.FRAME_BG;
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
        ctx.drawImage(src, 0, 0, outCanvas.width, outCanvas.height);
        const base = (s.name || 'image').replace(/\.[^.]+$/, '');
        filename = `ditherscape-${base}-${outCanvas.width}x${outCanvas.height}.${fmtSpec.ext}`;
      } else if (state.viewMode === 'grid') {
        const margin = 4 * scale;
        const gutter = 8 * scale;
        const tileW = state.width * scale;
        const tileH = state.height * scale;
        outCanvas = document.createElement('canvas');
        outCanvas.width = margin * 2 + 3 * tileW + 2 * gutter;
        outCanvas.height = margin * 2 + 3 * tileH + 2 * gutter;
        const ctx = outCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = palMod.FRAME_BG;
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        for (let idx = 0; idx < 9; idx++) {
          setExportProgress(6 + ((idx + 1) / 9) * 54, `Rendering panel ${idx + 1} / 9…`);
          await nextFrame();
          const panel = state.panels[idx];
          const sim = state.sand.panelSims[idx];
          const res =
            sim && sim.width === state.width && sim.height === state.height
              ? { width: sim.width, height: sim.height, rgba: sim.toRGBA(palMod.getPalette(panel.customColors)) }
              : renderPanelConfig(panel);
          const src = rgbaToSmallCanvas(res.rgba, res.width, res.height);
          const r = Math.floor(idx / 3);
          const c = idx % 3;
          const ox = margin + c * (tileW + gutter);
          const oy = margin + r * (tileH + gutter);
          ctx.drawImage(src, ox, oy, tileW, tileH);
        }
        filename = `ditherscape-grid-${outCanvas.width}x${outCanvas.height}.${fmtSpec.ext}`;
      } else {
        setExportProgress(15, 'Rendering scene…');
        await nextFrame();
        const p = activePanel();
        const sim = state.sand.panelSims[state.activeIndex];
        const res =
          sim && sim.width === state.width && sim.height === state.height
            ? { width: sim.width, height: sim.height, rgba: sim.toRGBA(palMod.getPalette(p.customColors)) }
            : renderPanelConfig(p);
        setExportProgress(45, `Upscaling ${res.width * scale}×${res.height * scale}…`);
        await nextFrame();

        const src = rgbaToSmallCanvas(res.rgba, res.width, res.height);
        outCanvas = document.createElement('canvas');
        outCanvas.width = res.width * scale;
        outCanvas.height = res.height * scale;
        const ctx = outCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = palMod.FRAME_BG;
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
        ctx.drawImage(src, 0, 0, outCanvas.width, outCanvas.height);
        filename = `ditherscape-${p.customImage ? 'photo' : p.biome}-${p.seed}-${outCanvas.width}x${outCanvas.height}.${fmtSpec.ext}`;
      }

      const startEncodePct = state.viewMode === 'grid' ? 64 : 52;
      const blob = await canvasToBlobWithProgress(
        outCanvas,
        startEncodePct,
        `Encoding ${outCanvas.width.toLocaleString()}×${outCanvas.height.toLocaleString()} ${fmtSpec.label}…`,
        fmtSpec.mime,
        fmtSpec.quality
      );

      setExportProgress(100, `Saved ${fmtSpec.label}!`, false);
      triggerBlobDownload(blob, filename);

      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 1600);
    } catch (err) {
      console.error('Export failed:', err);
      setExportProgress(0, 'Export failed — try a smaller scale', false);
      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 3000);
    } finally {
      clearInterval(exportEncodeTimer);
      exportEncodeTimer = null;
      el.exportBtnLabel.textContent = prevLabel;
      el.exportBtn.disabled = false;
      isExporting = false;
      updateExportDimLabel();
    }
  }

  async function exportCurrentSVG() {
    if (isExporting || (mp4Recorder && mp4Recorder.active)) return;
    if (state.viewMode === 'image' && !hasLoadedMedia()) {
      el.imageFileInput.click();
      return;
    }

    isExporting = true;
    clearTimeout(exportHideTimer);
    el.exportBtn.disabled = true;
    el.exportBtnLabel.textContent = 'Generating…';

    // Glyph mode animates, so grab the frame that is on screen right now, before
    // any await lets it move on. The canvas is drawn without smoothing, so every
    // pixel is an exact palette color and each color becomes one pen layer.
    let glyphFrame = null;
    if (state.viewMode === 'glyph') {
      const g = getGlyphEngine();
      const c = g.canvas;
      glyphFrame = {
        width: c.width,
        height: c.height,
        rgba: c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
        seed: g.getSeed(),
        frame: g.getFrame(),
      };
    }

    try {
      setExportProgress(18, 'Preparing pixel layers…');
      await nextFrame();

      let width;
      let height;
      let rgba;
      let filenameBase;

      if (glyphFrame) {
        width = glyphFrame.width;
        height = glyphFrame.height;
        rgba = glyphFrame.rgba;
        filenameBase = `glyphs-${glyphFrame.seed}-${glyphFrame.frame}-axidraw`;
      } else if (state.viewMode === 'image') {
        const s = state.imageStudio;
        const sim = state.sand.imageSim;
        const res = sim
          ? { width: sim.width, height: sim.height, rgba: sim.toRGBA(palMod.getPalette(s.customColors)) }
          : renderCustomImageData(getLoadedMediaSource(), state.width, state.height, s.fit, s.customColors, s);
        width = res.width;
        height = res.height;
        rgba = res.rgba;
        filenameBase = (s.name || 'image').replace(/\.[^.]+$/, '');
      } else if (state.viewMode === 'grid') {
        const margin = 4;
        const gutter = 8;
        const pw = state.width;
        const ph = state.height;
        width = margin * 2 + 3 * pw + 2 * gutter;
        height = margin * 2 + 3 * ph + 2 * gutter;
        rgba = new Uint8ClampedArray(width * height * 4);
        const bg = palMod.hexToRgb(palMod.FRAME_BG);
        for (let i = 0; i < width * height; i++) {
          const o = i * 4;
          rgba[o] = bg[0];
          rgba[o + 1] = bg[1];
          rgba[o + 2] = bg[2];
          rgba[o + 3] = 255;
        }
        for (let idx = 0; idx < 9; idx++) {
          setExportProgress(15 + ((idx + 1) / 9) * 35, `Sampling panel ${idx + 1} / 9…`);
          await nextFrame();
          const panel = state.panels[idx];
          const sim = state.sand.panelSims[idx];
          const res =
            sim && sim.width === pw && sim.height === ph
              ? { width: pw, height: ph, rgba: sim.toRGBA(palMod.getPalette(panel.customColors)) }
              : renderPanelConfig(panel);
          const r = Math.floor(idx / 3);
          const c = idx % 3;
          const ox = margin + c * (pw + gutter);
          const oy = margin + r * (ph + gutter);
          for (let y = 0; y < ph; y++) {
            rgba.set(res.rgba.subarray(y * pw * 4, (y + 1) * pw * 4), ((oy + y) * width + ox) * 4);
          }
        }
        filenameBase = 'grid-axidraw';
      } else {
        const p = activePanel();
        const sim = state.sand.panelSims[state.activeIndex];
        const res =
          sim && sim.width === state.width && sim.height === state.height
            ? { width: sim.width, height: sim.height, rgba: sim.toRGBA(palMod.getPalette(p.customColors)) }
            : renderPanelConfig(p);
        width = res.width;
        height = res.height;
        rgba = res.rgba;
        filenameBase = `${p.customImage ? 'photo' : p.biome}-${p.seed}-axidraw`;
      }

      setExportProgress(62, 'Tracing serpentine plotter paths…', true);
      await nextFrame();

      const result = svgMod.encodeAxiDrawSVG(rgba, width, height, {
        maxWidthMm: state.viewMode === 'grid' ? 190 : 150,
        maxHeightMm: state.viewMode === 'grid' ? 240 : 195,
      });

      const blob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
      const filename = `ditherscape-${filenameBase}-${result.widthMm}x${result.heightMm}mm.svg`;
      setExportProgress(
        100,
        `Saved SVG · ${result.layerCount} layers (${result.widthMm}×${result.heightMm}mm)`,
        false
      );
      triggerBlobDownload(blob, filename);

      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 2800);
    } catch (err) {
      console.error('SVG export failed:', err);
      setExportProgress(0, 'SVG export failed', false);
      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 3000);
    } finally {
      el.exportBtn.disabled = false;
      isExporting = false;
      updateExportDimLabel();
    }
  }

  function exportSelectedFormat() {
    if (mp4Recorder && mp4Recorder.active) {
      stopMp4Recording();
      return;
    }
    const fmt = el.exportFormatSelect.value;
    if (fmt === 'png' || fmt === 'webp' || fmt === 'jpeg') {
      exportCurrentRaster(fmt);
    } else if (fmt === 'svg') {
      exportCurrentSVG();
    } else if (fmt === 'gif') {
      saveSandGIF();
    } else if (fmt === 'mp4') {
      toggleMp4Recording();
    }
  }

  // ---------------------------------------------------------------------------
  // Animated GIF & MP4 Video Export
  // ---------------------------------------------------------------------------
  let mp4Recorder = null;

  function detectSupportedVideoFormat() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
      return null;
    }
    const candidates = [
      { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4', label: 'MP4' },
      { mime: 'video/mp4;codecs=avc1', ext: 'mp4', label: 'MP4' },
      { mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
      { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM' },
      { mime: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM' },
      { mime: 'video/webm', ext: 'webm', label: 'WebM' },
    ];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    }
    return { mime: '', ext: 'webm', label: 'Video' };
  }

  const videoFormat = detectSupportedVideoFormat();

  /**
   * Capture a single logical-resolution RGBA frame of the active view (steps sand if step=true).
   */
  function captureLogicalSandFrame(stepSim) {
    const params = { wind: state.sand.wind };
    const speed = state.sand.speed;

    if (state.viewMode === 'image') {
      const sim = ensureImageSim();
      if (!sim) return null;
      if (stepSim) sim.update(speed, params);
      const rgba = sim.toRGBA(palMod.getPalette(state.imageStudio.customColors));
      paintRGBA(el.imageCanvas, rgba, sim.width, sim.height);
      return { width: sim.width, height: sim.height, rgba };
    }

    if (state.viewMode === 'single') {
      const idx = state.activeIndex;
      const sim = ensurePanelSim(idx);
      if (stepSim) sim.update(speed, params);
      const rgba = sim.toRGBA(palMod.getPalette(state.panels[idx].customColors));
      paintRGBA(el.singleCanvas, rgba, sim.width, sim.height);
      paintRGBA(tileCanvases[idx], rgba, sim.width, sim.height);
      return { width: sim.width, height: sim.height, rgba };
    }

    // 3x3 Grid logical composite (margin=4, gutter=8)
    const margin = 4;
    const gutter = 8;
    const pw = state.width;
    const ph = state.height;
    const totalW = margin * 2 + 3 * pw + 2 * gutter;
    const totalH = margin * 2 + 3 * ph + 2 * gutter;
    const out = new Uint8ClampedArray(totalW * totalH * 4);
    const bg = palMod.hexToRgb(palMod.FRAME_BG);
    for (let i = 0; i < totalW * totalH; i++) {
      const o = i * 4;
      out[o] = bg[0];
      out[o + 1] = bg[1];
      out[o + 2] = bg[2];
      out[o + 3] = 255;
    }

    for (let idx = 0; idx < 9; idx++) {
      const sim = ensurePanelSim(idx);
      if (stepSim) sim.update(speed, params);
      const rgba = sim.toRGBA(palMod.getPalette(state.panels[idx].customColors));
      paintRGBA(tileCanvases[idx], rgba, pw, ph);
      const r = Math.floor(idx / 3);
      const c = idx % 3;
      const ox = margin + c * (pw + gutter);
      const oy = margin + r * (ph + gutter);
      for (let y = 0; y < ph; y++) {
        out.set(rgba.subarray(y * pw * 4, (y + 1) * pw * 4), ((oy + y) * totalW + ox) * 4);
      }
    }
    return { width: totalW, height: totalH, rgba: out };
  }

  function getAnimationFilenameBase() {
    if (state.viewMode === 'glyph') {
      return `glyphs-${getGlyphEngine().getSeed()}`;
    }
    if (state.viewMode === 'image') {
      return (state.imageStudio.name || 'image').replace(/\.[^.]+$/, '');
    }
    if (state.viewMode === 'grid') {
      return 'grid-sand';
    }
    const p = activePanel();
    return `${p.customImage ? 'photo' : p.biome}-${p.seed}-sand`;
  }

  function seekVideoTo(timeSec) {
    return new Promise(resolve => {
      const v = el.sourceVideo;
      const target = Math.max(0, Math.min(v.duration || timeSec, timeSec));
      if (Math.abs(v.currentTime - target) < 0.01) {
        resolve();
        return;
      }
      const done = () => {
        v.removeEventListener('seeked', done);
        resolve();
      };
      v.addEventListener('seeked', done);
      v.currentTime = target;
    });
  }

  // Renders the glyph animation frame-by-frame (fixed timestep, independent of the
  // display's frame rate) at half resolution, then upscales in the GIF encoder.
  async function saveGlyphGIF() {
    const g = getGlyphEngine();
    const wasRunning = g.isRunning();
    g.stop();
    isExporting = true;
    clearTimeout(exportHideTimer);
    el.exportBtn.disabled = true;
    el.exportBtnLabel.textContent = 'Encoding GIF…';

    try {
      const durChoice = el.videoDurationSelect.value;
      const durationSec = durChoice === 'full' ? 5 : parseInt(durChoice, 10) || 5;
      const fps = 20;
      const totalFrames = durationSec * fps;
      const frameW = GLYPH_BASE * 2;
      const frameH = GLYPH_BASE * 2;
      const grab = document.createElement('canvas');
      grab.width = frameW;
      grab.height = frameH;
      const gctx = grab.getContext('2d', { willReadFrequently: true });
      gctx.imageSmoothingEnabled = false;

      const frames = [];
      for (let f = 0; f < totalFrames; f++) {
        if (f > 0) g.step(1 / fps);
        else g.render();
        gctx.drawImage(g.canvas, 0, 0, frameW, frameH);
        frames.push(new Uint8ClampedArray(gctx.getImageData(0, 0, frameW, frameH).data));
        if (f % 4 === 0 || f === totalFrames - 1) {
          setExportProgress((f / totalFrames) * 45, `Capturing GIF frame ${f + 1} / ${totalFrames}…`, false);
          await nextFrame();
        }
      }

      // Clip scale 4× = native 960 px, matching the PNG/video exports.
      const requestedScale = parseInt(el.videoScaleSelect.value, 10) || 4;
      const scale = Math.max(1, Math.min(2, Math.round(requestedScale / 2)));
      setExportProgress(48, `Encoding ${frameW * scale}×${frameH * scale} GIF…`, true);
      await nextFrame();
      const gifBytes = await gifMod.encodeGIF(frames, frameW, frameH, {
        scale,
        fps,
        onProgress: frac => setExportProgress(48 + frac * 50, `Encoding GIF ${Math.round(frac * 100)}%…`, true),
        yieldFn: nextFrame,
      });

      const blob = new Blob([gifBytes], { type: 'image/gif' });
      const filename = `ditherscape-${getAnimationFilenameBase()}-${frameW * scale}x${frameH * scale}.gif`;
      setExportProgress(100, `Saved GIF (${(blob.size / 1024).toFixed(0)} KB)!`, false);
      triggerBlobDownload(blob, filename);
      exportHideTimer = setTimeout(() => el.exportProgressWrap.classList.add('hidden'), 2200);
    } catch (err) {
      console.error('GIF export failed:', err);
      setExportProgress(0, 'GIF export failed', false);
      exportHideTimer = setTimeout(() => el.exportProgressWrap.classList.add('hidden'), 3000);
    } finally {
      el.exportBtn.disabled = false;
      isExporting = false;
      updateExportDimLabel();
      if (wasRunning && state.viewMode === 'glyph') g.start();
    }
  }

  async function saveSandGIF() {
    if (isExporting || (mp4Recorder && mp4Recorder.active)) return;
    if (state.viewMode === 'glyph') {
      await saveGlyphGIF();
      return;
    }
    if (state.viewMode === 'image' && !hasLoadedMedia()) {
      el.imageFileInput.click();
      return;
    }

    const isImportedVideo =
      state.viewMode === 'image' &&
      state.imageStudio.mediaType === 'video' &&
      !state.sand.running &&
      !state.sand.imageSim;

    const isImportedModel =
      state.viewMode === 'image' &&
      state.imageStudio.mediaType === 'model' &&
      !state.sand.running &&
      !state.sand.imageSim;
    if (isImportedModel) stopModelLoop();

    const wasRunning = state.sand.running;
    if (wasRunning) pauseSand();
    const wasVideoPlaying = isImportedVideo && !el.sourceVideo.paused;
    if (isImportedVideo) {
      el.sourceVideo.pause();
      stopVideoLoop();
    }

    isExporting = true;
    clearTimeout(exportHideTimer);
    el.exportBtn.disabled = true;
    el.exportBtnLabel.textContent = 'Encoding GIF…';

    const durChoice = el.videoDurationSelect.value;
    const requestedScale = parseInt(el.videoScaleSelect.value, 10) || 4;

    try {
      let frames = [];
      let frameW;
      let frameH;
      let fps;

      if (isImportedVideo) {
        const s = state.imageStudio;
        const v = el.sourceVideo;
        const maxDur = Math.min(12, v.duration || 5);
        const durationSec = durChoice === 'full' ? maxDur : Math.min(parseInt(durChoice, 10) || 5, v.duration || 5);
        fps = 16;
        const totalFrames = Math.max(8, Math.round(durationSec * fps));
        const startT = durChoice === 'full' ? 0 : Math.min(v.currentTime || 0, Math.max(0, (v.duration || durationSec) - durationSec));
        s.autoLevelsState = { ready: false, lo: 0, hi: 1 };

        for (let f = 0; f < totalFrames; f++) {
          await seekVideoTo(startT + f / fps);
          const res = renderCustomImageData(v, state.width, state.height, s.fit, s.customColors, s, true);
          frameW = res.width;
          frameH = res.height;
          frames.push(res.rgba);
          paintRGBA(el.imageCanvas, res.rgba, frameW, frameH);
          updateVideoTransportUI();
          setExportProgress(
            ((f + 1) / totalFrames) * 45,
            `Capturing video frame ${f + 1} / ${totalFrames}…`,
            false
          );
          await nextFrame();
        }
      } else if (isImportedModel) {
        // Frame-exact turntable: step the model's clock instead of recording live.
        const s = state.imageStudio;
        const m = s.model;
        fps = 20;
        const durationSec = durChoice === 'full' ? modelLoopSeconds(m) : parseInt(durChoice, 10) || 5;
        const totalFrames = Math.max(8, Math.round(durationSec * fps));
        const t0 = m.time;
        s.autoLevelsState = { ready: false, lo: 0, hi: 1 };
        try {
          for (let f = 0; f < totalFrames; f++) {
            m.setTime(t0 + f / fps);
            const res = renderCustomImageData(m.canvas, state.width, state.height, s.fit, s.customColors, s, true);
            frameW = res.width;
            frameH = res.height;
            frames.push(res.rgba);
            if (f % 4 === 0 || f === totalFrames - 1) {
              paintRGBA(el.imageCanvas, res.rgba, frameW, frameH);
              setExportProgress(((f + 1) / totalFrames) * 45, `Rendering model frame ${f + 1} / ${totalFrames}…`, false);
              await nextFrame();
            }
          }
        } finally {
          m.setTime(t0);
        }
      } else {
        const durationSec = durChoice === 'full' ? 5 : parseInt(durChoice, 10) || 5;
        fps = 24;
        const totalFrames = Math.max(12, durationSec * fps);
        const firstFrame = captureLogicalSandFrame(false);
        if (!firstFrame) throw new Error('No source frame available');
        frameW = firstFrame.width;
        frameH = firstFrame.height;
        frames = [firstFrame.rgba];
        for (let f = 1; f < totalFrames; f++) {
          const frame = captureLogicalSandFrame(true);
          frames.push(frame.rgba);
          if (f % 3 === 0 || f === totalFrames - 1) {
            setExportProgress(
              (f / totalFrames) * 45,
              `Capturing GIF frame ${f + 1} / ${totalFrames}…`,
              false
            );
            await nextFrame();
          }
        }
      }

      const maxGifSide = 1280;
      const maxSafeScale = Math.max(1, Math.floor(maxGifSide / Math.max(frameW, frameH)));
      const scale = Math.min(requestedScale, maxSafeScale);

      setExportProgress(48, `Encoding ${frameW * scale}×${frameH * scale} GIF…`, true);
      await nextFrame();

      const gifBytes = await gifMod.encodeGIF(frames, frameW, frameH, {
        scale,
        fps,
        onProgress: frac => {
          setExportProgress(
            48 + frac * 50,
            `Encoding GIF ${Math.round(frac * 100)}%…`,
            true
          );
        },
        yieldFn: nextFrame,
      });

      const blob = new Blob([gifBytes], { type: 'image/gif' });
      const filename = `ditherscape-${getAnimationFilenameBase()}-${frameW * scale}x${frameH * scale}.gif`;
      setExportProgress(100, `Saved GIF (${(blob.size / 1024).toFixed(0)} KB)!`, false);
      triggerBlobDownload(blob, filename);
      updateSandUI();

      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 2200);
    } catch (err) {
      console.error('GIF export failed:', err);
      setExportProgress(0, 'GIF export failed', false);
      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 3000);
    } finally {
      el.exportBtn.disabled = false;
      isExporting = false;
      if (wasVideoPlaying) {
        el.sourceVideo.play().then(startVideoLoop).catch(() => {});
      }
      if (isImportedModel) {
        renderImageStudio(true);
        startModelLoop();
      }
      updateExportDimLabel();
    }
  }

  function startGlyphRecordLoop() {
    const tick = () => {
      if (!mp4Recorder || !mp4Recorder.active) return;
      drawCurrentFrameToRecordCanvas();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function drawCurrentFrameToRecordCanvas() {
    if (!mp4Recorder || !mp4Recorder.active) return;
    const { ctx, canvas, scale } = mp4Recorder;
    ctx.imageSmoothingEnabled = false;

    if (state.viewMode === 'glyph') {
      ctx.drawImage(el.glyphCanvas, 0, 0, canvas.width, canvas.height);
    } else if (state.viewMode === 'image') {
      ctx.drawImage(el.imageCanvas, 0, 0, canvas.width, canvas.height);
    } else if (state.viewMode === 'single') {
      ctx.drawImage(el.singleCanvas, 0, 0, canvas.width, canvas.height);
    } else {
      const margin = 4 * scale;
      const gutter = 8 * scale;
      const tileW = state.width * scale;
      const tileH = state.height * scale;
      ctx.fillStyle = palMod.FRAME_BG;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let idx = 0; idx < 9; idx++) {
        const r = Math.floor(idx / 3);
        const c = idx % 3;
        const ox = margin + c * (tileW + gutter);
        const oy = margin + r * (tileH + gutter);
        ctx.drawImage(tileCanvases[idx], ox, oy, tileW, tileH);
      }
    }
  }

  function stopMp4Recording() {
    if (!mp4Recorder || !mp4Recorder.active) return;
    mp4Recorder.active = false;
    clearInterval(mp4Recorder.timer);
    setExportProgress(95, `Finalizing ${mp4Recorder.fmt.label}…`, true);
    if (mp4Recorder.recorder.state !== 'inactive') {
      mp4Recorder.recorder.stop();
    }
  }

  function toggleMp4Recording() {
    if (mp4Recorder && mp4Recorder.active) {
      stopMp4Recording();
      return;
    }
    if (isExporting) return;
    if (state.viewMode === 'image' && !hasLoadedMedia()) {
      el.imageFileInput.click();
      return;
    }
    if (!videoFormat) {
      setExportProgress(0, 'Video recording unsupported in this browser — use GIF', false);
      exportHideTimer = setTimeout(() => el.exportProgressWrap.classList.add('hidden'), 3200);
      return;
    }

    clearTimeout(exportHideTimer);
    const isImportedVideo =
      state.viewMode === 'image' &&
      state.imageStudio.mediaType === 'video' &&
      !state.sand.running &&
      !state.sand.imageSim;

    const isImportedModel =
      state.viewMode === 'image' &&
      state.imageStudio.mediaType === 'model' &&
      !state.sand.running &&
      !state.sand.imageSim;

    const durChoice = el.videoDurationSelect.value;
    const durationSec = isImportedModel
      ? durChoice === 'full'
        ? modelLoopSeconds(state.imageStudio.model)
        : parseInt(durChoice, 10) || 5
      : isImportedVideo
      ? durChoice === 'full'
        ? Math.max(1, el.sourceVideo.duration || 5)
        : Math.min(parseInt(durChoice, 10) || 5, el.sourceVideo.duration || 60)
      : durChoice === 'full'
      ? 5
      : parseInt(durChoice, 10) || 5;
    const scale = parseInt(el.videoScaleSelect.value, 10) || 4;

    const isGlyph = state.viewMode === 'glyph';
    if (!isImportedVideo && !isGlyph && !isImportedModel) {
      if (state.viewMode === 'image') {
        ensureImageSim();
      } else if (state.viewMode === 'single') {
        ensurePanelSim(state.activeIndex);
      } else {
        for (let i = 0; i < 9; i++) ensurePanelSim(i);
      }
    }

    let outW;
    let outH;
    if (isGlyph) {
      outW = (GLYPH_BASE * scale) & ~1;
      outH = (GLYPH_BASE * scale) & ~1;
    } else if (state.viewMode === 'image') {
      outW = (state.imageStudio.outW * scale) & ~1;
      outH = (state.imageStudio.outH * scale) & ~1;
    } else if (state.viewMode === 'single') {
      outW = (state.width * scale) & ~1;
      outH = (state.height * scale) & ~1;
    } else {
      outW = ((8 + 3 * state.width + 16) * scale) & ~1;
      outH = ((8 + 3 * state.height + 16) * scale) & ~1;
    }

    const recCanvas = document.createElement('canvas');
    recCanvas.width = Math.max(2, outW);
    recCanvas.height = Math.max(2, outH);
    const recCtx = recCanvas.getContext('2d');
    recCtx.imageSmoothingEnabled = false;

    const canvasStream = recCanvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    // Attach original video audio track if available
    if (isImportedVideo) {
      try {
        const capFn = el.sourceVideo.captureStream || el.sourceVideo.mozCaptureStream;
        if (capFn) {
          const vidStream = capFn.call(el.sourceVideo);
          const audioTracks = vidStream.getAudioTracks();
          if (audioTracks && audioTracks.length > 0) {
            tracks.push(audioTracks[0]);
          }
        }
      } catch {
        // Proceed cleanly with video-only stream if browser restricts audio capture
      }
    }

    const stream = new MediaStream(tracks);
    const recOpts = videoFormat.mime
      ? { mimeType: videoFormat.mime, videoBitsPerSecond: 12_000_000 }
      : { videoBitsPerSecond: 12_000_000 };

    let recorder;
    try {
      recorder = new MediaRecorder(stream, recOpts);
    } catch (e) {
      recorder = new MediaRecorder(canvasStream);
    }

    const chunks = [];
    const startTime = performance.now();
    const durationMs = durationSec * 1000;
    const prevLoop = el.sourceVideo.loop;

    const onVideoEnded = () => {
      if (mp4Recorder && mp4Recorder.active) stopMp4Recording();
    };

    mp4Recorder = {
      active: true,
      recorder,
      canvas: recCanvas,
      ctx: recCtx,
      scale,
      fmt: videoFormat,
      timer: null,
    };

    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      if (isImportedVideo) {
        el.sourceVideo.removeEventListener('ended', onVideoEnded);
        el.sourceVideo.loop = prevLoop;
      }
      const mime = recorder.mimeType || videoFormat.mime || 'video/mp4';
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mime });
      const filename = `ditherscape-${getAnimationFilenameBase()}-${recCanvas.width}x${recCanvas.height}.${ext}`;

      el.exportBtn.classList.remove('recording');
      el.exportFormatSelect.disabled = false;
      mp4Recorder = null;
      updateExportDimLabel();

      setExportProgress(100, `Saved ${ext.toUpperCase()} (${(blob.size / 1024).toFixed(0)} KB)!`, false);
      triggerBlobDownload(blob, filename);

      exportHideTimer = setTimeout(() => {
        el.exportProgressWrap.classList.add('hidden');
      }, 2200);
    };

    el.exportBtn.classList.add('recording');
    el.exportBtnLabel.textContent = '■ Stop & Save';
    el.exportFormatSelect.disabled = true;

    if (isImportedVideo) {
      if (durChoice === 'full') {
        el.sourceVideo.currentTime = 0;
        el.sourceVideo.loop = false;
        el.sourceVideo.addEventListener('ended', onVideoEnded);
      }
      state.imageStudio.autoLevelsState = { ready: false, lo: 0, hi: 1 };
      drawCurrentFrameToRecordCanvas();
      recorder.start(250);
      el.sourceVideo.play().then(startVideoLoop).catch(() => {});
    } else if (isImportedModel) {
      // The model loop renders every frame while recording (even when not turning).
      drawCurrentFrameToRecordCanvas();
      recorder.start(250);
      startModelLoop();
    } else if (isGlyph) {
      // The glyph engine is already animating; the record loop copies its canvas.
      if (glyphEngine && glyphEngine.isPaused()) toggleGlyphPause();
      drawCurrentFrameToRecordCanvas();
      recorder.start(250);
      startGlyphRecordLoop();
    } else {
      drawCurrentFrameToRecordCanvas();
      recorder.start(250);
      startSand();
    }

    const totalSecLabel = durationSec.toFixed(1);
    setExportProgress(2, `Recording ${videoFormat.label} · 0.0s / ${totalSecLabel}s`, true);
    mp4Recorder.timer = setInterval(() => {
      const elapsedMs = performance.now() - startTime;
      const pct = Math.min(92, (elapsedMs / durationMs) * 92);
      const secStr = Math.min(durationSec, elapsedMs / 1000).toFixed(1);
      setExportProgress(pct, `Recording ${videoFormat.label} · ${secStr}s / ${totalSecLabel}s`, true);
      if (elapsedMs >= durationMs) {
        stopMp4Recording();
      }
    }, 80);
  }

  function wireDropZone(node) {
    node.addEventListener('click', () => el.imageFileInput.click());
    node.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.imageFileInput.click();
      }
    });
    node.addEventListener('dragover', e => {
      e.preventDefault();
      node.classList.add('drag-over');
    });
    node.addEventListener('dragleave', () => node.classList.remove('drag-over'));
    node.addEventListener('drop', e => {
      e.preventDefault();
      node.classList.remove('drag-over');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadImageFile(file, null);
    });
  }

  function bindEvents() {
    // 3D models: drag to orbit, scroll to zoom. Registered before the sand brush so
    // it wins on the image canvas while a model is loaded.
    modelMod.attachOrbit(
      el.imageCanvas,
      () => {
        const s = state.imageStudio;
        return s.mediaType === 'model' && s.model && !state.sand.imageSim && !state.sand.running ? [s.model] : [];
      },
      () => renderImageStudio(true)
    );
    modelMod.attachOrbit(
      el.glyphCanvas,
      () => (state.viewMode === 'glyph' && glyphEngine ? glyphEngine.liveModels() : []),
      () => {
        if (!glyphEngine.isRunning() || glyphEngine.isPaused()) glyphEngine.render();
      }
    );
    el.modelSpinBtn.addEventListener('click', () => {
      const m = state.imageStudio.model;
      if (!m) return;
      m.spin = !m.spin;
      updateModelUI();
    });
    el.modelSpeedSlider.addEventListener('input', () => {
      const m = state.imageStudio.model;
      if (!m) return;
      m.spinSpeed = parseFloat(el.modelSpeedSlider.value) || 0;
      updateModelUI();
      updateExportDimLabel();
    });
    el.modelResetBtn.addEventListener('click', () => {
      const m = state.imageStudio.model;
      if (!m) return;
      m.resetView();
      renderImageStudio(true);
    });
    el.blockCsvBtn.addEventListener('click', () => {
      const result = updateBlockCounts();
      if (!result) return;
      const csv = new Blob([blocks.toCSV(result)], { type: 'text/csv;charset=utf-8' });
      const name = blockProjectName().replace(/[^a-z0-9_-]+/gi, '-');
      triggerBlobDownload(csv, name + '-blocks.csv');
    });

    el.viewModeSelect.addEventListener('change', () => setViewMode(el.viewModeSelect.value));

    // Glyph Transitions controls
    el.glyphNextBtn.addEventListener('click', () => getGlyphEngine().nextScene());
    el.glyphPauseBtn.addEventListener('click', toggleGlyphPause);
    el.glyphRerollBtn.addEventListener('click', () => getGlyphEngine().reroll());
    el.glyphShuffleBtn.addEventListener('click', () => getGlyphEngine().shuffle());
    el.glyphCanvas.addEventListener('click', () => getGlyphEngine().nextScene());
    el.glyphAddPicBtn.addEventListener('click', () => el.glyphPicInput.click());
    el.glyphPicInput.addEventListener('change', () => {
      addGlyphPictureFiles(el.glyphPicInput.files || []);
      el.glyphPicInput.value = '';
    });
    el.glyphStage.addEventListener('dragover', () => el.glyphStage.classList.add('glyph-stage-dragover'));
    el.glyphStage.addEventListener('dragleave', () => el.glyphStage.classList.remove('glyph-stage-dragover'));
    const applyGlyphSeed = () => getGlyphEngine().setSeed(el.glyphSeedInput.value);
    el.glyphSeedBtn.addEventListener('click', applyGlyphSeed);
    el.glyphSeedInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyGlyphSeed();
      }
    });
    el.backToGridBtn.addEventListener('click', () => setViewMode('grid'));

    // Condensed Palette Dropdown, Color-Theory Recycle, Save & Floating Color Popover
    el.paletteSelect.addEventListener('change', () => {
      const id = el.paletteSelect.value;
      if (id === 'mixed' || id === 'custom') return;
      const found = findPaletteById(id);
      if (!found) return;
      closeColorPopover();
      applyColorsToCurrentScope(found.id, found.colors);
      syncControlsToState();
      renderCurrentView(state.viewMode !== 'grid');
    });

    el.recyclePaletteBtn.addEventListener('click', () => {
      const count = getDisplayedColors().length;
      const generated = palMod.generateHarmonicPalette(count);
      applyColorsToCurrentScope('custom', generated.colors);
      syncControlsToState();
      renderCurrentView(state.viewMode !== 'grid');
      showPaletteFeedback(`${generated.name} · ${count} colors`);
    });

    el.savePaletteToggleBtn.addEventListener('click', () => {
      setSaveDrawerOpen(!state.saveDrawerOpen);
    });

    function saveCurrentCustomPalette() {
      const colors = [...getDisplayedColors()];
      const rawName = el.savePaletteNameInput.value.trim();
      const name = rawName || `Custom ${state.savedPalettes.length + 1}`;
      const existing = state.savedPalettes.find(
        p => p.name.toLowerCase() === name.toLowerCase()
      );
      let savedId;
      if (existing) {
        existing.colors = colors;
        savedId = existing.id;
      } else {
        savedId = `saved-${Date.now()}`;
        state.savedPalettes.unshift({ id: savedId, name, colors });
      }
      palMod.persistSavedPalettes(state.savedPalettes);
      el.savePaletteNameInput.value = '';
      setSaveDrawerOpen(false);
      applyColorsToCurrentScope(savedId, colors);
      buildPaletteDropdown();
      showPaletteFeedback(`Saved "${name}"`);
    }

    el.savePaletteConfirmBtn.addEventListener('click', saveCurrentCustomPalette);
    el.savePaletteNameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCurrentCustomPalette();
      } else if (e.key === 'Escape') {
        setSaveDrawerOpen(false);
      }
    });

    el.deletePaletteBtn.addEventListener('click', () => {
      const id = el.paletteSelect.value;
      const idx = state.savedPalettes.findIndex(p => p.id === id);
      if (idx === -1) return;
      const removed = state.savedPalettes.splice(idx, 1)[0];
      palMod.persistSavedPalettes(state.savedPalettes);
      applyColorsToCurrentScope('custom', getDisplayedColors());
      buildPaletteDropdown();
      showPaletteFeedback(`Deleted "${removed.name}"`);
    });

    // Add color stop (up to 10 colors) & sort dark -> light
    el.addStopBtn.addEventListener('click', e => {
      e.stopPropagation();
      const colors = [...getDisplayedColors()];
      if (colors.length >= MAX_PALETTE_STOPS) return;

      // Insert a smart midpoint color in the largest luminance gap (or brighten the top stop)
      let insertIdx = colors.length;
      let newHex;
      const lastRgb = palMod.hexToRgb(colors[colors.length - 1]);
      if (palMod.luminance(lastRgb) < 205) {
        const brighter = lastRgb.map(v => Math.min(255, Math.round(v + (255 - v) * 0.42)));
        newHex = palMod.rgbToHex(brighter);
      } else {
        let bestGap = -1;
        let bestAt = 0;
        for (let i = 0; i < colors.length - 1; i++) {
          const gap = Math.abs(
            palMod.luminance(palMod.hexToRgb(colors[i + 1])) -
              palMod.luminance(palMod.hexToRgb(colors[i]))
          );
          if (gap > bestGap) {
            bestGap = gap;
            bestAt = i;
          }
        }
        const a = palMod.hexToRgb(colors[bestAt]);
        const b = palMod.hexToRgb(colors[bestAt + 1]);
        newHex = palMod.rgbToHex([
          Math.round((a[0] + b[0]) * 0.5),
          Math.round((a[1] + b[1]) * 0.5),
          Math.round((a[2] + b[2]) * 0.5),
        ]);
        insertIdx = bestAt + 1;
      }

      colors.splice(insertIdx, 0, newHex);
      applyColorsToCurrentScope('custom', colors);
      buildPaletteDropdown();
      renderCurrentView(state.viewMode !== 'grid');

      const newBtn = el.paletteSwatchBar.querySelector(`[data-stop-index="${insertIdx}"]`);
      if (newBtn) openColorPopover(insertIdx, newBtn);
    });

    el.sortStopsBtn.addEventListener('click', () => {
      const colors = [...getDisplayedColors()].sort(
        (a, b) => palMod.luminance(palMod.hexToRgb(a)) - palMod.luminance(palMod.hexToRgb(b))
      );
      closeColorPopover();
      applyColorsToCurrentScope('custom', colors);
      buildPaletteDropdown();
      renderCurrentView(state.viewMode !== 'grid');
    });

    // Floating Color Popover controls
    el.popoverCloseBtn.addEventListener('click', closeColorPopover);

    el.popoverColorInput.addEventListener('input', () => {
      const hex = el.popoverColorInput.value;
      updateEditingStopHex(hex);
      syncPopoverToStop(state.editingStopIndex);
    });

    el.popoverHexInput.addEventListener('input', () => {
      const clean = el.popoverHexInput.value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(clean)) {
        const hex = clean.startsWith('#') ? clean : '#' + clean;
        updateEditingStopHex(hex);
        const [h, s, l] = palMod.rgbToHsl(palMod.hexToRgb(hex));
        el.popoverColorInput.value = hex;
        el.popoverHueSlider.value = String(h);
        el.popoverHueVal.textContent = `${h}°`;
        el.popoverSatSlider.value = String(s);
        el.popoverSatVal.textContent = `${s}%`;
        el.popoverLitSlider.value = String(l);
        el.popoverLitVal.textContent = `${l}%`;
      }
    });

    function onPopoverHslChange() {
      const h = parseInt(el.popoverHueSlider.value, 10);
      const s = parseInt(el.popoverSatSlider.value, 10);
      const l = parseInt(el.popoverLitSlider.value, 10);
      el.popoverHueVal.textContent = `${h}°`;
      el.popoverSatVal.textContent = `${s}%`;
      el.popoverLitVal.textContent = `${l}%`;
      const hex = palMod.rgbToHex(palMod.hslToRgb(h, s / 100, l / 100));
      el.popoverColorInput.value = hex;
      el.popoverHexInput.value = hex.toUpperCase();
      updateEditingStopHex(hex);
    }

    el.popoverHueSlider.addEventListener('input', onPopoverHslChange);
    el.popoverSatSlider.addEventListener('input', onPopoverHslChange);
    el.popoverLitSlider.addEventListener('input', onPopoverHslChange);

    el.popoverRemoveBtn.addEventListener('click', () => {
      const idx = state.editingStopIndex;
      const colors = [...getDisplayedColors()];
      if (colors.length <= MIN_PALETTE_STOPS || idx < 0 || idx >= colors.length) return;
      colors.splice(idx, 1);
      closeColorPopover();
      applyColorsToCurrentScope('custom', colors);
      buildPaletteDropdown();
      renderCurrentView(state.viewMode !== 'grid');
    });

    // Dismiss popover on outside click or Escape
    document.addEventListener('pointerdown', e => {
      if (el.colorPopover.classList.contains('hidden')) return;
      if (el.colorPopover.contains(e.target)) return;
      if (el.paletteSwatchBar.contains(e.target)) return;
      if (e.target === el.addStopBtn) return;
      closeColorPopover();
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeColorPopover();
        if (state.saveDrawerOpen) setSaveDrawerOpen(false);
      }
    });

    wireDropZone(el.sidebarDropZone);
    wireDropZone(el.stageDropZone);
    el.replaceImageBtn.addEventListener('click', () => el.imageFileInput.click());

    el.imageFileInput.addEventListener('change', () => {
      const file = el.imageFileInput.files && el.imageFileInput.files[0];
      if (file) loadImageFile(file, null);
      el.imageFileInput.value = '';
    });

    // Global drag & drop anywhere on the page (switches to Your Image unless dropped on a grid tile)
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => {
      e.preventDefault();
      el.glyphStage.classList.remove('glyph-stage-dragover');
      const files = (e.dataTransfer && e.dataTransfer.files) || [];
      if (state.viewMode === 'glyph') {
        addGlyphPictureFiles(files);
        return;
      }
      const file = files[0];
      if (file) loadImageFile(file, null);
    });

    // Global Cmd/Ctrl+V paste from clipboard
    window.addEventListener('paste', e => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            if (state.viewMode === 'glyph') addGlyphPictureFiles([file]);
            else loadImageFile(file, null);
            return;
          }
        }
      }
    });

    // Hold to compare original photo or live video
    const showOrig = () => {
      if (state.imageStudio.mediaType === 'model' && state.imageStudio.model) {
        el.originalCompareImg.src = state.imageStudio.model.canvas.toDataURL('image/png');
        el.originalCompareImg.classList.remove('hidden');
      } else if (state.imageStudio.mediaType === 'video') {
        el.sourceVideo.classList.remove('hidden');
      } else {
        el.originalCompareImg.classList.remove('hidden');
      }
    };
    const hideOrig = () => {
      el.originalCompareImg.classList.add('hidden');
      el.sourceVideo.classList.add('hidden');
    };
    el.compareOriginalBtn.addEventListener('pointerdown', showOrig);
    el.compareOriginalBtn.addEventListener('pointerup', hideOrig);
    el.compareOriginalBtn.addEventListener('pointerleave', hideOrig);
    el.compareOriginalBtn.addEventListener('pointercancel', hideOrig);

    // Video transport controls (play/pause, timeline scrub, mute/unmute)
    el.videoPlayBtn.addEventListener('click', () => {
      if (state.imageStudio.mediaType !== 'video') return;
      const v = el.sourceVideo;
      if (v.paused) {
        if (state.sand.running || state.sand.imageSim) {
          pauseSand();
          invalidateSand('image');
        }
        v.play().then(() => {
          updateVideoTransportUI();
          startVideoLoop();
        }).catch(() => {});
      } else {
        v.pause();
        stopVideoLoop();
        updateVideoTransportUI();
      }
    });

    el.videoMuteBtn.addEventListener('click', () => {
      el.sourceVideo.muted = !el.sourceVideo.muted;
      updateVideoTransportUI();
    });

    el.videoSeekSlider.addEventListener('pointerdown', () => {
      isSeekingVideo = true;
    });
    el.videoSeekSlider.addEventListener('input', () => {
      const v = el.sourceVideo;
      if (!Number.isFinite(v.duration) || v.duration <= 0) return;
      const frac = parseInt(el.videoSeekSlider.value, 10) / 1000;
      v.currentTime = frac * v.duration;
      el.videoTimeLabel.textContent = `${formatTimecode(v.currentTime)} / ${formatTimecode(v.duration)}`;
    });
    const endSeek = () => {
      isSeekingVideo = false;
    };
    el.videoSeekSlider.addEventListener('pointerup', endSeek);
    el.videoSeekSlider.addEventListener('change', endSeek);
    el.sourceVideo.addEventListener('seeked', () => {
      if (state.imageStudio.mediaType === 'video' && !state.sand.running && !state.sand.imageSim) {
        renderImageStudio(false);
        updateVideoTransportUI();
      }
    });

    el.randomizeBtn.addEventListener('click', () => {
      if (state.viewMode === 'image') {
        const pool = allPalettes();
        const pick = pool[Math.floor(Math.random() * pool.length)];
        state.imageStudio.paletteId = pick.id;
        state.imageStudio.customColors = [...pick.colors];
        syncControlsToState();
        renderImageStudio();
      } else if (state.viewMode === 'grid') {
        invalidateSand('grid');
        state.panels.forEach(p => {
          p.seed = randomSeed();
        });
        syncControlsToState();
        renderAllGridTiles();
      } else {
        invalidateSand('active');
        activePanel().customImage = null;
        activePanel().seed = randomSeed();
        syncControlsToState();
        renderCurrentView(true);
      }
      updateSandUI();
    });

    el.shufflePalettesBtn.addEventListener('click', () => {
      const pool = allPalettes();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      state.gridPaletteId = 'mixed';
      state.panels.forEach((panel, i) => {
        const pick = pool[i % pool.length];
        panel.paletteId = pick.id;
        panel.customColors = [...pick.colors];
      });
      syncControlsToState();
      renderAllGridTiles();
    });

    el.resetGridBtn.addEventListener('click', () => {
      pauseSand();
      invalidateSand('grid');
      state.gridPaletteId = 'mixed';
      state.panels = createDefaultPanels();
      syncControlsToState();
      renderAllGridTiles();
      updateSandUI();
    });

    el.exportBtn.addEventListener('click', exportSelectedFormat);
    el.exportFormatSelect.addEventListener('change', updateExportDimLabel);

    // Sand Physics Controls
    el.sandToggleBtn.addEventListener('click', () => {
      if (state.sand.running) pauseSand();
      else startSand();
    });

    el.sandResetBtn.addEventListener('click', resetSand);

    el.sandModeSelect.addEventListener('change', () => {
      state.sand.mode = el.sandModeSelect.value;
      invalidateSand('all');
      if (!state.sand.running) {
        renderCurrentView(false);
      }
      updateSandUI();
    });

    el.sandSpeedSlider.addEventListener('input', () => {
      state.sand.speed = parseFloat(el.sandSpeedSlider.value);
      el.sandSpeedVal.textContent = `${state.sand.speed.toFixed(2).replace(/\.00$/, '.0')}×`;
    });

    el.sandWindSlider.addEventListener('input', () => {
      state.sand.wind = parseFloat(el.sandWindSlider.value);
      el.sandWindVal.textContent = state.sand.wind.toFixed(1);
    });

    el.sandBrushSelect.addEventListener('change', () => {
      state.sand.brushTool = el.sandBrushSelect.value;
    });

    el.sandRadiusSlider.addEventListener('input', () => {
      state.sand.brushRadius = parseInt(el.sandRadiusSlider.value, 10);
      el.sandRadiusVal.textContent = `${state.sand.brushRadius}px`;
    });

    el.videoDurationSelect.addEventListener('change', updateExportDimLabel);
    el.videoScaleSelect.addEventListener('change', updateExportDimLabel);

    // Interactive pointer brushing directly on Single Scene & Your Image canvases
    function wireSandBrush(canvasEl, getSimFn, getColorsFn) {
      let brushing = false;
      let lastPt = null;

      function clientToPixel(e) {
        const rect = canvasEl.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvasEl.width;
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvasEl.height;
        return { x, y };
      }

      function strokeTo(pt) {
        const sim = getSimFn();
        if (!sim) return;
        const colors = getColorsFn();
        const r = state.sand.brushRadius;
        const tool = state.sand.brushTool;
        if (!lastPt) {
          sim.applyBrush(pt.x, pt.y, r, tool, colors.length);
        } else {
          const dist = Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y);
          const steps = Math.max(1, Math.ceil(dist / Math.max(1.5, r * 0.35)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            sim.applyBrush(
              lastPt.x + (pt.x - lastPt.x) * t,
              lastPt.y + (pt.y - lastPt.y) * t,
              r,
              tool,
              colors.length
            );
          }
        }
        lastPt = pt;
        if (!state.sand.running) {
          startSand();
        }
      }

      canvasEl.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        canvasEl.setPointerCapture(e.pointerId);
        brushing = true;
        lastPt = null;
        strokeTo(clientToPixel(e));
      });

      canvasEl.addEventListener('pointermove', e => {
        if (!brushing) return;
        strokeTo(clientToPixel(e));
      });

      const endBrush = () => {
        brushing = false;
        lastPt = null;
      };
      canvasEl.addEventListener('pointerup', endBrush);
      canvasEl.addEventListener('pointercancel', endBrush);
    }

    wireSandBrush(
      el.singleCanvas,
      () => ensurePanelSim(state.activeIndex, state.sand.running ? null : 'brush'),
      () => activePanel().customColors
    );
    wireSandBrush(
      el.imageCanvas,
      () => ensureImageSim(state.sand.running ? null : 'brush'),
      () => state.imageStudio.customColors
    );

    el.biomeSelect.addEventListener('change', () => {
      const panel = activePanel();
      invalidateSand('active');
      panel.customImage = null;
      const newBiome = el.biomeSelect.value;
      panel.biome = newBiome;
      panel.runes = BIOME_MAP[newBiome].defaultRunes;
      syncControlsToState();
      renderCurrentView(true);
      updateSandUI();
    });

    el.clearTileImgBtn.addEventListener('click', () => {
      invalidateSand('active');
      activePanel().customImage = null;
      syncControlsToState();
      renderCurrentView(true);
      updateSandUI();
    });

    el.seedInput.addEventListener('input', () => {
      invalidateSand('active');
      activePanel().customImage = null;
      activePanel().seed = el.seedInput.value || '0';
      renderCurrentView(true);
    });

    el.seedPrevBtn.addEventListener('click', () => {
      const cur = parseInt(activePanel().seed, 10);
      invalidateSand('active');
      activePanel().customImage = null;
      activePanel().seed = String(Number.isFinite(cur) ? cur - 1 : 41);
      syncControlsToState();
      renderCurrentView(true);
    });

    el.seedNextBtn.addEventListener('click', () => {
      const cur = parseInt(activePanel().seed, 10);
      invalidateSand('active');
      activePanel().customImage = null;
      activePanel().seed = String(Number.isFinite(cur) ? cur + 1 : 43);
      syncControlsToState();
      renderCurrentView(true);
    });

    // Image studio controls
    el.imgFitSelect.addEventListener('change', () => {
      state.imageStudio.fit = el.imgFitSelect.value;
      invalidateSand('image');
      renderImageStudio();
      updateExportDimLabel();
    });

    el.imgColorModeSelect.addEventListener('change', () => {
      state.imageStudio.colorMode = el.imgColorModeSelect.value;
      invalidateSand('image');
      renderImageStudio();
    });

    el.imgBrightSlider.addEventListener('input', () => {
      const v = parseFloat(el.imgBrightSlider.value);
      state.imageStudio.brightness = v;
      el.imgBrightVal.textContent = v.toFixed(2);
      invalidateSand('image');
      renderImageStudio();
    });

    el.imgGammaSlider.addEventListener('input', () => {
      const v = parseFloat(el.imgGammaSlider.value);
      state.imageStudio.gamma = v;
      el.imgGammaVal.textContent = v.toFixed(2);
      invalidateSand('image');
      renderImageStudio();
    });

    el.imgAutoLevelsToggle.addEventListener('change', () => {
      state.imageStudio.autoLevels = el.imgAutoLevelsToggle.checked;
      invalidateSand('image');
      renderImageStudio();
    });

    el.imgInvertToggle.addEventListener('change', () => {
      state.imageStudio.invert = el.imgInvertToggle.checked;
      invalidateSand('image');
      renderImageStudio();
    });

    el.sendToPanelBtn.addEventListener('click', () => {
      const s = state.imageStudio;
      if (!hasLoadedMedia()) return;
      const idx = parseInt(el.sendToPanelSelect.value, 10) || 0;
      const target = state.panels[idx];
      target.paletteId = s.paletteId;
      target.customColors = [...s.customColors];

      let snapshotImg = s.img;
      if (s.mediaType === 'model') {
        const snap = document.createElement('canvas');
        snap.width = s.model.width;
        snap.height = s.model.height;
        snap.getContext('2d').drawImage(s.model.canvas, 0, 0);
        snapshotImg = snap;
      } else if (s.mediaType === 'video') {
        // Snapshot the current video frame into an offscreen canvas for the 3x3 panel
        const snap = document.createElement('canvas');
        snap.width = el.sourceVideo.videoWidth || 320;
        snap.height = el.sourceVideo.videoHeight || 240;
        snap.getContext('2d').drawImage(el.sourceVideo, 0, 0, snap.width, snap.height);
        snapshotImg = snap;
      }

      target.customImage = {
        img: snapshotImg,
        name: s.name,
        brightness: s.brightness,
        gamma: s.gamma,
        autoLevels: s.autoLevels,
        invert: s.invert,
        colorMode: s.colorMode,
      };
      state.sand.panelSims[idx] = null;
      state.activeIndex = idx;
      setViewMode('grid');
    });

    el.sunElevSlider.addEventListener('input', () => {
      const v = parseFloat(el.sunElevSlider.value);
      activePanel().sunElevation = v;
      el.sunElevVal.textContent = `${Math.round(v * 100)}%`;
      invalidateSand('active');
      renderCurrentView(true);
    });

    el.hazeSlider.addEventListener('input', () => {
      const v = parseFloat(el.hazeSlider.value);
      activePanel().haze = v;
      el.hazeVal.textContent = `${Math.round(v * 100)}%`;
      invalidateSand('active');
      renderCurrentView(true);
    });

    el.runesToggle.addEventListener('change', () => {
      activePanel().runes = el.runesToggle.checked;
      invalidateSand('active');
      renderCurrentView(true);
    });

    el.ditherModeSelect.addEventListener('change', () => {
      state.ditherMode = el.ditherModeSelect.value;
      invalidateSand('all');
      renderCurrentView(false);
    });

    el.spreadSlider.addEventListener('input', () => {
      state.spread = parseFloat(el.spreadSlider.value);
      el.spreadVal.textContent = state.spread.toFixed(2);
      invalidateSand('all');
      renderCurrentView(false);
    });

    el.contrastSlider.addEventListener('input', () => {
      state.contrast = parseFloat(el.contrastSlider.value);
      el.contrastVal.textContent = state.contrast.toFixed(2);
      invalidateSand('all');
      renderCurrentView(false);
    });

    el.resolutionSelect.addEventListener('change', () => {
      const [w, h] = el.resolutionSelect.value.split('x').map(Number);
      state.width = w;
      state.height = h;
      invalidateSand('all');
      syncControlsToState();
      renderCurrentView(false);
    });

    el.scaleSelect.addEventListener('change', () => {
      state.exportScale = parseInt(el.scaleSelect.value, 10);
      updateExportDimLabel();
    });

    window.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (state.viewMode === 'glyph') {
        const g = getGlyphEngine();
        const glyphKeys = {
          ' ': toggleGlyphPause,
          n: () => g.nextScene(),
          r: () => g.reroll(),
          x: () => g.shuffle(),
        };
        const action = glyphKeys[e.code === 'Space' ? ' ' : key];
        if (action) {
          e.preventDefault();
          action();
          return;
        }
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.sand.running) pauseSand();
        else startSand();
        return;
      }
      if (key === 'r') {
        e.preventDefault();
        el.randomizeBtn.click();
      } else if (key === 'g') {
        e.preventDefault();
        const order = ['grid', 'single', 'image', 'glyph'];
        const next = order[(order.indexOf(state.viewMode) + 1) % order.length];
        setViewMode(next);
      } else if (key === 'e') {
        e.preventDefault();
        exportSelectedFormat();
      }
    });

    window.addEventListener('resize', () => {
      if (state.viewMode === 'image' && hasLoadedMedia()) {
        renderImageStudio();
      }
    });
  }

  // Initialize
  buildBiomeOptions();
  buildPaletteDropdown();
  buildGridTiles();
  bindEvents();
  setViewMode('image');
})();
