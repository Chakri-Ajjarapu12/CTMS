const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const vehicleController = require('../controllers/vehicleController');
const maintenanceController = require('../controllers/vehicleMaintenanceController');

const router = express.Router();
const adminOnly = authorizeRoles('ADMIN');

router.use(authenticate);
router.get('/stats', adminOnly, vehicleController.stats);
router.get('/alerts', adminOnly, vehicleController.alerts);

router.get('/', adminOnly, vehicleController.list);
router.post('/', adminOnly, vehicleController.create);
router.get('/:id', adminOnly, vehicleController.getById);
router.put('/:id', adminOnly, vehicleController.update);
router.patch('/:id/status', adminOnly, vehicleController.changeStatus);
router.delete('/:id', adminOnly, vehicleController.deactivate);

router.post('/:id/maintenance', adminOnly, maintenanceController.create);
router.get('/:id/maintenance', adminOnly, maintenanceController.list);
router.put('/:id/maintenance/:recordId', adminOnly, maintenanceController.update);

module.exports = router;
