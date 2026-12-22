const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/**
 * Parses a duration string like "15m", "24h", or "7d" into milliseconds.
 */
function parseDurationToMs(durationString, fallbackMs) {
  const match = String(durationString || '')
    .trim()
    .match(/^(\d+)([smhd])$/i);

  if (!match) {
    return fallbackMs;
  }

  const amount = Number.parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  return amount * DURATION_UNITS_MS[unit];
}

/**
 * Generates a cryptographically secure random opaque token.
 */
function generateOpaqueToken() {
  return crypto.randomBytes(48).toString('base64url');
}

/**
 * Generates a SHA-256 hex digest for storing high-entropy opaque tokens safely in PostgreSQL.
 */
function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

/**
 * Signs a short-lived HS256 JWT access token with minimal non-sensitive claims.
 */
function signAccessToken({ userId, role }) {
  const jti = crypto.randomUUID();

  return jwt.sign(
    {
      sub: userId,
      role,
      jti,
    },
    env.auth.jwtAccessSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.auth.jwtAccessExpiresIn,
      issuer: 'ctms-api',
      audience: 'ctms-clients',
    }
  );
}

/**
 * Verifies a JWT access token signature, algorithm, issuer, audience, and expiration.
 */
function verifyAccessToken(token) {
  return jwt.verify(token, env.auth.jwtAccessSecret, {
    algorithms: ['HS256'],
    issuer: 'ctms-api',
    audience: 'ctms-clients',
  });
}

/**
 * Calculates refresh token expiration timestamp respecting rememberMe semantics.
 */
function getRefreshTokenExpiryDate(rememberMe) {
  const longMs = parseDurationToMs(env.auth.jwtRefreshExpiresIn, 7 * DURATION_UNITS_MS.d);
  const shortMs = Math.min(longMs, 24 * DURATION_UNITS_MS.h);
  const ttlMs = rememberMe ? longMs : shortMs;
  return new Date(Date.now() + ttlMs);
}

/**
 * Builds cookie attributes for the HttpOnly refresh token cookie.
 */
function buildRefreshCookieOptions({ rememberMe, expiresAt } = {}) {
  const options = {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: env.auth.cookieSameSite,
    path: '/api/auth',
  };

  if (rememberMe && expiresAt) {
    options.maxAge = Math.max(0, expiresAt.getTime() - Date.now());
  }

  return options;
}

/**
 * Builds matching cookie options for clearing the refresh token cookie on logout.
 */
function buildClearRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: env.auth.cookieSameSite,
    path: '/api/auth',
  };
}

module.exports = {
  parseDurationToMs,
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
  getRefreshTokenExpiryDate,
  buildRefreshCookieOptions,
  buildClearRefreshCookieOptions,
};
