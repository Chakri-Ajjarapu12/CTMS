import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import VehicleForm from '../../../components/vehicles/VehicleForm';
import { createVehicle } from '../../../services/vehicleService';
import '../../../components/vehicles/vehicles.css';

export default function AddVehicle() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const submit = async (payload) => {
    setError('');
    try { await createVehicle(payload); navigate('/admin/vehicles', { state: { notice: 'Vehicle created successfully.' }, replace: true }); }
    catch (err) { setError(err.message); if (err.errors?.length) setError(err.errors.map((item) => item.message).join(' ')); }
  };
  return <DashboardLayout><section className="ctms-vehicles-page"><div className="ctms-page-heading"><div><h1>Add Vehicle</h1><p>Register a new institutional vehicle.</p></div></div>{error && <div className="ctms-error-notice" role="alert">{error}</div>}<Card><VehicleForm onSubmit={submit} submitLabel="Create Vehicle" onCancel={() => navigate('/admin/vehicles')} /></Card></section></DashboardLayout>;
}
