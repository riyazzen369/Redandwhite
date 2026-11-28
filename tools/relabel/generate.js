// Re-themes + re-labels the showroom render.
//  1. removes baked gold UI text (tagline, counter, "explore" link, mock floor labels) by relaxing the area from its surroundings
//  2. lifts everything that is NOT red to a very bright creamy white (walls, floor, glass); ceiling, frames, end wall,
//     red lasers/reflections and the guide stay crimson / untouched
//  3. paints the real project names on the floor (crimson letters with a charcoal glowing border)
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const ORIG = path.join(__dirname, 'orig');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });

const LABELS = [
  { id: 1, box: [150, 985, 480, 1165], text: 'Menswear Retail Store • Trichy', size: 23, maxLen: 270 },
  { id: 2, box: [515, 845, 695, 935], text: 'Food Court', size: 19, maxLen: 128 },
  { id: 3, box: [680, 765, 840, 830], text: 'Ice-Cream Hub', size: 17, maxLen: 118 },
  { id: 4, box: [1070, 770, 1220, 830], text: 'Olive Bedroom', size: 17, maxLen: 110 },
  { id: 5, box: [1205, 845, 1395, 940], text: 'Walk-in Wardrobe', size: 19, maxLen: 148 },
  { id: 6, box: [1450, 990, 1675, 1125], text: 'Villa Living & TV Unit', size: 22, maxLen: 196 },
];
const TEXT_BOXES = [[45, 135, 600, 404], [45, 1200, 215, 1250], [1630, 1195, 1870, 1260]];   // tagline, counter, "explore"
const KEEP_BOXES = [                                    // areas that keep their original colours exactly
  [160, 465, 376, 998], [537, 522, 624, 832], [705, 555, 777, 755],      // the screens inside the six frames
  [1130, 550, 1204, 758], [1287, 517, 1378, 838], [1537, 455, 1753, 1003],
  [824, 610, 888, 752], [1026, 610, 1092, 752],         // the two potted plants at the end wall
];
// the guide: inside this box only clearly red/skin pixels are kept (dress, skin); neutral floor around her is still lifted
const GUIDE_HULL = { 'lobby-near.jpg': [868, 690, 1048, 1182], 'lobby-far.jpg': [932, 604, 990, 782] };
// her hair is black, so it is protected outright
const PLATE_KEEP = { 'lobby-near.jpg': [[928, 612, 1016, 805]], 'lobby-far.jpg': [[944, 608, 972, 652]] };

const isGold = (r, g, b) => r > 110 && r - b > 40 && g > 0.5 * r;     // gold / amber text + glow (not the red lasers or frames)
const isCore = (r, g, b) => r > 170 && g > 130 && r - b > 70;

function detect(data, W, C, box) {
  const [x0, y0, x1, y1] = box; const pts = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * C; if (isCore(data[i], data[i + 1], data[i + 2])) pts.push([x, y]); }
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0; pts.forEach(([x, y]) => { sxx += (x - cx) ** 2; syy += (y - cy) ** 2; sxy += (x - cx) * (y - cy); });
  return { cx, cy, ang: 0.5 * Math.atan2(2 * sxy, sxx - syy) * 180 / Math.PI };
}

let LIFT = null;                                       // pixels that were inpainted (old labels/text): always lifted to cream
function inpaint(data, W, C, box, R = 6) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  const m = new Uint8Array(w * h), d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * W + (x + x0)) * C; if (isGold(data[i], data[i + 1], data[i + 2])) m[y * w + x] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy > R * R) continue; const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) d[yy * w + xx] = 1;
  }
  const ch = [0, 1, 2].map((c) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = data[((y + y0) * W + (x + x0)) * C + c]; return a; });
  ch.forEach((a) => {
    let s = 0, n = 0; for (let k = 0; k < a.length; k++) if (!d[k]) { s += a[k]; n++; }
    const mean = s / Math.max(1, n); for (let k = 0; k < a.length; k++) if (d[k]) a[k] = mean;
    for (let it = 0; it < 700; it++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (d[k]) a[k] = (a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) * 0.25; }
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) {
    if (LIFT) LIFT[(y + y0) * W + (x + x0)] = 1;
    const i = ((y + y0) * W + (x + x0)) * C, nz = (Math.random() - 0.5) * 3;
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, ch[c][y * w + x] + nz));
  }
}

// soft membership of a feathered rectangle (1 inside, fading to 0 over `f` px outside)
const boxW = (x, y, b, f = 5) => Math.max(0, Math.min(1, 1 - Math.max(b[0] - x, x - b[2], b[1] - y, y - b[3], -1e9) / f + 0));
function keepBox(x, y, b, f = 5) { const d = Math.max(b[0] - x, x - b[2], b[1] - y, y - b[3]); return d <= 0 ? 1 : Math.max(0, 1 - d / f); }

// Very bright creamy white: neutral pixels are lifted, red pixels (ceiling, frames, lasers, dress) are kept.
const SHADOW = [0.80, 0.77, 0.725], LIGHT = [1.0, 0.978, 0.94];
const FRAME_RECTS = [[58, 396, 448, 1090], [488, 476, 665, 880], [672, 526, 805, 785], [1100, 521, 1240, 795], [1245, 470, 1432, 885], [1464, 374, 1865, 1090]];
// outlines of the six crimson frames (read off the coordinate grid); solid crimson inside, feathered at the edge
const FRAME_POLYS = [
  [[62, 396], [440, 447], [450, 465], [450, 955], [478, 968], [62, 1092]],
  [[490, 484], [502, 475], [660, 505], [667, 515], [667, 846], [497, 884], [488, 872]],
  [[674, 538], [690, 525], [802, 540], [806, 550], [806, 752], [676, 786]],
  [[1102, 540], [1116, 527], [1236, 520], [1241, 530], [1240, 776], [1104, 796]],
  [[1247, 498], [1262, 484], [1422, 466], [1432, 476], [1434, 858], [1412, 884], [1250, 892], [1245, 880]],
  [[1466, 462], [1810, 372], [1865, 386], [1866, 1075], [1842, 1094], [1500, 1050], [1466, 1020]],
];
function polyKeep(x, y, poly, f = 4) {                                            // 1 well inside, 0 outside, soft over `f` px at the edge
  let inside = false, dmin = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi, dy = yj - yi, t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / (dx * dx + dy * dy)));
    dmin = Math.min(dmin, Math.hypot(x - xi - t * dx, y - yi - t * dy));
  }
  const s = inside ? dmin : -dmin; return Math.max(0, Math.min(1, 0.5 + s / (2 * f)));
}
const END_WALL = [815, 430, 1092, 750];
// the crimson ceiling: left edge (548,94)->(668,420), right edge (1498,94)->(1160,424); kept a few px inside the real edge
const CEIL_L = (y) => 560 + (676 - 560) * ((y - 94) / (420 - 94)), CEIL_R = (y) => 1490 + (1152 - 1490) * ((y - 94) / (424 - 94));
const ceilKeep = (x, y) => (y < 94 || y > 428) ? 0 : Math.max(0, Math.min(1, Math.min(x - CEIL_L(y), CEIL_R(y) - x) / 8 + 0.5));
function regrade(data, blur, W, H, C, extraKeep, hull) {
  const keeps = KEEP_BOXES.concat(extraKeep);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * C, r = data[i], g = data[i + 1], b = data[i + 2];
    const br = blur[i], bg = blur[i + 1], bb = blur[i + 2];
    const d = br - Math.max(bg, bb);                                                 // redness measured on the smoothed copy (noise-proof)
    const inHull = x >= hull[0] && x <= hull[2] && y >= hull[1] && y <= hull[3];
    let keep = Math.max(0, Math.min(1, (d - 11) / 8));                              // warm-grey concrete stays below this; crimson is well above
    // red is only kept where it belongs: ceiling, end wall, the frames, the guide, and the floor (below). Red smudges on walls/glass are lifted.
    const inFloorZone = y > 752 && !inHull;
    if (!inFloorZone && !inHull) keep = 0;
    if (LIFT[y * W + x]) keep = 0;                                                   // old baked text / labels
    keep = Math.max(keep, ceilKeep(x, y), keepBox(x, y, END_WALL, 2));
    for (const fp of FRAME_POLYS) { if (keep < 1) { const k = polyKeep(x, y, fp, 3); if (k > keep) keep = k; } }
    for (const fr of FRAME_RECTS) { const m = keepBox(x, y, fr, 2); if (m > 0 && keep < 1) keep = Math.max(keep, m * Math.max(0, Math.min(1, (d - 5) / 6))); }   // dark crimson inside a frame
    for (let k = 0; k < keeps.length && keep < 1; k++) keep = Math.max(keep, keepBox(x, y, keeps[k], 3));
    if (y > 752 && !inHull) {                                                        // floor: strong red strips stay crimson, soft reflections of frames turn pale pink
      let inFrame = 0; for (const fr of FRAME_RECTS) inFrame = Math.max(inFrame, keepBox(x, y, fr, 2));
      if (inFrame < 1) keep = Math.max(Math.max(0, Math.min(1, (d - 32) / 24)), keep * 0.35);
    }
    if (y < 93) keep = 0;                                                            // the baked header strip is covered by the real header
    if (keep >= 1) continue;
    const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const t = Math.max(0, Math.min(1, Math.pow(L * 1.55, 0.72)));
    const w1 = 1 - keep;
    for (let c = 0; c < 3; c++) {
      const graded = (SHADOW[c] + (LIGHT[c] - SHADOW[c]) * t) * 255;
      data[i + c] = data[i + c] * (1 - w1) + graded * w1;
    }
  }
}

function svgFor(items) {
  const g = items.map((it) => {
    const esc = it.text.replace(/&/g, '&amp;');
    const len = it.size * 0.58 * it.text.length, fit = it.maxLen && len > it.maxLen ? ` textLength="${it.maxLen.toFixed(0)}" lengthAdjust="spacingAndGlyphs"` : '';
    return `<g transform="translate(${it.cx.toFixed(1)} ${it.cy.toFixed(1)}) rotate(${it.ang.toFixed(2)}) scale(1 0.92)">
      <text class="glow" text-anchor="middle" dominant-baseline="central" font-size="${it.size}"${fit} filter="url(#b)">${esc}</text>
      <text class="t" text-anchor="middle" dominant-baseline="central" font-size="${it.size}"${fit}>${esc}</text></g>`;
  }).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1280">
    <defs><filter id="b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="3.2"/></filter></defs>
    <style>text{font-family:'Segoe UI','Arial',sans-serif;font-weight:700;letter-spacing:.3px}
      .glow{fill:#2b2926;stroke:#2b2926;stroke-width:4;opacity:.3}
      .t{fill:#b3202b;stroke:#2b2926;stroke-width:1.5;paint-order:stroke}</style>${g}</svg>`);
}

(async () => {
  for (const f of ['lobby-far.jpg', 'lobby-near.jpg']) {
    const { data, info } = await sharp(path.join(ORIG, f)).raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, C = info.channels, items = [];
    for (const L of LABELS) { const det = detect(data, W, C, L.box); items.push({ ...L, cx: det.cx, cy: det.cy, ang: det.ang }); }
    LIFT = new Uint8Array(W * H);
    for (const L of LABELS) inpaint(data, W, C, L.box, 9);
    for (const b of TEXT_BOXES) inpaint(data, W, C, b, 7);
    const blur = await sharp(data, { raw: { width: W, height: H, channels: C } }).blur(2.5).raw().toBuffer();
    regrade(data, blur, W, H, C, PLATE_KEEP[f], GUIDE_HULL[f]);
    const base = await sharp(data, { raw: { width: W, height: H, channels: C } }).jpeg({ quality: 95 }).toBuffer();
    await sharp(base).composite([{ input: svgFor(items), top: 0, left: 0 }]).jpeg({ quality: 92, mozjpeg: true }).toFile(path.join(OUT, f));
    console.log(f, 'done');
  }
})();
