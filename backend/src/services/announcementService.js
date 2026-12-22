const { pool, query } = require('../config/database');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const VALID_TARGET_ROLES = new Set(['STUDENT', 'STAFF', 'DRIVER', 'ADMIN']);

function validateAnnouncementPayload(body) {
  if (!body.title || !String(body.title).trim()) {
    throw httpError(400, 'Announcement title is required.');
  }
  if (!body.message || !String(body.message).trim()) {
    throw httpError(400, 'Announcement message is required.');
  }
  const roles = Array.isArray(body.target_roles)
    ? body.target_roles.map((r) => String(r).toUpperCase()).filter((r) => VALID_TARGET_ROLES.has(r))
    : [];
  if (!roles.length) {
    throw httpError(400, 'Select at least one target audience role.');
  }
  const departments = Array.isArray(body.target_departments)
    ? body.target_departments.map((d) => String(d).trim()).filter(Boolean)
    : null;
  return {
    title: String(body.title).trim(),
    message: String(body.message).trim(),
    target_roles: roles,
    target_departments: departments && departments.length ? departments : null,
    target_route_id: body.target_route_id || null,
    scheduled_for: body.scheduled_for || null,
  };
}

async function resolveAudienceUserIds(client, announcement) {
  const values = [announcement.target_roles];
  const where = ['u.is_active = TRUE', 'r.role_name = ANY($1::text[])'];

  if (announcement.target_departments && announcement.target_departments.length) {
    values.push(announcement.target_departments.map((d) => d.toLowerCase()));
    where.push(`(
      LOWER(sp.department) = ANY($${values.length}::text[])
      OR LOWER(st.department) = ANY($${values.length}::text[])
      OR LOWER(dp.department) = ANY($${values.length}::text[])
    )`);
  }

  if (announcement.target_route_id) {
    values.push(announcement.target_route_id);
    where.push(`EXISTS (
      SELECT 1 FROM passenger_allocations pa
      WHERE pa.user_id = u.id AND pa.allocation_status = 'ACTIVE' AND pa.route_id = $${values.length}
    )`);
  }

  const res = await client.query(
    `SELECT DISTINCT u.id, r.role_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     LEFT JOIN driver_profiles dp ON dp.user_id = u.id
     WHERE ${where.join(' AND ')}`,
    values
  );

  return res.rows;
}

async function createAnnouncement(body, adminId) {
  const data = validateAnnouncementPayload(body);
  const status = data.scheduled_for ? 'SCHEDULED' : 'DRAFT';
  const res = await query(
    `INSERT INTO announcements (
      title, message, target_roles, target_departments, target_route_id, status, scheduled_for, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *`,
    [
      data.title,
      data.message,
      data.target_roles,
      data.target_departments,
      data.target_route_id,
      status,
      data.scheduled_for,
      adminId,
    ]
  );
  return res.rows[0];
}

async function listAnnouncements({ status, page = 1, limit = 20 } = {}) {
  const values = [];
  const where = [];
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`a.status = $${values.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(`SELECT COUNT(*)::INTEGER AS total FROM announcements a ${whereSql}`, values);
  values.push(limit, (page - 1) * limit);

  const listRes = await query(
    `SELECT a.*, r.route_name, r.route_code, u.full_name AS created_by_name, pub.full_name AS published_by_name
     FROM announcements a
     LEFT JOIN routes r ON r.id = a.target_route_id
     JOIN users u ON u.id = a.created_by
     LEFT JOIN users pub ON pub.id = a.published_by
     ${whereSql}
     ORDER BY a.created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );

  return {
    items: listRes.rows,
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function updateAnnouncement(id, body) {
  const existing = await query(`SELECT * FROM announcements WHERE id = $1 LIMIT 1`, [id]);
  if (!existing.rowCount) throw httpError(404, 'Announcement not found.');
  if (existing.rows[0].status === 'PUBLISHED') {
    throw httpError(409, 'Published announcements cannot be edited.');
  }
  const data = validateAnnouncementPayload({ ...existing.rows[0], ...body });
  const nextStatus = data.scheduled_for ? 'SCHEDULED' : 'DRAFT';

  const res = await query(
    `UPDATE announcements SET
      title = $1, message = $2, target_roles = $3, target_departments = $4,
      target_route_id = $5, scheduled_for = $6, status = $7, updated_at = NOW()
     WHERE id = $8 RETURNING *`,
    [
      data.title,
      data.message,
      data.target_roles,
      data.target_departments,
      data.target_route_id,
      data.scheduled_for,
      nextStatus,
      id,
    ]
  );
  return res.rows[0];
}

async function publishAnnouncement(id, adminId) {
  const client = await pool.connect();
  const postCommit = [];
  let publishedRow;

  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM announcements WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Announcement not found.');
    const ann = res.rows[0];
    if (ann.status === 'PUBLISHED') {
      throw httpError(409, 'Announcement has already been published.');
    }
    if (ann.status === 'CANCELLED') {
      throw httpError(409, 'Cancelled announcements cannot be published.');
    }

    const recipients = await resolveAudienceUserIds(client, ann);
    for (const rec of recipients) {
      const n = await notifyUser(
        {
          userId: rec.id,
          title: ann.title,
          message: ann.message,
          notificationType: 'GENERAL_ANNOUNCEMENT',
          category: 'GENERAL_ANNOUNCEMENT',
          referenceType: 'ANNOUNCEMENT',
          referenceId: id,
          dedupKey: `announcement:${id}:${rec.id}`,
        },
        client
      );
      if (n.notification) postCommit.push({ notification: n.notification, outboxId: n.outboxId });
    }

    const upd = await client.query(
      `UPDATE announcements
       SET status = 'PUBLISHED', published_at = NOW(), published_by = $1, recipient_count = $2, updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [adminId, recipients.length, id]
    );
    publishedRow = upd.rows[0];

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'PUBLISH_ANNOUNCEMENT', 'ANNOUNCEMENT', $2, $3::jsonb)`,
      [adminId, id, JSON.stringify({ recipient_count: recipients.length, target_roles: ann.target_roles })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  postCommit.forEach((p) => dispatchPostCommitNotification(p.notification, p.outboxId));
  return publishedRow;
}

async function publishDueScheduledAnnouncements() {
  const dueRes = await query(
    `SELECT id, created_by FROM announcements WHERE status = 'SCHEDULED' AND scheduled_for <= NOW() LIMIT 10`
  );
  let count = 0;
  for (const row of dueRes.rows) {
    await publishAnnouncement(row.id, row.created_by).catch(() => {});
    count += 1;
  }
  return count;
}

module.exports = {
  createAnnouncement,
  listAnnouncements,
  updateAnnouncement,
  publishAnnouncement,
  publishDueScheduledAnnouncements,
};
