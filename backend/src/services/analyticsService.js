const { query } = require('../config/database');

async function resolveDateRange({ preset = '30d', from, to } = {}) {
  if (from && to) return { from: from.slice(0, 10), to: to.slice(0, 10) };

  const daysMap = { today: 0, '7d': 7, '30d': 30, month: 30, year: 365 };
  const days = daysMap[preset] ?? 30;
  const sql =
    preset === 'month'
      ? `SELECT DATE_TRUNC('month', CURRENT_DATE)::date::text AS from_date, CURRENT_DATE::text AS to_date`
      : `SELECT (CURRENT_DATE - ($1 || ' days')::INTERVAL)::date::text AS from_date, CURRENT_DATE::text AS to_date`;
  const res = preset === 'month' ? await query(sql) : await query(sql, [String(days)]);
  return {
    from: from ? from.slice(0, 10) : res.rows[0].from_date,
    to: to ? to.slice(0, 10) : res.rows[0].to_date,
  };
}

/**
 * Computes real PostgreSQL analytics across fleet, drivers, routes, schedules,
 * applications, passes, attendance, and live operations. Never uses fabricated numbers.
 */
async function getAnalyticsDashboard({ preset = '30d', from, to, routeId, vehicleId, driverId } = {}) {
  const range = await resolveDateRange({ preset, from, to });

  const tripFilters = ['t.trip_date BETWEEN $1 AND $2'];
  const tripParams = [range.from, range.to];
  if (routeId) {
    tripParams.push(routeId);
    tripFilters.push(`t.route_id = $${tripParams.length}`);
  }
  if (vehicleId) {
    tripParams.push(vehicleId);
    tripFilters.push(`t.vehicle_id = $${tripParams.length}`);
  }
  if (driverId) {
    tripParams.push(driverId);
    tripFilters.push(`t.driver_id = $${tripParams.length}`);
  }
  const tripWhere = `WHERE ${tripFilters.join(' AND ')}`;

  const [
    overviewRes,
    usageDailyRes,
    studentVsStaffRes,
    routeUsageRes,
    fleetStatusRes,
    maintenanceRes,
    driverSummaryRes,
    liveOpsRes,
  ] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM users u JOIN roles r ON r.id = u.role_id WHERE r.role_name = 'STUDENT' AND u.is_active = TRUE) AS total_students,
        (SELECT COUNT(*)::INTEGER FROM users u JOIN roles r ON r.id = u.role_id WHERE r.role_name = 'STAFF' AND u.is_active = TRUE) AS total_staff,
        (SELECT COUNT(*)::INTEGER FROM driver_profiles WHERE employment_status = 'ACTIVE') AS active_drivers,
        (SELECT COUNT(*)::INTEGER FROM vehicles) AS total_vehicles,
        (SELECT COUNT(*)::INTEGER FROM vehicles WHERE status = 'AVAILABLE') AS available_vehicles,
        (SELECT COUNT(*)::INTEGER FROM vehicles WHERE status = 'ON_TRIP') AS vehicles_on_trip,
        (SELECT COUNT(*)::INTEGER FROM vehicles WHERE status = 'MAINTENANCE') AS vehicles_maintenance,
        (SELECT COUNT(*)::INTEGER FROM routes WHERE status = 'ACTIVE' AND is_active = TRUE) AS active_routes,
        (SELECT COUNT(*)::INTEGER FROM schedules WHERE status IN ('PUBLISHED', 'ACTIVE') AND is_active = TRUE) AS published_schedules,
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_status IN ('IN_PROGRESS', 'DELAYED')) AS active_trips,
        (SELECT COUNT(*)::INTEGER FROM transport_passes WHERE status = 'ACTIVE' AND valid_until >= CURRENT_DATE) AS active_passes,
        (SELECT COUNT(*)::INTEGER FROM transport_applications WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')) AS pending_applications,
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_date = CURRENT_DATE AND trip_status = 'COMPLETED') AS todays_completed_trips
    `),
    query(
      `SELECT t.trip_date::text AS date,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent,
              COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickups
       FROM trips t
       LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
       ${tripWhere}
       GROUP BY t.trip_date
       ORDER BY t.trip_date ASC`,
      tripParams
    ),
    query(`
      SELECT applicant_type AS category, COUNT(*)::INTEGER AS active_passengers
      FROM passenger_allocations
      WHERE allocation_status = 'ACTIVE' AND transport_end_date >= CURRENT_DATE
      GROUP BY applicant_type
    `),
    query(`
      SELECT r.route_code, r.route_name,
             COUNT(pa.id) FILTER (WHERE pa.allocation_status = 'ACTIVE' AND pa.transport_end_date >= CURRENT_DATE)::INTEGER AS active_passengers,
             COALESCE((
               SELECT SUM(COALESCE(s.passenger_limit, v.seating_capacity))::INTEGER
               FROM schedules s JOIN vehicles v ON v.id = s.vehicle_id
               WHERE s.route_id = r.id AND s.status IN ('PUBLISHED', 'ACTIVE') AND s.is_active = TRUE
             ), 0) AS total_capacity
      FROM routes r
      LEFT JOIN passenger_allocations pa ON pa.route_id = r.id
      WHERE r.status = 'ACTIVE'
      GROUP BY r.id, r.route_code, r.route_name
      ORDER BY active_passengers DESC, r.route_code ASC
      LIMIT 15
    `),
    query(`
      SELECT status, COUNT(*)::INTEGER AS count
      FROM vehicles
      GROUP BY status
      ORDER BY count DESC
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE service_date BETWEEN $1 AND $2)::INTEGER AS maintenance_records_in_range,
        COUNT(*) FILTER (WHERE next_service_date >= CURRENT_DATE AND next_service_date <= CURRENT_DATE + INTERVAL '30 days')::INTEGER AS upcoming_maintenance_30d,
        (SELECT COUNT(*)::INTEGER FROM vehicles WHERE insurance_expiry_date IS NOT NULL AND insurance_expiry_date <= CURRENT_DATE + INTERVAL '30 days') AS insurance_alerts_30d
      FROM vehicle_maintenance
    `, [range.from, range.to]),
    query(`
      SELECT
        COUNT(*)::INTEGER AS total_drivers,
        COUNT(*) FILTER (WHERE dp.employment_status = 'ACTIVE')::INTEGER AS active_drivers,
        COUNT(*) FILTER (WHERE dp.employment_status <> 'ACTIVE')::INTEGER AS inactive_drivers,
        COUNT(*) FILTER (WHERE dp.license_expiry_date <= CURRENT_DATE + INTERVAL '30 days')::INTEGER AS license_expiry_alerts,
        (SELECT COUNT(DISTINCT driver_id)::INTEGER FROM trips WHERE trip_status IN ('IN_PROGRESS', 'DELAYED')) AS drivers_on_trips
      FROM driver_profiles dp
    `),
    query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_status IN ('IN_PROGRESS', 'DELAYED')) AS active_trips,
        (SELECT COUNT(*)::INTEGER FROM trip_tracking_sessions WHERE tracking_status = 'ACTIVE') AS tracked_vehicles,
        (SELECT COUNT(*)::INTEGER FROM trip_tracking_sessions WHERE tracking_status IN ('STALE', 'CONNECTION_LOST')) AS stale_vehicles,
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_status = 'DELAYED') AS delayed_trips,
        (SELECT COUNT(*)::INTEGER FROM operational_issues WHERE status <> 'RESOLVED') AS open_incidents,
        (SELECT COUNT(*)::INTEGER FROM trip_attendance ta JOIN trips t ON t.id = ta.trip_id WHERE t.trip_date = CURRENT_DATE AND ta.attendance_status = 'MISSED_PICKUP') AS missed_pickups_today
    `),
  ]);

  const routeUtilization = routeUsageRes.rows.map((r) => ({
    ...r,
    utilization_percent:
      r.total_capacity > 0 ? Math.min(100, Math.round((r.active_passengers / r.total_capacity) * 100)) : 0,
  }));

  const usageTotals = usageDailyRes.rows.reduce(
    (acc, d) => {
      acc.boarded += d.boarded;
      acc.absent += d.absent;
      acc.missed += d.missed_pickups;
      return acc;
    },
    { boarded: 0, absent: 0, missed: 0 }
  );
  const totalAttendanceEvents = usageTotals.boarded + usageTotals.absent + usageTotals.missed;

  return {
    range,
    overview: overviewRes.rows[0],
    usage: {
      daily_series: usageDailyRes.rows,
      student_vs_staff: studentVsStaffRes.rows,
      route_utilization: routeUtilization,
      attendance_rate_percent:
        totalAttendanceEvents > 0 ? Math.round((usageTotals.boarded / totalAttendanceEvents) * 100) : 0,
    },
    fleet: {
      status_distribution: fleetStatusRes.rows,
      maintenance_summary: maintenanceRes.rows[0],
    },
    drivers: driverSummaryRes.rows[0],
    live_operations: liveOpsRes.rows[0],
  };
}

module.exports = {
  getAnalyticsDashboard,
};
