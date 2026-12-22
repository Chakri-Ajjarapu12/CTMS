import { AlertTriangle, CalendarClock } from 'lucide-react';
import Card from '../ui/Card';

export default function VehicleAlertPanel({ alerts }) {
  const items = [
    ['Insurance expired', alerts?.insurance_expired, 'danger'],
    ['Insurance due soon', alerts?.insurance_due_soon, 'warning'],
    ['Service overdue', alerts?.service_overdue, 'danger'],
    ['Service due soon', alerts?.service_due_soon, 'warning'],
  ];
  if (!items.some(([, rows]) => rows?.length)) return null;
  return (
    <Card className="ctms-alert-panel">
      <h2><AlertTriangle size={18} /> Vehicle Alerts</h2>
      {items.map(([label, rows, tone]) => rows?.length ? (
        <div className={`ctms-alert-row ctms-alert-row--${tone}`} key={label}>
          <CalendarClock size={16} />
          <strong>{label}: {rows.length}</strong>
          <span>{rows.map((row) => row.registration_number).join(', ')}</span>
        </div>
      ) : null)}
    </Card>
  );
}
