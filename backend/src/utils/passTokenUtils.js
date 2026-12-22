const crypto = require('crypto');
const env = require('../config/env');

function getEncryptionKey() {
  const secret = (env.security?.passTokenSecret || process.env.PASS_TOKEN_SECRET || env.auth.jwtAccessSecret || '').trim();
  return crypto.createHash('sha256').update(`ctms-pass-key:${secret}`).digest();
}

/**
 * Generates a high-entropy, non-guessable pass verification token (contains zero PII).
 * 28 random bytes encoded in base64url = 38 chars (~224 bits entropy).
 */
function generatePassVerificationToken() {
  return `CTMS-${crypto.randomBytes(28).toString('base64url')}`;
}

/**
 * SHA-256 hex digest stored in transport_passes.verification_token_hash for verification lookups.
 */
function hashPassToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

/**
 * Encrypts a raw pass token with AES-256-GCM so authorized pass holders can re-display
 * their QR code across sessions without storing plaintext tokens in PostgreSQL.
 */
function encryptPassToken(rawToken) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(rawToken), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts a stored AES-256-GCM encrypted pass token for authorized pass rendering.
 */
function decryptPassToken(ciphertext) {
  if (!ciphertext || typeof ciphertext !== 'string') return null;
  const parts = ciphertext.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = {
  generatePassVerificationToken,
  hashPassToken,
  encryptPassToken,
  decryptPassToken,
};
