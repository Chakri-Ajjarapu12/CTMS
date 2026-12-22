/**
 * Pure-JavaScript ISO/IEC 18004 QR Code generator (Byte mode, Error Correction Level M).
 * Generates scannable QR matrices and crisp SVG strings with zero external dependencies.
 */

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(dataBytes, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(dataBytes.length + ecCount);
  res.set(dataBytes, 0);
  for (let i = 0; i < dataBytes.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return Array.from(res.slice(dataBytes.length));
}

// Version specs for EC Level M (Versions 1..6, supporting up to 106 UTF-8 bytes)
const VERSION_SPECS = [
  null,
  { size: 21, totalData: 16, blocks: [[16, 10]], align: [] },
  { size: 25, totalData: 28, blocks: [[28, 16]], align: [6, 18] },
  { size: 29, totalData: 44, blocks: [[44, 26]], align: [6, 22] },
  { size: 33, totalData: 64, blocks: [[32, 18], [32, 18]], align: [6, 26] },
  { size: 37, totalData: 86, blocks: [[43, 24], [43, 24]], align: [6, 30] },
  { size: 41, totalData: 108, blocks: [[27, 16], [27, 16], [27, 16], [27, 16]], align: [6, 34] },
];

// Format info strings for EC Level M (00) + mask 0..7, BCH(15,5) + XOR 0x5412
const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b,
  0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

function selectVersion(byteLength) {
  for (let v = 1; v < VERSION_SPECS.length; v += 1) {
    // 4-bit mode + 8-bit length + byteLength*8 + up to 4-bit terminator -> 2 + byteLength bytes
    if (2 + byteLength <= VERSION_SPECS[v].totalData) return v;
  }
  throw new Error('Payload exceeds QR capacity for Version 6.');
}

function encodeCodewords(text, version) {
  const spec = VERSION_SPECS[version];
  const bytes = Buffer.from(String(text), 'utf8');
  const bits = [];

  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxDataBits = spec.totalData * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) val = (val << 1) | bits[i + j];
    data.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (data.length < spec.totalData) {
    data.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  // Split into blocks and compute EC
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [dataCount, ecCount] of spec.blocks) {
    const block = data.slice(offset, offset + dataCount);
    offset += dataCount;
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEc(block, ecCount));
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const b of dataBlocks) {
      if (i < b.length) finalBytes.push(b[i]);
    }
  }
  const maxEcLen = Math.max(...ecBlocks.map((b) => b.length));
  for (let i = 0; i < maxEcLen; i += 1) {
    for (const b of ecBlocks) {
      if (i < b.length) finalBytes.push(b[i]);
    }
  }

  return finalBytes;
}

function createMatrix(version) {
  const size = VERSION_SPECS[version].size;
  const modules = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setModule = (r, c, val, isReserved = true) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = val ? 1 : 0;
    if (isReserved) reserved[r][c] = 1;
  };

  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          setModule(rr, cc, 0);
        } else {
          const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setModule(rr, cc, onBorder || inCenter ? 1 : 0);
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  const align = VERSION_SPECS[version].align;
  for (const r of align) {
    for (const c of align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const onEdge = Math.abs(dr) === 2 || Math.abs(dc) === 2;
          const center = dr === 0 && dc === 0;
          setModule(r + dr, c + dc, onEdge || center ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (!reserved[6][i]) setModule(6, i, i % 2 === 0 ? 1 : 0);
    if (!reserved[i][6]) setModule(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Dark module & reserve format info areas
  setModule(size - 8, 8, 1);
  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    if (!reserved[8][size - 1 - i]) reserved[8][size - 1 - i] = 1;
    if (!reserved[size - 1 - i][8]) reserved[size - 1 - i][8] = 1;
  }

  return { size, modules, reserved };
}

function placeDataBits(matrix, codewords) {
  const { size, modules, reserved } = matrix;
  const bits = [];
  for (const byte of codewords) {
    for (let i = 7; i >= 0; i -= 1) bits.push((byte >> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (!reserved[row][c]) {
          modules[row][c] = bitIdx < bits.length ? bits[bitIdx] : 0;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }
}

function maskCondition(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMaskAndFormat(baseMatrix, maskId) {
  const { size, modules, reserved } = baseMatrix;
  const out = modules.map((row) => Int8Array.from(row));

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!reserved[r][c] && maskCondition(maskId, r, c)) {
        out[r][c] ^= 1;
      }
    }
  }

  const format = FORMAT_INFO_M[maskId];
  for (let i = 0; i <= 5; i += 1) {
    const bit = (format >> i) & 1;
    out[8][i] = bit;
    out[size - 1 - i][8] = bit;
  }
  out[8][7] = (format >> 6) & 1;
  out[size - 7][8] = (format >> 6) & 1;
  out[8][8] = (format >> 7) & 1;
  out[8][size - 8] = (format >> 7) & 1;
  out[7][8] = (format >> 8) & 1;
  out[8][size - 7] = (format >> 8) & 1;
  for (let i = 9; i <= 14; i += 1) {
    const bit = (format >> i) & 1;
    out[14 - i][8] = bit;
    out[8][size - 15 + i] = bit;
  }

  return out;
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;

  // Rule 1: 5+ consecutive same color in row/col
  for (let r = 0; r < n; r += 1) {
    let runRow = 1;
    let runCol = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) runRow += 1;
      else {
        if (runRow >= 5) score += 3 + (runRow - 5);
        runRow = 1;
      }
      if (grid[c][r] === grid[c - 1][r]) runCol += 1;
      else {
        if (runCol >= 5) score += 3 + (runCol - 5);
        runCol = 1;
      }
    }
    if (runRow >= 5) score += 3 + (runRow - 5);
    if (runCol >= 5) score += 3 + (runCol - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 4: dark ratio
  let dark = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) dark += grid[r][c];
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

function generateQrMatrix(text) {
  const bytes = Buffer.from(String(text), 'utf8');
  const version = selectVersion(bytes.length);
  const codewords = encodeCodewords(text, version);
  const matrix = createMatrix(version);
  placeDataBits(matrix, codewords);

  let bestGrid = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = applyMaskAndFormat(matrix, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }
  return bestGrid.map((row) => Array.from(row));
}

function generateQrSvg(text, { sizePx = 180, margin = 2, darkColor = '#12366B', lightColor = '#FFFFFF' } = {}) {
  const grid = generateQrMatrix(text);
  const n = grid.length;
  const total = n + margin * 2;
  const rects = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1" fill="${darkColor}"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Transport pass QR code"><rect width="${total}" height="${total}" fill="${lightColor}"/>${rects.join('')}</svg>`;
}

module.exports = {
  generateQrMatrix,
  generateQrSvg,
};
