const rateLimit = require('express-rate-limit');

function buildLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message,
      errors: [],
    },
  });
}

const apiRateLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Too many requests from this IP. Please slow down and try again shortly.',
});

const loginRateLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts. Please wait 15 minutes and try again.',
});

const registerRateLimiter = buildLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'Too many registration requests from this IP. Please try again later.',
});

const recoveryRateLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password recovery or verification requests. Please try again later.',
});

const refreshRateLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many token refresh requests. Please try again later.',
});

const gpsLocationRateLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many GPS location updates submitted. Please slow down your update interval.',
});

const sensitiveActionRateLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many verification or export requests. Please wait a minute and try again.',
});

module.exports = {
  apiRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  recoveryRateLimiter,
  refreshRateLimiter,
  gpsLocationRateLimiter,
  sensitiveActionRateLimiter,
};
