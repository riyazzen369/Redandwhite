const sharp = require('sharp'); const path = require('path');
const [, , file, out, x, y, w, h, scale] = process.argv;
sharp(path.join(__dirname, file)).extract({ left: +x, top: +y, width: +w, height: +h }).resize({ width: Math.round(+w * (+scale || 1)) }).jpeg({ quality: 90 }).toFile(path.join(__dirname, out)).then(() => console.log('ok'));
