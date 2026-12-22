import Card from '../ui/Card';

function formatDateTime(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function DriverAvailabilityCalendar({ records = [], upcomingAssignments = [] }) {
  return (
    <div className="ctms-driver-availability">
      <Card>
        <h2>Scheduled Unavailable Periods</h2>
        {records.length ? records.map((record) => (
          <div className="ctms-availability-row" key={record.id}>
            <div>
              <strong>{record.availability_status}</strong>
              <span>{formatDateTime(record.available_from)} – {formatDateTime(record.available_until)}</span>
            </div>
            {record.reason && <p>{record.reason}</p>}
          </div>
        )) : <p className="ctms-muted">No availability periods recorded.</p>}
      </Card>
      <Card>
        <h2>Upcoming Assignments</h2>
        {upcomingAssignments.length ? upcomingAssignments.map((trip) => (
          <div className="ctms-availability-row" key={trip.id}>
            <strong>{trip.route_name}</strong>
            <span>{trip.trip_date} · {trip.registration_number || 'Vehicle'} · {trip.trip_status}</span>
          </div>
        )) : <p className="ctms-muted">No upcoming assignments.</p>}
      </Card>
    </div>
  );
}
