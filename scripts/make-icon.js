'use strict';

/**
 * Generates the BT2-RAR app icon (PNG + ICO) with no external dependencies.
 * Run with: npm run icon
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 512;
const pixels = Buffer.alloc(SIZE * SIZE * 4);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function roundedRectDistance(x, y, cx, cy, halfWidth, halfHeight, radius) {
  const qx = Math.abs(x - cx) - (halfWidth - radius);
  const qy = Math.abs(y - cy) - (halfHeight - radius);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - radius;
}

function blend(index, [r, g, b, alpha = 1]) {
  const destinationAlpha = pixels[index + 3] / 255;
  const outAlpha = alpha + destinationAlpha * (1 - alpha);
  if (outAlpha <= 0) return;
  pixels[index] = Math.round((r * alpha + pixels[index] * destinationAlpha * (1 - alpha)) / outAlpha);
  pixels[index + 1] = Math.round((g * alpha + pixels[index + 1] * destinationAlpha * (1 - alpha)) / outAlpha);
  pixels[index + 2] = Math.round((b * alpha + pixels[index + 2] * destinationAlpha * (1 - alpha)) / outAlpha);
  pixels[index + 3] = Math.round(outAlpha * 255);
}

function fillShape(distanceFn, colorFn) {
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const distance = distanceFn(x + 0.5, y + 0.5);
      if (distance > 1) continue;
      const alpha = clamp(0.5 - distance, 0, 1);
      if (alpha <= 0) continue;
      blend((y * SIZE + x) * 4, colorFn(x, y, alpha));
    }
  }
}

const mix = (a, b, amount) => Math.round(a + (b - a) * amount);

// Background: soft teal rounded square with a gentle diagonal gradient.
fillShape(
  (x, y) => roundedRectDistance(x, y, SIZE / 2, SIZE / 2, SIZE / 2 - 20, SIZE / 2 - 20, 116),
  (x, y) => {
    const amount = clamp((x + y) / (SIZE * 2), 0, 1);
    return [mix(22, 10, amount), mix(160, 92, amount), mix(134, 73, amount), 1];
  }
);

// Soft light from the top-left corner.
fillShape(
  (x, y) => Math.hypot(x - 150, y - 120) - 210,
  () => [255, 255, 255, 0.1]
);

// Archive lid.
fillShape(
  (x, y) => roundedRectDistance(x, y, 256, 168, 128, 32, 18),
  () => [255, 255, 255, 0.98]
);

// Archive body.
fillShape(
  (x, y) => roundedRectDistance(x, y, 256, 286, 100, 86, 18),
  () => [255, 255, 255, 0.95]
);

// Zipper dashes.
for (let index = 0; index < 4; index += 1) {
  const centerY = 230 + index * 30;
  fillShape(
    (x, y) => roundedRectDistance(x, y, 256, centerY, 4.5, 10, 4.5),
    () => [13, 107, 87, 0.95]
  );
}

// Zipper pull.
fillShape(
  (x, y) => Math.hypot(x - 256, y - 352) - 12,
  () => [13, 107, 87, 0.95]
);
fillShape(
  (x, y) => Math.hypot(x - 256, y - 352) - 5,
  () => [255, 255, 255, 0.95]
);

// ---------- PNG encoding ----------

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function downsample(rgba, size, factor) {
  const outputSize = size / factor;
  const output = Buffer.alloc(outputSize * outputSize * 4);
  for (let y = 0; y < outputSize; y += 1) {
    for (let x = 0; x < outputSize; x += 1) {
      const totals = [0, 0, 0, 0];
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const index = ((y * factor + dy) * size + (x * factor + dx)) * 4;
          for (let channel = 0; channel < 4; channel += 1) totals[channel] += rgba[index + channel];
        }
      }
      const outputIndex = (y * outputSize + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        output[outputIndex + channel] = Math.round(totals[channel] / (factor * factor));
      }
    }
  }
  return output;
}

function encodeIco(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 0; // 256 px
  entry[1] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, png]);
}

const png512 = encodePng(SIZE, SIZE, pixels);
const png256 = encodePng(256, 256, downsample(pixels, SIZE, 2));

const buildDir = path.join(__dirname, '../build');
const assetsDir = path.join(__dirname, '../assets');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });

fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), encodeIco(png256));
fs.writeFileSync(path.join(assetsDir, 'icon.png'), png512);

console.log('Icon written to build/icon.png, build/icon.ico and assets/icon.png');
