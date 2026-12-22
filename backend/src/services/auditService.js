const { pool, query } = require('../config/database');
const logger = require('../utils/logger');

const REDACTED_KEYS = new Set([
  'password',
  'confirm_password',
  'password_hash',
  'secret',
  'jwt_access_secret',
  'pass_token_secret',
  'fcm_server_key',
  'smtp_password',
  'db_password',
  'database_url',
  'private_key',
  'api_key',
  'authorization',
  'cookie',
  'token',
  'raw_token',
  'reset_token',
  'device_token',
  'access_token',
  'refresh_token',
  'verification_token',
  'verification_token_hash',
  'verification_token_encrypted',
]);

function sanitizeAuditValue(obj) {
  if (!obj || typeof obj !== 'object') return obj ?? null;
  if (Array.isArray(obj)) return obj.map(sanitizeAuditValue);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeAuditValue(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Appends an immutable audit entry to audit_logs without ever storing passwords or raw tokens.
 */
async function logAudit(
  {
    userId = null,
    action,
    entityType,
    entityId = null,
    oldValues = null,
    newValues = null,
    ipAddress = null,
    correlationId = null,
    metadata = null,
  },
  dbClient = null
) {
  try {
    const executor = dbClient || pool;
    await executor.query(
      `INSERT INTO audit_logs (
        user_id, action, entity_type, entity_id, old_values, new_values, ip_address, correlation_id, metadata
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb)`,
      [
        userId,
        String(action || 'UNKNOWN').slice(0, 80),
        String(entityType || 'SYSTEM').slice(0, 80),
        entityId ? String(entityId).slice(0, 100) : null,
        oldValues ? JSON.stringify(sanitizeAuditValue(oldValues)) : null,
        newValues ? JSON.stringify(sanitizeAuditValue(newValues)) : null,
        ipAddress || null,
        correlationId || null,
        metadata ? JSON.stringify(sanitizeAuditValue(metadata)) : null,
      ]
    );
  } catch (err) {
    logger.warn('Failed to write audit log entry.', { action, entityType, message: err.message });
  }
}

async function listAuditLogs({ userId, action, entityType, from, to, search, page = 1, limit = 25 } = {}) {
  const values = [];
  const where = [];
  if (userId) {
    values.push(userId);
    where.push(`al.user_id = $${values.length}`);
  }
  if (action) {
    values.push(`%${action.trim()}%`);
    where.push(`al.action ILIKE $${values.length}`);
  }
  if (entityType) {
    values.push(String(entityType).toUpperCase());
    where.push(`al.entity_type = $${values.length}`);
  }
  if (from) {
    values.push(from);
    where.push(`al.created_at::date >= $${values.length}`);
  }
  if (to) {
    values.push(to);
    where.push(`al.created_at::date <= $${values.length}`);
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      al.action ILIKE $${values.length}
      OR al.entity_type ILIKE $${values.length}
      OR al.entity_id ILIKE $${values.length}
      OR u.full_name ILIKE $${values.length}
      OR u.email ILIKE $${values.length}
    )`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id
     ${whereSql}`,
    values
  );

  values.push(limit, (page - 1) * limit);
  const listRes = await query(
    `SELECT al.id, al.user_id, al.action, al.entity_type, al.entity_id,
            al.old_values, al.new_values, al.ip_address::text AS ip_address,
            al.correlation_id, al.metadata, al.created_at,
            u.full_name AS actor_name, u.email AS actor_email, r.role_name AS actor_role
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.user_id
     LEFT JOIN roles r ON r.id = u.role_id
     ${whereSql}
     ORDER BY al.created_at DESC, al.id DESC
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

module.exports = {
  logAudit,
  listAuditLogs,
  sanitizeAuditValue,
};
