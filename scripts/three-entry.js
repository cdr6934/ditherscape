// Entry point for src/vendor/three-bundle.js (built by `npm run vendor:three`).
// The app has no bundler and its CSP only allows local scripts, so three.js and the
// model loaders are bundled into one classic script that sets window.DitherScapeThree.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

globalThis.DitherScapeThree = { THREE, GLTFLoader, OBJLoader, STLLoader };
