import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Wrench, RefreshCw } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import VehicleStatusBadge from '../../../components/vehicles/VehicleStatusBadge';
import MaintenanceHistory from '../../../components/vehicles/MaintenanceHistory';
import { getVehicle, changeVehicleStatus } from '../../../services/vehicleService';
import '../../../components/vehicles/vehicles.css';

const formatDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—';

export default function VehicleDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [vehicle, setVehicle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [status, setStatus] = useState('AVAILABLE');
  const [processing, setProcessing] = useState(false);
  useEffect(() => { getVehicle(id).then(setVehicle).catch((err) => setError(err.message)).finally(() => setLoading(false)); }, [id]);
  const updateStatus = async () => { setProcessing(true); try { const updated = await changeVehicleStatus(id, status); setVehicle((current) => ({ ...current, ...updated })); setStatusOpen(false); } catch (err) { setError(err.message); } finally { setProcessing(false); } };
  const field = (label, value) => <div><dt>{label}</dt><dd>{value || '—'}</dd></div>;
  return <DashboardLayout><section className="ctms-vehicles-page">{loading ? <LoadingSpinner /> : error && !vehicle ? <ErrorState message={error} /> : vehicle && <>
    <div className="ctms-page-heading"><div><button className="ctms-back-link" type="button" onClick={() => navigate('/admin/vehicles')}><ArrowLeft size={16} /> Back to Vehicles</button><h1>{vehicle.vehicle_name}</h1><p>{vehicle.registration_number}</p></div><div className="ctms-page-actions"><Button to={`/admin/vehicles/${id}/edit`}><Pencil size={16} />Edit Vehicle</Button><Button to={`/admin/vehicles/${id}/maintenance`} variant="outline"><Wrench size={16} />Maintenance</Button></div></div>
    {notice && <div className="ctms-success-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
    {error && <div className="ctms-error-notice" role="alert">{error}</div>}
    <div className="ctms-details-grid"><Card><h2>Vehicle Information</h2><dl className="ctms-details-list">{field('Registration Number', vehicle.registration_number)}{field('Vehicle Name', vehicle.vehicle_name)}{field('Vehicle Type', String(vehicle.vehicle_type).replace('_', ' '))}{field('Manufacturer', vehicle.manufacturer)}{field('Model', vehicle.model)}{field('Seating Capacity', vehicle.seating_capacity)}</dl></Card><Card><h2>Operations</h2><dl className="ctms-details-list"><div><dt>Current Status</dt><dd><VehicleStatusBadge status={vehicle.status} /></dd></div>{field('Fuel Type', vehicle.fuel_type)}{field('Current Driver', vehicle.current_assignment?.full_name)}{field('Current Route', vehicle.current_assignment?.route_name)}</dl></Card><Card><h2>Dates & Documents</h2><dl className="ctms-details-list">{field('Insurance Expiry', formatDate(vehicle.insurance_expiry_date))}{field('Last Service', formatDate(vehicle.last_service_date))}{field('Next Service', formatDate(vehicle.next_service_date))}</dl></Card></div>
    {vehicle.description && <Card><h2>Remarks</h2><p>{vehicle.description}</p></Card>}
    <Card><div className="ctms-card-heading"><h2>Maintenance History</h2><Button variant="outline" size="sm" to={`/admin/vehicles/${id}/maintenance`}><Wrench size={15} />View Maintenance</Button></div><MaintenanceHistory records={vehicle.maintenance_history} /></Card>
  </>}<ConfirmationDialog open={statusOpen} title="Change Vehicle Status" message="Select the vehicle's new operational status." confirmLabel="Update" isProcessing={processing} onCancel={() => setStatusOpen(false)} onConfirm={updateStatus}>{statusOpen && <select className="ctms-status-dialog-select" value={status} onChange={(event) => setStatus(event.target.value)}><option>AVAILABLE</option><option>ON_TRIP</option><option>MAINTENANCE</option><option>INACTIVE</option></select>}</ConfirmationDialog></section></DashboardLayout>;
}
