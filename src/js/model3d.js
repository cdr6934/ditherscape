// 3D models as a media source: loads GLB/glTF, OBJ and STL files with three.js
// (src/vendor/three-bundle.js) and renders them, lit and centred, onto an offscreen
// canvas. Image mode dithers that canvas like a video frame; Glyph Transitions reads
// it as a live picture. The model turns slowly ("spin") and can be orbited by drag.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.model3d = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MODEL_EXT = /\.(glb|gltf|obj|stl)$/i;
  const MODEL_ACCEPT = '.glb,.gltf,.obj,.stl';

  function isModelFile(file) {
    if (!file) return false;
    return MODEL_EXT.test(file.name || '') || /^model\//.test(file.type || '');
  }

  function lib() {
    const T = globalThis.DitherScapeThree;
    if (!T) throw new Error('3D support did not load');
    return T;
  }

  function defaultMaterial(THREE) {
    return new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.55, metalness: 0.05 });
  }

  async function parseFile(file) {
    const { THREE, GLTFLoader, OBJLoader, STLLoader } = lib();
    const name = (file.name || '').toLowerCase();
    const buf = await file.arrayBuffer();

    if (name.endsWith('.stl') || /stl|sla/.test(file.type || '')) {
      const geo = new STLLoader().parse(buf);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const mat = defaultMaterial(THREE);
      if (geo.hasColors) {
        mat.vertexColors = true;
      }
      return { object: new THREE.Mesh(geo, mat), clips: [] };
    }

    if (name.endsWith('.obj')) {
      const obj = new OBJLoader().parse(new TextDecoder().decode(buf));
      obj.traverse(o => {
        if (!o.isMesh) return;
        // Without an .mtl file OBJ meshes get a flat default; give them a lit material.
        o.material = defaultMaterial(THREE);
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      });
      return { object: obj, clips: [] };
    }

    // .glb, or a .gltf with its buffers embedded
    const gltf = await new Promise((resolve, reject) => {
      new GLTFLoader().parse(buf, '', resolve, err =>
        reject(
          new Error(
            name.endsWith('.gltf')
              ? 'this .gltf needs separate files; export it as a single .glb instead'
              : (err && err.message) || 'could not read model'
          )
        )
      );
    });
    return { object: gltf.scene, clips: gltf.animations || [] };
  }

  /**
   * Load a model file and return a renderable source.
   * @param {File} file
   * @param {{width?: number, height?: number}} opts canvas size in pixels
   */
  async function load(file, opts = {}) {
    const { THREE } = lib();
    const { object, clips } = await parseFile(file);

    const width = opts.width || 480;
    const height = opts.height || 600;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    // preserveDrawingBuffer keeps the last frame readable by drawImage/getImageData
    // at any time, not only straight after a render.
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Centre the model and scale it to a unit bounding sphere.
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      renderer.dispose();
      throw new Error('the model has no visible geometry');
    }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const pivot = new THREE.Group();
    object.position.sub(sphere.center);
    pivot.add(object);
    pivot.scale.setScalar(1 / (sphere.radius || 1));
    const spinner = new THREE.Group();
    spinner.rotation.order = 'XYZ';
    spinner.add(pivot);

    const scene = new THREE.Scene();
    scene.add(spinner);
    // Strong key light plus a rim light give clear tonal steps for dithering.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x202020, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(2.5, 3, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 1.4);
    rim.position.set(-3, 1.5, -3);
    scene.add(rim);

    const fov = 35;
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.01, 100);
    const vHalf = (fov * Math.PI) / 360;
    const hHalf = Math.atan(Math.tan(vHalf) * (width / height));
    const fitDist = 1.06 / Math.sin(Math.min(vHalf, hHalf));

    let mixer = null;
    if (clips.length) {
      mixer = new THREE.AnimationMixer(object);
      clips.forEach(c => mixer.clipAction(c).play());
    }

    const DEFAULT_PITCH = 0.32;
    const view = { yaw: 0.6, pitch: DEFAULT_PITCH, zoom: 1 };
    let time = 0;
    let disposed = false;

    const model = {
      canvas,
      width,
      height,
      name: file.name || 'model',
      hasAnimation: clips.length > 0,
      /** Turntable on/off. When off, time (and any built-in animation) stands still. */
      spin: true,
      /** Turntable speed in radians per second. */
      spinSpeed: 0.6,
      get time() {
        return time;
      },
      /** Seconds for one full turn at the current speed (used for looping exports). */
      period() {
        return this.spinSpeed > 0 ? (Math.PI * 2) / this.spinSpeed : 6;
      },
      /** Advance by dt seconds if spinning, then draw. */
      advance(dt) {
        if (this.spin) time += dt;
        this.render();
      },
      /** Jump to an exact time and draw (frame-exact export). */
      setTime(t) {
        time = t;
        this.render();
      },
      render() {
        if (disposed) return;
        spinner.rotation.set(view.pitch, view.yaw + time * this.spinSpeed, 0);
        if (mixer) mixer.setTime(time);
        camera.position.set(0, 0, fitDist / view.zoom);
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      },
      /** Orbit by a drag of (dx, dy) screen pixels. */
      rotateBy(dx, dy) {
        view.yaw += dx * 0.01;
        view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + dy * 0.01));
        this.render();
      },
      zoomBy(factor) {
        view.zoom = Math.max(0.35, Math.min(5, view.zoom * factor));
        this.render();
      },
      resetView() {
        view.yaw = 0.6;
        view.pitch = DEFAULT_PITCH;
        view.zoom = 1;
        time = 0;
        this.render();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        object.traverse(o => {
          if (o.geometry) o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          mats.forEach(m => {
            Object.values(m).forEach(v => v && v.isTexture && v.dispose());
            m.dispose();
          });
        });
        renderer.dispose();
        renderer.forceContextLoss();
      },
    };
    model.render();
    return model;
  }

  /**
   * Drag to orbit and scroll to zoom on `node`. `getModels()` returns the models to
   * move right now (empty to leave the node's other handlers alone). Runs in the
   * capture phase so it takes precedence over other pointer handlers (sand brush),
   * and swallows the click that ends a drag.
   */
  function attachOrbit(node, getModels, onChange) {
    let drag = null;
    let suppressClick = false;
    node.addEventListener(
      'pointerdown',
      e => {
        if (e.button !== 0 || !getModels().length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        try {
          node.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events have no active pointer to capture; dragging still works.
        }
        drag = { x: e.clientX, y: e.clientY, moved: 0 };
      },
      true
    );
    node.addEventListener(
      'pointermove',
      e => {
        if (!drag) return;
        e.stopImmediatePropagation();
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag.x = e.clientX;
        drag.y = e.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        getModels().forEach(m => m.rotateBy(dx, dy));
        if (onChange) onChange();
      },
      true
    );
    const end = e => {
      if (!drag) return;
      e.stopImmediatePropagation();
      suppressClick = drag.moved > 4;
      drag = null;
    };
    node.addEventListener('pointerup', end, true);
    node.addEventListener('pointercancel', end, true);
    node.addEventListener(
      'click',
      e => {
        if (suppressClick) {
          suppressClick = false;
          e.stopImmediatePropagation();
        }
      },
      true
    );
    node.addEventListener(
      'wheel',
      e => {
        const models = getModels();
        if (!models.length) return;
        e.preventDefault();
        const f = Math.exp(-e.deltaY * 0.0015);
        models.forEach(m => m.zoomBy(f));
        if (onChange) onChange();
      },
      { passive: false }
    );
  }

  return { load, isModelFile, attachOrbit, MODEL_ACCEPT };
});
