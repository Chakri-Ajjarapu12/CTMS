const { body, query, validationResult } = require('express-validator');

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{10,18}$/;

/**
 * Formats express-validator failures into the standard CTMS error envelope.
 */
function handleValidationErrors(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    next();
    return;
  }

  const errors = result.array({ onlyFirstError: true }).map((err) => ({
    field: err.path || err.param || 'request',
    message: err.msg,
  }));

  res.status(400).json({
    success: false,
    message: 'Validation failed. Please review the highlighted fields.',
    errors,
  });
}

const registerValidation = [
  body('full_name')
    .trim()
    .isLength({ min: 2, max: 150 })
    .withMessage('Full name must be between 2 and 150 characters.'),

  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),

  body('phone')
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('Please provide a valid phone number (10 to 15 digits).'),

  body('password')
    .isString()
    .matches(STRONG_PASSWORD_REGEX)
    .withMessage(
      'Password must be 8–128 characters and include uppercase, lowercase, number, and special character.'
    ),

  body('confirm_password')
    .isString()
    .custom((value, { req }) => value === req.body.password)
    .withMessage('Confirm password must match password.'),

  body('role')
    .trim()
    .toUpperCase()
    .isString()
    .notEmpty()
    .withMessage('Account role is required.'),

  body('accept_terms')
    .custom((value) => value === true || value === 'true')
    .withMessage('You must acknowledge the terms and conditions.'),

  // STUDENT-specific fields
  body('student_registration_number')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STUDENT'))
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('Student registration number is required (3 to 50 characters).'),

  body('department')
    .if(body('role').custom((r) => ['STUDENT', 'STAFF'].includes(String(r || '').toUpperCase())))
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Department is required (2 to 100 characters).'),

  body('academic_year')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STUDENT'))
    .trim()
    .isLength({ min: 2, max: 20 })
    .withMessage('Academic year is required (e.g., 2026-27).'),

  body('semester')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STUDENT'))
    .isInt({ min: 1, max: 12 })
    .withMessage('Semester must be an integer between 1 and 12.')
    .toInt(),

  body('section')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STUDENT'))
    .trim()
    .isLength({ min: 1, max: 20 })
    .withMessage('Section is required.'),

  // STAFF-specific fields
  body('employee_id')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STAFF'))
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Employee ID is required (2 to 50 characters).'),

  body('designation')
    .if(body('role').custom((r) => String(r || '').toUpperCase() === 'STAFF'))
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Designation is required (2 to 100 characters).'),
];

const loginValidation = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),

  body('password').isString().notEmpty().withMessage('Password is required.'),

  body('remember_me').optional().isBoolean().toBoolean(),
];

const forgotPasswordValidation = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
];

const resetPasswordValidation = [
  body('token').trim().isLength({ min: 20, max: 512 }).withMessage('A valid reset token is required.'),

  body('password')
    .isString()
    .matches(STRONG_PASSWORD_REGEX)
    .withMessage(
      'Password must be 8–128 characters and include uppercase, lowercase, number, and special character.'
    ),

  body('confirm_password')
    .isString()
    .custom((value, { req }) => value === req.body.password)
    .withMessage('Confirm password must match password.'),
];

const verifyEmailBodyValidation = [
  body('token')
    .trim()
    .isLength({ min: 20, max: 512 })
    .withMessage('A valid verification token is required.'),
];

const verifyEmailQueryValidation = [
  query('token')
    .trim()
    .isLength({ min: 20, max: 512 })
    .withMessage('A valid verification token is required.'),
];

const resendVerificationValidation = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
];

module.exports = {
  handleValidationErrors,
  registerValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyEmailBodyValidation,
  verifyEmailQueryValidation,
  resendVerificationValidation,
};
