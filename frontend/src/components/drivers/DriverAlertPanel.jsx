import Card from '../ui/Card';
import { AlertTriangle } from 'lucide-react';
export default function DriverAlertPanel({alerts}) {
  const sections=[
    ['Expired licenses',alerts?.expired,'danger'],
    ['Expiring soon',alerts?.expiring_soon,'warning'],
    ['Pending verification',alerts?.pending_verification,'warning'],
  ].filter(([,rows])=>rows?.length);
  if(!sections.length)return null;
  return <Card className="ctms-driver-alerts"><h2><AlertTriangle size={18}/>Driver License Alerts</h2>{sections.map(([label,rows,tone])=><div className={`ctms-alert-row ctms-alert-row--${tone}`} key={label}><strong>{label}: {rows.length}</strong><span>{rows.map((row)=>row.employee_id||row.full_name).join(', ')}</span></div>)}</Card>;
}
