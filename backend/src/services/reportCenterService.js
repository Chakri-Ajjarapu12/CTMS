const { query } = require('../config/database');
const { buildCsvBuffer, buildXlsxBuffer, buildPdfBuffer } = require('../utils/exportFormatters');
const { logAudit } = require('./auditService');

function formatDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

const REPORT_TITLES = {
  passengers: 'CTMS Passenger Allocation Report',
  applications: 'CTMS Transport Applications Report',
  passes: 'CTMS Digital Transport Passes Report',
  routes: 'CTMS Route Utilization Report',
  schedules: 'CTMS Bus Schedules Report',
  vehicles: 'CTMS Fleet & Vehicle Report',
  drivers: 'CTMS Drivers & License Compliance Report',
  trips: 'CTMS Trip Operations Report',
  attendance: 'CTMS Daily Trip Attendance Report',
  missed_pickups: 'CTMS Missed Pickups & Absences Report',
  incidents: 'CTMS Operational Incidents Report',
  notification_delivery: 'CTMS Notification Delivery Report',
};

async function runReportQuery(filters = {}) {
  const category = String(filters.report_type || filters.type || 'attendance').toLowerCase();
  let from = filters.from;
  let to = filters.to;
  if (!from || !to) {
    const dateDefaults = await query(
      `SELECT (CURRENT_DATE - INTERVAL '30 days')::date::text AS default_from,
              CURRENT_DATE::text AS default_to`
    );
    from = from || dateDefaults.rows[0].default_from;
    to = to || dateDefaults.rows[0].default_to;
  }

  if (category === 'passengers') {
    const values = [];
    const where = [];
    if (filters.route_id) {
      values.push(filters.route_id);
      where.push(`pa.route_id = $${values.length}`);
    }
    if (filters.applicant_type) {
      values.push(String(filters.applicant_type).toUpperCase());
      where.push(`pa.applicant_type = $${values.length}`);
    }
    if (filters.status) {
      values.push(String(filters.status).toUpperCase());
      where.push(`pa.allocation_status = $${values.length}`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const res = await query(
      `SELECT pa.passenger_code, u.full_name AS passenger_name, pa.applicant_type,
              COALESCE(sp.student_registration_number, st.employee_id) AS institutional_id,
              r.route_code, bs.stop_name AS boarding_stop, s.schedule_code,
              pa.seat_number, pa.allocation_status, pa.transport_start_date, pa.transport_end_date
       FROM passenger_allocations pa
       JOIN users u ON u.id = pa.user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN staff_profiles st ON st.user_id = u.id
       JOIN routes r ON r.id = pa.route_id
       JOIN stops bs ON bs.id = pa.boarding_stop_id
       JOIN schedules s ON s.id = pa.schedule_id
       ${w}
       ORDER BY pa.created_at DESC LIMIT 2000`,
      values
    );
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({
        ...r,
        transport_start_date: formatDateOnly(r.transport_start_date),
        transport_end_date: formatDateOnly(r.transport_end_date),
      })),
    };
  }

  if (category === 'applications') {
    const values = [from, to];
    const where = ['ta.created_at::date BETWEEN $1 AND $2'];
    if (filters.status) {
      values.push(String(filters.status).toUpperCase());
      where.push(`ta.status = $${values.length}`);
    }
    if (filters.route_id) {
      values.push(filters.route_id);
      where.push(`ta.route_id = $${values.length}`);
    }
    if (filters.applicant_type) {
      values.push(String(filters.applicant_type).toUpperCase());
      where.push(`ta.applicant_type = $${values.length}`);
    }
    const res = await query(
      `SELECT ta.application_number, ta.application_type, ta.applicant_type, u.full_name AS applicant_name,
              r.route_code, bs.stop_name AS boarding_stop, ta.academic_period, ta.status, ta.submitted_at
       FROM transport_applications ta
       JOIN users u ON u.id = ta.user_id
       JOIN routes r ON r.id = ta.route_id
       JOIN stops bs ON bs.id = ta.boarding_stop_id
       WHERE ${where.join(' AND ')}
       ORDER BY ta.created_at DESC LIMIT 2000`,
      values
    );
    return { report_type: category, title: REPORT_TITLES[category], rows: res.rows };
  }

  if (category === 'passes') {
    const values = [];
    const where = [];
    if (filters.status) {
      values.push(String(filters.status).toUpperCase());
      where.push(`tp.status = $${values.length}`);
    }
    if (filters.route_id) {
      values.push(filters.route_id);
      where.push(`pa.route_id = $${values.length}`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const res = await query(
      `SELECT tp.pass_number, u.full_name AS holder_name, pa.applicant_type, r.route_code,
              bs.stop_name AS boarding_stop, tp.valid_from, tp.valid_until, tp.status, tp.issued_at
       FROM transport_passes tp
       JOIN passenger_allocations pa ON pa.id = tp.passenger_allocation_id
       JOIN users u ON u.id = tp.user_id
       JOIN routes r ON r.id = pa.route_id
       JOIN stops bs ON bs.id = pa.boarding_stop_id
       ${w}
       ORDER BY tp.issued_at DESC LIMIT 2000`,
      values
    );
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({
        ...r,
        valid_from: formatDateOnly(r.valid_from),
        valid_until: formatDateOnly(r.valid_until),
      })),
    };
  }

  if (category === 'routes') {
    const res = await query(`
      SELECT r.route_code, r.route_name, r.starting_point, r.destination, r.distance_km, r.status,
             COUNT(DISTINCT rs.stop_id)::INTEGER AS stop_count,
             COUNT(DISTINCT pa.id) FILTER (WHERE pa.allocation_status = 'ACTIVE')::INTEGER AS active_passengers
      FROM routes r
      LEFT JOIN route_stops rs ON rs.route_id = r.id
      LEFT JOIN passenger_allocations pa ON pa.route_id = r.id
      GROUP BY r.id
      ORDER BY r.route_code ASC
    `);
    return { report_type: category, title: REPORT_TITLES[category], rows: res.rows };
  }

  if (category === 'schedules') {
    const res = await query(`
      SELECT s.schedule_code, s.schedule_name, r.route_code, v.registration_number, u.full_name AS driver_name,
             s.departure_time, s.estimated_arrival_time, s.status, s.effective_from, s.effective_until
      FROM schedules s
      JOIN routes r ON r.id = s.route_id
      JOIN vehicles v ON v.id = s.vehicle_id
      JOIN driver_profiles dp ON dp.id = s.driver_id
      JOIN users u ON u.id = dp.user_id
      ORDER BY s.departure_time ASC
    `);
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({
        ...r,
        effective_from: formatDateOnly(r.effective_from),
        effective_until: formatDateOnly(r.effective_until),
      })),
    };
  }

  if (category === 'vehicles') {
    const res = await query(`
      SELECT v.registration_number, v.vehicle_name, v.vehicle_type, v.seating_capacity, v.status,
             v.insurance_expiry_date, v.next_service_date,
             COUNT(vm.id)::INTEGER AS maintenance_count
      FROM vehicles v
      LEFT JOIN vehicle_maintenance vm ON vm.vehicle_id = v.id
      GROUP BY v.id
      ORDER BY v.registration_number ASC
    `);
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({
        ...r,
        insurance_expiry_date: formatDateOnly(r.insurance_expiry_date),
        next_service_date: formatDateOnly(r.next_service_date),
      })),
    };
  }

  if (category === 'drivers') {
    const res = await query(`
      SELECT dp.employee_id, u.full_name AS driver_name, dp.department, dp.license_number,
             dp.license_expiry_date, dp.license_verification_status, dp.employment_status,
             COUNT(t.id)::INTEGER AS total_trips
      FROM driver_profiles dp
      JOIN users u ON u.id = dp.user_id
      LEFT JOIN trips t ON t.driver_id = dp.id
      GROUP BY dp.id, u.full_name
      ORDER BY u.full_name ASC
    `);
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({ ...r, license_expiry_date: formatDateOnly(r.license_expiry_date) })),
    };
  }

  if (category === 'trips') {
    const res = await query(
      `SELECT t.trip_date, r.route_code, v.registration_number, u.full_name AS driver_name,
              t.scheduled_start_time, t.trip_status, t.delay_minutes,
              COALESCE(tts.tracking_status, 'NOT_STARTED') AS tracking_status
       FROM trips t
       JOIN routes r ON r.id = t.route_id
       JOIN vehicles v ON v.id = t.vehicle_id
       JOIN driver_profiles dp ON dp.id = t.driver_id
       JOIN users u ON u.id = dp.user_id
       LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
       WHERE t.trip_date BETWEEN $1 AND $2
       ORDER BY t.trip_date DESC, t.scheduled_start_time ASC LIMIT 2000`,
      [from, to]
    );
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
    };
  }

  if (category === 'missed_pickups') {
    const res = await query(
      `SELECT t.trip_date, r.route_code, u.full_name AS passenger_name, pa.applicant_type,
              bs.stop_name AS boarding_stop, ta.attendance_status, ta.remarks
       FROM trip_attendance ta
       JOIN trips t ON t.id = ta.trip_id
       JOIN routes r ON r.id = t.route_id
       JOIN passenger_allocations pa ON pa.id = ta.passenger_allocation_id
       JOIN users u ON u.id = ta.passenger_user_id
       JOIN stops bs ON bs.id = ta.boarding_stop_id
       WHERE ta.attendance_status IN ('MISSED_PICKUP', 'ABSENT') AND t.trip_date BETWEEN $1 AND $2
       ORDER BY t.trip_date DESC LIMIT 2000`,
      [from, to]
    );
    return {
      report_type: category,
      title: REPORT_TITLES[category],
      rows: res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
    };
  }

  if (category === 'incidents') {
    const values = [from, to];
    let statusFilter = '';
    if (filters.status) {
      values.push(String(filters.status).toUpperCase());
      statusFilter = `AND oi.status = $3`;
    }
    const res = await query(
      `SELECT oi.reported_at, oi.issue_type, oi.severity, oi.status, oi.delay_minutes,
              r.route_code, v.registration_number, u.full_name AS driver_name, oi.description
       FROM operational_issues oi
       JOIN trips t ON t.id = oi.trip_id
       JOIN routes r ON r.id = t.route_id
       JOIN vehicles v ON v.id = oi.vehicle_id
       JOIN driver_profiles dp ON dp.id = oi.driver_id
       JOIN users u ON u.id = dp.user_id
       WHERE oi.reported_at::date BETWEEN $1 AND $2 ${statusFilter}
       ORDER BY oi.reported_at DESC LIMIT 2000`,
      values
    );
    return { report_type: category, title: REPORT_TITLES[category], rows: res.rows };
  }

  if (category === 'notification_delivery') {
    const res = await query(
      `SELECT COALESCE(n.category, n.notification_type) AS category,
              o.channel, o.delivery_status, COUNT(*)::INTEGER AS total_count,
              MAX(o.created_at) AS latest_at
       FROM notification_outbox o
       JOIN notifications n ON n.id = o.notification_id
       WHERE o.created_at::date BETWEEN $1 AND $2
       GROUP BY COALESCE(n.category, n.notification_type), o.channel, o.delivery_status
       ORDER BY category ASC`,
      [from, to]
    );
    return { report_type: category, title: REPORT_TITLES[category], rows: res.rows };
  }

  // Default: attendance
  const res = await query(
    `SELECT t.trip_date, r.route_code, r.route_name, v.registration_number,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'DROPPED_OFF')::INTEGER AS dropped_off,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickups
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
     WHERE t.trip_date BETWEEN $1 AND $2
     GROUP BY t.id, t.trip_date, r.route_code, r.route_name, v.registration_number
     ORDER BY t.trip_date DESC LIMIT 2000`,
    [from, to]
  );
  return {
    report_type: 'attendance',
    title: REPORT_TITLES.attendance,
    rows: res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
  };
}

async function exportReport(filters, format, adminId, correlationId) {
  const report = await runReportQuery(filters);
  const generatedAt = new Date().toISOString();
  const filtersSummary = `from=${filters.from || '30d'}, to=${filters.to || 'today'}${filters.status ? `, status=${filters.status}` : ''}`;

  await logAudit({
    userId: adminId,
    action: 'EXPORT_REPORT',
    entityType: 'REPORT',
    entityId: report.report_type,
    correlationId,
    metadata: { format, row_count: report.rows.length },
  });

  const ext = String(format || 'csv').toLowerCase();
  const meta = { title: report.title, generatedAt, filtersSummary, rows: report.rows };

  if (ext === 'xlsx') {
    return {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `ctms-${report.report_type}-report.xlsx`,
      buffer: buildXlsxBuffer(meta),
    };
  }
  if (ext === 'pdf') {
    return {
      contentType: 'application/pdf',
      filename: `ctms-${report.report_type}-report.pdf`,
      buffer: buildPdfBuffer(meta),
    };
  }
  return {
    contentType: 'text/csv; charset=utf-8',
    filename: `ctms-${report.report_type}-report.csv`,
    buffer: buildCsvBuffer(meta),
  };
}

module.exports = {
  REPORT_TITLES,
  runReportQuery,
  exportReport,
};
