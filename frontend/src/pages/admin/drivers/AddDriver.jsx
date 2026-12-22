import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import DriverForm from '../../../components/drivers/DriverForm';
import { createDriver } from '../../../services/driverService';
import '../../../components/drivers/drivers.css';

export default function AddDriver(){
  const navigate=useNavigate();
  const [error,setError]=useState('');
  const submit=async(payload)=>{setError('');try{await createDriver(payload);navigate('/admin/drivers',{state:{notice:'Driver registered and activation instructions sent.'}});}catch(err){setError(err.errors?.length?err.errors.map((item)=>item.message).join(' '):err.message);}};
  return <DashboardLayout><section className="ctms-drivers-page"><div className="ctms-page-heading"><div><h1>Add Driver</h1><p>Create a driver login account and profile.</p></div></div>{error&&<div className="ctms-error-notice" role="alert">{error}</div>}<Card><DriverForm onSubmit={submit} submitLabel="Create Driver" onCancel={()=>navigate('/admin/drivers')}/></Card></section></DashboardLayout>;
}
