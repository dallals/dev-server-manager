// Generates icon.png (1024x1024) for the app: a dark rounded square with a
// blue "terminal/server" glyph. Run: node scripts/generate-icon.js
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const SIZE = 1024;
const png = new PNG({ width: SIZE, height: SIZE });

// Colors
const BG = [23, 26, 35];          // #171a23 panel
const BG_DARK = [15, 17, 23];     // #0f1117
const ACCENT = [79, 140, 255];    // #4f8cff
const ACCENT_DIM = [45, 80, 150];
const GREEN = [61, 220, 132];     // #3ddc84 (running indicator)
const RED = [255, 93, 93];        // stop button red

function set(x, y, [r, g, b], a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const idx = (SIZE * y + x) << 2;
  png.data[idx] = r;
  png.data[idx + 1] = g;
  png.data[idx + 2] = b;
  png.data[idx + 3] = a;
}

function blend(x, y, [r, g, b], alpha) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || alpha <= 0) return;
  const idx = (SIZE * y + x) << 2;
  const a = Math.min(1, alpha);
  png.data[idx] = Math.round(png.data[idx] * (1 - a) + r * a);
  png.data[idx + 1] = Math.round(png.data[idx + 1] * (1 - a) + g * a);
  png.data[idx + 2] = Math.round(png.data[idx + 2] * (1 - a) + b * a);
  png.data[idx + 3] = 255;
}

// --- Background: rounded-rect with subtle vertical gradient ---
const R = 200; // corner radius
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    // rounded corner check
    const cx = x < R ? R : x > SIZE - 1 - R ? SIZE - 1 - R : x;
    const cy = y < R ? R : y > SIZE - 1 - R ? SIZE - 1 - R : y;
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy > R * R) { set(x, y, [0, 0, 0], 0); continue; }
    const t = y / SIZE;
    const c = BG.map((v, i) => Math.round(v * (1 - t) + BG_DARK[i] * t));
    set(x, y, c);
  }
}

// --- Glyph: a terminal window with ">" prompt and a stop square ---
// Window frame
const wx = 200, wy = 240, ww = 624, wh = 544;
const frameT = 26;
function drawFrame() {
  for (let y = wy; y < wy + wh; y++) {
    for (let x = wx; x < wx + ww; x++) {
      const inOuter = x >= wx && x < wx + ww && y >= wy && y < wy + wh;
      const inInner = x >= wx + frameT && x < wx + ww - frameT &&
                      y >= wy + frameT && y < wy + wh - frameT;
      if (inOuter && !inInner) blend(x, y, ACCENT_DIM, 0.9);
    }
  }
  // Title bar strip (slightly brighter)
  for (let y = wy; y < wy + frameT * 2; y++) {
    for (let x = wx + frameT; x < wx + ww - frameT; x++) {
      blend(x, y, ACCENT_DIM, 0.5);
    }
  }
  // Three traffic-light dots in the title bar
  const dotY = wy + frameT;
  const dots = [[wx + 60, RED], [wx + 110, [255, 189, 46]], [wx + 160, GREEN]];
  for (const [dx2, col] of dots) {
    for (let dy = -14; dy <= 14; dy++)
      for (let dx3 = -14; dx3 <= 14; dx3++)
        if (dx3 * dx3 + dy * dy <= 196) blend(dx2 + dx3, dotY + dy, col, 1);
  }
}
drawFrame();

// ">" prompt chevron (thick polyline), inside the window body
function drawChevron() {
  const cx0 = wx + 90, cy0 = wy + 150; // top of chevron
  const thick = 42;
  const len = 170;
  // Two strokes forming ">" : down-right then down-left
  const pts = [
    [cx0, cy0], [cx0 + len, cy0 + len], [cx0, cy0 + 2 * len]
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const steps = 400;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      // thick dot
      for (let dy = -thick; dy <= thick; dy++)
        for (let dx = -thick; dx <= thick; dx++)
          if (dx * dx + dy * dy <= thick * thick) blend(Math.round(px + dx), Math.round(py + dy), ACCENT, 1);
    }
  }
}
drawChevron();

// Underscore cursor next to chevron
const ux = wx + 330, uy = wy + 150 + 2 * 170 - 20;
const uThick = 42;
for (let y = uy; y < uy + uThick * 2; y++)
  for (let x = ux; x < ux + 190; x++)
    blend(x, y, ACCENT, 1);

// Stop square (red) at bottom-right of window, like a "stop" affordance
const sx = wx + ww - 210, sy = wy + wh - 190, sSize = 120;
for (let y = sy; y < sy + sSize; y++)
  for (let x = sx; x < sx + sSize; x++) {
    // rounded stop square
    const rr = 24;
    const cx = x < sx + rr ? sx + rr : x > sx + sSize - 1 - rr ? sx + sSize - 1 - rr : x;
    const cy = y < sy + rr ? sy + rr : y > sy + sSize - 1 - rr ? sy + sSize - 1 - rr : y;
    if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) blend(x, y, RED, 1);
  }

// --- Write PNG ---
const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'icon.png');
const stream = fs.createWriteStream(outPath);
png.pack().pipe(stream);
stream.on('finish', () => console.log('wrote', outPath));