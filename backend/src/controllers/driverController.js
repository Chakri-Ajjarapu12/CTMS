const driverService = require('../services/driverService');
const { validateDriverPayload } = require('../validators/driverValidator');
const { assertUuid } = require('../validators/transportValidator');

async function create(req, res, next) {
  try {
    validateDriverPayload(req.body);
    const driver = await driverService.createDriver({ ...req.body, actor_id: req.user.id });
    res.status(201).json({ success: true, message: 'Driver registered and activation instructions sent.', data: { driver } });
  } catch (error) { next(error); }
}

async function list(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const warningDays = Math.min(365, Math.max(1, Number.parseInt(req.query.warning_days, 10) || 30));
    const result = await driverService.listDrivers({
      search: req.query.search,
      employmentStatus: req.query.employment_status,
      availability: req.query.availability,
      licenseStatus: req.query.license_status,
      page,
      limit,
      warningDays,
    });
    res.status(200).json({ success: true, message: 'Drivers retrieved.', data: result });
  } catch (error) { next(error); }
}

async function getById(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    const driver = await driverService.getDriver(req.params.id);
    res.status(200).json({ success: true, message: 'Driver details retrieved.', data: { driver } });
  } catch (error) { next(error); }
}

async function update(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    validateDriverPayload(req.body, { partial: true });
    const driver = await driverService.updateDriver(req.params.id, req.body, req.user.id);
    res.status(200).json({ success: true, message: 'Driver updated successfully.', data: { driver } });
  } catch (error) { next(error); }
}

async function changeStatus(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    const status = String(req.body.employment_status || req.body.status || '').toUpperCase();
    const driver = await driverService.changeEmploymentStatus(req.params.id, status, req.user.id);
    res.status(200).json({ success: true, message: 'Driver employment status updated.', data: { driver } });
  } catch (error) { next(error); }
}

async function deactivate(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    const driver = await driverService.deactivateDriver(req.params.id, req.user.id);
    res.status(200).json({ success: true, message: 'Driver safely deactivated.', data: { driver } });
  } catch (error) { next(error); }
}

async function stats(req, res, next) {
  try {
    const warningDays = Math.min(365, Math.max(1, Number.parseInt(req.query.warning_days, 10) || 30));
    const data = await driverService.getStats(warningDays);
    res.status(200).json({ success: true, message: 'Driver statistics retrieved.', data: { stats: data } });
  } catch (error) { next(error); }
}

async function alerts(req, res, next) {
  try {
    const warningDays = Math.min(365, Math.max(1, Number.parseInt(req.query.warning_days, 10) || 30));
    const data = await driverService.getAlerts(warningDays);
    res.status(200).json({ success: true, message: 'Driver license alerts retrieved.', data: { warning_days: warningDays, alerts: data } });
  } catch (error) { next(error); }
}

async function trips(req, res, next) {
  try {
    assertUuid(req.params.id, 'driver ID');
    const tripsData = await driverService.getDriverTrips(req.params.id);
    res.status(200).json({ success: true, message: 'Driver trips retrieved.', data: { trips: tripsData } });
  } catch (error) { next(error); }
}

async function me(req, res, next) {
  try {
    const profile = await driverService.findProfileByUserId(req.user.id);
    const driver = await driverService.getDriver(profile.id);
    res.status(200).json({ success: true, message: 'Driver profile retrieved.', data: { driver } });
  } catch (error) { next(error); }
}

async function meTrips(req, res, next) {
  try {
    const profile = await driverService.findProfileByUserId(req.user.id);
    const tripsData = await driverService.getDriverTrips(profile.id);
    res.status(200).json({ success: true, message: 'Your trips retrieved.', data: { trips: tripsData } });
  } catch (error) { next(error); }
}

async function meAvailability(req, res, next) {
  try {
    const profile = await driverService.findProfileByUserId(req.user.id);
    const availability = await driverService.getAvailability(profile.id);
    res.status(200).json({ success: true, message: 'Your availability retrieved.', data: availability });
  } catch (error) { next(error); }
}

module.exports = { create, list, getById, update, changeStatus, deactivate, stats, alerts, trips, me, meTrips, meAvailability };
