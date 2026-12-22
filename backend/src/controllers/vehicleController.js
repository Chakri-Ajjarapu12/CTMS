const vehicleService = require('../services/vehicleService');
const { validateVehiclePayload } = require('../validators/vehicleValidator');
const { assertUuid } = require('../validators/transportValidator');

async function create(req, res, next) {
  try {
    validateVehiclePayload(req.body);
    const vehicle = await vehicleService.createVehicle(req.body);
    res.status(201).json({ success: true, message: 'Vehicle added successfully.', data: { vehicle } });
  } catch (error) { next(error); }
}

async function list(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const result = await vehicleService.listVehicles({
      search: req.query.search,
      vehicleType: req.query.vehicle_type || req.query.type,
      status: req.query.status,
      page,
      limit,
      sort: req.query.sort,
      order: req.query.order,
    });
    res.status(200).json({ success: true, message: 'Vehicles retrieved.', data: result });
  } catch (error) { next(error); }
}

async function getById(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    const vehicle = await vehicleService.getVehicle(req.params.id);
    res.status(200).json({ success: true, message: 'Vehicle details retrieved.', data: { vehicle } });
  } catch (error) { next(error); }
}

async function update(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    validateVehiclePayload(req.body, { partial: true });
    const vehicle = await vehicleService.updateVehicle(req.params.id, req.body);
    res.status(200).json({ success: true, message: 'Vehicle updated successfully.', data: { vehicle } });
  } catch (error) { next(error); }
}

async function changeStatus(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    const status = String(req.body.status || '').toUpperCase();
    if (!['AVAILABLE', 'ON_TRIP', 'MAINTENANCE', 'INACTIVE'].includes(status)) {
      const error = new Error('Select a valid vehicle status.');
      error.statusCode = 400;
      throw error;
    }
    const vehicle = await vehicleService.changeStatus(req.params.id, status);
    res.status(200).json({ success: true, message: 'Vehicle status updated.', data: { vehicle } });
  } catch (error) { next(error); }
}

async function deactivate(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    const vehicle = await vehicleService.deactivateVehicle(req.params.id);
    res.status(200).json({ success: true, message: 'Vehicle deactivated successfully.', data: { vehicle } });
  } catch (error) { next(error); }
}

async function stats(req, res, next) {
  try {
    const statsResult = await vehicleService.getStats();
    res.status(200).json({ success: true, message: 'Vehicle statistics retrieved.', data: { stats: statsResult } });
  } catch (error) { next(error); }
}

async function alerts(req, res, next) {
  try {
    const warningDays = Math.min(365, Math.max(1, Number.parseInt(req.query.warning_days, 10) || 30));
    const alertsResult = await vehicleService.getAlerts(warningDays);
    res.status(200).json({ success: true, message: 'Vehicle alerts retrieved.', data: { warning_days: warningDays, alerts: alertsResult } });
  } catch (error) { next(error); }
}

module.exports = { create, list, getById, update, changeStatus, deactivate, stats, alerts };
