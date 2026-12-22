import { useEffect,useState } from 'react';
import { useLocation,useNavigate,useParams } from 'react-router-dom';
import { ArrowLeft,Pencil,CalendarClock } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import DriverStatusBadge from '../../../components/drivers/DriverStatusBadge';
import DriverLicenseStatus from '../../../components/drivers/DriverLicenseStatus';
import DriverTripHistory from '../../../components/drivers/DriverTripHistory';
import { getDriver } from '../../../services/driverService';
import '../../../components/drivers/drivers.css';

function formatDate(value){return value?new Date(`${value}T00:00:00`).toLocaleDateString(): '—';}
export default function DriverDetails(){
  const {id}=useParams();const navigate=useNavigate();const location=useLocation();
  const [driver,setDriver]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [notice,setNotice]=useState(location.state?.notice||'');
  useEffect(()=>{getDriver(id).then(setDriver).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[id]);
  const field=(label,value)=><div><dt>{label}</dt><dd>{value||'—'}</dd></div>;
  return <DashboardLayout><section className="ctms-drivers-page">{loading?<LoadingSpinner/>:error&&!driver?<ErrorState message={error}/>:driver&&<>
    <div className="ctms-page-heading"><div><button className="ctms-back-link" type="button" onClick={()=>navigate('/admin/drivers')}><ArrowLeft size={16}/>Back to Drivers</button><h1>{driver.full_name}</h1><p>{driver.employee_id}</p></div><div className="ctms-page-actions"><Button to={`/admin/drivers/${id}/edit`}><Pencil size={16}/>Edit Driver</Button><Button to={`/admin/drivers/${id}/availability`} variant="outline"><CalendarClock size={16}/>Availability</Button></div></div>
    {notice&&<div className="ctms-success-notice" role="status">{notice}</div>}
    <div className="ctms-driver-details"><Card><h2>Profile</h2><dl className="ctms-details-list">{field('Full Name',driver.full_name)}{field('Email',driver.email)}{field('Phone',driver.phone)}{field('Address',driver.address)}{field('Department',driver.department)}{field('Joining Date',formatDate(driver.joining_date))}{field('Experience',`${driver.experience_years||0} years`)}</dl></Card><Card><h2>Employment & License</h2><dl className="ctms-details-list"><div><dt>Employment</dt><dd><DriverStatusBadge status={driver.employment_status}/></dd></div><div><dt>License Status</dt><dd><DriverLicenseStatus status={driver.license_verification_status}/></dd></div>{field('License Number',driver.license_number)}{field('License Expiry',formatDate(driver.license_expiry_date))}{field('Emergency Contact',driver.emergency_contact_name)}{field('Emergency Phone',driver.emergency_contact_phone)}</dl></Card></div>
    <Card><h2>Upcoming Trips</h2><DriverTripHistory trips={driver.upcoming_trips}/></Card>
    <Card><h2>Trip History</h2><DriverTripHistory trips={driver.trip_history}/></Card>
  </>}</section></DashboardLayout>;
}
