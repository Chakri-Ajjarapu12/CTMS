import{useEffect,useState}from'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import Card from '../components/ui/Card';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorState from '../components/common/ErrorState';
import ScheduleStatusBadge from '../components/schedules/ScheduleStatusBadge';
import{getStudentSchedules,getStaffSchedules,getDriverSchedules}from '../services/scheduleService';
import '../components/schedules/schedules.css';

export default function RoleSchedules({role='STUDENT'}){
 const[items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{const load=role==='DRIVER'?getDriverSchedules:role==='STAFF'?getStaffSchedules:getStudentSchedules;load().then((data)=>setItems(data.items||[])).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[role]);
 return <DashboardLayout><section className="ctms-schedules-page"><div className="ctms-page-heading"><div><h1>{role==='DRIVER'?'My Schedules':`${role==='STAFF'?'Staff':'Student'} Schedules`}</h1><p>Published and active transportation schedules.</p></div></div>{loading?<LoadingSpinner/>:error?<ErrorState message={error}/>:<Card><div className="ctms-calendar-list">{items.length?items.map((schedule)=><div className="ctms-calendar-row" key={schedule.id}><strong>{schedule.effective_from}</strong><div><strong>{schedule.route_name||schedule.route_code}</strong><span>{schedule.departure_time} · {schedule.registration_number||''} · {schedule.driver_name||''}</span></div><ScheduleStatusBadge status={schedule.status}/></div>):<p>No published schedules are currently available.</p>}</div></Card>}</section></DashboardLayout>;
}
