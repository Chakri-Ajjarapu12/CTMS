const env = require('../config/env');
const logger = require('../utils/logger');

/**
 * Centralized Express error-handling middleware.
 * Maps low-level PostgreSQL syntax/constraint codes safely and never leaks
 * internal credentials, SQL details, or stack traces in HTTP error responses.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({
      success: false,
      message: 'Invalid JSON payload in request body.',
      errors: [],
      correlation_id: req.correlationId || null,
    });
    return;
  }

  let statusCode = Number.isInteger(err.statusCode)
    ? err.statusCode
    : Number.isInteger(err.status)
      ? err.status
      : 500;

  let clientSafeMessage = null;
  if (!err.statusCode && err.code) {
    if (err.code === '22P02') {
      statusCode = 400;
      clientSafeMessage = 'Invalid identifier or parameter format.';
    } else if (err.code === '23505') {
      statusCode = 409;
      clientSafeMessage = 'A conflicting record already exists.';
    } else if (err.code === '23503') {
      statusCode = 400;
      clientSafeMessage = 'Referenced record does not exist or is in use.';
    }
  }

  const isClientError = statusCode >= 400 && statusCode < 500;
  const message =
    clientSafeMessage ||
    (isClientError ? err.message : 'An unexpected internal server error occurred.');

  logger.error('Request error handled.', {
    correlationId: req.correlationId || null,
    method: req.method,
    path: req.originalUrl,
    statusCode,
    message: err.message,
    ...(!env.isProduction && !isClientError && err.stack ? { stack: err.stack } : {}),
  });

  res.status(statusCode).json({
    success: false,
    message,
    errors: isClientError && Array.isArray(err.errors) ? err.errors : [],
    correlation_id: req.correlationId || null,
  });
}

module.exports = errorHandler;
