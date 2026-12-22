const express=require('express');
const authenticate=require('../middleware/authMiddleware');
const {authorizeRoles}=require('../middleware/roleMiddleware');
const routeController=require('../controllers/routeController');
const routeStopController=require('../controllers/routeStopController');

const router=express.Router();
const admin=authorizeRoles('ADMIN');
const routeReaders=authorizeRoles('ADMIN','STUDENT','STAFF');
router.use(authenticate);

router.post('/calculate',admin,routeController.calculate);
router.get('/stats',admin,routeController.stats);
router.get('/',routeReaders,routeController.list);
router.post('/',admin,routeController.create);
router.get('/:id/map',routeReaders,routeController.getMap);
router.get('/:id/stops',routeReaders,routeController.getStops);
router.post('/:id/stops',admin,routeStopController.create);
router.patch('/:id/stops/reorder',admin,routeStopController.reorder);
router.put('/:id/stops/:stopId',admin,routeStopController.update);
router.delete('/:id/stops/:stopId',admin,routeStopController.remove);
router.get('/:id',routeReaders,routeController.getById);
router.put('/:id',admin,routeController.update);
router.patch('/:id/status',admin,routeController.changeStatus);
router.delete('/:id',admin,routeController.deactivate);

module.exports=router;
