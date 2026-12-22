import { useEffect,useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import DriverStatusBadge from '../../components/drivers/DriverStatusBadge';
import DriverLicenseStatus from '../../components/drivers/DriverLicenseStatus';
import DriverTripHistory from '../../components/drivers/DriverTripHistory';
import TrackingStatusBadge from '../../components/tracking/TrackingStatusBadge';
import { getMyDriverProfile } from '../../services/driverService';
import { getTrackingDashboardSummary } from '../../services/trackingService';
import { getDriverTripAttendance } from '../../services/operationsService';
import '../../components/drivers/drivers.css';

export default function DriverDashboard(){
  const [driver,setDriver]=useState(null);const [tracking,setTracking]=useState(null);const [attSummary,setAttSummary]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{Promise.all([getMyDriverProfile(),getTrackingDashboardSummary().catch(()=>null)]).then(async([d,t])=>{setDriver(d);setTracking(t);if(t?.current_trip?.id){const r=await getDriverTripAttendance(t.current_trip.id).catch(()=>null);setAttSummary(r?.summary||null);}}).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[]);
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>Driver Dashboard</h1><p>{driver?.full_name||'Your assignments and account status'}</p></div><div className="ctms-page-actions"><Button to="/driver/tracking" variant="primary">Live GPS Tracking</Button><Button to="/driver/attendance" variant="outline">Trip Attendance</Button><Button to="/driver/notifications" variant="outline">Notifications</Button><Button to="/driver/profile" variant="outline">Profile</Button></div></div>{loading?<LoadingSpinner/>:error&&!driver?<ErrorState message={error}/>:driver&&<>
    <div className="ctms-campus-banner">
      <img src="/images/aitam-staff-transport.jpg" alt="AITAM college transport vehicle fleet" className="ctms-campus-banner__img" loading="lazy" />
      <div className="ctms-campus-banner__caption"><strong>AITAM Driver Operations Fleet</strong><span>Authorized trip tracking &amp; boarding attendance</span></div>
    </div>
    <div className="ctms-driver-stats"><Card><div className="ctms-stat"><div><strong>{driver.employee_id||'—'}</strong><small>Employee ID</small></div></div></Card><Card><div className="ctms-stat"><div><strong><DriverStatusBadge status={driver.employment_status}/></strong><small>Employment</small></div></div></Card><Card><div className="ctms-stat"><div><strong><DriverLicenseStatus status={driver.license_verification_status}/></strong><small>License</small></div></div></Card><Card><div className="ctms-stat"><div><strong>{driver.upcoming_trips?.length||0}</strong><small>Upcoming Trips</small></div></div></Card></div>
    <Card><h2>Current Trip, Attendance &amp; Live GPS</h2><p style={{margin:'0.45rem 0'}}><strong>Trip:</strong> {tracking?.current_trip ? `${tracking.current_trip.route_code} — ${tracking.current_trip.route_name} (${tracking.current_trip.trip_date})` : 'No active or scheduled trip'}</p><p style={{margin:'0.45rem 0'}}><strong>Tracking Status:</strong> <TrackingStatusBadge status={tracking?.tracking_status || 'NOT_STARTED'}/> · <strong>Next Stop:</strong> {tracking?.next_stop || '—'}</p><p style={{margin:'0.45rem 0 0.85rem'}}><strong>Passengers:</strong> {attSummary?.total_expected ?? 0} expected · {attSummary?.boarded ?? 0} boarded · {attSummary?.expected ?? 0} remaining</p><div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap'}}><Button to={tracking?.current_trip ? `/driver/tracking/${tracking.current_trip.id}` : '/driver/tracking'} size="sm">{tracking?.tracking_status === 'PAUSED' ? 'Resume Tracking' : tracking?.tracking_status === 'ACTIVE' ? 'Open Active Tracking' : 'Start Tracking'}</Button><Button to={tracking?.current_trip ? `/driver/attendance/${tracking.current_trip.id}` : '/driver/attendance'} size="sm" variant="outline">Open Attendance &amp; Issues</Button></div></Card>
    <Card><h2>Assigned Vehicle</h2><p>{driver.upcoming_trips?.[0]?.vehicle_name || driver.upcoming_trips?.[0]?.registration_number || 'No active vehicle assignment'}</p></Card>
    <Card><h2>Today's and Upcoming Trips</h2><DriverTripHistory trips={driver.upcoming_trips}/></Card>
    <Card><h2>Trip History</h2><DriverTripHistory trips={driver.trip_history}/></Card>
  </>}</section></DashboardLayout>;
}
