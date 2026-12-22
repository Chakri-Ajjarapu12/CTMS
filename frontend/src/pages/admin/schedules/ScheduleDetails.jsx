import{useEffect,useState}from'react';
import{useLocation,useNavigate,useParams}from'react-router-dom';
import{ArrowLeft,Pencil,CalendarDays}from'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import ScheduleStatusBadge from '../../../components/schedules/ScheduleStatusBadge';
import{getSchedule,publishSchedule,cancelSchedule,archiveSchedule}from '../../../services/scheduleService';
import '../../../components/schedules/schedules.css';

export default function ScheduleDetails(){
 const{id}=useParams(),navigate=useNavigate(),location=useLocation(),[schedule,setSchedule]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(location.state?.notice||''),[cancelOpen,setCancelOpen]=useState(false),[reason,setReason]=useState('');
 useEffect(()=>{getSchedule(id).then(setSchedule).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[id]);
 const reload=()=>getSchedule(id).then(setSchedule).catch((err)=>setError(err.message));
 const publish=async()=>{setError('');try{await publishSchedule(id);setNotice('Schedule published successfully.');await reload();}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
 const cancel=async()=>{try{await cancelSchedule(id,reason);setCancelOpen(false);setNotice('Schedule cancelled safely.');await reload();}catch(err){setError(err.message);}};
 const archive=async()=>{try{await archiveSchedule(id);setNotice('Schedule archived safely.');await reload();}catch(err){setError(err.message);}};
 const field=(label,value)=><div><dt>{label}</dt><dd>{value||'—'}</dd></div>;
 return <DashboardLayout><section className="ctms-schedules-page">{loading?<LoadingSpinner/>:error&&!schedule?<ErrorState message={error}/>:schedule&&<>
 <div className="ctms-page-heading"><div><button className="ctms-back-link" type="button" onClick={()=>navigate('/admin/schedules')}><ArrowLeft size={16}/>Back to Schedules</button><h1>{schedule.schedule_name}</h1><p>{schedule.schedule_code}</p></div><div className="ctms-page-actions"><Button to={`/admin/schedules/${id}/edit`}><Pencil size={16}/>Edit</Button>{schedule.status==='DRAFT'&&<Button onClick={publish}>Publish</Button>}<Button variant="outline" onClick={()=>setCancelOpen(true)}>Cancel</Button><Button variant="outline" onClick={archive}>Archive</Button></div></div>
 {notice&&<div className="ctms-success-notice" role="status">{notice}</div>}{error&&<div className="ctms-error-notice" role="alert">{error}</div>}
 <div className="ctms-schedule-details"><Card><h2>Schedule</h2><dl className="ctms-details-list">{field('Route',schedule.route_name)}{field('Route Code',schedule.route_code)}{field('Departure',schedule.departure_time)}{field('Arrival',schedule.estimated_arrival_time)}{field('Operating Days',schedule.operating_days?.join(', '))}{field('Validity',`${schedule.effective_from} → ${schedule.effective_until||'Open'}`)}</dl></Card><Card><h2>Assignments</h2><dl className="ctms-details-list">{field('Vehicle',`${schedule.registration_number||''} ${schedule.vehicle_name||''}`.trim())}{field('Vehicle Capacity',schedule.seating_capacity)}{field('Driver',schedule.driver_name)}{field('Employee ID',schedule.employee_id)}{field('Passenger Limit',schedule.passenger_limit)}<div><dt>Status</dt><dd><ScheduleStatusBadge status={schedule.status}/></dd></div></dl></Card></div>
 <Card><h2>Upcoming and Past Trip Instances</h2>{schedule.trips?.length?<div className="ctms-calendar-list">{schedule.trips.map((trip)=><div className="ctms-calendar-row" key={trip.id}><strong>{trip.trip_date}</strong><span>{trip.scheduled_start_time} – {trip.scheduled_end_time||'TBD'}</span><ScheduleStatusBadge status={trip.trip_status}/></div>)}</div>:<p>No trip instances have been generated.</p>}</Card>
 </>}<ConfirmationDialog open={cancelOpen} title="Cancel Schedule" message="Provide a reason. Future trips that are not in progress will be cancelled." confirmLabel="Cancel Schedule" confirmVariant="danger" onCancel={()=>setCancelOpen(false)} onConfirm={cancel}><div className="ctms-status-dialog-select"><textarea aria-label="Cancellation reason" rows="3" value={reason} onChange={(event)=>setReason(event.target.value)} placeholder="Cancellation reason"/></div></ConfirmationDialog></section></DashboardLayout>;
}
