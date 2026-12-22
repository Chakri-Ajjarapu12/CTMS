import{useEffect,useState}from'react';
import{useNavigate,useParams}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ScheduleForm from '../../../components/schedules/ScheduleForm';
import{getSchedule,updateSchedule}from '../../../services/scheduleService';
import '../../../components/schedules/schedules.css';

export default function EditSchedule(){
 const{id}=useParams(),navigate=useNavigate(),[schedule,setSchedule]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{getSchedule(id).then(setSchedule).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[id]);
 const submit=async(payload)=>{setError('');try{await updateSchedule(id,{...payload,exclude_schedule_id:id});navigate(`/admin/schedules/${id}`,{state:{notice:'Schedule updated successfully.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
 return <DashboardLayout><section className="ctms-schedules-page"><div className="ctms-page-heading"><div><h1>Edit Schedule</h1><p>Update recurrence and assignments.</p></div></div>{loading?<LoadingSpinner/>:<>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}<Card><ScheduleForm initialValues={schedule} onSubmit={submit} submitLabel="Save Changes" onCancel={()=>navigate(`/admin/schedules/${id}`)}/></Card></>}</section></DashboardLayout>;
}
