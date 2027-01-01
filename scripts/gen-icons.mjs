// Zero-dependency PNG icon generator.
// Draws the tray dots (idle grey / active blurple) and the packaged app icon
// by hand-encoding RGBA -> PNG, so the repo ships no binary assets.
import zlib from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// composite a colour onto an existing pixel (src-over)
function over(rgba, i, [r, g, b], a) {
  const ia = rgba[i + 3] / 255;
  const na = a + ia * (1 - a);
  if (na <= 0) return;
  rgba[i] = Math.round((r * a + rgba[i] * ia * (1 - a)) / na);
  rgba[i + 1] = Math.round((g * a + rgba[i + 1] * ia * (1 - a)) / na);
  rgba[i + 2] = Math.round((b * a + rgba[i + 2] * ia * (1 - a)) / na);
  rgba[i + 3] = Math.round(na * 255);
}

function dot(size, color) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const rad = size * 0.4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const a = Math.max(0, Math.min(1, rad - d + 0.5)); // 1px AA edge
      over(rgba, (y * size + x) * 4, color, a);
    }
  return rgba;
}

function appIcon(size, bg, fg) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  // rounded-rect background
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = Math.max(radius - x, x - (size - 1 - radius), 0);
      const dy = Math.max(radius - y, y - (size - 1 - radius), 0);
      const dist = Math.hypot(dx, dy);
      const cov = Math.max(0, Math.min(1, radius - dist + 0.5));
      over(rgba, (y * size + x) * 4, bg, cov);
    }
  // inner dot
  const c = (size - 1) / 2;
  const rad = size * 0.26;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const a = Math.max(0, Math.min(1, rad - d + 0.5));
      if (a > 0) over(rgba, (y * size + x) * 4, fg, a);
    }
  return rgba;
}

export function generateIcons(assetsDir, buildDir) {
  mkdirSync(assetsDir, { recursive: true });
  const idle = [130, 137, 150];
  const active = [88, 101, 242];
  const white = [255, 255, 255];

  writeFileSync(path.join(assetsDir, 'tray-idle.png'), encodePNG(16, 16, dot(16, idle)));
  writeFileSync(path.join(assetsDir, 'tray-idle@2x.png'), encodePNG(32, 32, dot(32, idle)));
  writeFileSync(path.join(assetsDir, 'tray-active.png'), encodePNG(16, 16, dot(16, active)));
  writeFileSync(path.join(assetsDir, 'tray-active@2x.png'), encodePNG(32, 32, dot(32, active)));

  if (buildDir) {
    mkdirSync(buildDir, { recursive: true });
    writeFileSync(path.join(buildDir, 'icon.png'), encodePNG(1024, 1024, appIcon(1024, active, white)));
  }
}
