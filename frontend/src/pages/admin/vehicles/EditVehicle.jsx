import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import VehicleForm from '../../../components/vehicles/VehicleForm';
import { getVehicle, updateVehicle } from '../../../services/vehicleService';
import '../../../components/vehicles/vehicles.css';

export default function EditVehicle() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [vehicle, setVehicle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; getVehicle(id).then((value) => { if (active) setVehicle(value); }).catch((err) => setError(err.message)).finally(() => setLoading(false)); return () => { active = false; }; }, [id]);
  const submit = async (payload) => {
    setError('');
    try { await updateVehicle(id, payload); navigate(`/admin/vehicles/${id}`, { state: { notice: 'Vehicle updated successfully.' }, replace: true }); }
    catch (err) { setError(err.errors?.length ? err.errors.map((item) => item.message).join(' ') : err.message); }
  };
  return <DashboardLayout><section className="ctms-vehicles-page"><div className="ctms-page-heading"><div><h1>Edit Vehicle</h1><p>Update vehicle information while preserving history.</p></div></div>{loading ? <LoadingSpinner /> : error && !vehicle ? <ErrorState message={error} /> : <>{error && <div className="ctms-error-notice" role="alert">{error}</div>}<Card><VehicleForm initialValues={vehicle} onSubmit={submit} submitLabel="Save Changes" onCancel={() => navigate(`/admin/vehicles/${id}`)} /></Card></>}</section></DashboardLayout>;
}
