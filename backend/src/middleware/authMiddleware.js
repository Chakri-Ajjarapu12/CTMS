const { query } = require('../config/database');
const { verifyAccessToken } = require('../utils/tokenUtils');

/**
 * Extracts and verifies a Bearer JWT access token, confirms the user is still active
 * in PostgreSQL, and attaches req.user ({ id, role, email, full_name, is_verified }).
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    res.status(401).json({
      success: false,
      message: 'Authentication required. Please provide a valid access token.',
      errors: [],
    });
    return;
  }

  let payload;
  try {
    payload = verifyAccessToken(match[1].trim());
  } catch (error) {
    const isExpired = error.name === 'TokenExpiredError';
    res.status(401).json({
      success: false,
      message: isExpired
        ? 'Access token has expired. Please refresh your session.'
        : 'Invalid access token.',
      errors: [],
    });
    return;
  }

  if (!payload.sub || !payload.role) {
    res.status(401).json({
      success: false,
      message: 'Invalid token claims.',
      errors: [],
    });
    return;
  }

  try {
    const userRes = await query(
      `
      SELECT u.id, u.full_name, u.email, u.is_active, u.account_status, u.is_verified, r.role_name
      FROM users u
      INNER JOIN roles r ON r.id = u.role_id
      WHERE u.id = $1
      LIMIT 1
      `,
      [payload.sub]
    );

    if (userRes.rowCount === 0) {
      res.status(401).json({
        success: false,
        message: 'Authenticated account no longer exists.',
        errors: [],
      });
      return;
    }

    const user = userRes.rows[0];
    if (user.account_status === 'SUSPENDED') {
      res.status(403).json({
        success: false,
        message: 'Your account has been suspended. Contact the transport administrator.',
        errors: [],
      });
      return;
    }

    if (!user.is_active || (user.account_status && user.account_status !== 'ACTIVE')) {
      res.status(403).json({
        success: false,
        message: 'Your account has been deactivated.',
        errors: [],
      });
      return;
    }

    req.user = {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role_name,
      account_status: user.account_status || 'ACTIVE',
      is_verified: user.is_verified,
      token_jti: payload.jti,
    };

    next();
  } catch (error) {
    next(error);
  }
}

module.exports = authenticate;
