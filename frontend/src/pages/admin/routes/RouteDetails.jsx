import{useEffect,useState}from'react';
import{useLocation,useNavigate,useParams}from'react-router-dom';
import{ArrowLeft,Pencil,MapPin,Map}from'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import RouteStatusBadge from '../../../components/routes/RouteStatusBadge';
import RouteMap from '../../../components/routes/RouteMap';
import{getRoute}from '../../../services/routeService';
import '../../../components/routes/routes.css';

export default function RouteDetails(){
 const{id}=useParams(),navigate=useNavigate(),location=useLocation(),[route,setRoute]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(location.state?.notice||'');
 useEffect(()=>{getRoute(id).then(setRoute).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[id]);
 const field=(label,value)=><div><dt>{label}</dt><dd>{value||'—'}</dd></div>;
 return <DashboardLayout><section className="ctms-routes-page">{loading?<LoadingSpinner/>:error&&!route?<ErrorState message={error}/>:route&&<>
 <div className="ctms-page-heading"><div><button className="ctms-back-link" type="button" onClick={()=>navigate('/admin/routes')}><ArrowLeft size={16}/>Back to Routes</button><h1>{route.route_name}</h1><p>{route.route_code}</p></div><div className="ctms-page-actions"><Button to={`/admin/routes/${id}/edit`}><Pencil size={16}/>Edit Route</Button><Button to={`/admin/routes/${id}/stops`} variant="outline"><MapPin size={16}/>Manage Stops</Button><Button to="/admin/routes/map" variant="outline"><Map size={16}/>Map Overview</Button></div></div>
 {notice&&<div className="ctms-success-notice" role="status">{notice}</div>}
 <div className="ctms-route-details"><Card><h2>Route Information</h2><dl className="ctms-details-list">{field('Route Name',route.route_name)}{field('Route Code',route.route_code)}{field('Starting Point',route.starting_point)}{field('Destination',route.destination)}{field('Route Type',route.route_type)}{field('Status',route.status)}</dl></Card><Card><h2>Travel Information</h2><dl className="ctms-details-list">{field('Total Distance',route.distance_km?`${route.distance_km} km`:'Not calculated')} {field('Estimated Duration',route.estimated_duration_minutes?`${route.estimated_duration_minutes} minutes`:'Not estimated')}<div><dt>Route Status</dt><dd><RouteStatusBadge status={route.status}/></dd></div>{field('Stops',route.stops?.length||0)}</dl></Card></div>
 {route.description&&<Card><h2>Description</h2><p>{route.description}</p></Card>}<Card><h2>Ordered Stops</h2><div className="ctms-stop-list">{route.stops?.length?route.stops.map((stop)=><div className="ctms-stop-row" key={stop.id||stop.route_stop_id}><span className="ctms-stop-row__order">{stop.stop_sequence}</span><div className="ctms-stop-row__main"><strong>{stop.stop_name}</strong><span>{stop.address||`${stop.latitude}, ${stop.longitude}`}</span></div></div>):<p>No stops are assigned to this route.</p>}</div></Card><Card><h2>Route Map</h2><RouteMap route={route} stops={route.stops}/></Card>
 </>}</section></DashboardLayout>;
}
