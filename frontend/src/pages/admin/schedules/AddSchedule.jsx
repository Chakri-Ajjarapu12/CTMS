import{useState}from'react';
import{useNavigate}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import ScheduleForm from '../../../components/schedules/ScheduleForm';
import{createSchedule,checkScheduleConflicts}from '../../../services/scheduleService';
import '../../../components/schedules/schedules.css';

export default function AddSchedule(){
 const navigate=useNavigate(),[error,setError]=useState('');
 const submit=async(payload)=>{setError('');try{await checkScheduleConflicts(payload);const schedule=await createSchedule(payload);navigate(`/admin/schedules/${schedule.id}`,{state:{notice:'Schedule created successfully.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
 return <DashboardLayout><section className="ctms-schedules-page"><div className="ctms-page-heading"><div><h1>Add Schedule</h1><p>Create a recurring route assignment.</p></div></div>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}<Card><ScheduleForm onSubmit={submit} submitLabel="Create Schedule" onCancel={()=>navigate('/admin/schedules')}/></Card></section></DashboardLayout>;
}
