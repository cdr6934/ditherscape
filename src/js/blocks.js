(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DitherScape = root.DitherScape || {};
  root.DitherScape.blocks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function rgbAt(rgba, i) {
    return (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
  }

  function hexColor(rgb) {
    return '#' + rgb.toString(16).padStart(6, '0').toUpperCase();
  }

  // The renderer supplies one opaque RGBA pixel for every physical block.
  // Counting by RGB also merges repeated palette stops and shared poster colors.
  function inventory(frames) {
    const colors = new Map();
    let total = 0;
    frames.forEach(({ width, height, rgba }, panel) => {
      if (rgba.length !== width * height * 4) throw new Error('Block grid size mismatch');
      total += width * height;
      for (let i = 0; i < rgba.length; i += 4) {
        const rgb = rgbAt(rgba, i);
        let row = colors.get(rgb);
        if (!row) {
          row = { hex: hexColor(rgb), count: 0, panels: new Array(frames.length).fill(0) };
          colors.set(rgb, row);
        }
        row.count++;
        row.panels[panel]++;
      }
    });
    const rows = [...colors.values()].sort((a, b) => b.count - a.count || a.hex.localeCompare(b.hex));
    return { rows, total };
  }

  function toCSV({ rows, total }) {
    const columns = ['Color', 'Blocks'];
    const totals = ['Total', total];
    const panelCount = rows.length ? rows[0].panels.length : 0;
    if (panelCount > 1) {
      for (let i = 0; i < panelCount; i++) {
        columns.push('Panel ' + (i + 1));
        totals.push(rows.reduce((sum, row) => sum + row.panels[i], 0));
      }
    }
    const values = rows.map(({ hex, count, panels }) =>
      panelCount > 1 ? [hex, count, ...panels] : [hex, count]
    );
    return [columns, ...values, totals].map(row => row.join(',')).join('\r\n') + '\r\n';
  }

  return { inventory, toCSV };
});
