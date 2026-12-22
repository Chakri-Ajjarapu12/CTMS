const express = require('express');
const { getApiWelcome } = require('../controllers/healthController');
const healthRoutes = require('./healthRoutes');
const authRoutes = require('./authRoutes');
const vehicleRoutes = require('./vehicleRoutes');
const driverRoutes = require('./driverRoutes');
const routeRoutes = require('./routeRoutes');
const scheduleRoutes = require('./scheduleRoutes');
const transportRoutes = require('./transportRoutes');
const trackingRoutes = require('./trackingRoutes');
const operationsRoutes = require('./operationsRoutes');
const adminSystemRoutes = require('./adminSystemRoutes');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const scheduleController = require('../controllers/scheduleController');

const router = express.Router();

router.get('/', getApiWelcome);
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/vehicles', vehicleRoutes);
router.use('/drivers', driverRoutes);
router.use('/driver', driverRoutes);
router.use('/routes', routeRoutes);
router.use('/schedules', scheduleRoutes);
router.get('/student/schedules', authenticate, authorizeRoles('STUDENT'), scheduleController.roleSchedules);
router.get('/staff/schedules', authenticate, authorizeRoles('STAFF'), scheduleController.roleSchedules);
router.get('/driver/schedules', authenticate, authorizeRoles('DRIVER'), scheduleController.roleSchedules);
router.get('/driver/schedules/:id', authenticate, authorizeRoles('DRIVER'), scheduleController.driverSchedule);
router.use('/tracking', trackingRoutes);
router.use('/admin', adminSystemRoutes);
router.use('/', operationsRoutes);
router.use('/', transportRoutes);

module.exports = router;
