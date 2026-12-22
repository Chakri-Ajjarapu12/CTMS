const { query } = require('../config/database');
const { sanitizeSpreadsheetCell } = require('../utils/exportFormatters');

function formatDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

async function generateAttendanceReport({
  reportType = 'daily',
  from,
  to,
  routeId,
  category,
  driverId,
} = {}) {
  let fromDate = from;
  let toDate = to;
  if (!fromDate || !toDate) {
    const dateDefaults = await query(
      `SELECT (CURRENT_DATE - INTERVAL '30 days')::date::text AS default_from,
              CURRENT_DATE::text AS default_to`
    );
    fromDate = fromDate || dateDefaults.rows[0].default_from;
    toDate = toDate || dateDefaults.rows[0].default_to;
  }
  const type = String(reportType).toLowerCase();

  if (type === 'route') {
    const values = [fromDate, toDate];
    let routeFilter = '';
    if (routeId) {
      values.push(routeId);
      routeFilter = `AND r.id = $3`;
    }
    const res = await query(
      `SELECT r.route_code, r.route_name,
              COUNT(DISTINCT t.id)::INTEGER AS total_trips,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'DROPPED_OFF')::INTEGER AS dropped_off,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickups
       FROM routes r
       LEFT JOIN trips t ON t.route_id = r.id AND t.trip_date BETWEEN $1 AND $2
       LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
       WHERE 1=1 ${routeFilter}
       GROUP BY r.id, r.route_code, r.route_name
       ORDER BY r.route_code ASC`,
      values
    );
    return { report_type: type, from: fromDate, to: toDate, rows: res.rows };
  }

  if (type === 'student' || type === 'staff') {
    const cat = type.toUpperCase();
    const res = await query(
      `SELECT u.full_name AS passenger_name,
              COALESCE(sp.student_registration_number, st.employee_id) AS id_number,
              COALESCE(sp.department, st.department) AS department,
              COUNT(ta.id)::INTEGER AS total_records,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickups
       FROM trip_attendance ta
       JOIN trips t ON t.id = ta.trip_id
       JOIN users u ON u.id = ta.passenger_user_id
       JOIN roles rl ON rl.id = u.role_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN staff_profiles st ON st.user_id = u.id
       WHERE rl.role_name = $1 AND t.trip_date BETWEEN $2 AND $3
       GROUP BY u.id, u.full_name, sp.student_registration_number, st.employee_id, sp.department, st.department
       ORDER BY u.full_name ASC`,
      [cat, fromDate, toDate]
    );
    return { report_type: type, from: fromDate, to: toDate, rows: res.rows };
  }

  if (type === 'driver_operations') {
    const values = [fromDate, toDate];
    let drvFilter = '';
    if (driverId) {
      values.push(driverId);
      drvFilter = `AND dp.id = $3`;
    }
    const res = await query(
      `SELECT u.full_name AS driver_name, dp.employee_id,
              COUNT(DISTINCT t.id)::INTEGER AS total_trips,
              COUNT(DISTINCT t.id) FILTER (WHERE t.trip_status = 'COMPLETED')::INTEGER AS completed_trips,
              COUNT(DISTINCT t.id) FILTER (WHERE t.trip_status = 'DELAYED')::INTEGER AS delayed_trips,
              COUNT(DISTINCT oi.id)::INTEGER AS reported_issues
       FROM driver_profiles dp
       JOIN users u ON u.id = dp.user_id
       LEFT JOIN trips t ON t.driver_id = dp.id AND t.trip_date BETWEEN $1 AND $2
       LEFT JOIN operational_issues oi ON oi.trip_id = t.id
       WHERE 1=1 ${drvFilter}
       GROUP BY dp.id, u.full_name, dp.employee_id
       ORDER BY u.full_name ASC`,
      values
    );
    return { report_type: type, from: fromDate, to: toDate, rows: res.rows };
  }

  if (type === 'missed_pickups') {
    const res = await query(
      `SELECT t.trip_date, r.route_code, r.route_name, u.full_name AS passenger_name,
              pa.applicant_type, bs.stop_name AS boarding_stop, ta.attendance_status, ta.remarks
       FROM trip_attendance ta
       JOIN trips t ON t.id = ta.trip_id
       JOIN routes r ON r.id = t.route_id
       JOIN passenger_allocations pa ON pa.id = ta.passenger_allocation_id
       JOIN users u ON u.id = ta.passenger_user_id
       JOIN stops bs ON bs.id = ta.boarding_stop_id
       WHERE ta.attendance_status IN ('MISSED_PICKUP', 'ABSENT')
         AND t.trip_date BETWEEN $1 AND $2
       ORDER BY t.trip_date DESC, r.route_code ASC`,
      [fromDate, toDate]
    );
    return {
      report_type: type,
      from: fromDate,
      to: toDate,
      rows: res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
    };
  }

  if (type === 'incidents') {
    const res = await query(
      `SELECT oi.reported_at, oi.issue_type, oi.severity, oi.status, oi.delay_minutes, oi.description,
              r.route_code, r.route_name, v.registration_number, u.full_name AS driver_name
       FROM operational_issues oi
       JOIN trips t ON t.id = oi.trip_id
       JOIN routes r ON r.id = t.route_id
       JOIN vehicles v ON v.id = oi.vehicle_id
       JOIN driver_profiles dp ON dp.id = oi.driver_id
       JOIN users u ON u.id = dp.user_id
       WHERE oi.reported_at::date BETWEEN $1 AND $2
       ORDER BY oi.reported_at DESC`,
      [fromDate, toDate]
    );
    return { report_type: type, from: fromDate, to: toDate, rows: res.rows };
  }

  // Default: daily / trip-wise report
  const values = [fromDate, toDate];
  let extra = '';
  if (routeId) {
    values.push(routeId);
    extra += ` AND t.route_id = $${values.length}`;
  }
  if (category) {
    values.push(String(category).toUpperCase());
    extra += ` AND rl.role_name = $${values.length}`;
  }

  const res = await query(
    `SELECT t.trip_date, t.id AS trip_id, r.route_code, r.route_name, v.registration_number,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'DROPPED_OFF')::INTEGER AS dropped_off,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickups
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
     LEFT JOIN users u ON u.id = ta.passenger_user_id
     LEFT JOIN roles rl ON rl.id = u.role_id
     WHERE t.trip_date BETWEEN $1 AND $2 ${extra}
     GROUP BY t.id, t.trip_date, r.route_code, r.route_name, v.registration_number
     ORDER BY t.trip_date DESC, r.route_code ASC`,
    values
  );

  return {
    report_type: type,
    from: fromDate,
    to: toDate,
    rows: res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
  };
}

function reportToCsv(report) {
  const rows = report.rows || [];
  if (!rows.length) return 'No data available\n';
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${sanitizeSpreadsheetCell(v).replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => esc(row[h])).join(','));
  }
  return lines.join('\n');
}

module.exports = {
  generateAttendanceReport,
  reportToCsv,
};
