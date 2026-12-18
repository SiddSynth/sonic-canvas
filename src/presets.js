(function (root, factory) {
  const presets = factory();
  if (typeof module === 'object' && module.exports) module.exports = presets;
  else root.SonicPresets = presets;
})(globalThis, function () {
  'use strict';

  const width = 80;
  const height = 48;

  function artwork(id, name, draw) {
    const pixels = new Uint8ClampedArray(width * height * 4);
    const colors = new Map();

    function put(x, y, hex) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      if (!colors.has(hex)) {
        const rgb = parseInt(hex, 16);
        colors.set(hex, [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255]);
      }
      pixels.set(colors.get(hex), (y * width + x) * 4);
    }

    function rect(x, y, w, h, hex) {
      for (let py = y; py < y + h; py++) {
        for (let px = x; px < x + w; px++) put(px, py, hex);
      }
    }

    function polygon(points, hex) {
      for (let y = 0; y < height; y++) {
        const crossings = [];
        for (let a = 0, b = points.length - 1; a < points.length; b = a++) {
          const [x1, y1] = points[a];
          const [x2, y2] = points[b];
          if ((y1 > y + 0.5) === (y2 > y + 0.5)) continue;
          crossings.push(x1 + (x2 - x1) * (y + 0.5 - y1) / (y2 - y1));
        }
        crossings.sort((a, b) => a - b);
        for (let i = 0; i < crossings.length; i += 2) {
          const x = Math.ceil(crossings[i] - 0.5);
          rect(x, y, Math.ceil(crossings[i + 1] - 0.5) - x, 1, hex);
        }
      }
    }

    function ellipse(cx, cy, rx, ry, hex, mask = () => true) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && mask(x, y)) put(x, y, hex);
        }
      }
    }

    function star(x, y, hex) {
      rect(x - 1, y, 3, 1, hex);
      rect(x, y - 1, 1, 3, hex);
    }

    draw({ put, rect, polygon, ellipse, star });
    return { id, name, width, height, pixels };
  }

  return [
    artwork('moonrise', 'Moonrise', ({ rect, polygon, ellipse, star, put }) => {
      rect(0, 0, 80, 48, '13182f');
      rect(0, 17, 80, 31, '25294a');
      rect(0, 26, 80, 22, '3c3d67');
      ellipse(52, 15, 9, 9, 'bcbae7', (x, y) => (x - 57) ** 2 + (y - 12) ** 2 > 8 ** 2);
      ellipse(51, 15, 8, 8, 'f2ecd4', (x, y) => (x - 56) ** 2 + (y - 12) ** 2 > 8 ** 2);
      [[9, 10], [31, 8], [70, 13], [64, 21]].forEach(([x, y]) => star(x, y, 'b6bce8'));
      [[5, 20], [14, 17], [23, 12], [37, 15], [17, 6], [74, 5], [60, 6]].forEach(([x, y]) => put(x, y, '707eac'));
      polygon([[0, 34], [12, 23], [23, 34], [38, 22], [52, 36], [66, 26], [80, 37], [80, 48], [0, 48]], '515b88');
      polygon([[0, 42], [12, 32], [18, 36], [28, 26], [38, 37], [45, 35], [65, 45], [80, 37], [80, 48], [0, 48]], '29324e');
      polygon([[19, 35], [28, 26], [36, 34], [30, 32], [27, 35], [25, 32]], 'a9accc');
      polygon([[0, 45], [12, 40], [27, 44], [39, 41], [56, 46], [71, 41], [80, 44], [80, 48], [0, 48]], '182741');
      rect(43, 43, 12, 1, '7c8dab');
      rect(46, 45, 14, 1, '9ba9c0');
      rect(39, 47, 17, 1, '516885');
    }),
    artwork('signal-cat', 'Signal Cat', ({ rect, polygon, star }) => {
      rect(0, 0, 80, 48, '1d142a');
      rect(6, 5, 68, 38, '35233b');
      for (let y = 8; y < 42; y += 4) rect(6, y, 68, 1, '42273f');
      [[13, 13], [65, 11], [13, 32], [68, 34]].forEach(([x, y]) => star(x, y, 'e7869a'));
      polygon([[22, 7], [33, 17], [47, 17], [58, 7], [59, 33], [50, 42], [30, 42], [21, 33]], 'efad69');
      polygon([[24, 12], [32, 20], [48, 20], [56, 12], [56, 32], [48, 39], [32, 39], [24, 32]], 'e5646a');
      polygon([[25, 24], [32, 27], [48, 27], [55, 24], [55, 32], [48, 38], [32, 38], [25, 32]], '401f38');
      rect(29, 28, 7, 4, 'fff0bb');
      rect(44, 28, 7, 4, 'fff0bb');
      rect(34, 28, 2, 4, '8d424f');
      rect(44, 28, 2, 4, '8d424f');
      rect(39, 33, 2, 2, 'efad69');
      rect(23, 34, 9, 1, 'f8b877');
      rect(20, 31, 8, 1, 'f8b877');
      rect(48, 34, 9, 1, 'f8b877');
      rect(52, 31, 8, 1, 'f8b877');
    }),
    artwork('orbit', 'Orbit', ({ rect, ellipse, put, star }) => {
      rect(0, 0, 80, 48, '101f2b');
      [[11, 10], [67, 8], [66, 35], [22, 38]].forEach(([x, y]) => star(x, y, 'b1ccb5'));
      [[7, 34], [16, 20], [26, 12], [53, 6], [71, 24], [56, 42], [11, 25]].forEach(([x, y]) => put(x, y, '607f81'));
      function ring(front) {
        ellipse(40, 24, 28, 19, '92b3a2', (x, y) => {
          const dx = x - 40;
          const dy = y - 24 + dx * 0.32;
          const radius = (dx / 27) ** 2 + (dy / 7) ** 2;
          return (dy >= 0) === front && radius > 0.73 && radius <= 1;
        });
      }
      ring(false);
      ellipse(40, 23, 14, 14, '57928f');
      ellipse(40, 23, 13, 13, 'aed4a9', (x, y) => x < 51 && y < 28);
      const onPlanet = (x, y) => (x - 40) ** 2 + (y - 23) ** 2 <= 13 ** 2;
      for (let y = 12; y < 36; y++) {
        for (let x = 26; x < 55; x++) {
          const band = y + Math.floor((x - 40) / 5);
          if (onPlanet(x, y) && (band === 18 || band === 19 || band === 26 || band === 33)) put(x, y, '397476');
          if (onPlanet(x, y) && band === 15 && x < 47) put(x, y, 'e2edbf');
        }
      }
      ring(true);
    }),
  ];
});
