/**
 * Role-based authorization middleware.
 * Must always be mounted after authMiddleware.authenticate.
 */
function authorizeRoles(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map((r) => String(r).toUpperCase());

  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errors: [],
      });
      return;
    }

    if (!normalizedAllowed.includes(String(req.user.role).toUpperCase())) {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to access this resource.',
        errors: [],
      });
      return;
    }

    next();
  };
}

module.exports = {
  authorizeRoles,
};
