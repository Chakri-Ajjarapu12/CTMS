import { CheckCircle2, Navigation, Wrench } from 'lucide-react';
import Card from '../ui/Card';
import './VehicleOverview.css';

export function VehicleOverview({ title = 'Vehicle Overview', badge = null, counts = {} }) {
  const rows = [
    {
      label: 'Available Vehicles',
      count: counts.available ?? 0,
      color: 'var(--color-success)',
      icon: CheckCircle2,
    },
    {
      label: 'Vehicles On Trip',
      count: counts.onTrip ?? 0,
      color: 'var(--color-primary)',
      icon: Navigation,
    },
    {
      label: 'Under Maintenance',
      count: counts.maintenance ?? 0,
      color: 'var(--color-warning)',
      icon: Wrench,
    },
  ];

  return (
    <Card style={{ height: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          marginBottom: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1.125rem' }}>{title}</h2>
        {badge}
      </div>

      <div className="ctms-vehicle-overview">
        {rows.map(({ label, count, color, icon: Icon }) => (
          <div key={label} className="ctms-vehicle-row">
            <span className="ctms-vehicle-row__left">
              <Icon size={18} color={color} aria-hidden="true" />
              <span>{label}</span>
            </span>
            <span className="ctms-vehicle-row__count">{count}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default VehicleOverview;
