const crypto = require('crypto');

/**
 * Attaches a unique request correlation ID (reusing incoming X-Request-Id if safe)
 * and echoes it back in X-Request-Id for audit logs and incident debugging.
 */
function correlationMiddleware(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const safeId =
    typeof incoming === 'string' && /^[A-Za-z0-9\-_]{8,64}$/.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID();
  req.correlationId = safeId;
  res.setHeader('X-Request-Id', safeId);
  next();
}

module.exports = correlationMiddleware;
