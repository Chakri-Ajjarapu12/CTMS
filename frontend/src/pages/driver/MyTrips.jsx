import { useEffect,useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import DriverTripHistory from '../../components/drivers/DriverTripHistory';
import { getMyDriverTrips } from '../../services/driverService';
import '../../components/drivers/drivers.css';

export default function MyTrips(){
  const [trips,setTrips]=useState([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{getMyDriverTrips().then(setTrips).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[]);
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>My Trips</h1><p>Your assigned and completed trips.</p></div></div>{loading?<LoadingSpinner/>:error?<ErrorState message={error}/>:<Card><DriverTripHistory trips={trips}/></Card>}</section></DashboardLayout>;
}
