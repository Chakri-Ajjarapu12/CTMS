import { useEffect,useState } from 'react';
import { useNavigate,useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import DriverAvailabilityCalendar from '../../../components/drivers/DriverAvailabilityCalendar';
import { getDriver,getDriverAvailability,createDriverAvailability,cancelDriverAvailability } from '../../../services/driverService';
import '../../../components/drivers/drivers.css';

export default function DriverAvailability(){
  const {id}=useParams();const navigate=useNavigate();
  const [driver,setDriver]=useState(null);const [availability,setAvailability]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [values,setValues]=useState({available_from:'',available_until:'',availability_status:'UNAVAILABLE',reason:''});
  const load=async()=>{setLoading(true);try{const [driverResult,availabilityResult]=await Promise.all([getDriver(id),getDriverAvailability(id)]);setDriver(driverResult);setAvailability(availabilityResult.data||availabilityResult); }catch(err){setError(err.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[id]);
  const change=(event)=>setValues((current)=>({...current,[event.target.name]:event.target.value}));
  const submit=async(event)=>{event.preventDefault();setError('');try{await createDriverAvailability(id,values);setNotice('Availability record added.');setValues({available_from:'',available_until:'',availability_status:'UNAVAILABLE',reason:''});await load();}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
  const cancel=async(recordId)=>{try{await cancelDriverAvailability(id,recordId);setNotice('Availability record cancelled.');await load();}catch(err){setError(err.message);}};
  return <DashboardLayout><section className="ctms-drivers-page"><button className="ctms-back-link" type="button" onClick={()=>navigate(`/admin/drivers/${id}`)}><ArrowLeft size={16}/>Back to Driver</button><div className="ctms-page-heading"><div><h1>Driver Availability</h1><p>{driver?.full_name||'Driver availability management'}</p></div></div>{notice&&<div className="ctms-success-notice" role="status">{notice}</div>}{error&&<div className="ctms-error-notice" role="alert">{error}</div>}{loading?<LoadingSpinner/>:<><Card><h2>Add Unavailable Period</h2><form className="ctms-driver-form" onSubmit={submit}><div className="ctms-form-grid"><label>Available From<input name="available_from" type="datetime-local" value={values.available_from} onChange={change}/></label><label>Available Until<input name="available_until" type="datetime-local" value={values.available_until} onChange={change}/></label><label>Status<select name="availability_status" value={values.availability_status} onChange={change}><option>UNAVAILABLE</option><option>AVAILABLE</option></select></label></div><label>Reason<textarea name="reason" rows="3" value={values.reason} onChange={change}/></label><div className="ctms-form-actions"><Button type="submit">Save Period</Button></div></form></Card><DriverAvailabilityCalendar records={availability?.records||[]} upcomingAssignments={availability?.upcoming_assignments||[]}/>{availability?.records?.filter((record)=>new Date(record.available_from)>new Date()).map((record)=><Card key={record.id}><div className="ctms-card-heading"><span><strong>{record.availability_status}</strong> · {new Date(record.available_from).toLocaleString()}</span><Button variant="outline" size="sm" onClick={()=>cancel(record.id)}>Cancel Future Period</Button></div></Card>)}</>}</section></DashboardLayout>;
}
