const vehicleService = require('../services/vehicleService');
const { validateMaintenancePayload } = require('../validators/vehicleValidator');
const { assertUuid } = require('../validators/transportValidator');

async function create(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    validateMaintenancePayload(req.body);
    const record = await vehicleService.createMaintenance(req.params.id, req.body, req.user.id);
    res.status(201).json({ success: true, message: 'Maintenance record added.', data: { record } });
  } catch (error) { next(error); }
}

async function list(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    const records = await vehicleService.listMaintenance(req.params.id);
    res.status(200).json({ success: true, message: 'Maintenance history retrieved.', data: { records } });
  } catch (error) { next(error); }
}

async function update(req, res, next) {
  try {
    assertUuid(req.params.id, 'vehicle ID');
    assertUuid(req.params.recordId, 'maintenance record ID');
    validateMaintenancePayload(req.body, { partial: true });
    const record = await vehicleService.updateMaintenance(req.params.id, req.params.recordId, req.body);
    res.status(200).json({ success: true, message: 'Maintenance record updated.', data: { record } });
  } catch (error) { next(error); }
}

module.exports = { create, list, update };
