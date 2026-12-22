// Рисует иконки приложения без сторонних библиотек: ступеньки вверх на тёмном фоне.
// Запуск: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { SCREENS, splashName, THEMES } from './splash.mjs';

const BG = [0x1a, 0x1d, 0x1b];
const FG = [0xec, 0x6a, 0x34];

// Ступени в долях стороны: [x0, y0, x1, y1]
const STEPS = [
  [0.2, 0.6, 0.42, 0.8],
  [0.4, 0.4, 0.62, 0.8],
  [0.6, 0.2, 0.82, 0.8],
];

function inside(x, y, scale) {
  const c = 0.5;
  const ux = (x - c) / scale + c;
  const uy = (y - c) / scale + c;
  return STEPS.some(([x0, y0, x1, y1]) => ux >= x0 && ux < x1 && uy >= y0 && uy < y1);
}

function render(size, scale) {
  const ss = 4; // сглаживание 4×4
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 3);
    row[0] = 0; // фильтр None
    for (let px = 0; px < size; px++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) if (inside((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, scale)) hit++;
      const a = hit / (ss * ss);
      for (let k = 0; k < 3; k++) row[1 + px * 3 + k] = Math.round(BG[k] * (1 - a) + FG[k] * a);
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // бит на канал
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Заставка: фон темы и знак приложения посередине. */
function splash(w, h, bg) {
  const side = Math.round(w * 0.34);
  const x0 = Math.round((w - side) / 2);
  const y0 = Math.round((h - side) / 2);
  const empty = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) empty.set(bg, 1 + x * 3);
  const rows = [];
  const ss = 4;
  for (let y = 0; y < h; y++) {
    if (y < y0 || y >= y0 + side) {
      rows.push(empty);
      continue;
    }
    const row = Buffer.from(empty);
    for (let x = 0; x < side; x++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) if (inside((x + (sx + 0.5) / ss) / side, (y - y0 + (sy + 0.5) / ss) / side, 1.5)) hit++;
      const a = hit / (ss * ss);
      if (a) for (let k = 0; k < 3; k++) row[1 + (x0 + x) * 3 + k] = Math.round(bg[k] * (1 - a) + FG[k] * a);
    }
    rows.push(row);
  }
  return png(w, h, Buffer.concat(rows));
}

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${hex(BG)}"/><path fill="${hex(FG)}" d="${STEPS.map(([x0, y0, x1, y1]) => `M${x0 * 100} ${y0 * 100}H${x1 * 100}V${y1 * 100}H${x0 * 100}Z`).join('')}"/></svg>\n`;

mkdirSync('public', { recursive: true });
writeFileSync('public/apple-touch-icon.png', render(180, 1));
writeFileSync('public/pwa-192.png', render(192, 1));
writeFileSync('public/pwa-512.png', render(512, 1));
writeFileSync('public/maskable-512.png', render(512, 0.75));
writeFileSync('public/favicon.svg', svg);
mkdirSync('public/splash', { recursive: true });
for (const [w, h, k] of SCREENS) for (const [theme, bg] of Object.entries(THEMES)) writeFileSync('public/' + splashName(w, h, k, theme), splash(w * k, h * k, bg));
console.log('Иконки и заставки готовы: public/');
