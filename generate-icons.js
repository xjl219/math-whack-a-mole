const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Pure Node.js uncompressed / deflated PNG generator
function createPng(width, height, drawFn) {
  const rowSize = width * 4;
  const rawData = Buffer.alloc((rowSize + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (rowSize + 1);
    rawData[rowOffset] = 0; // Filter type 0 (None)
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = drawFn(x, y, width, height);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);

  // PNG Header
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // Bit depth
  ihdrData[9] = 6; // RGBA color type
  ihdrData[10] = 0; // Compression method
  ihdrData[11] = 0; // Filter method
  ihdrData[12] = 0; // Interlace method
  const ihdrChunk = createChunk('IHDR', ihdrData);

  // IDAT chunk
  const idatChunk = createChunk('IDAT', compressed);

  // IEND chunk
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function crc32(buf) {
  let crc = 0 ^ (-1);
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xFF];
  }
  return (crc ^ (-1)) >>> 0;
}

const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
  }
  crcTable[n] = c;
}

function createChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const toCrc = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(toCrc), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Drawing algorithm for high-res App Icon
function drawMoleIcon(x, y, w, h) {
  const nx = (x / w) * 2 - 1; // -1 to 1
  const ny = (y / h) * 2 - 1; // -1 to 1

  // Rounded app icon border
  const cornerR = 0.22;
  const dx = Math.max(Math.abs(nx) - (1 - cornerR), 0);
  const dy = Math.max(Math.abs(ny) - (1 - cornerR), 0);
  const cornerDist = Math.sqrt(dx * dx + dy * dy);
  if (cornerDist > cornerR) {
    return [0, 0, 0, 0]; // Transparent outside icon corner
  }

  // Background Gradient (Sky to Grass: Sky Blue -> Amber -> Green)
  const gradT = (ny + 1) / 2; // 0 to 1
  let bgR = Math.round(79 * (1 - gradT) + 67 * gradT);
  let bgG = Math.round(195 * (1 - gradT) + 160 * gradT);
  let bgB = Math.round(247 * (1 - gradT) + 71 * gradT);

  // Mole Head (Ellipse at center: nx, ny + 0.15)
  const headX = nx;
  const headY = (ny - 0.05) / 0.75;
  const headDist = Math.sqrt(headX * headX + headY * headY);

  // Mole Ears (Left: -0.45, -0.28; Right: 0.45, -0.28)
  const leftEarDist = Math.sqrt(Math.pow(nx + 0.45, 2) + Math.pow(ny + 0.28, 2));
  const rightEarDist = Math.sqrt(Math.pow(nx - 0.45, 2) + Math.pow(ny + 0.28, 2));

  // Crown (Top: ny between -0.75 and -0.45, nx between -0.35 and 0.35)
  const inCrown = ny < -0.45 && ny > -0.78 && Math.abs(nx) < 0.38;

  // Crown
  if (inCrown) {
    return [255, 214, 0, 255]; // Golden Crown
  }

  // Left Ear Outer & Inner
  if (leftEarDist < 0.22) {
    if (leftEarDist < 0.13) return [255, 171, 145, 255]; // Inner pink
    return [93, 47, 22, 255]; // Outer brown
  }
  // Right Ear Outer & Inner
  if (rightEarDist < 0.22) {
    if (rightEarDist < 0.13) return [255, 171, 145, 255];
    return [93, 47, 22, 255];
  }

  // Mole Head
  if (headDist < 0.58) {
    // Cheeks blush
    const leftCheek = Math.sqrt(Math.pow(nx + 0.32, 2) + Math.pow(ny - 0.08, 2));
    const rightCheek = Math.sqrt(Math.pow(nx - 0.32, 2) + Math.pow(ny - 0.08, 2));
    if (leftCheek < 0.11 || rightCheek < 0.11) {
      return [255, 138, 128, 255]; // Pink blush
    }

    // Eyes
    const leftEye = Math.sqrt(Math.pow(nx + 0.2, 2) + Math.pow((ny + 0.08) / 1.2, 2));
    const rightEye = Math.sqrt(Math.pow(nx - 0.2, 2) + Math.pow((ny + 0.08) / 1.2, 2));
    if (leftEye < 0.07 || rightEye < 0.07) {
      if (leftEye < 0.025 || rightEye < 0.025) return [255, 255, 255, 255]; // Eye sparkle
      return [33, 33, 33, 255]; // Dark pupil
    }

    // Snout / Nose
    const noseDist = Math.sqrt(Math.pow(nx, 2) + Math.pow((ny - 0.05) / 0.8, 2));
    if (noseDist < 0.09) {
      return [255, 112, 67, 255]; // Orange nose
    }

    // Snout Belly
    const snoutDist = Math.sqrt(Math.pow(nx, 2) + Math.pow((ny - 0.28) / 0.8, 2));
    if (snoutDist < 0.35) {
      return [255, 224, 178, 255]; // Light beige belly
    }

    // Mole fur
    return [122, 65, 32, 255];
  }

  // Ground hole
  if (ny > 0.62) {
    return [62, 39, 35, 255]; // Dark soil
  }

  return [bgR, bgG, bgB, 255];
}

const dir = path.join(__dirname);
fs.writeFileSync(path.join(dir, 'icon-192.png'), createPng(192, 192, drawMoleIcon));
fs.writeFileSync(path.join(dir, 'icon-512.png'), createPng(512, 512, drawMoleIcon));
console.log('✅ icon-192.png and icon-512.png generated successfully!');
