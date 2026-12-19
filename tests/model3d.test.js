const test = require('node:test');
const assert = require('node:assert');
const { isModelFile, MODEL_ACCEPT } = require('../src/js/model3d.js');

test('recognises 3D model files by extension or MIME type', () => {
  for (const name of ['a.glb', 'B.GLTF', 'c.obj', 'd.stl']) {
    assert.ok(isModelFile({ name, type: '' }), name);
  }
  assert.ok(isModelFile({ name: 'noext', type: 'model/gltf-binary' }));
  assert.ok(!isModelFile({ name: 'photo.png', type: 'image/png' }));
  assert.ok(!isModelFile({ name: 'clip.mp4', type: 'video/mp4' }));
  assert.ok(!isModelFile(null));
});

test('file pickers list every supported model extension', () => {
  assert.strictEqual(MODEL_ACCEPT, '.glb,.gltf,.obj,.stl');
});
