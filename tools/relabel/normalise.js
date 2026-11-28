// Normalise both renders to one canvas (2400x1016) and write labelled grid previews for measuring.
const sharp = require('sharp'); const path = require('path'); const fs = require('fs');
const W = 2400, H = 1016; fs.mkdirSync(path.join(__dirname, 'norm'), { recursive: true });
async function grid(file, out, x0, y0, x1, y1, S) {
  const w = x1 - x0, h = y1 - y0; let g = '';
  for (let x = Math.ceil(x0 / S) * S; x <= x1; x += S) g += `<line x1="${x - x0}" y1="0" x2="${x - x0}" y2="${h}" stroke="#00e5ff" stroke-width="1" opacity=".7"/><text x="${x - x0 + 3}" y="14" fill="#ff0" font-size="13" font-family="Arial">${x}</text>`;
  for (let y = Math.ceil(y0 / S) * S; y <= y1; y += S) g += `<line x1="0" y1="${y - y0}" x2="${w}" y2="${y - y0}" stroke="#00e5ff" stroke-width="1" opacity=".7"/><text x="3" y="${y - y0 - 3}" fill="#ff0" font-size="13" font-family="Arial">${y}</text>`;
  await sharp(file).extract({ left: x0, top: y0, width: w, height: h }).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${g}</svg>`) }]).jpeg({ quality: 85 }).toFile(out);
}
(async () => {
  for (const f of ['near', 'far']) {
    const dst = path.join(__dirname, 'norm', f + '.jpg');
    await sharp(path.join(__dirname, 'orig2', f + '.jpg')).resize(W, H, { fit: 'fill' }).jpeg({ quality: 96 }).toFile(dst);
    await grid(dst, path.join(__dirname, 'norm', f + '-grid.jpg'), 0, 0, W, H, 100);
  }
  console.log('ok');
})();
