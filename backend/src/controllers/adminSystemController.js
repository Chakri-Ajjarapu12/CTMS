const adminSystemService = require('../services/adminSystemService');
const analyticsService = require('../services/analyticsService');
const reportCenterService = require('../services/reportCenterService');
const auditService = require('../services/auditService');
const { isUuid, assertOptionalUuid } = require('../validators/transportValidator');

function assertId(id, label = 'ID') {
  if (!isUuid(id)) {
    const err = new Error(`Invalid ${label}.`);
    err.statusCode = 400;
    throw err;
  }
}

async function listUsers(req, res, next) {
  try {
    const data = await adminSystemService.listUsers({
      search: req.query.search,
      role: req.query.role,
      status: req.query.status,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Users retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getUser(req, res, next) {
  try {
    assertId(req.params.id, 'user ID');
    const user = await adminSystemService.getUserDetail(req.params.id);
    res.status(200).json({ success: true, message: 'User details retrieved.', data: { user } });
  } catch (err) {
    next(err);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    assertId(req.params.id, 'user ID');
    const user = await adminSystemService.updateUserAccountStatus(
      req.params.id,
      req.body || {},
      req.user.id,
      req.correlationId
    );
    res.status(200).json({ success: true, message: 'User account status updated.', data: { user } });
  } catch (err) {
    next(err);
  }
}

async function resetUserAccess(req, res, next) {
  try {
    assertId(req.params.id, 'user ID');
    const result = await adminSystemService.triggerUserPasswordReset(
      req.params.id,
      req.user.id,
      req.correlationId
    );
    res.status(200).json({
      success: true,
      message: result.email_sent
        ? 'Password reset instructions sent to user.'
        : 'Password reset token generated (SMTP not configured on server).',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function listRoles(req, res, next) {
  try {
    const roles = await adminSystemService.getRolesWithPermissions();
    res.status(200).json({ success: true, message: 'Roles retrieved.', data: { roles } });
  } catch (err) {
    next(err);
  }
}

async function getSettings(req, res, next) {
  try {
    const settings = await adminSystemService.getSystemSettings();
    res.status(200).json({ success: true, message: 'System settings retrieved.', data: { settings } });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const settings = await adminSystemService.updateSystemSettings(
      req.body || {},
      req.user.id,
      req.correlationId
    );
    res.status(200).json({ success: true, message: 'System settings updated.', data: { settings } });
  } catch (err) {
    next(err);
  }
}

async function getNotificationsOverview(req, res, next) {
  try {
    const data = await adminSystemService.getSystemNotificationOverview();
    res.status(200).json({ success: true, message: 'System notification status retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    assertOptionalUuid(req.query.user_id, 'user_id filter');
    const data = await auditService.listAuditLogs({
      userId: req.query.user_id,
      action: req.query.action,
      entityType: req.query.entity_type,
      from: req.query.from,
      to: req.query.to,
      search: req.query.search,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25)),
    });
    res.status(200).json({ success: true, message: 'Audit logs retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getSystemHealth(req, res, next) {
  try {
    const health = await adminSystemService.getSystemHealthOverview();
    res.status(200).json({ success: true, message: 'System health retrieved.', data: health });
  } catch (err) {
    next(err);
  }
}

async function listBackups(req, res, next) {
  try {
    const items = await adminSystemService.listBackups();
    res.status(200).json({ success: true, message: 'Backup records retrieved.', data: { items } });
  } catch (err) {
    next(err);
  }
}

async function recordBackup(req, res, next) {
  try {
    const backup = await adminSystemService.recordBackup(req.body || {}, req.user.id, req.correlationId);
    res.status(201).json({ success: true, message: 'Backup metadata recorded.', data: { backup } });
  } catch (err) {
    next(err);
  }
}

async function verifyBackup(req, res, next) {
  try {
    assertId(req.params.id, 'backup ID');
    const backup = await adminSystemService.verifyBackup(
      req.params.id,
      req.user.id,
      req.body || {},
      req.correlationId
    );
    res.status(200).json({ success: true, message: 'Backup verification updated.', data: { backup } });
  } catch (err) {
    next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    assertOptionalUuid(req.query.vehicle_id, 'vehicle_id filter');
    assertOptionalUuid(req.query.driver_id, 'driver_id filter');
    const data = await analyticsService.getAnalyticsDashboard({
      preset: req.query.preset || '30d',
      from: req.query.from,
      to: req.query.to,
      routeId: req.query.route_id,
      vehicleId: req.query.vehicle_id,
      driverId: req.query.driver_id,
    });
    res.status(200).json({ success: true, message: 'Analytics retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function getReport(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    const report = await reportCenterService.runReportQuery(req.query);
    res.status(200).json({ success: true, message: 'Report generated.', data: report });
  } catch (err) {
    next(err);
  }
}

async function exportReport(req, res, next) {
  try {
    assertOptionalUuid(req.query.route_id, 'route_id filter');
    const format = req.query.format || 'csv';
    const result = await reportCenterService.exportReport(
      req.query,
      format,
      req.user.id,
      req.correlationId
    );
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.status(200).send(result.buffer);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  getUser,
  updateUserStatus,
  resetUserAccess,
  listRoles,
  getSettings,
  updateSettings,
  getNotificationsOverview,
  listAuditLogs,
  getSystemHealth,
  listBackups,
  recordBackup,
  verifyBackup,
  getAnalytics,
  getReport,
  exportReport,
};
