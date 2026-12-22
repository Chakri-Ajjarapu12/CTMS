const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { sensitiveActionRateLimiter } = require('../middleware/rateLimitMiddleware');
const appController = require('../controllers/transportApplicationController');
const passengerController = require('../controllers/passengerController');
const passController = require('../controllers/transportPassController');
const changeController = require('../controllers/changeRequestController');

const router = express.Router();
const applicantOnly = authorizeRoles('STUDENT', 'STAFF');
const adminOnly = authorizeRoles('ADMIN');

router.use(authenticate);

// Shared discovery & dashboard summary
router.get('/transport/options', authorizeRoles('STUDENT', 'STAFF', 'ADMIN'), appController.getOptions);
router.get('/transport/dashboard-summary', authorizeRoles('STUDENT', 'STAFF', 'ADMIN'), appController.getDashboardSummary);

// Applicant application routes
router.post('/transport-applications', applicantOnly, appController.create);
router.get('/transport-applications/me', applicantOnly, appController.listMine);
router.get('/transport-applications/:id', authorizeRoles('STUDENT', 'STAFF', 'ADMIN'), appController.getById);
router.put('/transport-applications/:id', applicantOnly, appController.update);
router.post('/transport-applications/:id/submit', applicantOnly, appController.submit);
router.post('/transport-applications/:id/cancel', applicantOnly, appController.cancel);
router.post('/transport-applications/:id/renew', applicantOnly, appController.renew);
router.get('/transport-renewals/me', applicantOnly, appController.listMyRenewals);

// Admin application management routes
router.get('/admin/transport-applications', adminOnly, appController.adminList);
router.get('/admin/transport-applications/export', adminOnly, sensitiveActionRateLimiter, appController.adminExport);
router.get('/admin/transport-applications/:id', adminOnly, appController.adminGetById);
router.post('/admin/transport-applications/:id/review', adminOnly, appController.adminMarkReview);
router.post('/admin/transport-applications/:id/request-info', adminOnly, appController.adminRequestInfo);
router.post('/admin/transport-applications/:id/approve', adminOnly, appController.adminApprove);
router.post('/admin/transport-applications/:id/reject', adminOnly, appController.adminReject);
router.post('/admin/transport-applications/:id/waitlist', adminOnly, appController.adminWaitlist);

// Passenger routes
router.get('/passengers/me', applicantOnly, passengerController.listMine);
router.get('/admin/passengers', adminOnly, passengerController.adminList);
router.get('/admin/passengers/:id', adminOnly, passengerController.adminGetById);
router.patch('/admin/passengers/:id/status', adminOnly, passengerController.adminUpdateStatus);

// Transport pass routes
router.get('/transport-passes/me', applicantOnly, passController.listMine);
router.get('/transport-passes/:id/qr', authorizeRoles('STUDENT', 'STAFF', 'ADMIN'), passController.getQrSvg);
router.get('/admin/transport-passes', adminOnly, passController.adminList);
router.post('/admin/transport-passes/verify', adminOnly, sensitiveActionRateLimiter, passController.adminVerify);
router.get('/admin/transport-passes/:id', adminOnly, passController.adminGetById);
router.post('/admin/transport-passes/:id/suspend', adminOnly, passController.adminSuspend);
router.post('/admin/transport-passes/:id/revoke', adminOnly, passController.adminRevoke);

// Change request routes
router.post('/transport-change-requests', applicantOnly, changeController.create);
router.get('/transport-change-requests/me', applicantOnly, changeController.listMine);
router.post('/transport-change-requests/:id/cancel', applicantOnly, changeController.cancelMine);
router.get('/admin/transport-change-requests', adminOnly, changeController.adminList);
router.post('/admin/transport-change-requests/:id/approve', adminOnly, changeController.adminApprove);
router.post('/admin/transport-change-requests/:id/reject', adminOnly, changeController.adminReject);

// Notifications routes
router.get('/notifications/me', changeController.listMyNotifications);
router.patch('/notifications/:id/read', changeController.markNotificationRead);
router.post('/notifications/read-all', changeController.markAllNotificationsRead);

module.exports = router;
