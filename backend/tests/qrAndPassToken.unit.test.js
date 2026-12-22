const assert = require('assert');
const {
  generatePassVerificationToken,
  hashPassToken,
  encryptPassToken,
  decryptPassToken,
} = require('../src/utils/passTokenUtils');
const { generateQrMatrix, generateQrSvg } = require('../src/utils/qrCodeGenerator');

function runUnitTests() {
  // 1. Token generation & hashing
  const t1 = generatePassVerificationToken();
  const t2 = generatePassVerificationToken();
  assert.ok(t1.startsWith('CTMS-'), 'Pass token should start with CTMS-');
  assert.notStrictEqual(t1, t2, 'Pass tokens must be unique');
  assert.strictEqual(hashPassToken(t1), hashPassToken(t1), 'Token hashing must be deterministic');
  assert.strictEqual(hashPassToken(t1).length, 64, 'SHA-256 hex digest must be 64 chars');

  // 2. Token encryption/decryption roundtrip
  const cipher = encryptPassToken(t1);
  assert.ok(!cipher.includes(t1), 'Ciphertext must not expose raw token');
  assert.strictEqual(decryptPassToken(cipher), t1, 'Decryption must recover original token');
  assert.strictEqual(decryptPassToken('invalid.cipher'), null, 'Malformed ciphertext returns null');

  // 3. QR Matrix & SVG generation
  const matrix = generateQrMatrix(t1);
  assert.ok(Array.isArray(matrix) && matrix.length >= 21, 'QR matrix must be at least 21x21');
  assert.strictEqual(matrix.length, matrix[0].length, 'QR matrix must be square');
  const svg = generateQrSvg(t1, { sizePx: 180 });
  assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'), 'QR SVG output must be valid SVG markup');
  assert.ok(!svg.includes(t1), 'QR SVG must encode modules rather than plaintext token text');

  console.log('[PASS] All pass token and QR code unit tests passed.');
}

runUnitTests();
