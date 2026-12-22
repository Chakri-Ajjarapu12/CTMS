import { Link } from 'react-router-dom';
import { Eye,Pencil,Route as RouteIcon,CalendarClock,Ban } from 'lucide-react';
import DataTable from '../common/DataTable';
import Button from '../ui/Button';
import DriverStatusBadge from './DriverStatusBadge';
import DriverLicenseStatus from './DriverLicenseStatus';
export default function DriverTable({drivers,onDeactivate,onStatus}) {
  const safeDate=(value)=>value?new Date(`${value}T00:00:00`).toLocaleDateString(): '—';
  const columns=[
    {key:'full_name',label:'Driver Name',render:(row)=><strong>{row.full_name}</strong>},
    {key:'employee_id',label:'Employee ID',render:(row)=>row.employee_id||'—'},
    {key:'phone',label:'Phone',render:(row)=>row.phone||'—'},
    {key:'email',label:'Email'},
    {key:'license_number',label:'License Number'},
    {key:'license_expiry',label:'License Expiry',render:(row)=>safeDate(row.license_expiry_date)},
    {key:'employment_status',label:'Employment',render:(row)=><DriverStatusBadge status={row.employment_status}/>},
    {key:'availability',label:'Availability',render:(row)=><DriverStatusBadge status={row.availability}/>},
    {key:'license_status',label:'License',render:(row)=><DriverLicenseStatus status={row.license_status}/>},
    {key:'actions',label:'Actions',render:(row)=><div className="ctms-table-actions"><Link to={`/admin/drivers/${row.id}`} title="View"><Eye size={16}/></Link><Link to={`/admin/drivers/${row.id}/edit`} title="Edit"><Pencil size={16}/></Link><Link to={`/admin/drivers/${row.id}/trips`} title="Trips"><RouteIcon size={16}/></Link><Link to={`/admin/drivers/${row.id}/availability`} title="Availability"><CalendarClock size={16}/></Link><button type="button" title="Change status" onClick={()=>onStatus(row)}><Pencil size={14}/></button><button type="button" title="Deactivate" onClick={()=>onDeactivate(row)} disabled={row.employment_status==='INACTIVE'}><Ban size={16}/></button></div>},
  ];
  return <DataTable columns={columns} rows={drivers} rowKey="id" caption="Institutional drivers" emptyTitle="No drivers found" emptyDescription="Adjust filters or register a driver." emptyAction={<Button to="/admin/drivers/add" size="sm">Add Driver</Button>}/>;
}
