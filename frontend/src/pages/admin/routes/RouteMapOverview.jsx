import{useEffect,useState}from'react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import RouteMap from '../../../components/routes/RouteMap';
import{getRoutes}from '../../../services/routeService';
import '../../../components/routes/routes.css';

export default function RouteMapOverview(){
 const[routes,setRoutes]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{getRoutes({limit:100}).then((value)=>setRoutes(value.items||[])).catch((err)=>setError(err.message)).finally(()=>setLoading(false));},[]);
 return <DashboardLayout><section className="ctms-routes-page"><div className="ctms-page-heading"><div><h1>Route Map Overview</h1><p>Map-based overview of active and archived institutional routes.</p></div></div>{loading?<LoadingSpinner/>:error?<ErrorState message={error}/>:<Card><RouteMap route={routes[0]?{starting_point:routes[0].starting_point,destination:routes[0].destination}:null} stops={[]}/><div className="ctms-stop-list" style={{marginTop:'1rem'}}>{routes.map((route)=><div className="ctms-stop-row" key={route.id}><span className="ctms-stop-row__order">{route.stop_count||0}</span><div className="ctms-stop-row__main"><strong>{route.route_name}</strong><span>{route.starting_point} → {route.destination}</span></div></div>)}</div></Card>}</section></DashboardLayout>;
}
