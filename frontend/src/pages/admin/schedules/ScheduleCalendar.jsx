import{useEffect,useState}from'react';
import{Link}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ScheduleStatusBadge from '../../../components/schedules/ScheduleStatusBadge';
import{getScheduleCalendar}from '../../../services/scheduleService';
import '../../../components/schedules/schedules.css';

export default function ScheduleCalendar(){
 const[from,setFrom]=useState(()=>new Date().toISOString().slice(0,10)),[to,setTo]=useState(()=>{const d=new Date(Date.now()+30*86400000);return d.toISOString().slice(0,10);}),[entries,setEntries]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{setLoading(true);getScheduleCalendar({from,to}).then((data)=>setEntries(data.entries||[])).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[from,to]);
 return <DashboardLayout><section className="ctms-schedules-page"><div className="ctms-page-heading"><div><h1>Schedule Calendar</h1><p>Agenda view of recurring schedule occurrences.</p></div></div><Card><div className="ctms-form-grid"><label>From<input type="date" value={from} onChange={(event)=>setFrom(event.target.value)}/></label><label>To<input type="date" value={to} onChange={(event)=>setTo(event.target.value)}/></label></div></Card>{loading?<LoadingSpinner/>:error?<ErrorState message={error}/>:<Card><div className="ctms-calendar-list">{entries.length?entries.map((entry)=><Link to={`/admin/schedules/${entry.id}`} className="ctms-calendar-row" key={`${entry.id}-${entry.date}`}><strong>{entry.date}</strong><div><strong>{entry.route_name}</strong><span>{entry.departure_time} · {entry.registration_number} · {entry.driver_name}</span></div><ScheduleStatusBadge status={entry.status}/></Link>):<p>No schedule occurrences in this period.</p>}</div></Card>}</section></DashboardLayout>;
}
