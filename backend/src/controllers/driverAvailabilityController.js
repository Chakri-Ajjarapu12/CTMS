const driverService = require('../services/driverService');
const { validateAvailabilityPayload } = require('../validators/driverValidator');
const { assertUuid } = require('../validators/transportValidator');

async function get(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    const availability = await driverService.getAvailability(req.params.id);
    res.status(200).json({ success: true, message: 'Driver availability retrieved.', data: availability });
  } catch (error) { next(error); }
}

async function create(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    validateAvailabilityPayload(req.body);
    const record = await driverService.createAvailability(req.params.id, req.body, req.user.id);
    res.status(201).json({ success: true, message: 'Availability record created.', data: { record } });
  } catch (error) { next(error); }
}

async function update(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    assertUuid(req.params.recordId, 'availability record ID');
    validateAvailabilityPayload(req.body);
    const record = await driverService.updateAvailability(req.params.id, req.params.recordId, req.body);
    res.status(200).json({ success: true, message: 'Availability record updated.', data: { record } });
  } catch (error) { next(error); }
}

async function cancel(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    assertUuid(req.params.recordId, 'availability record ID');
    await driverService.cancelAvailability(req.params.id, req.params.recordId);
    res.status(200).json({ success: true, message: 'Future availability record cancelled.', data: null });
  } catch (error) { next(error); }
}

module.exports = { get, create, update, cancel };
