const changeRequestService = require('../services/changeRequestService');
const notificationService = require('../services/notificationService');
const { validateChangeRequestPayload, isUuid } = require('../validators/transportValidator');

function assertValidId(id) {
  if (!isUuid(id)) {
    const err = new Error('Invalid ID.');
    err.statusCode = 400;
    throw err;
  }
}

async function create(req, res, next) {
  try {
    validateChangeRequestPayload(req.body);
    const changeRequest = await changeRequestService.createChangeRequest(req.user, req.body);
    res.status(201).json({
      success: true,
      message: 'Transport change request submitted.',
      data: { change_request: changeRequest },
    });
  } catch (error) {
    next(error);
  }
}

async function listMine(req, res, next) {
  try {
    const items = await changeRequestService.getMyChangeRequests(req.user.id);
    res.status(200).json({
      success: true,
      message: 'Change requests retrieved.',
      data: { items },
    });
  } catch (error) {
    next(error);
  }
}

async function cancelMine(req, res, next) {
  try {
    assertValidId(req.params.id);
    const changeRequest = await changeRequestService.cancelMyChangeRequest(req.params.id, req.user.id);
    res.status(200).json({
      success: true,
      message: 'Change request cancelled.',
      data: { change_request: changeRequest },
    });
  } catch (error) {
    next(error);
  }
}

async function adminList(req, res, next) {
  try {
    const data = await changeRequestService.listAdminChangeRequests({
      status: req.query.status,
      search: req.query.search,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 15)),
    });
    res.status(200).json({ success: true, message: 'Change requests retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function adminApprove(req, res, next) {
  try {
    assertValidId(req.params.id);
    const changeRequest = await changeRequestService.approveChangeRequest(
      req.params.id,
      req.user.id,
      req.body?.admin_notes
    );
    res.status(200).json({
      success: true,
      message: 'Change request approved and transport pass reissued.',
      data: { change_request: changeRequest },
    });
  } catch (error) {
    next(error);
  }
}

async function adminReject(req, res, next) {
  try {
    assertValidId(req.params.id);
    const changeRequest = await changeRequestService.rejectChangeRequest(
      req.params.id,
      req.user.id,
      req.body?.admin_notes || req.body?.reason
    );
    res.status(200).json({
      success: true,
      message: 'Change request rejected.',
      data: { change_request: changeRequest },
    });
  } catch (error) {
    next(error);
  }
}

async function listMyNotifications(req, res, next) {
  try {
    const data = await notificationService.getMyNotifications(req.user.id, {
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Notifications retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    assertValidId(req.params.id);
    const notification = await notificationService.markNotificationRead(req.user.id, req.params.id);
    res.status(200).json({ success: true, message: 'Notification marked read.', data: { notification } });
  } catch (error) {
    next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    const result = await notificationService.markAllNotificationsRead(req.user.id);
    res.status(200).json({ success: true, message: 'All notifications marked read.', data: result });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  create,
  listMine,
  cancelMine,
  adminList,
  adminApprove,
  adminReject,
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
