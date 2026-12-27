import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const COLORS = {
  background: [7, 9, 26, 255],
  purple: [124, 108, 240, 87],
  white: [244, 240, 255, 255],
  blue: [56, 189, 248, 255],
};

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function insideRoundedRect(px, py, x, y, width, height, radius) {
  const dx = Math.abs(px - (x + width / 2)) - (width / 2 - radius);
  const dy = Math.abs(py - (y + height / 2)) - (height / 2 - radius);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) <= radius;
}

function blendPixel(pixels, size, x, y, color) {
  const offset = (y * size + x) * 4;
  const alpha = color[3] / 255;
  const inverse = 1 - alpha;
  pixels[offset] = Math.round(color[0] * alpha + pixels[offset] * inverse);
  pixels[offset + 1] = Math.round(color[1] * alpha + pixels[offset + 1] * inverse);
  pixels[offset + 2] = Math.round(color[2] * alpha + pixels[offset + 2] * inverse);
  pixels[offset + 3] = 255;
}

function fillRoundedRect(pixels, size, x, y, width, height, radius, color) {
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(size, Math.ceil(x + width));
  const bottom = Math.min(size, Math.ceil(y + height));
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      if (insideRoundedRect(px + 0.5, py + 0.5, x, y, width, height, radius)) {
        blendPixel(pixels, size, px, py, color);
      }
    }
  }
}

export function createSolverIconPng(size) {
  if (!Number.isInteger(size) || size < 192) throw new Error("Icon size must be at least 192px.");
  const pixels = Buffer.alloc(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = COLORS.background[0];
    pixels[i + 1] = COLORS.background[1];
    pixels[i + 2] = COLORS.background[2];
    pixels[i + 3] = 255;
  }
  const scale = size / 512;
  const rect = (x, y, w, h, r, color) =>
    fillRoundedRect(pixels, size, x * scale, y * scale, w * scale, h * scale, r * scale, color);
  rect(64, 64, 384, 384, 112, COLORS.purple);
  rect(128, 192, 256, 56, 28, COLORS.white);
  rect(128, 275, 256, 56, 28, COLORS.blue);

  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    rows[rowOffset] = 0;
    pixels.copy(rows, rowOffset + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function generatePwaIcons(outputDir = join(process.cwd(), "public", "__grok")) {
  mkdirSync(outputDir, { recursive: true });
  for (const size of [192, 512]) {
    writeFileSync(join(outputDir, `icon-${size}.png`), createSolverIconPng(size));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generatePwaIcons();
}
