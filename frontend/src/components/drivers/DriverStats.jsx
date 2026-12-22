import { Users, UserCheck, UserRoundX, Navigation, ShieldAlert } from 'lucide-react';
import Card from '../ui/Card';

export default function DriverStats({ stats }) {
  const cards = [
    ['Total Drivers', stats?.total, Users, 'var(--color-navy)'],
    ['Active', stats?.active, UserCheck, 'var(--color-success)'],
    ['Available', stats?.available, Navigation, 'var(--color-primary)'],
    ['On Trip', stats?.on_trip, Navigation, 'var(--color-warning)'],
    ['License Alerts', (stats?.expired_licenses || 0) + (stats?.expiring_licenses || 0), ShieldAlert, 'var(--color-danger)'],
  ];
  return <div className="ctms-driver-stats">{cards.map(([label,value,Icon,color]) => <Card key={label}><div className="ctms-stat"><span style={{background:`${color}18`,color}}><Icon size={20}/></span><div><strong>{value ?? 0}</strong><small>{label}</small></div></div></Card>)}</div>;
}
