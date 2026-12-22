const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { gpsLocationRateLimiter } = require('../middleware/rateLimitMiddleware');
const trackingController = require('../controllers/trackingController');

const router = express.Router();
const driverOnly = authorizeRoles('DRIVER');
const adminOnly = authorizeRoles('ADMIN');
const passengerOnly = authorizeRoles('STUDENT', 'STAFF');

router.use(authenticate);

// Shared dashboard summary & settings
router.get('/dashboard-summary', authorizeRoles('ADMIN', 'DRIVER', 'STUDENT', 'STAFF'), trackingController.dashboardSummary);
router.get('/settings', authorizeRoles('ADMIN', 'DRIVER'), trackingController.getSettings);
router.put('/settings', adminOnly, trackingController.updateSettings);

// Driver GPS tracking lifecycle
router.get('/driver/trips', driverOnly, trackingController.driverTrips);
router.post('/trips/:tripId/start', driverOnly, trackingController.startTracking);
router.post('/trips/:tripId/location', driverOnly, gpsLocationRateLimiter, trackingController.postLocation);
router.post('/trips/:tripId/pause', driverOnly, trackingController.pauseTracking);
router.post('/trips/:tripId/resume', driverOnly, trackingController.resumeTracking);
router.post('/trips/:tripId/stop', driverOnly, trackingController.stopTracking);

// Admin live monitoring, history & retention
router.get('/admin/live', adminOnly, trackingController.adminLive);
router.get('/admin/history', adminOnly, trackingController.adminHistory);
router.post('/admin/cleanup', adminOnly, trackingController.adminCleanup);

// Student & Staff authorized live tracking
router.get('/my-transport', passengerOnly, trackingController.myTransport);
router.get('/my-transport/:tripId', passengerOnly, trackingController.myTransportTrip);

// Authorized trip tracking details, ETA, and history
router.get('/trips/:tripId', authorizeRoles('ADMIN', 'DRIVER', 'STUDENT', 'STAFF'), trackingController.getTripTracking);
router.get('/trips/:tripId/eta', authorizeRoles('ADMIN', 'DRIVER', 'STUDENT', 'STAFF'), trackingController.getTripEta);
router.get('/trips/:tripId/history', adminOnly, trackingController.getTripHistory);

module.exports = router;
