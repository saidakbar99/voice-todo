// Генерирует PNG-иконки приложения без внешних зависимостей: node scripts/gen-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [11, 13, 18];
const ACCENT = [139, 146, 255];
const FG = [11, 13, 18];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Расстояние до отрезка.
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// Что лежит в точке (u, v) в единичных координатах: 0 — фон, 1 — круг, 2 — микрофон.
function sample(u, v, { circle, scale }) {
  // Микрофон, отмасштабированный вокруг центра.
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;
  const stroke = 0.028;
  const capsule = segDist(x, y, 0.5, 0.3, 0.5, 0.47) <= 0.075;
  const arcR = Math.hypot(x - 0.5, y - 0.47);
  const arc = y >= 0.47 && Math.abs(arcR - 0.135) <= stroke;
  const arcEnds =
    Math.hypot(x - 0.365, y - 0.47) <= stroke || Math.hypot(x - 0.635, y - 0.47) <= stroke;
  const stem = segDist(x, y, 0.5, 0.605, 0.5, 0.7) <= stroke;
  const base = segDist(x, y, 0.42, 0.7, 0.58, 0.7) <= stroke;
  if (capsule || arc || arcEnds || stem || base) return 2;
  if (!circle || Math.hypot(u - 0.5, v - 0.5) <= 0.5) return 1;
  return 0;
}

function render(size, opts) {
  const ss = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const k = sample((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, opts);
          const c = k === 2 ? FG : k === 1 ? ACCENT : BG;
          const alpha = k === 0 && opts.transparent ? 0 : 1;
          r += c[0] * alpha; g += c[1] * alpha; b += c[2] * alpha; a += alpha;
        }
      }
      const n = ss * ss;
      const i = (py * size + px) * 4;
      buf[i] = a ? Math.round(r / a) : 0;
      buf[i + 1] = a ? Math.round(g / a) : 0;
      buf[i + 2] = a ? Math.round(b / a) : 0;
      buf[i + 3] = Math.round((a / n) * 255);
    }
  }
  return encodePng(size, buf);
}

mkdirSync('public/icons', { recursive: true });
const out = [
  ['public/icons/icon-192.png', 192, { circle: true, transparent: true, scale: 1 }],
  ['public/icons/icon-512.png', 512, { circle: true, transparent: true, scale: 1 }],
  // Maskable: сплошной фон, рисунок в безопасной зоне (80%).
  ['public/icons/icon-maskable-512.png', 512, { circle: false, scale: 0.8 }],
  ['src/app/apple-icon.png', 180, { circle: false, scale: 0.9 }],
  ['src/app/icon.png', 64, { circle: true, transparent: true, scale: 1 }],
];
for (const [file, size, opts] of out) {
  writeFileSync(file, render(size, opts));
  console.log('wrote', file);
}
