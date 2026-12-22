import { useEffect,useState } from 'react';
import { useNavigate,useParams } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import DriverForm from '../../../components/drivers/DriverForm';
import { getDriver,updateDriver } from '../../../services/driverService';
import '../../../components/drivers/drivers.css';

export default function EditDriver(){
  const {id}=useParams();const navigate=useNavigate();
  const [driver,setDriver]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{let active=true;getDriver(id).then((value)=>{if(active)setDriver(value);}).catch((err)=>setError(err.message)).finally(()=>setLoading(false));return()=>{active=false;}},[id]);
  const submit=async(payload)=>{setError('');try{await updateDriver(id,payload);navigate(`/admin/drivers/${id}`,{state:{notice:'Driver updated successfully.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>Edit Driver</h1><p>Update profile and license information.</p></div></div>{loading?<LoadingSpinner/>:<>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}<Card><DriverForm initialValues={driver} onSubmit={submit} submitLabel="Save Changes" onCancel={()=>navigate(`/admin/drivers/${id}`)}/></Card></>}</section></DashboardLayout>;
}
