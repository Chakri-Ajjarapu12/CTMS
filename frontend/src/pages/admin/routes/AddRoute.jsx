import{useState}from'react';
import{useNavigate}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import RouteForm from '../../../components/routes/RouteForm';
import{createRoute,calculateRoute}from '../../../services/routeService';
import '../../../components/routes/routes.css';

export default function AddRoute(){
 const navigate=useNavigate(),[error,setError]=useState(''),[calculation,setCalculation]=useState(null);
 const submit=async(payload)=>{setError('');try{let nextPayload=payload;if(!payload.distance_km||!payload.estimated_duration_minutes){try{const result=await calculateRoute({origin:payload.starting_point,destination:payload.destination});if(result.distance_km)setCalculation(result);if(result.distance_km&&!payload.distance_km)nextPayload={...nextPayload,distance_km:result.distance_km};if(result.estimated_duration_minutes&&!payload.estimated_duration_minutes)nextPayload={...nextPayload,estimated_duration_minutes:result.estimated_duration_minutes};}catch{}}const route=await createRoute(nextPayload);navigate(`/admin/routes/${route.id}/stops`,{state:{notice:'Route created successfully. Add stops to complete this route.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
 return <DashboardLayout><section className="ctms-routes-page"><div className="ctms-page-heading"><div><h1>Add Route</h1><p>Create a transportation route and then add ordered stops.</p></div></div>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}{calculation?.warning&&<div className="ctms-error-notice" role="status">{calculation.warning}</div>}<Card><RouteForm onSubmit={submit} submitLabel="Create Route" onCancel={()=>navigate('/admin/routes')}/></Card></section></DashboardLayout>;
}
