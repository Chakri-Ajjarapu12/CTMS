const { query } = require('../config/database');

async function getAdminTransportStats() {
  const res = await query(`
    SELECT
      (SELECT COUNT(*)::INTEGER FROM transport_applications) AS total_applications,
      (SELECT COUNT(*)::INTEGER FROM transport_applications WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')) AS pending_applications,
      (SELECT COUNT(*)::INTEGER FROM transport_applications WHERE status = 'WAITLISTED') AS waitlisted_applications,
      (SELECT COUNT(*)::INTEGER FROM transport_applications WHERE status = 'APPROVED') AS approved_applications,
      (SELECT COUNT(*)::INTEGER FROM transport_applications WHERE status = 'REJECTED') AS rejected_applications,
      (SELECT COUNT(*)::INTEGER FROM passenger_allocations WHERE allocation_status = 'ACTIVE' AND transport_end_date >= CURRENT_DATE) AS active_passengers,
      (SELECT COUNT(*)::INTEGER FROM transport_passes WHERE status = 'ACTIVE' AND valid_until >= CURRENT_DATE) AS active_passes,
      (SELECT COUNT(*)::INTEGER FROM transport_change_requests WHERE status = 'PENDING') AS pending_change_requests
  `);
  return res.rows[0];
}

async function getApplicantTransportSummary(userId) {
  const [appRes, allocRes, passRes, crRes, notifRes] = await Promise.all([
    query(
      `SELECT ta.id, ta.application_number, ta.status, ta.academic_period, ta.application_type,
              ta.submitted_at, ta.rejection_reason, ta.waitlist_note, ta.waitlist_position,
              ta.info_request_note, ta.transport_start_date, ta.transport_end_date,
              r.route_name, r.route_code, bs.stop_name AS boarding_stop_name,
              ds.stop_name AS dropoff_stop_name, s.schedule_name, s.schedule_code,
              s.departure_time, s.estimated_arrival_time
       FROM transport_applications ta
       JOIN routes r ON r.id = ta.route_id
       JOIN stops bs ON bs.id = ta.boarding_stop_id
       LEFT JOIN stops ds ON ds.id = ta.dropoff_stop_id
       JOIN schedules s ON s.id = ta.schedule_id
       WHERE ta.user_id = $1
       ORDER BY ta.created_at DESC
       LIMIT 1`,
      [userId]
    ),
    query(
      `SELECT pa.id, pa.passenger_code, pa.allocation_status, pa.seat_number, pa.academic_period,
              pa.transport_start_date, pa.transport_end_date,
              r.id AS route_id, r.route_name, r.route_code,
              bs.stop_name AS boarding_stop_name, ds.stop_name AS dropoff_stop_name,
              s.id AS schedule_id, s.schedule_name, s.schedule_code, s.departure_time, s.estimated_arrival_time,
              v.registration_number AS vehicle_registration, v.vehicle_name
       FROM passenger_allocations pa
       JOIN routes r ON r.id = pa.route_id
       JOIN stops bs ON bs.id = pa.boarding_stop_id
       LEFT JOIN stops ds ON ds.id = pa.dropoff_stop_id
       JOIN schedules s ON s.id = pa.schedule_id
       JOIN vehicles v ON v.id = s.vehicle_id
       WHERE pa.user_id = $1
       ORDER BY CASE WHEN pa.allocation_status = 'ACTIVE' THEN 0 ELSE 1 END, pa.created_at DESC
       LIMIT 1`,
      [userId]
    ),
    query(
      `SELECT tp.id, tp.pass_number, tp.valid_from, tp.valid_until,
              CASE WHEN tp.status = 'ACTIVE' AND tp.valid_until < CURRENT_DATE THEN 'EXPIRED' ELSE tp.status END AS status
       FROM transport_passes tp
       WHERE tp.user_id = $1
       ORDER BY CASE WHEN tp.status = 'ACTIVE' THEN 0 ELSE 1 END, tp.issued_at DESC
       LIMIT 1`,
      [userId]
    ),
    query(
      `SELECT COUNT(*)::INTEGER AS pending_change_requests
       FROM transport_change_requests
       WHERE user_id = $1 AND status = 'PENDING'`,
      [userId]
    ),
    query(
      `SELECT COUNT(*)::INTEGER AS unread_notifications
       FROM notifications
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    ),
  ]);

  return {
    latest_application: appRes.rows[0] || null,
    active_allocation: allocRes.rows[0] || null,
    latest_pass: passRes.rows[0] || null,
    pending_change_requests: crRes.rows[0]?.pending_change_requests || 0,
    unread_notifications: notifRes.rows[0]?.unread_notifications || 0,
  };
}

module.exports = {
  getAdminTransportStats,
  getApplicantTransportSummary,
};
