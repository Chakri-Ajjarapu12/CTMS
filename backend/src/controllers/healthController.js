const { getHealthStatus, getReadinessStatus } = require('../services/healthService');

/**
 * GET /api
 */
function getApiWelcome(_req, res) {
  res.status(200).json({
    success: true,
    message: 'Welcome to CTMS API',
  });
}

/**
 * GET /api/health
 */
async function getHealth(_req, res, next) {
  try {
    const result = await getHealthStatus();
    res.status(result.httpStatus).json(result.payload);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/health/ready
 */
async function getReady(_req, res, next) {
  try {
    const result = await getReadinessStatus();
    res.status(result.httpStatus).json(result.payload);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getApiWelcome,
  getHealth,
  getReady,
};
