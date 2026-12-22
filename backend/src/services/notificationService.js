const { pool, query } = require('../config/database');
const logger = require('../utils/logger');

let realtimeEmitter = null;

const ROLE_PREFERENCE_CATALOG = {
  STUDENT: [
    { category: 'SCHEDULE_UPDATED', label: 'Schedule Updates', mandatory: false },
    { category: 'SCHEDULE_CANCELLED', label: 'Schedule Cancellations', mandatory: true },
    { category: 'TRIP_DELAYED', label: 'Trip Delay Alerts', mandatory: true },
    { category: 'BUS_APPROACHING', label: 'Bus Approaching & Arrival', mandatory: false },
    { category: 'TRIP_STARTED', label: 'Trip Departure Reminders', mandatory: false },
    { category: 'TRANSPORT_PASS_EXPIRING', label: 'Pass Expiry Reminders', mandatory: false },
    { category: 'TRANSPORT_PASS_REVOKED', label: 'Pass Revocation Alerts', mandatory: true },
    { category: 'MISSED_PICKUP', label: 'Missed Pickup Alerts', mandatory: true },
    { category: 'GENERAL_ANNOUNCEMENT', label: 'Transport Announcements', mandatory: false },
  ],
  STAFF: [
    { category: 'SCHEDULE_UPDATED', label: 'Schedule Updates', mandatory: false },
    { category: 'SCHEDULE_CANCELLED', label: 'Schedule Cancellations', mandatory: true },
    { category: 'TRIP_DELAYED', label: 'Trip Delay Alerts', mandatory: true },
    { category: 'BUS_APPROACHING', label: 'Bus Approaching & Arrival', mandatory: false },
    { category: 'TRIP_STARTED', label: 'Trip Departure Reminders', mandatory: false },
    { category: 'TRANSPORT_PASS_EXPIRING', label: 'Pass Expiry Reminders', mandatory: false },
    { category: 'TRANSPORT_PASS_REVOKED', label: 'Pass Revocation Alerts', mandatory: true },
    { category: 'MISSED_PICKUP', label: 'Missed Pickup Alerts', mandatory: true },
    { category: 'GENERAL_ANNOUNCEMENT', label: 'Transport Announcements', mandatory: false },
  ],
  DRIVER: [
    { category: 'DRIVER_ASSIGNMENT_CHANGED', label: 'Assigned Trip Updates', mandatory: true },
    { category: 'SCHEDULE_UPDATED', label: 'Schedule Changes', mandatory: false },
    { category: 'SCHEDULE_CANCELLED', label: 'Schedule Cancellations', mandatory: true },
    { category: 'TRIP_STARTED', label: 'Operational Reminders', mandatory: false },
    { category: 'GENERAL_ANNOUNCEMENT', label: 'Administrative Announcements', mandatory: false },
  ],
  ADMIN: [
    { category: 'OPERATIONAL_ALERT', label: 'Operational Alerts & Incidents', mandatory: true },
    { category: 'MISSED_PICKUP', label: 'Attendance & Missed Pickup Alerts', mandatory: false },
    { category: 'TRIP_DELAYED', label: 'Trip Delay & Tracking Interruptions', mandatory: true },
    { category: 'SCHEDULE_UPDATED', label: 'Schedule Conflict & Updates', mandatory: false },
    { category: 'GENERAL_ANNOUNCEMENT', label: 'General Announcements', mandatory: false },
  ],
};

const MANDATORY_CATEGORIES = new Set([
  'SCHEDULE_CANCELLED',
  'TRANSPORT_PASS_REVOKED',
  'TRIP_DELAYED',
  'MISSED_PICKUP',
  'OPERATIONAL_ALERT',
  'DRIVER_ASSIGNMENT_CHANGED',
]);

const INVALID_FCM_ERRORS = new Set([
  'NotRegistered',
  'InvalidRegistration',
  'MismatchSenderId',
  'UNREGISTERED',
  'INVALID_ARGUMENT',
]);

function registerRealtimeEmitter(emitterFn) {
  realtimeEmitter = typeof emitterFn === 'function' ? emitterFn : null;
}

async function isCategoryEnabledForUser(userId, category, executor = pool) {
  if (!category || MANDATORY_CATEGORIES.has(category)) return true;
  const res = await executor.query(
    `SELECT enabled, is_mandatory FROM notification_preferences WHERE user_id = $1 AND category = $2 LIMIT 1`,
    [userId, category]
  );
  if (!res.rowCount) return true;
  return Boolean(res.rows[0].enabled || res.rows[0].is_mandatory);
}

/**
 * Attempts Firebase Cloud Messaging (FCM) delivery for active user tokens and safely
 * deactivates invalid/expired tokens without crashing caller operations.
 */
async function deliverOutboxPush(outboxId, notification) {
  const fcmServerKey = (process.env.FCM_SERVER_KEY || '').trim();
  const tokensRes = await query(
    `SELECT id, device_token, platform FROM device_tokens WHERE user_id = $1 AND is_active = TRUE`,
    [notification.user_id]
  );

  if (!tokensRes.rowCount) {
    if (outboxId) {
      await query(
        `UPDATE notification_outbox SET delivery_status = 'SKIPPED', last_error = 'No active device tokens', updated_at = NOW() WHERE id = $1`,
        [outboxId]
      );
    }
    return { pushed: false, reason: 'NO_ACTIVE_DEVICE_TOKENS' };
  }

  if (!fcmServerKey) {
    if (outboxId) {
      await query(
        `UPDATE notification_outbox SET delivery_status = 'SKIPPED', last_error = 'FCM_SERVER_KEY not configured', updated_at = NOW() WHERE id = $1`,
        [outboxId]
      );
    }
    return { pushed: false, reason: 'FCM_NOT_CONFIGURED' };
  }

  const tokenRows = tokensRes.rows;
  try {
    const response = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `key=${fcmServerKey}`,
      },
      body: JSON.stringify({
        registration_ids: tokenRows.map((t) => t.device_token),
        notification: { title: notification.title, body: notification.message },
        data: {
          notification_id: notification.id,
          category: notification.category || notification.notification_type,
          reference_type: notification.reference_type || '',
          reference_id: notification.reference_id || '',
          action_url: notification.action_url || '',
        },
      }),
    });

    const json = await response.json().catch(() => null);
    if (response.ok && json?.results && Array.isArray(json.results)) {
      for (let i = 0; i < json.results.length; i += 1) {
        const resItem = json.results[i];
        const tokenRow = tokenRows[i];
        if (!tokenRow) continue;
        if (resItem.error && INVALID_FCM_ERRORS.has(resItem.error)) {
          await query(
            `UPDATE device_tokens
             SET is_active = FALSE, invalidated_at = NOW(), invalidation_reason = $1, updated_at = NOW()
             WHERE id = $2`,
            [resItem.error, tokenRow.id]
          );
        } else if (!resItem.error) {
          await query(`UPDATE device_tokens SET last_used_at = NOW() WHERE id = $1`, [tokenRow.id]);
        }
      }
    }

    if (response.ok) {
      if (outboxId) {
        await query(
          `UPDATE notification_outbox
           SET delivery_status = 'SENT', attempts = attempts + 1, delivered_at = NOW(), last_error = NULL, updated_at = NOW()
           WHERE id = $1`,
          [outboxId]
        );
      }
      return { pushed: true, status: response.status };
    }

    const errMsg = `FCM HTTP ${response.status}`;
    if (outboxId) {
      await query(
        `UPDATE notification_outbox
         SET attempts = attempts + 1,
             delivery_status = CASE WHEN attempts + 1 >= 3 THEN 'FAILED' ELSE 'PENDING' END,
             next_retry_at = NOW() + INTERVAL '2 minutes',
             last_error = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [errMsg, outboxId]
      );
    }
    return { pushed: false, reason: errMsg };
  } catch (error) {
    logger.warn('FCM push delivery failed; in-app notification remains persisted.', {
      userId: notification.user_id,
      message: error.message,
    });
    if (outboxId) {
      await query(
        `UPDATE notification_outbox
         SET attempts = attempts + 1,
             delivery_status = CASE WHEN attempts + 1 >= 3 THEN 'FAILED' ELSE 'PENDING' END,
             next_retry_at = NOW() + INTERVAL '2 minutes',
             last_error = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [error.message, outboxId]
      ).catch(() => {});
    }
    return { pushed: false, reason: 'FCM_REQUEST_FAILED' };
  }
}

/**
 * Legacy helper alias kept for backward compatibility.
 */
async function dispatchFcmPush(opts) {
  return deliverOutboxPush(null, {
    id: opts.referenceId || '',
    user_id: opts.userId,
    title: opts.title,
    message: opts.message,
    category: opts.notificationType,
    notification_type: opts.notificationType,
    reference_type: opts.referenceType,
    reference_id: opts.referenceId,
  });
}

/**
 * Persists an in-app notification (honoring user preferences and dedupKey),
 * queues an outbox entry for FCM push delivery, and emits Socket.IO real-time event.
 */
async function notifyUser(
  {
    userId,
    title,
    message,
    notificationType = 'GENERAL',
    category = null,
    referenceType = null,
    referenceId = null,
    actionUrl = null,
    dedupKey = null,
  },
  dbClient = null
) {
  const executor = dbClient || pool;
  const effectiveCategory = category || notificationType;

  const allowed = await isCategoryEnabledForUser(userId, effectiveCategory, executor);
  if (!allowed) {
    return { created: false, skippedByPreference: true, notification: null, outboxId: null };
  }

  const insertRes = await executor.query(
    `INSERT INTO notifications (
      user_id, title, message, notification_type, category, reference_type, reference_id, action_url, dedup_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
    RETURNING *`,
    [
      userId,
      title,
      message,
      notificationType,
      effectiveCategory,
      referenceType,
      referenceId,
      actionUrl,
      dedupKey,
    ]
  );

  if (!insertRes.rowCount) {
    return { created: false, deduplicated: true, notification: null, outboxId: null };
  }

  const notification = insertRes.rows[0];

  const outboxRes = await executor.query(
    `INSERT INTO notification_outbox (notification_id, user_id, channel, delivery_status, next_retry_at)
     VALUES ($1, $2, 'FCM_PUSH', 'PENDING', NOW())
     RETURNING id`,
    [notification.id, userId]
  );
  const outboxId = outboxRes.rows[0].id;

  if (!dbClient) {
    dispatchPostCommitNotification(notification, outboxId);
  }

  return { created: true, deduplicated: false, notification, outboxId };
}

function dispatchPostCommitNotification(notification, outboxId = null) {
  if (!notification) return;
  if (realtimeEmitter) {
    try {
      realtimeEmitter(notification.user_id, 'notification:new', notification);
    } catch (err) {
      logger.warn('Realtime notification emit failed.', { message: err.message });
    }
  }
  deliverOutboxPush(outboxId, notification).catch(() => {});
}

async function retryPendingOutboxNotifications() {
  const res = await query(
    `SELECT o.id AS outbox_id, n.*
     FROM notification_outbox o
     JOIN notifications n ON n.id = o.notification_id
     WHERE o.delivery_status = 'PENDING'
       AND o.attempts < 3
       AND (o.next_retry_at IS NULL OR o.next_retry_at <= NOW())
     ORDER BY o.created_at ASC
     LIMIT 50`
  );

  for (const row of res.rows) {
    await deliverOutboxPush(row.outbox_id, row);
  }
  return res.rowCount;
}

async function getMyNotifications(userId, { category, unreadOnly = false, page = 1, limit = 20 } = {}) {
  const values = [userId];
  const where = ['user_id = $1', 'archived_at IS NULL'];
  if (category) {
    values.push(String(category).toUpperCase());
    where.push(`COALESCE(category, notification_type) = $${values.length}`);
  }
  if (unreadOnly) {
    where.push('is_read = FALSE');
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const countParams = [...values];
  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const [listRes, countRes, unreadRes] = await Promise.all([
    query(
      `SELECT * FROM notifications ${whereSql} ORDER BY created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      values
    ),
    query(`SELECT COUNT(*)::INTEGER AS total FROM notifications ${whereSql}`, countParams),
    query(
      `SELECT COUNT(*)::INTEGER AS unread FROM notifications WHERE user_id = $1 AND archived_at IS NULL AND is_read = FALSE`,
      [userId]
    ),
  ]);

  return {
    items: listRes.rows,
    unread_count: unreadRes.rows[0].unread,
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function markNotificationRead(userId, notificationId) {
  const res = await query(
    `UPDATE notifications SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [notificationId, userId]
  );
  return res.rows[0] || null;
}

async function markAllNotificationsRead(userId) {
  const res = await query(
    `UPDATE notifications SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE user_id = $1 AND is_read = FALSE AND archived_at IS NULL`,
    [userId]
  );
  return { updated: res.rowCount };
}

async function archiveNotification(userId, notificationId) {
  const res = await query(
    `UPDATE notifications SET archived_at = NOW(), is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE id = $1 AND user_id = $2 RETURNING id`,
    [notificationId, userId]
  );
  return res.rowCount > 0;
}

async function getPreferences(userId, role) {
  const catalog = ROLE_PREFERENCE_CATALOG[String(role || 'STUDENT').toUpperCase()] || ROLE_PREFERENCE_CATALOG.STUDENT;
  const savedRes = await query(
    `SELECT category, enabled, is_mandatory FROM notification_preferences WHERE user_id = $1`,
    [userId]
  );
  const savedMap = new Map(savedRes.rows.map((r) => [r.category, r]));

  return catalog.map((item) => {
    const saved = savedMap.get(item.category);
    const isMandatory = item.mandatory || MANDATORY_CATEGORIES.has(item.category);
    return {
      category: item.category,
      label: item.label,
      mandatory: isMandatory,
      enabled: isMandatory ? true : saved ? Boolean(saved.enabled) : true,
    };
  });
}

async function updatePreferences(userId, role, preferences = []) {
  const catalog = ROLE_PREFERENCE_CATALOG[String(role || 'STUDENT').toUpperCase()] || ROLE_PREFERENCE_CATALOG.STUDENT;
  const allowedMap = new Map(catalog.map((c) => [c.category, c]));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const item of preferences) {
      const cat = String(item.category || '').toUpperCase();
      const spec = allowedMap.get(cat);
      if (!spec) continue;
      const isMandatory = spec.mandatory || MANDATORY_CATEGORIES.has(cat);
      if (isMandatory && item.enabled === false) {
        const err = new Error(`Critical notification "${spec.label}" cannot be disabled by institutional policy.`);
        err.statusCode = 400;
        throw err;
      }
      const enabled = isMandatory ? true : Boolean(item.enabled);
      await client.query(
        `INSERT INTO notification_preferences (user_id, category, enabled, is_mandatory)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, category) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           is_mandatory = EXCLUDED.is_mandatory,
           updated_at = NOW()`,
        [userId, cat, enabled, isMandatory]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getPreferences(userId, role);
}

async function registerDeviceToken(userId, { device_token, platform = 'WEB' }) {
  const token = String(device_token || '').trim();
  const normPlatform = String(platform || 'WEB').toUpperCase();
  if (!token) {
    const err = new Error('device_token is required.');
    err.statusCode = 400;
    throw err;
  }
  if (!['ANDROID', 'IOS', 'WEB'].includes(normPlatform)) {
    const err = new Error('platform must be ANDROID, IOS, or WEB.');
    err.statusCode = 400;
    throw err;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Deactivate any stale registration of this token owned by another user
    await client.query(
      `UPDATE device_tokens SET is_active = FALSE, invalidated_at = NOW(), invalidation_reason = 'Reassigned to active user'
       WHERE device_token = $1 AND user_id <> $2 AND is_active = TRUE`,
      [token, userId]
    );
    const existing = await client.query(
      `SELECT id FROM device_tokens WHERE user_id = $1 AND device_token = $2 LIMIT 1`,
      [userId, token]
    );
    let row;
    if (existing.rowCount) {
      row = (
        await client.query(
          `UPDATE device_tokens SET is_active = TRUE, platform = $1, invalidated_at = NULL, invalidation_reason = NULL, last_used_at = NOW(), updated_at = NOW()
           WHERE id = $2 RETURNING id, platform, is_active, created_at`,
          [normPlatform, existing.rows[0].id]
        )
      ).rows[0];
    } else {
      row = (
        await client.query(
          `INSERT INTO device_tokens (user_id, device_token, platform, is_active, last_used_at)
           VALUES ($1, $2, $3, TRUE, NOW()) RETURNING id, platform, is_active, created_at`,
          [userId, token, normPlatform]
        )
      ).rows[0];
    }
    await client.query('COMMIT');
    return row;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function deactivateDeviceToken(userId, deviceToken) {
  await query(
    `UPDATE device_tokens SET is_active = FALSE, invalidated_at = NOW(), invalidation_reason = 'User unregistered'
     WHERE user_id = $1 AND device_token = $2`,
    [userId, String(deviceToken || '').trim()]
  );
  return true;
}

async function notifyExpiringPasses(daysAhead = 7) {
  const res = await query(
    `SELECT tp.id, tp.pass_number, tp.user_id, tp.valid_until
     FROM transport_passes tp
     WHERE tp.status = 'ACTIVE'
       AND tp.valid_until >= CURRENT_DATE
       AND tp.valid_until <= CURRENT_DATE + ($1 || ' days')::INTERVAL`,
    [String(daysAhead)]
  );
  let sentCount = 0;
  for (const row of res.rows) {
    const validUntil =
      row.valid_until instanceof Date ? row.valid_until.toISOString().slice(0, 10) : String(row.valid_until).slice(0, 10);
    const out = await notifyUser({
      userId: row.user_id,
      title: `Transport Pass ${row.pass_number} Expiring Soon`,
      message: `Your digital transport pass (${row.pass_number}) expires on ${validUntil}. Apply for renewal to avoid service interruption.`,
      notificationType: 'TRANSPORT_PASS_EXPIRING',
      category: 'TRANSPORT_PASS_EXPIRING',
      referenceType: 'TRANSPORT_PASS',
      referenceId: row.id,
      dedupKey: `pass-expiring:${row.id}:${validUntil}`,
    });
    if (out.created) sentCount += 1;
  }
  return sentCount;
}

module.exports = {
  ROLE_PREFERENCE_CATALOG,
  MANDATORY_CATEGORIES,
  registerRealtimeEmitter,
  notifyUser,
  dispatchPostCommitNotification,
  dispatchFcmPush,
  retryPendingOutboxNotifications,
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  archiveNotification,
  getPreferences,
  updatePreferences,
  registerDeviceToken,
  deactivateDeviceToken,
  notifyExpiringPasses,
};
