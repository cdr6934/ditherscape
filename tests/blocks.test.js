const test = require('node:test');
const assert = require('node:assert/strict');
const { inventory, toCSV } = require('../src/js/blocks');
const { ditherImageRGBA } = require('../src/js/dither');

const dark = [0, 1, 2, 255];
const light = [255, 221, 204, 255];
const frame = {
  width: 3,
  height: 2,
  rgba: Uint8ClampedArray.from([...light, ...dark, ...dark, ...dark, ...light, ...dark]),
};

test('counts exact RGB values once per logical square, including the background', () => {
  const result = inventory([frame]);
  assert.equal(result.total, 6);
  assert.equal(toCSV(result), 'Color,Blocks\r\n#000102,4\r\n#FFDDCC,2\r\nTotal,6\r\n');
  assert.throws(() => inventory([{ ...frame, width: 6 }]), /size mismatch/);
});

test('poster inventory merges shared colors and retains per-panel counts without margins', () => {
  const result = inventory([frame, { width: 1, height: 1, rgba: light }]);
  assert.equal(result.total, 7);
  assert.equal(toCSV(result),
    'Color,Blocks,Panel 1,Panel 2\r\n#000102,4,4,0\r\n#FFDDCC,3,2,1\r\nTotal,7,6,1\r\n');
});

test('import counts match the dithered output for both tone and RGB mapping', () => {
  const width = 73, height = 41;
  const source = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => i % 4 === 3 ? 255 : i % 256);
  const palette = [[0, 1, 2], [0, 1, 2], [255, 221, 204]];
  for (const colorMode of ['rgb', 'luminance']) {
    for (const ditherMode of ['bayer8', 'floyd']) {
      const rgba = ditherImageRGBA(source, width, height, palette, { colorMode, ditherMode });
      const { rows, total } = inventory([{ width, height, rgba }]);
      const darkCount = rgba.filter((value, i) => i % 4 === 0 && value === 0).length;
      assert.equal(total, width * height);
      assert.deepEqual(Object.fromEntries(rows.map(row => [row.hex, row.count])), {
        '#000102': darkCount, '#FFDDCC': total - darkCount,
      });
    }
  }
});
