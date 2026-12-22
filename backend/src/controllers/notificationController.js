const notificationService = require('../services/notificationService');
const announcementService = require('../services/announcementService');
const { isUuid } = require('../validators/transportValidator');

function assertId(id) {
  if (!isUuid(id)) {
    const err = new Error('Invalid ID.');
    err.statusCode = 400;
    throw err;
  }
}

async function listNotifications(req, res, next) {
  try {
    const data = await notificationService.getMyNotifications(req.user.id, {
      category: req.query.category,
      unreadOnly: req.query.unread === 'true',
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Notifications retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    assertId(req.params.id);
    const notification = await notificationService.markNotificationRead(req.user.id, req.params.id);
    res.status(200).json({ success: true, message: 'Notification marked read.', data: { notification } });
  } catch (err) {
    next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const data = await notificationService.markAllNotificationsRead(req.user.id);
    res.status(200).json({ success: true, message: 'All notifications marked read.', data });
  } catch (err) {
    next(err);
  }
}

async function removeNotification(req, res, next) {
  try {
    assertId(req.params.id);
    await notificationService.archiveNotification(req.user.id, req.params.id);
    res.status(200).json({ success: true, message: 'Notification archived.', data: null });
  } catch (err) {
    next(err);
  }
}

async function getPreferences(req, res, next) {
  try {
    const preferences = await notificationService.getPreferences(req.user.id, req.user.role);
    res.status(200).json({ success: true, message: 'Notification preferences retrieved.', data: { preferences } });
  } catch (err) {
    next(err);
  }
}

async function updatePreferences(req, res, next) {
  try {
    const preferences = await notificationService.updatePreferences(
      req.user.id,
      req.user.role,
      req.body?.preferences || []
    );
    res.status(200).json({ success: true, message: 'Notification preferences updated.', data: { preferences } });
  } catch (err) {
    next(err);
  }
}

async function registerDeviceToken(req, res, next) {
  try {
    const token = await notificationService.registerDeviceToken(req.user.id, req.body || {});
    res.status(200).json({ success: true, message: 'Device token registered.', data: { token } });
  } catch (err) {
    next(err);
  }
}

async function unregisterDeviceToken(req, res, next) {
  try {
    await notificationService.deactivateDeviceToken(req.user.id, req.body?.device_token);
    res.status(200).json({ success: true, message: 'Device token removed.', data: null });
  } catch (err) {
    next(err);
  }
}

// Announcements (Admin)
async function createAnnouncement(req, res, next) {
  try {
    const announcement = await announcementService.createAnnouncement(req.body, req.user.id);
    res.status(201).json({ success: true, message: 'Announcement saved.', data: { announcement } });
  } catch (err) {
    next(err);
  }
}

async function listAnnouncements(req, res, next) {
  try {
    const data = await announcementService.listAnnouncements({
      status: req.query.status,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Announcements retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function updateAnnouncement(req, res, next) {
  try {
    assertId(req.params.id);
    const announcement = await announcementService.updateAnnouncement(req.params.id, req.body);
    res.status(200).json({ success: true, message: 'Announcement updated.', data: { announcement } });
  } catch (err) {
    next(err);
  }
}

async function publishAnnouncement(req, res, next) {
  try {
    assertId(req.params.id);
    const announcement = await announcementService.publishAnnouncement(req.params.id, req.user.id);
    res.status(200).json({
      success: true,
      message: `Announcement published to ${announcement.recipient_count} recipient(s).`,
      data: { announcement },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listNotifications,
  markRead,
  markAllRead,
  removeNotification,
  getPreferences,
  updatePreferences,
  registerDeviceToken,
  unregisterDeviceToken,
  createAnnouncement,
  listAnnouncements,
  updateAnnouncement,
  publishAnnouncement,
};
