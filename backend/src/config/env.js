const path = require('path');
const dotenv = require('dotenv');

// Load backend/.env regardless of the working directory used to launch Node.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DURATION_PATTERN = /^\d+[smhd]$/i;
const KNOWN_INSECURE_DEFAULTS = new Set([
  'changeme',
  'secret',
  'password',
  'default',
  'ctms-secret',
  'ctms_local_dev',
  'your-secret-here',
  'change-me',
]);

function isInsecureSecret(secret) {
  const lower = String(secret || '').trim().toLowerCase();
  if (!lower) return true;
  if (KNOWN_INSECURE_DEFAULTS.has(lower)) return true;
  if (lower.includes('ctms-local-development-secret') || lower.includes('change-before-production')) {
    return true;
  }
  if (/^(.)\1+$/.test(lower)) return true;
  return false;
}

/**
 * Parses a positive integer environment variable within a given range.
 */
function parseIntInRange(rawValue, defaultValue, min, max, label) {
  const value =
    rawValue === undefined || rawValue === '' ? String(defaultValue) : String(rawValue).trim();
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || String(parsed) !== value || parsed < min || parsed > max) {
    throw new Error(`Invalid ${label} configuration. Expected an integer between ${min} and ${max}.`);
  }

  return parsed;
}

/**
 * Parses a boolean environment variable safely.
 */
function parseBoolean(rawValue, defaultValue, label = 'boolean') {
  if (rawValue === undefined || rawValue === '') {
    return defaultValue;
  }
  const normalized = String(rawValue).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  throw new Error(`Invalid ${label} configuration. Expected "true" or "false".`);
}

/**
 * Parses comma-separated allowed frontend origins for CORS and validates each URL.
 */
function parseAllowedOrigins(rawValue, { isProduction, errors }) {
  const fallback = 'http://localhost:5173';
  const source = rawValue && String(rawValue).trim() ? String(rawValue) : fallback;

  const origins = source
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  for (const origin of origins) {
    if (origin === '*') {
      errors.push('FRONTEND_URL must not contain wildcard "*". Specify explicit allowed origins.');
      continue;
    }
    try {
      const parsed = new URL(origin);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.push(`FRONTEND_URL origin "${origin}" must use http or https.`);
      }
      if (isProduction && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
        errors.push('FRONTEND_URL cannot point to localhost/127.0.0.1 when NODE_ENV=production.');
      }
      if (isProduction && parsed.protocol !== 'https:') {
        errors.push(`FRONTEND_URL origin "${origin}" must use https:// in production.`);
      }
    } catch {
      errors.push(`Invalid FRONTEND_URL origin "${origin}". Expected a valid URL like https://ctms.example.edu.`);
    }
  }

  return origins;
}

/**
 * Validates required environment variables and returns a frozen configuration object.
 * Never logs or includes secret values in error messages.
 */
function loadAndValidateEnv(sourceEnv = process.env) {
  const errors = [];
  const warnings = [];

  const nodeEnv = (sourceEnv.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';
  const isDevelopment = nodeEnv === 'development';
  const isTest = nodeEnv === 'test';
  const databaseUrl = (sourceEnv.DATABASE_URL || '').trim();

  let port = 5000;
  try {
    port = parseIntInRange(sourceEnv.PORT, 5000, 1, 65535, 'PORT');
  } catch (err) {
    errors.push(err.message);
  }

  let dbPort = 5432;
  const dbHost = (sourceEnv.DB_HOST || '').trim();
  const dbName = (sourceEnv.DB_NAME || '').trim();
  const dbUser = (sourceEnv.DB_USER || '').trim();
  const dbPassword = sourceEnv.DB_PASSWORD !== undefined ? String(sourceEnv.DB_PASSWORD) : '';

  if (!databaseUrl) {
    if (!dbHost) errors.push('DB_HOST is required when DATABASE_URL is not set.');
    if (!dbName) errors.push('DB_NAME is required when DATABASE_URL is not set.');
    if (!dbUser) errors.push('DB_USER is required when DATABASE_URL is not set.');

    try {
      dbPort = parseIntInRange(sourceEnv.DB_PORT, 5432, 1, 65535, 'DB_PORT');
    } catch (err) {
      errors.push(err.message);
    }

    if (sourceEnv.DB_PORT === undefined || sourceEnv.DB_PORT === '') {
      warnings.push('DB_PORT is not set; defaulting to 5432.');
    }

    if (!dbPassword) {
      if (isProduction) {
        errors.push('DB_PASSWORD is required when NODE_ENV=production and DATABASE_URL is not set.');
      } else {
        warnings.push(
          'DB_PASSWORD is empty. If your PostgreSQL server requires password authentication, set DB_PASSWORD in backend/.env.'
        );
      }
    } else if (isProduction && isInsecureSecret(dbPassword)) {
      errors.push('DB_PASSWORD uses an insecure development default. Set a strong PostgreSQL password in production.');
    }
  } else if (isProduction && !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a valid PostgreSQL connection URI.');
  }

  let dbSsl = false;
  let dbSslRejectUnauthorized = true;
  try {
    dbSsl = parseBoolean(sourceEnv.DB_SSL, false, 'DB_SSL');
    dbSslRejectUnauthorized = parseBoolean(
      sourceEnv.DB_SSL_REJECT_UNAUTHORIZED,
      true,
      'DB_SSL_REJECT_UNAUTHORIZED'
    );
  } catch (err) {
    errors.push(err.message);
  }

  if (!sourceEnv.FRONTEND_URL || !String(sourceEnv.FRONTEND_URL).trim()) {
    if (isProduction) {
      errors.push('FRONTEND_URL must be explicitly set when NODE_ENV=production.');
    } else {
      warnings.push('FRONTEND_URL is not set; defaulting CORS allowed origin to http://localhost:5173.');
    }
  }
  const allowedOrigins = parseAllowedOrigins(sourceEnv.FRONTEND_URL, { isProduction, errors });
  const primaryFrontendUrl = allowedOrigins[0] || 'http://localhost:5173';

  // Authentication & Pass Security
  const jwtAccessSecret = (sourceEnv.JWT_ACCESS_SECRET || '').trim();
  if (!jwtAccessSecret) {
    errors.push(
      'JWT_ACCESS_SECRET is required. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    );
  } else if (isProduction && (jwtAccessSecret.length < 32 || isInsecureSecret(jwtAccessSecret))) {
    errors.push(
      'JWT_ACCESS_SECRET must be at least 32 characters and must not use an insecure or development-default value in production.'
    );
  } else if (jwtAccessSecret.length < 32) {
    warnings.push('JWT_ACCESS_SECRET is shorter than 32 characters. Use a stronger random secret.');
  }

  const jwtAccessExpiresIn = (sourceEnv.JWT_ACCESS_EXPIRES_IN || '15m').trim();
  const jwtRefreshExpiresIn = (sourceEnv.JWT_REFRESH_EXPIRES_IN || '7d').trim();
  if (!DURATION_PATTERN.test(jwtAccessExpiresIn)) {
    errors.push('JWT_ACCESS_EXPIRES_IN must be a valid duration string (e.g., 15m, 1h).');
  }
  if (!DURATION_PATTERN.test(jwtRefreshExpiresIn)) {
    errors.push('JWT_REFRESH_EXPIRES_IN must be a valid duration string (e.g., 7d, 24h).');
  }

  const passTokenSecret = (sourceEnv.PASS_TOKEN_SECRET || '').trim();
  if (isProduction) {
    if (!passTokenSecret || passTokenSecret.length < 32 || isInsecureSecret(passTokenSecret)) {
      errors.push(
        'PASS_TOKEN_SECRET (at least 32 random characters) is required when NODE_ENV=production.'
      );
    } else if (jwtAccessSecret && passTokenSecret === jwtAccessSecret) {
      errors.push('PASS_TOKEN_SECRET must be distinct from JWT_ACCESS_SECRET in production.');
    }
  } else if (!passTokenSecret) {
    warnings.push('PASS_TOKEN_SECRET is not set; falling back to JWT_ACCESS_SECRET in non-production.');
  }

  let bcryptSaltRounds = 12;
  try {
    bcryptSaltRounds = parseIntInRange(sourceEnv.BCRYPT_SALT_ROUNDS, 12, 10, 15, 'BCRYPT_SALT_ROUNDS');
  } catch (err) {
    errors.push(err.message);
  }

  let cookieSecure = isProduction;
  try {
    cookieSecure = parseBoolean(sourceEnv.COOKIE_SECURE, isProduction, 'COOKIE_SECURE');
  } catch (err) {
    errors.push(err.message);
  }
  if (isProduction && !cookieSecure) {
    errors.push('COOKIE_SECURE must be true when NODE_ENV=production.');
  }

  const cookieSameSite = (sourceEnv.COOKIE_SAME_SITE || 'lax').trim().toLowerCase();
  if (!['lax', 'strict', 'none'].includes(cookieSameSite)) {
    errors.push('COOKIE_SAME_SITE must be one of "lax", "strict", or "none".');
  }
  if (cookieSameSite === 'none' && !cookieSecure) {
    errors.push('COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none".');
  }

  let requireEmailVerification = isProduction;
  try {
    requireEmailVerification = parseBoolean(
      sourceEnv.REQUIRE_EMAIL_VERIFICATION,
      isProduction,
      'REQUIRE_EMAIL_VERIFICATION'
    );
  } catch (err) {
    errors.push(err.message);
  }

  // SMTP configuration (optional until email delivery is enabled)
  const smtpHost = (sourceEnv.SMTP_HOST || '').trim();
  const smtpUser = (sourceEnv.SMTP_USER || '').trim();
  const smtpPassword = sourceEnv.SMTP_PASSWORD !== undefined ? String(sourceEnv.SMTP_PASSWORD) : '';
  const smtpFrom = (sourceEnv.SMTP_FROM || '').trim();
  let smtpPort = 587;
  try {
    smtpPort = parseIntInRange(sourceEnv.SMTP_PORT, 587, 1, 65535, 'SMTP_PORT');
  } catch (err) {
    errors.push(err.message);
  }

  const smtpConfigured = Boolean(smtpHost && smtpFrom);
  if (!smtpConfigured) {
    warnings.push(
      'SMTP is not fully configured (SMTP_HOST and SMTP_FROM required). Email delivery will report unconfigured status.'
    );
  }

  if (errors.length > 0) {
    const details = errors.map((item) => `  - ${item}`).join('\n');
    throw new Error(
      `Environment validation failed. Configure backend/.env (see backend/.env.example):\n${details}`
    );
  }

  const config = {
    nodeEnv,
    isProduction,
    isDevelopment,
    isTest,
    port,
    databaseUrl,
    db: Object.freeze({
      host: dbHost || 'localhost',
      port: dbPort,
      database: dbName || 'ctms_db',
      user: dbUser || 'postgres',
      password: dbPassword,
      ssl: dbSsl,
      sslRejectUnauthorized: dbSslRejectUnauthorized,
    }),
    allowedOrigins,
    primaryFrontendUrl,
    auth: Object.freeze({
      jwtAccessSecret,
      jwtAccessExpiresIn,
      jwtRefreshExpiresIn,
      bcryptSaltRounds,
      cookieSecure,
      cookieSameSite,
      cookieName: 'ctms_refresh_token',
      requireEmailVerification,
      resetTokenTtlMinutes: 30,
      emailVerificationTtlHours: 24,
    }),
    security: Object.freeze({
      passTokenSecret,
      fcmConfigured: Boolean((sourceEnv.FCM_SERVER_KEY || '').trim()),
      googleMapsServerConfigured: Boolean((sourceEnv.GOOGLE_MAPS_API_KEY || '').trim()),
    }),
    smtp: Object.freeze({
      configured: smtpConfigured,
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      password: smtpPassword,
      from: smtpFrom,
    }),
    warnings: Object.freeze(warnings),
  };

  Object.defineProperty(config, 'loadAndValidateEnv', {
    value: loadAndValidateEnv,
    enumerable: false,
  });

  return Object.freeze(config);
}

const env = loadAndValidateEnv(process.env);

module.exports = env;
