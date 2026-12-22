import { useEffect,useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import DriverAvailabilityCalendar from '../../components/drivers/DriverAvailabilityCalendar';
import { getMyDriverAvailability } from '../../services/driverService';
import '../../components/drivers/drivers.css';

export default function MyAvailability(){
  const [availability,setAvailability]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{getMyDriverAvailability().then(setAvailability).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[]);
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>My Availability</h1><p>Review your availability periods and upcoming assignments.</p></div></div>{loading?<LoadingSpinner/>:error?<ErrorState message={error}/>:<DriverAvailabilityCalendar records={availability?.records||[]} upcomingAssignments={availability?.upcoming_assignments||[]}/>}</section></DashboardLayout>;
}
