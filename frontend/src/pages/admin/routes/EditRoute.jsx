import{useEffect,useState}from'react';
import{useNavigate,useParams}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import RouteForm from '../../../components/routes/RouteForm';
import{getRoute,updateRoute}from '../../../services/routeService';
import '../../../components/routes/routes.css';

export default function EditRoute(){
 const{id}=useParams(),navigate=useNavigate(),[route,setRoute]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;getRoute(id).then((value)=>{if(active)setRoute(value);}).catch((err)=>setError(err.message)).finally(()=>setLoading(false));return()=>{active=false;}},[id]);
 const submit=async(payload)=>{setError('');try{await updateRoute(id,payload);navigate(`/admin/routes/${id}`,{state:{notice:'Route updated successfully.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
 return <DashboardLayout><section className="ctms-routes-page"><div className="ctms-page-heading"><div><h1>Edit Route</h1><p>Update route information and travel estimates.</p></div></div>{loading?<LoadingSpinner/>:<>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}<Card><RouteForm initialValues={route} onSubmit={submit} submitLabel="Save Changes" onCancel={()=>navigate(`/admin/routes/${id}`)}/></Card></>}</section></DashboardLayout>;
}
