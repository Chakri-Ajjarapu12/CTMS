const env = require('../config/env');
const authService = require('../services/authService');
const {
  buildRefreshCookieOptions,
  buildClearRefreshCookieOptions,
} = require('../utils/tokenUtils');

function isMobileClient(req) {
  return String(req.headers['x-client-type'] || '').toLowerCase() === 'mobile';
}

function extractRefreshToken(req) {
  const fromCookie = req.cookies && req.cookies[env.auth.cookieName];
  if (fromCookie) {
    return fromCookie;
  }
  if (isMobileClient(req) && req.body && typeof req.body.refresh_token === 'string') {
    return req.body.refresh_token.trim();
  }
  return null;
}

/**
 * POST /api/auth/register
 */
async function register(req, res, next) {
  try {
    const result = await authService.registerUser(req.body);

    const message = result.verificationEmailSent
      ? 'Registration successful. Please check your email to verify your account.'
      : 'Registration successful. Account created, but email delivery is currently not configured on the server.';

    res.status(201).json({
      success: true,
      message,
      data: {
        user: result.user,
        verification_email_sent: result.verificationEmailSent,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const result = await authService.loginUser({
      email: req.body.email,
      password: req.body.password,
      rememberMe: Boolean(req.body.remember_me),
    });

    const data = {
      user: result.user,
      access_token: result.accessToken,
    };

    if (isMobileClient(req)) {
      data.refresh_token = result.refreshToken;
    } else {
      res.cookie(
        env.auth.cookieName,
        result.refreshToken,
        buildRefreshCookieOptions({
          rememberMe: result.rememberMe,
          expiresAt: result.refreshExpiresAt,
        })
      );
    }

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/refresh
 */
async function refresh(req, res, next) {
  try {
    const rawRefreshToken = extractRefreshToken(req);
    const result = await authService.refreshSession(rawRefreshToken);

    const data = {
      user: result.user,
      access_token: result.accessToken,
    };

    if (isMobileClient(req)) {
      data.refresh_token = result.refreshToken;
    } else {
      res.cookie(
        env.auth.cookieName,
        result.refreshToken,
        buildRefreshCookieOptions({
          rememberMe: result.rememberMe,
          expiresAt: result.refreshExpiresAt,
        })
      );
    }

    res.status(200).json({
      success: true,
      message: 'Session refreshed successfully',
      data,
    });
  } catch (error) {
    res.clearCookie(env.auth.cookieName, buildClearRefreshCookieOptions());
    next(error);
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    const rawRefreshToken = extractRefreshToken(req);
    await authService.logoutSession(rawRefreshToken);
    res.clearCookie(env.auth.cookieName, buildClearRefreshCookieOptions());

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
      data: null,
    });
  } catch (error) {
    res.clearCookie(env.auth.cookieName, buildClearRefreshCookieOptions());
    next(error);
  }
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res, next) {
  try {
    const user = await authService.getCurrentUser(req.user.id);
    res.status(200).json({
      success: true,
      message: 'User profile retrieved',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/forgot-password
 */
async function forgotPassword(req, res, next) {
  try {
    await authService.requestPasswordReset(req.body.email);
    res.status(200).json({
      success: true,
      message:
        'If an account with that email exists, a password reset link has been prepared.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/reset-password
 */
async function resetPassword(req, res, next) {
  try {
    await authService.resetPassword({
      token: req.body.token,
      password: req.body.password,
    });
    res.clearCookie(env.auth.cookieName, buildClearRefreshCookieOptions());

    res.status(200).json({
      success: true,
      message: 'Password reset successful. Please sign in with your new password.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/verify-email and GET /api/auth/verify-email?token=...
 */
async function verifyEmail(req, res, next) {
  try {
    const rawToken = req.method === 'GET' ? req.query.token : req.body.token;
    await authService.verifyEmailToken(rawToken);

    res.status(200).json({
      success: true,
      message: 'Email verified successfully. You can now sign in.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/resend-verification
 */
async function resendVerification(req, res, next) {
  try {
    const result = await authService.resendVerificationEmail(req.body.email);

    const message =
      result.configured === false
        ? 'Email delivery is not configured on this server. Contact the administrator or check server dev logs.'
        : 'If an unverified account matches that email, a new verification link has been sent.';

    res.status(200).json({
      success: true,
      message,
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
};
