const trackingService = require('../services/trackingService');
const { isUuid, assertOptionalUuid } = require('../validators/transportValidator');

function assertTripId(tripId) {
  if (!isUuid(tripId)) {
    const err = new Error('Invalid trip ID.');
    err.statusCode = 400;
    throw err;
  }
}

async function driverTrips(req, res, next) {
  try {
    const trips = await trackingService.getDriverAssignedTrips(req.user.id);
    res.status(200).json({ success: true, message: 'Driver trips retrieved.', data: { trips } });
  } catch (err) {
    next(err);
  }
}

async function startTracking(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const trip = await trackingService.startTracking(req.params.tripId, req.user.id);
    res.status(200).json({ success: true, message: 'Live trip tracking started.', data: { trip } });
  } catch (err) {
    next(err);
  }
}

async function postLocation(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const result = await trackingService.recordLocationUpdate(
      req.params.tripId,
      req.user.id,
      req.body
    );
    res.status(200).json({
      success: true,
      message: result.accepted ? 'Location updated.' : 'Location update ignored (duplicate or out-of-order).',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function pauseTracking(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const trip = await trackingService.pauseTracking(
      req.params.tripId,
      req.user.id,
      req.body?.reason
    );
    res.status(200).json({ success: true, message: 'Location sharing paused.', data: { trip } });
  } catch (err) {
    next(err);
  }
}

async function resumeTracking(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const trip = await trackingService.resumeTracking(req.params.tripId, req.user.id);
    res.status(200).json({ success: true, message: 'Location sharing resumed.', data: { trip } });
  } catch (err) {
    next(err);
  }
}

async function stopTracking(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const trip = await trackingService.stopTracking(req.params.tripId, req.user.id, {
      complete_trip: req.body?.complete_trip !== false,
      reason: req.body?.reason,
    });
    res.status(200).json({ success: true, message: 'Trip tracking stopped.', data: { trip } });
  } catch (err) {
    next(err);
  }
}

async function adminLive(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.vehicle_id, 'vehicle_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    const data = await trackingService.getAdminLiveTracking({
      routeId: req.query.route_id,
      vehicleId: req.query.vehicle_id,
      driverId: req.query.driver_id,
      tripStatus: req.query.trip_status,
      trackingStatus: req.query.tracking_status,
    });
    res.status(200).json({ success: true, message: 'Live bus tracking retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function adminHistory(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.vehicle_id, 'vehicle_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    const data = await trackingService.getAdminTrackingHistory({
      routeId: req.query.route_id,
      vehicleId: req.query.vehicle_id,
      driverId: req.query.driver_id,
      status: req.query.status,
      from: req.query.from,
      to: req.query.to,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 15)),
    });
    res.status(200).json({ success: true, message: 'Tracking history retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function adminCleanup(req, res, next) {
  try {
    const result = await trackingService.cleanupExpiredLocationHistory(req.user.id);
    res.status(200).json({ success: true, message: 'Location history retention cleanup complete.', data: result });
  } catch (err) {
    next(err);
  }
}

async function getTripTracking(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const data = await trackingService.getTripTrackingDetail(req.params.tripId, req.user);
    res.status(200).json({ success: true, message: 'Trip tracking details retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getTripHistory(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const limit = Math.min(2000, Math.max(1, Number.parseInt(req.query.limit, 10) || 500));
    const data = await trackingService.getTripLocationHistory(req.params.tripId, req.user, { limit });
    res.status(200).json({ success: true, message: 'Trip GPS history retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getTripEta(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const detail = await trackingService.getTripTrackingDetail(req.params.tripId, req.user);
    res.status(200).json({ success: true, message: 'Trip ETA retrieved.', data: { eta: detail.eta } });
  } catch (err) {
    next(err);
  }
}

async function myTransport(req, res, next) {
  try {
    const data = await trackingService.getMyTransportLive(req.user.id);
    res.status(200).json({ success: true, message: 'Assigned transport tracking retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function myTransportTrip(req, res, next) {
  try {
    assertTripId(req.params.tripId);
    const data = await trackingService.getTripTrackingDetail(req.params.tripId, req.user);
    res.status(200).json({ success: true, message: 'Assigned trip tracking retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getSettings(req, res, next) {
  try {
    const settings = await trackingService.getSettings();
    res.status(200).json({ success: true, message: 'Tracking settings retrieved.', data: { settings } });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const settings = await trackingService.updateSettings(req.body, req.user.id);
    res.status(200).json({ success: true, message: 'Tracking settings updated.', data: { settings } });
  } catch (err) {
    next(err);
  }
}

async function dashboardSummary(req, res, next) {
  try {
    const summary = await trackingService.getTrackingDashboardSummary(req.user);
    res.status(200).json({ success: true, message: 'Tracking summary retrieved.', data: summary });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  driverTrips,
  startTracking,
  postLocation,
  pauseTracking,
  resumeTracking,
  stopTracking,
  adminLive,
  adminHistory,
  adminCleanup,
  getTripTracking,
  getTripHistory,
  getTripEta,
  myTransport,
  myTransportTrip,
  getSettings,
  updateSettings,
  dashboardSummary,
};
