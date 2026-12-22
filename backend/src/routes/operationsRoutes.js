const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { sensitiveActionRateLimiter } = require('../middleware/rateLimitMiddleware');
const notifController = require('../controllers/notificationController');
const attController = require('../controllers/attendanceController');
const issueController = require('../controllers/operationalIssueController');

const router = express.Router();
const adminOnly = authorizeRoles('ADMIN');
const driverOnly = authorizeRoles('DRIVER');

router.use(authenticate);

// Notifications & Preferences (all authenticated roles)
router.get('/notifications', notifController.listNotifications);
router.get('/notifications/preferences', notifController.getPreferences);
router.put('/notifications/preferences', notifController.updatePreferences);
router.post('/notifications/device-tokens', notifController.registerDeviceToken);
router.delete('/notifications/device-tokens', notifController.unregisterDeviceToken);
router.post('/notifications/read-all', notifController.markAllRead);
router.patch('/notifications/:id/read', notifController.markRead);
router.delete('/notifications/:id', notifController.removeNotification);

// Announcements (Admin)
router.post('/admin/announcements', adminOnly, notifController.createAnnouncement);
router.get('/admin/announcements', adminOnly, notifController.listAnnouncements);
router.put('/admin/announcements/:id', adminOnly, notifController.updateAnnouncement);
router.post('/admin/announcements/:id/publish', adminOnly, notifController.publishAnnouncement);

// Attendance (Driver, Admin, Student, Staff)
router.get('/driver/attendance/history', driverOnly, attController.driverHistory);
router.get('/driver/trips/:tripId/attendance', driverOnly, attController.getTripRoster);
router.post('/driver/trips/:tripId/attendance', driverOnly, attController.recordTripAttendance);
router.patch('/driver/trips/:tripId/attendance/:attendanceId', driverOnly, attController.correctTripAttendance);
router.post('/driver/trips/:tripId/attendance/scan', driverOnly, sensitiveActionRateLimiter, attController.scanQrPass);

router.get('/admin/attendance', adminOnly, attController.adminDashboard);
router.get('/admin/attendance/reports', adminOnly, attController.adminReports);
router.get('/admin/attendance/reports/export', adminOnly, sensitiveActionRateLimiter, attController.adminExportReport);
router.post('/admin/attendance/detect-missed', adminOnly, attController.adminDetectMissed);
router.get('/admin/attendance/:tripId', adminOnly, attController.getTripRoster);
router.patch('/admin/attendance/:tripId/:attendanceId', adminOnly, attController.correctTripAttendance);

router.get('/student/attendance/me', authorizeRoles('STUDENT'), attController.myAttendance);
router.get('/staff/attendance/me', authorizeRoles('STAFF'), attController.myAttendance);

// Operational Issues & Delays
router.post('/driver/trips/:tripId/issues', driverOnly, issueController.reportIssue);
router.get('/driver/trips/:tripId/issues', driverOnly, issueController.listDriverTripIssues);
router.get('/admin/operational-issues', adminOnly, issueController.adminList);
router.get('/admin/operational-issues/:id', adminOnly, issueController.adminGetById);
router.patch('/admin/operational-issues/:id/status', adminOnly, issueController.adminUpdateStatus);

// Operations Dashboard Summary
router.get('/operations/dashboard-summary', issueController.dashboardSummary);

module.exports = router;
