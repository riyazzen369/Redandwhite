// Re-labels the render: removes the 6 mock floor labels (diffusion inpaint from the surrounding floor) and
// paints the real project names in the same glowing gold style, at the same positions/angles.
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const ORIG = path.join(__dirname, 'orig');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });

// per label: search box, label text, font size. Positions/angles come from detection on each plate.
const LABELS = [
  { id: 1, box: [150, 985, 480, 1165], text: 'Menswear Retail Store • Trichy', size: 23 },
  { id: 2, box: [515, 845, 695, 935], text: 'Food Court', size: 19 },
  { id: 3, box: [680, 765, 840, 830], text: 'Ice-Cream Hub', size: 17 },
  { id: 4, box: [1070, 770, 1220, 830], text: 'Olive Bedroom', size: 17 },
  { id: 5, box: [1205, 845, 1395, 940], text: 'Walk-in Wardrobe', size: 19 },
  { id: 6, box: [1450, 990, 1675, 1125], text: 'Villa Living & TV Unit', size: 22 },
];
const isGlow = (r, g, b) => r > 110 && r - b > 40;          // warm glow / text (not the darker crimson frames)
const isCore = (r, g, b) => r > 170 && g > 130 && r - b > 70;  // bright gold text pixels

function detect(data, W, C, box) {
  const [x0, y0, x1, y1] = box; const pts = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * C; if (isCore(data[i], data[i + 1], data[i + 2])) pts.push([x, y]); }
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0; pts.forEach(([x, y]) => { sxx += (x - cx) ** 2; syy += (y - cy) ** 2; sxy += (x - cx) * (y - cy); });
  return { cx, cy, ang: 0.5 * Math.atan2(2 * sxy, sxx - syy) * 180 / Math.PI, n: pts.length };
}

function inpaint(data, W, C, box) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  let m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * W + (x + x0)) * C; if (isGlow(data[i], data[i + 1], data[i + 2])) m[y * w + x] = 1; }
  const R = 6, d = new Uint8Array(w * h);                                   // dilate to swallow the halo
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy > R * R) continue; const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) d[yy * w + xx] = 1;
  }
  const ch = [0, 1, 2].map((c) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = data[((y + y0) * W + (x + x0)) * C + c]; return a; });
  // start masked pixels at the mean of the known ones, then relax (Gauss-Seidel) so they blend into the neighbouring floor
  ch.forEach((a) => {
    let s = 0, n = 0; for (let k = 0; k < a.length; k++) if (!d[k]) { s += a[k]; n++; }
    const mean = s / Math.max(1, n); for (let k = 0; k < a.length; k++) if (d[k]) a[k] = mean;
    for (let it = 0; it < 700; it++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (d[k]) a[k] = (a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) * 0.25; }
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) {
    const i = ((y + y0) * W + (x + x0)) * C; const nz = (Math.random() - 0.5) * 3;   // tiny grain so the patch isn't plasticky
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, ch[c][y * w + x] + nz));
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
    <defs><filter id="b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="5"/></filter></defs>
    <style>text{font-family:'Segoe UI','Arial',sans-serif;font-weight:700;letter-spacing:.3px}
      .glow{fill:#ffb52e;stroke:#ff9d1a;stroke-width:5;opacity:.9}
      .t{fill:#ffe98a;stroke:#7a4300;stroke-width:.7;paint-order:stroke}</style>${g}</svg>`);
}

(async () => {
  for (const f of ['lobby-far.jpg', 'lobby-near.jpg']) {
    const { data, info } = await sharp(path.join(ORIG, f)).raw().toBuffer({ resolveWithObject: true });
    const W = info.width, C = info.channels, items = [];
    for (const L of LABELS) {
      const det = detect(data, W, C, L.box);                       // measure on the untouched pixels first
      items.push({ ...L, cx: det.cx, cy: det.cy, ang: det.ang, maxLen: { 1: 270, 2: 128, 3: 118, 4: 110, 5: 148, 6: 196 }[L.id] });
    }
    for (const L of LABELS) inpaint(data, W, C, L.box);
    const base = await sharp(data, { raw: { width: info.width, height: info.height, channels: C } }).jpeg({ quality: 95 }).toBuffer();
    await sharp(base).composite([{ input: svgFor(items), top: 0, left: 0 }]).jpeg({ quality: 92, mozjpeg: true }).toFile(path.join(OUT, f));
    // debug crops of the six labels (3x) for review
    console.log(f, 'done', items.map((i) => `${i.id}:${i.cx.toFixed(0)},${i.cy.toFixed(0)}@${i.ang.toFixed(1)}`).join(' '));
  }
})();
