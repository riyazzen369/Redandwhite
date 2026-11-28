// Prepares the supplied bright renders for the site:
//  1. removes the baked gold UI text (tagline, counter, "explore" link) and the six mock floor labels
//     by relaxing those areas from the surrounding floor/wall (diffusion inpaint)
//  2. paints the real project names on the floor (crimson letters with a charcoal glowing border)
// Input: orig/near.jpg + orig/far.jpg (both normalised to 2400x1016). Output: out/lobby-near.jpg, out/lobby-far.jpg
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const IN = path.join(__dirname, 'norm');
const OUT = path.join(__dirname, 'out2'); fs.mkdirSync(OUT, { recursive: true });

const NAMES = ['Menswear Retail Store • Trichy', 'Food Court', 'Ice-Cream Hub', 'Olive Bedroom', 'Walk-in Wardrobe', 'Villa Living & TV Unit'];
// label search boxes per plate, in the order: big-left, mid-left, far-left, far-right, mid-right, big-right
const PLATES = {
  near: {
    labels: [[200, 800, 570, 945], [660, 685, 850, 755], [850, 615, 1030, 675], [1315, 615, 1475, 675], [1480, 682, 1690, 760], [1785, 800, 2050, 905]],
    text: [[70, 105, 460, 336], [70, 945, 265, 1005], [2000, 945, 2335, 1012]],
    band: { x0: 76, x1: 292, e0: 302, slope: 0.085, thick: 38, sx: 215 },
  },
  far: {
    labels: [[195, 800, 545, 945], [635, 685, 815, 755], [825, 615, 1000, 675], [1290, 615, 1445, 675], [1450, 682, 1665, 760], [1765, 800, 2035, 905]],
    text: [[65, 100, 430, 334], [70, 945, 260, 1005], [2005, 945, 2330, 1012]],
    band: { x0: 76, x1: 292, e0: 300, slope: 0.075, thick: 38, sx: 215 },
  },
};
const SIZES = [27, 21, 19, 19, 21, 26];

// text in this render is gold or pale cream; floor highlights are pinkish-white (b close to r) and the wall is darker beige
const isCream = (r, g, b) => r > 228 && g > 195 && g > 0.85 * r && r - b > 30;     // g close to r: excludes the pink neon edge of the frames
const isGoldy = (r, g, b) => r > 150 && r - b > 70 && g > 0.75 * r;
const isGoldLoose = (r, g, b) => r > 140 && r - b > 55 && g > 0.7 * r;    // used only in the small corner boxes (counter / explore), where the floor is plain
let LOOSE = false;
const isGold = (r, g, b) => isCream(r, g, b) || isGoldy(r, g, b) || (LOOSE && isGoldLoose(r, g, b));
const isCore = (r, g, b) => isCream(r, g, b) || (r > 200 && g > 160 && r - b > 100);

function detect(data, W, C, box) {
  const [x0, y0, x1, y1] = box; const pts = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * C; if (isCore(data[i], data[i + 1], data[i + 2])) pts.push([x, y]); }
  if (pts.length < 20) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0; pts.forEach(([x, y]) => { sxx += (x - cx) ** 2; syy += (y - cy) ** 2; sxy += (x - cx) * (y - cy); });
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ca = Math.cos(ang), sa = Math.sin(ang);
  let umin = 1e9, umax = -1e9; pts.forEach(([x, y]) => { const u = (x - cx) * ca + (y - cy) * sa; umin = Math.min(umin, u); umax = Math.max(umax, u); });
  return { cx, cy, ang: ang * 180 / Math.PI, len: umax - umin, n: pts.length };
}

function inpaint(data, W, C, box, R = 8) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  const m = new Uint8Array(w * h), d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * W + (x + x0)) * C; if (isGold(data[i], data[i + 1], data[i + 2])) m[y * w + x] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy > R * R) continue; const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) d[yy * w + xx] = 1;
  }
  const ch = [0, 1, 2].map((c) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = data[((y + y0) * W + (x + x0)) * C + c]; return a; });
  // red velvet (the frames) is never used as a source for the fill, and is never overwritten
  const vel = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) { const r = ch[0][k], g = ch[1][k], b = ch[2][k]; if (r > 1.5 * g && r > 1.35 * b && (r + g + b) < 480) vel[k] = 1; }
  for (let k = 0; k < w * h; k++) if (vel[k]) d[k] = 0;
  ch.forEach((a) => {
    let s = 0, n = 0; for (let k = 0; k < a.length; k++) if (!d[k] && !vel[k]) { s += a[k]; n++; }
    const mean = s / Math.max(1, n); for (let k = 0; k < a.length; k++) if (d[k]) a[k] = mean;
    for (let it = 0; it < 800; it++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = y * w + x; if (!d[k]) continue;
      let sum = 0, cnt = 0;
      if (!vel[k - 1]) { sum += a[k - 1]; cnt++; } if (!vel[k + 1]) { sum += a[k + 1]; cnt++; }
      if (!vel[k - w]) { sum += a[k - w]; cnt++; } if (!vel[k + w]) { sum += a[k + w]; cnt++; }
      if (cnt) a[k] = sum / cnt;
    }
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) {
    const i = ((y + y0) * W + (x + x0)) * C, nz = (Math.random() - 0.5) * 3;
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, ch[c][y * w + x] + nz));
  }
}

function svgFor(items, W, H) {
  const g = items.map((it) => {
    const esc = it.text.replace(/&/g, '&amp;');
    const nat = it.size * 0.58 * it.text.length, fit = nat > it.maxLen ? ` textLength="${it.maxLen.toFixed(0)}" lengthAdjust="spacingAndGlyphs"` : '';
    return `<g transform="translate(${it.cx.toFixed(1)} ${it.cy.toFixed(1)}) rotate(${it.ang.toFixed(2)}) scale(1 0.92)">
      <text class="glow" text-anchor="middle" dominant-baseline="central" font-size="${it.size}"${fit} filter="url(#b)">${esc}</text>
      <text class="t" text-anchor="middle" dominant-baseline="central" font-size="${it.size}"${fit}>${esc}</text></g>`;
  }).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><filter id="b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="3"/></filter></defs>
    <style>text{font-family:'Segoe UI','Arial',sans-serif;font-weight:700;letter-spacing:.3px}
      .glow{fill:#2b2926;stroke:#2b2926;stroke-width:4;opacity:.32}
      .t{fill:#b3202b;stroke:#2b2926;stroke-width:1.6;paint-order:stroke}</style>${g}</svg>`);
}

(async () => {
  for (const name of ['near', 'far']) {
    const { data, info } = await sharp(path.join(IN, name + '.jpg')).raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, C = info.channels, cfg = PLATES[name], items = [];
    cfg.labels.forEach((box, i) => {
      const det = detect(data, W, C, box);
      if (!det) { console.warn(name, 'label', i + 1, 'not detected'); return; }
      items.push({ text: NAMES[i], size: SIZES[i], cx: det.cx, cy: det.cy, ang: det.ang, maxLen: Math.max(det.len, 90) });
    });
    // the sub-tagline's 2nd line sat on the velvet top edge of the first frame: restore that band first (clean velvet copied from
    // further along the same edge), so the wall erase below never has to rebuild the frame
    {
      const S = cfg.band, src = Buffer.from(data);
      for (let x = S.x0; x <= S.x1; x++) {
        const f = Math.min(1, Math.min(x - S.x0, S.x1 - x) / 10), e = S.e0 + S.slope * (x - 74), dy = Math.round(S.slope * S.sx) + 6;
        for (let y = Math.ceil(e) + 1; y <= Math.ceil(e) + S.thick; y++) {
          const i = (y * W + x) * C, j = ((y + dy) * W + (x + S.sx)) * C;
          for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * (1 - f) + src[j + c] * f;
        }
      }
    }
    cfg.labels.forEach((b) => inpaint(data, W, C, b, 9));
    const cnt = () => { let n = 0; for (let y = 296; y < 334; y++) for (let x = 65; x < 430; x++) { const i = (y * W + x) * C; if (isGold(data[i], data[i + 1], data[i + 2])) n++; } return n; };
    console.log(name, 'text px in strip before erase:', cnt());
    cfg.text.forEach((b, k) => { LOOSE = k > 0; inpaint(data, W, C, b, k === 0 ? 13 : 8); LOOSE = false; });
    console.log(name, 'text px in strip after erase:', cnt());
    const base = await sharp(data, { raw: { width: W, height: H, channels: C } }).jpeg({ quality: 96 }).toBuffer();
    await sharp(base).composite([{ input: svgFor(items, W, H), top: 0, left: 0 }]).jpeg({ quality: 90, mozjpeg: true }).toFile(path.join(OUT, `lobby-${name}.jpg`));
    console.log(name, 'done', items.map((i) => `${i.cx.toFixed(0)},${i.cy.toFixed(0)}@${i.ang.toFixed(1)}/${i.maxLen.toFixed(0)}`).join('  '));
  }
})();
