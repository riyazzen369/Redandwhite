const sharp = require('sharp'); const path = require('path');
const [, , file, out, x0, y0, x1, y1, step] = process.argv;
(async () => {
  const X0 = +x0 || 0, Y0 = +y0 || 0, X1 = +x1 || 1920, Y1 = +y1 || 1280, S = +step || 100, W = X1 - X0, H = Y1 - Y0;
  let g = '';
  for (let x = Math.ceil(X0 / S) * S; x <= X1; x += S) g += `<line x1="${x - X0}" y1="0" x2="${x - X0}" y2="${H}" stroke="#00e5ff" stroke-width="1" opacity=".7"/><text x="${x - X0 + 3}" y="14" fill="#ffff00" font-size="13" font-family="Arial">${x}</text>`;
  for (let y = Math.ceil(Y0 / S) * S; y <= Y1; y += S) g += `<line x1="0" y1="${y - Y0}" x2="${W}" y2="${y - Y0}" stroke="#00e5ff" stroke-width="1" opacity=".7"/><text x="3" y="${y - Y0 - 3}" fill="#ffff00" font-size="13" font-family="Arial">${y}</text>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${g}</svg>`);
  await sharp(path.join(__dirname, 'orig', file)).extract({ left: X0, top: Y0, width: W, height: H }).composite([{ input: svg }]).jpeg({ quality: 88 }).toFile(path.join(__dirname, out));
})();
