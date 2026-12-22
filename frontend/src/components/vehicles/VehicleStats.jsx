import { BusFront, CheckCircle2, Navigation, Wrench } from 'lucide-react';
import Card from '../ui/Card';

export default function VehicleStats({ stats }) {
  const cards = [
    ['Total Vehicles', stats?.total, BusFront, 'var(--color-navy)'],
    ['Available', stats?.available, CheckCircle2, 'var(--color-success)'],
    ['On Trip', stats?.on_trip, Navigation, 'var(--color-primary)'],
    ['Maintenance', stats?.maintenance, Wrench, 'var(--color-warning)'],
  ];
  return <div className="ctms-vehicle-stats">{cards.map(([label, value, Icon, color]) => <Card key={label}><div className="ctms-stat"><span style={{ background: `${color}18`, color }}><Icon size={20} /></span><div><strong>{value ?? 0}</strong><small>{label}</small></div></div></Card>)}</div>;
}
