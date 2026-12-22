const attendanceService = require('../services/attendanceService');
const reportService = require('../services/attendanceReportService');
const { isUuid, assertOptionalUuid } = require('../validators/transportValidator');

function assertId(id, label = 'ID') {
  if (!isUuid(id)) {
    const err = new Error(`Invalid ${label}.`);
    err.statusCode = 400;
    throw err;
  }
}

async function getTripRoster(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    const data = await attendanceService.getTripAttendanceRoster(req.params.tripId, req.user, {
      stopId: req.query.stop_id,
    });
    res.status(200).json({ success: true, message: 'Trip attendance roster retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function recordTripAttendance(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    const attendance = await attendanceService.recordAttendance(req.params.tripId, req.user, req.body);
    res.status(200).json({ success: true, message: 'Attendance recorded.', data: { attendance } });
  } catch (err) {
    next(err);
  }
}

async function correctTripAttendance(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    assertId(req.params.attendanceId, 'attendance ID');
    const attendance = await attendanceService.correctAttendance(
      req.params.tripId,
      req.params.attendanceId,
      req.user,
      req.body
    );
    res.status(200).json({ success: true, message: 'Attendance corrected.', data: { attendance } });
  } catch (err) {
    next(err);
  }
}

async function scanQrPass(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    const result = await attendanceService.scanQrPassForTrip(req.params.tripId, req.user, req.body);
    res.status(200).json({ success: true, message: result.message, data: result });
  } catch (err) {
    next(err);
  }
}

async function driverHistory(req, res, next) {
  try {
    const items = await attendanceService.getDriverAttendanceHistory(req.user.id, {
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Driver attendance history retrieved.', data: { items } });
  } catch (err) {
    next(err);
  }
}

async function myAttendance(req, res, next) {
  try {
    const data = await attendanceService.getMyAttendance(req.user.id, {
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 25)),
    });
    res.status(200).json({ success: true, message: 'Personal attendance history retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function adminDashboard(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.schedule_id, 'schedule_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    assertOptionalUuid(req.query.vehicle_id, 'vehicle_id filter');
    const data = await attendanceService.getAdminAttendanceDashboard({
      date: req.query.date,
      routeId: req.query.route_id,
      scheduleId: req.query.schedule_id,
      driverId: req.query.driver_id,
      vehicleId: req.query.vehicle_id,
    });
    res.status(200).json({ success: true, message: 'Attendance overview retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function adminDetectMissed(req, res, next) {
  try {
    const alerts = await attendanceService.detectMissedPickups({
      tripId: req.body?.trip_id || null,
    });
    res.status(200).json({
      success: true,
      message: `Missed pickup scan complete (${alerts.length} alert(s) created).`,
      data: { alerts },
    });
  } catch (err) {
    next(err);
  }
}

async function adminReports(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    const report = await reportService.generateAttendanceReport({
      reportType: req.query.report_type || req.query.type || 'daily',
      from: req.query.from,
      to: req.query.to,
      routeId: req.query.route_id,
      category: req.query.category,
      driverId: req.query.driver_id,
    });
    res.status(200).json({ success: true, message: 'Report generated.', data: report });
  } catch (err) {
    next(err);
  }
}

async function adminExportReport(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    const report = await reportService.generateAttendanceReport({
      reportType: req.query.report_type || req.query.type || 'daily',
      from: req.query.from,
      to: req.query.to,
      routeId: req.query.route_id,
      category: req.query.category,
      driverId: req.query.driver_id,
    });
    const csv = reportService.reportToCsv(report);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ctms-${report.report_type}-report.csv"`);
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTripRoster,
  recordTripAttendance,
  correctTripAttendance,
  scanQrPass,
  driverHistory,
  myAttendance,
  adminDashboard,
  adminDetectMissed,
  adminReports,
  adminExportReport,
};
