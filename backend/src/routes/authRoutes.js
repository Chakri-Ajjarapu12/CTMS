const express = require('express');
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const verifySameOrigin = require('../middleware/csrfMiddleware');
const {
  loginRateLimiter,
  registerRateLimiter,
  recoveryRateLimiter,
  refreshRateLimiter,
} = require('../middleware/rateLimitMiddleware');
const {
  handleValidationErrors,
  registerValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyEmailBodyValidation,
  verifyEmailQueryValidation,
  resendVerificationValidation,
} = require('../utils/validationUtils');

const router = express.Router();

// Public authentication routes
router.post(
  '/register',
  registerRateLimiter,
  registerValidation,
  handleValidationErrors,
  authController.register
);

router.post(
  '/login',
  loginRateLimiter,
  loginValidation,
  handleValidationErrors,
  authController.login
);

router.post('/refresh', refreshRateLimiter, verifySameOrigin, authController.refresh);

router.post('/logout', verifySameOrigin, authController.logout);

router.post(
  '/forgot-password',
  recoveryRateLimiter,
  forgotPasswordValidation,
  handleValidationErrors,
  authController.forgotPassword
);

router.post(
  '/reset-password',
  recoveryRateLimiter,
  resetPasswordValidation,
  handleValidationErrors,
  authController.resetPassword
);

router.post(
  '/verify-email',
  recoveryRateLimiter,
  verifyEmailBodyValidation,
  handleValidationErrors,
  authController.verifyEmail
);

router.get(
  '/verify-email',
  recoveryRateLimiter,
  verifyEmailQueryValidation,
  handleValidationErrors,
  authController.verifyEmail
);

router.post(
  '/resend-verification',
  recoveryRateLimiter,
  resendVerificationValidation,
  handleValidationErrors,
  authController.resendVerification
);

// Authenticated profile route
router.get('/me', authenticate, authController.getMe);

// Role-verification endpoints (demonstrates independent backend RBAC enforcement)
router.get('/roles/admin-check', authenticate, authorizeRoles('ADMIN'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Admin authorization verified',
    data: { user_id: req.user.id, role: req.user.role },
  });
});

router.get('/roles/staff-check', authenticate, authorizeRoles('ADMIN', 'STAFF'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Admin/Staff authorization verified',
    data: { user_id: req.user.id, role: req.user.role },
  });
});

router.get('/roles/student-check', authenticate, authorizeRoles('STUDENT'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Student authorization verified',
    data: { user_id: req.user.id, role: req.user.role },
  });
});

router.get('/roles/driver-check', authenticate, authorizeRoles('DRIVER'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Driver authorization verified',
    data: { user_id: req.user.id, role: req.user.role },
  });
});

module.exports = router;
