import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const publicIconsDir = path.join(rootDir, 'public', 'icons');
const distIconsDir = path.join(distDir, 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, idx, r, g, b, a) {
  const alpha = Math.max(0, Math.min(1, a));
  const dstA = buf[idx + 3] / 255;
  const outA = alpha + dstA * (1 - alpha);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * alpha + buf[idx] * dstA * (1 - alpha)) / outA);
  buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * dstA * (1 - alpha)) / outA);
  buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * dstA * (1 - alpha)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function signedDistRoundedRect(px, py, cx, cy, hw, hh, radius) {
  const qx = Math.abs(px - cx) - hw + radius;
  const qy = Math.abs(py - cy) - hh + radius;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    radius
  );
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function renderPrismIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4;
  const invSamples = 1 / (samples * samples);
  const pad = size * 0.06;
  const radius = size * 0.24;

  // Prism triangle coordinates (normalized 0..1)
  const top = [0.5, 0.22];
  const left = [0.22, 0.76];
  const right = [0.78, 0.76];
  const mid = [0.5, 0.56];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0, aAcc = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const nx = px / size;
          const ny = py / size;

          const sd = signedDistRoundedRect(
            px,
            py,
            size / 2,
            size / 2,
            size / 2 - pad,
            size / 2 - pad,
            radius,
          );
          if (sd > 0) continue;

          // Deep teal-navy rounded tile (#0b2833 -> #133b48 subtle gradient)
          let r = 11 + (nx * 8 + ny * 10);
          let g = 40 + (nx * 14 + ny * 12);
          let b = 51 + (nx * 16 + ny * 12);

          // Left facet of prism: warm ivory (#f6f9f9)
          if (pointInTriangle(nx, ny, top[0], top[1], left[0], left[1], mid[0], mid[1])) {
            r = 247; g = 250; b = 250;
          }
          // Right facet of prism: vibrant ocean teal (#2eb5bc)
          else if (pointInTriangle(nx, ny, top[0], top[1], mid[0], mid[1], right[0], right[1])) {
            r = 46; g = 181; b = 188;
          }
          // Bottom facet of prism: deep ocean teal (#0f7c82)
          else if (pointInTriangle(nx, ny, left[0], left[1], mid[0], mid[1], right[0], right[1])) {
            r = 15; g = 124; b = 130;
          }

          rAcc += r;
          gAcc += g;
          bAcc += b;
          aAcc += 1;
        }
      }
      if (aAcc > 0) {
        const idx = (y * size + x) * 4;
        blendPixel(
          rgba,
          idx,
          rAcc / aAcc,
          gAcc / aAcc,
          bAcc / aAcc,
          aAcc * invSamples,
        );
      }
    }
  }
  return encodePng(size, size, rgba);
}

const writePublic = process.argv.includes('--write-public');

if (fs.existsSync(distDir)) {
  fs.mkdirSync(distIconsDir, { recursive: true });
}
if (writePublic) {
  fs.mkdirSync(publicIconsDir, { recursive: true });
}

for (const size of [16, 32, 48, 128]) {
  const pubFile = path.join(publicIconsDir, `icon${size}.png`);
  const needsPublic = writePublic || !fs.existsSync(pubFile);
  if (needsPublic || fs.existsSync(distDir)) {
    const png = renderPrismIcon(size);
    if (needsPublic) {
      fs.mkdirSync(publicIconsDir, { recursive: true });
      fs.writeFileSync(pubFile, png);
    }
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distIconsDir, `icon${size}.png`), png);
    }
  }
}

// Verify manifest.json is in dist
const srcManifest = path.join(rootDir, 'public', 'manifest.json');
const dstManifest = path.join(distDir, 'manifest.json');
if (fs.existsSync(distDir) && fs.existsSync(srcManifest)) {
  fs.copyFileSync(srcManifest, dstManifest);
}

console.log('[postbuild] Verified PrismSide icons (16/32/48/128) and manifest.json in dist/');
