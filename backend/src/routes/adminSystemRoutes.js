const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { sensitiveActionRateLimiter } = require('../middleware/rateLimitMiddleware');
const controller = require('../controllers/adminSystemController');

const router = express.Router();

router.use(authenticate, authorizeRoles('ADMIN'));

// System Control Panel
router.get('/system/users', controller.listUsers);
router.get('/system/users/:id', controller.getUser);
router.patch('/system/users/:id/status', controller.updateUserStatus);
router.post('/system/users/:id/reset-password', controller.resetUserAccess);
router.get('/system/roles', controller.listRoles);
router.get('/system/settings', controller.getSettings);
router.put('/system/settings', controller.updateSettings);
router.get('/system/notifications', controller.getNotificationsOverview);
router.get('/system/audit-logs', controller.listAuditLogs);
router.get('/system/health', controller.getSystemHealth);
router.get('/system/backups', controller.listBackups);
router.post('/system/backups', controller.recordBackup);
router.patch('/system/backups/:id/verify', controller.verifyBackup);

// Analytics & Centralized Reports
router.get('/analytics', controller.getAnalytics);
router.get('/reports', controller.getReport);
router.get('/reports/export', sensitiveActionRateLimiter, controller.exportReport);

module.exports = router;
