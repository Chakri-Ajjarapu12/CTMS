import { useEffect,useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import DriverStatusBadge from '../../components/drivers/DriverStatusBadge';
import DriverLicenseStatus from '../../components/drivers/DriverLicenseStatus';
import DriverTripHistory from '../../components/drivers/DriverTripHistory';
import { getMyDriverProfile } from '../../services/driverService';
import '../../components/drivers/drivers.css';

function formatDate(value){return value?new Date(`${value}T00:00:00`).toLocaleDateString(): '—';}
export default function DriverProfile(){
  const [driver,setDriver]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{getMyDriverProfile().then(setDriver).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[]);
  const field=(label,value)=><div><dt>{label}</dt><dd>{value||'—'}</dd></div>;
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>My Driver Profile</h1><p>{driver?.employee_id||'Driver information'}</p></div><div className="ctms-page-actions"><Button to="/driver/trips" variant="outline">My Trips</Button><Button to="/driver/availability" variant="outline">Availability</Button></div></div>{loading?<LoadingSpinner/>:error&&!driver?<ErrorState message={error}/>:driver&&<>
    <div className="ctms-driver-details"><Card><h2>Personal Information</h2><dl className="ctms-details-list">{field('Name',driver.full_name)}{field('Email',driver.email)}{field('Phone',driver.phone)}{field('Address',driver.address)}{field('Department',driver.department)}{field('Joining Date',formatDate(driver.joining_date))}{field('Experience',`${driver.experience_years||0} years`)}</dl></Card><Card><h2>Employment & License</h2><dl className="ctms-details-list"><div><dt>Employment</dt><dd><DriverStatusBadge status={driver.employment_status}/></dd></div><div><dt>License</dt><dd><DriverLicenseStatus status={driver.license_verification_status}/></dd></div>{field('License Number',driver.license_number)}{field('License Expiry',formatDate(driver.license_expiry_date))}</dl></Card></div>
    <Card><h2>Upcoming Trips</h2><DriverTripHistory trips={driver.upcoming_trips}/></Card>
  </>}</section></DashboardLayout>;
}
