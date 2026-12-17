// One-off: turn a 40x40 RGBA PNG into scripts/face.txt (40 rows of levels 0-4).
// Make the input on macOS from any square-ish portrait:
//   sips -c 624 624 --cropOffset 170 200 portrait.png --out crop.png && sips -z 40 40 crop.png --out face40.png
//   node scripts/face.mjs face40.png
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const buf = readFileSync(process.argv[2]);
let pos = 8, w, h, idat = [];
while (pos < buf.length) {
  const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
  if (type === 'IHDR') {
    w = data.readUInt32BE(0); h = data.readUInt32BE(4);
    if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error('need 8-bit RGBA, non-interlaced PNG');
  }
  if (type === 'IDAT') idat.push(data);
  pos += 12 + len;
}
const raw = inflateSync(Buffer.concat(idat)), bpp = 4, stride = w * bpp, px = Buffer.alloc(h * stride);
for (let y = 0; y < h; y++) {
  const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
  for (let x = 0; x < stride; x++) {
    const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0;
    const c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    px[y * stride + x] = (row[x] + pred) & 255;
  }
}
// background (transparent or near-black) stays empty; the person gets levels 1-4 by brightness quartile
const lum = [], fg = [];
for (let i = 0; i < w * h; i++) {
  const l = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  lum.push(l);
  if (px[i * 4 + 3] >= 128 && l >= 12) fg.push(l);
}
fg.sort((a, b) => a - b);
const q = [0.25, 0.5, 0.75].map(t => fg[Math.floor(t * fg.length)]);
const rows = [];
for (let y = 0; y < h; y++) {
  let s = '';
  for (let x = 0; x < w; x++) {
    const i = y * w + x, l = lum[i];
    s += px[i * 4 + 3] < 128 || l < 12 ? 0 : 1 + q.filter(t => l >= t).length;
  }
  rows.push(s);
}
writeFileSync(new URL('face.txt', import.meta.url), rows.join('\n') + '\n');
console.log(rows.join('\n'));
