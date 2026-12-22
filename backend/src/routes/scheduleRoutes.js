const express=require('express');
const authenticate=require('../middleware/authMiddleware');
const {authorizeRoles}=require('../middleware/roleMiddleware');
const controller=require('../controllers/scheduleController');
const router=express.Router();

router.use(authenticate);
router.get('/available-vehicles',authorizeRoles('ADMIN'),controller.availableVehicles);
router.get('/available-drivers',authorizeRoles('ADMIN'),controller.availableDrivers);
router.post('/check-conflicts',authorizeRoles('ADMIN'),controller.checkConflicts);
router.get('/stats',authorizeRoles('ADMIN'),controller.stats);
router.get('/calendar',authorizeRoles('ADMIN'),controller.calendar);
router.get('/',authorizeRoles('ADMIN'),controller.list);
router.post('/',authorizeRoles('ADMIN'),controller.create);
router.get('/:id',authorizeRoles('ADMIN'),controller.getById);
router.put('/:id',authorizeRoles('ADMIN'),controller.update);
router.put('/:id/assignments',authorizeRoles('ADMIN'),controller.updateAssignments);
router.patch('/:id/status',authorizeRoles('ADMIN'),controller.changeStatus);
router.post('/:id/publish',authorizeRoles('ADMIN'),controller.publish);
router.post('/:id/cancel',authorizeRoles('ADMIN'),controller.cancel);
router.delete('/:id',authorizeRoles('ADMIN'),controller.archive);

module.exports=router;
