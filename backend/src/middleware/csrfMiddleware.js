const env = require('../config/env');

/**
 * Mitigates CSRF on cookie-authenticated endpoints (/refresh, /logout) by validating
 * browser Origin/Referer headers against the strict CORS allowlist.
 * Non-browser clients without Origin/Referer headers remain allowed for API/mobile testing.
 */
function verifySameOrigin(req, res, next) {
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (originHeader) {
    const normalized = originHeader.replace(/\/+$/, '');
    if (!env.allowedOrigins.includes(normalized)) {
      res.status(403).json({
        success: false,
        message: 'Cross-origin request rejected.',
        errors: [],
      });
      return;
    }
    next();
    return;
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin.replace(/\/+$/, '');
      if (!env.allowedOrigins.includes(refOrigin)) {
        res.status(403).json({
          success: false,
          message: 'Cross-origin request rejected.',
          errors: [],
        });
        return;
      }
    } catch {
      res.status(403).json({
        success: false,
        message: 'Invalid request origin.',
        errors: [],
      });
      return;
    }
  }

  next();
}

module.exports = verifySameOrigin;
