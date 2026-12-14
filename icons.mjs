/**
 * توليد أيقونات التطبيق (PNG) من غير أي مكتبات خارجية.
 * يُشغَّل مرة واحدة داخل GitHub Actions، ويكتب الملفات في جذر المستودع.
 */
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function draw(size, { pad = 0 } = {}) {
  const S = size * 3;              // supersampling
  const buf = Buffer.alloc(S * S * 4);
  const put = (x, y, r, g, b, a) => {
    const i = (y * S + x) * 4;
    const sa = a / 255, da = buf[i + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa === 0) return;
    buf[i] = Math.round((r * sa + buf[i] * da * (1 - sa)) / oa);
    buf[i + 1] = Math.round((g * sa + buf[i + 1] * da * (1 - sa)) / oa);
    buf[i + 2] = Math.round((b * sa + buf[i + 2] * da * (1 - sa)) / oa);
    buf[i + 3] = Math.round(oa * 255);
  };
  const inset = pad ? S * 0.09 : 0;
  const R = S * 0.22;
  const x0 = inset, y0 = inset, x1 = S - inset, y1 = S - inset;
  const inRound = (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + R), x1 - R);
    const cy = Math.min(Math.max(y, y0 + R), y1 - R);
    return (x - cx) ** 2 + (y - cy) ** 2 <= R * R;
  };
  const gold = [240, 180, 94], dark = [7, 10, 19], green = [84, 211, 155];
  const cxm = S / 2, cym = S / 2;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (!inRound(x, y)) continue;
      // خلفية متدرجة
      const t = y / S;
      put(x, y, Math.round(7 + 6 * (1 - t)), Math.round(10 + 8 * (1 - t)), Math.round(19 + 14 * (1 - t)), 255);
      // حلقة ذهبية رقيقة
      const d = Math.hypot(x - cxm, y - cym);
      const ringR = S * 0.40, ringW = S * 0.012;
      if (Math.abs(d - ringR) < ringW) put(x, y, gold[0], gold[1], gold[2], 90);
    }
  }
  // حرف D هندسي
  const dw = S * 0.105, dh = S * 0.44;
  const left = cxm - S * 0.20, top = cym - dh / 2, bot = cym + dh / 2;
  const barR = S * 0.055;
  for (let y = Math.floor(top); y < bot; y++) {
    for (let x = Math.floor(left); x < left + dw; x++) {
      const cx = Math.min(Math.max(x, left + barR), left + dw - barR);
      const cy = Math.min(Math.max(y, top + barR), bot - barR);
      if ((x - cx) ** 2 + (y - cy) ** 2 <= barR * barR) put(x, y, gold[0], gold[1], gold[2], 255);
    }
  }
  const bowlR = dh / 2, bowlCx = left + dw * 0.55, bowlCy = cym;
  for (let y = Math.floor(top); y < bot; y++) {
    for (let x = Math.floor(bowlCx); x < bowlCx + bowlR; x++) {
      const d = Math.hypot(x - bowlCx, y - bowlCy);
      const inner = bowlR - S * 0.105;
      if (d <= bowlR && d >= inner) put(x, y, gold[0], gold[1], gold[2], 255);
    }
  }
  // نقطة خضراء
  const gx = S * 0.735, gy = S * 0.735, gr = S * 0.065;
  for (let y = Math.floor(gy - gr); y < gy + gr; y++) {
    for (let x = Math.floor(gx - gr); x < gx + gr; x++) {
      if ((x - gx) ** 2 + (y - gy) ** 2 <= gr * gr) put(x, y, green[0], green[1], green[2], 255);
    }
  }
  // تصغير بمعدل 3x
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const i = ((y * 3 + dy) * S + (x * 3 + dx)) * 4;
        const al = buf[i + 3] / 255;
        r += buf[i] * al; g += buf[i + 1] * al; b += buf[i + 2] * al; a += al;
      }
      const n = 9, o = (y * size + x) * 4;
      if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
      out[o + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

writeFileSync('icon-192.png', png(192, draw(192)));
writeFileSync('icon-512.png', png(512, draw(512)));
writeFileSync('icon-maskable-512.png', png(512, draw(512, { pad: true })));
console.log('✓ icon-192.png / icon-512.png / icon-maskable-512.png');
