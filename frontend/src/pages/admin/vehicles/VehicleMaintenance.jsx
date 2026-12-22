import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Plus, ArrowLeft } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import MaintenanceForm from '../../../components/vehicles/MaintenanceForm';
import MaintenanceHistory from '../../../components/vehicles/MaintenanceHistory';
import { getVehicle, getMaintenance, createMaintenance, updateMaintenance } from '../../../services/vehicleService';
import '../../../components/vehicles/vehicles.css';

export default function VehicleMaintenance() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [vehicle, setVehicle] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const load = async () => { setLoading(true); try { const [vehicleResult, maintenanceResult] = await Promise.all([getVehicle(id), getMaintenance(id)]); setVehicle(vehicleResult); setRecords(maintenanceResult); } catch (err) { setError(err.message); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [id]);
  const submit = async (payload) => { setError(''); try { if (editing) await updateMaintenance(id, editing.id, payload); else await createMaintenance(id, payload); setNotice(editing ? 'Maintenance record updated.' : 'Maintenance record added.'); setEditing(null); setFormOpen(false); await load(); } catch (err) { setError(err.errors?.length ? err.errors.map((item) => item.message).join(' ') : err.message); } };
  const editRecord = (record) => { setEditing(record); setFormOpen(true); };
  return <DashboardLayout><section className="ctms-vehicles-page"><button className="ctms-back-link" type="button" onClick={() => navigate(`/admin/vehicles/${id}`)}><ArrowLeft size={16} /> Back to Vehicle</button><div className="ctms-page-heading"><div><h1>Maintenance History</h1><p>{vehicle ? `${vehicle.registration_number} • ${vehicle.vehicle_name}` : 'Vehicle maintenance records'}</p></div><Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus size={17} />Add Maintenance Record</Button></div>{notice && <div className="ctms-success-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}{error && <div className="ctms-error-notice" role="alert">{error}</div>}{loading ? <LoadingSpinner /> : <>
    {formOpen && <Card><h2>{editing ? 'Edit Maintenance Record' : 'Add Maintenance Record'}</h2><MaintenanceForm initialValues={editing || undefined} submitLabel={editing ? 'Save Changes' : 'Add Record'} onSubmit={submit} onCancel={() => { setFormOpen(false); setEditing(null); }} /></Card>}
    <Card><MaintenanceHistory records={records} onEdit={editRecord} /></Card>
  </>}</section></DashboardLayout>;
}
