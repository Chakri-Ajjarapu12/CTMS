const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const driverController = require('../controllers/driverController');
const availabilityController = require('../controllers/driverAvailabilityController');

const router = express.Router();

router.use(authenticate);

router.get('/me', authorizeRoles('DRIVER'), driverController.me);
router.get('/me/trips', authorizeRoles('DRIVER'), driverController.meTrips);
router.get('/me/availability', authorizeRoles('DRIVER'), driverController.meAvailability);

router.get('/stats', authorizeRoles('ADMIN'), driverController.stats);
router.get('/alerts', authorizeRoles('ADMIN'), driverController.alerts);
router.get('/', authorizeRoles('ADMIN'), driverController.list);
router.post('/', authorizeRoles('ADMIN'), driverController.create);
router.get('/:id/trips', authorizeRoles('ADMIN'), driverController.trips);
router.get('/:id/availability', authorizeRoles('ADMIN'), availabilityController.get);
router.post('/:id/availability', authorizeRoles('ADMIN'), availabilityController.create);
router.put('/:id/availability/:recordId', authorizeRoles('ADMIN'), availabilityController.update);
router.delete('/:id/availability/:recordId', authorizeRoles('ADMIN'), availabilityController.cancel);
router.get('/:id', authorizeRoles('ADMIN'), driverController.getById);
router.put('/:id', authorizeRoles('ADMIN'), driverController.update);
router.patch('/:id/status', authorizeRoles('ADMIN'), driverController.changeStatus);
router.delete('/:id', authorizeRoles('ADMIN'), driverController.deactivate);

module.exports = router;
