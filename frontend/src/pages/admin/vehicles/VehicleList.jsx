import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import VehicleStats from '../../../components/vehicles/VehicleStats';
import VehicleFilters from '../../../components/vehicles/VehicleFilters';
import VehicleAlertPanel from '../../../components/vehicles/VehicleAlertPanel';
import VehicleTable from '../../../components/vehicles/VehicleTable';
import { getVehicles, getVehicleStats, getVehicleAlerts, changeVehicleStatus, deactivateVehicle } from '../../../services/vehicleService';
import '../../../components/vehicles/vehicles.css';

export default function VehicleList() {
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [stats, setStats] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [statusVehicle, setStatusVehicle] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [statusValue, setStatusValue] = useState('AVAILABLE');
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [vehicles, vehicleStats, vehicleAlerts] = await Promise.all([
        getVehicles({ search, vehicle_type: vehicleType, status, page, limit: 10 }),
        getVehicleStats(),
        getVehicleAlerts(30),
      ]);
      setResult(vehicles); setStats(vehicleStats); setAlerts(vehicleAlerts.alerts);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, [search, vehicleType, status, page]);

  useEffect(() => { const timeout = window.setTimeout(load, 250); return () => window.clearTimeout(timeout); }, [load]);

  const updateStatus = async () => {
    setProcessing(true);
    try { await changeVehicleStatus(statusVehicle.id, statusValue); setNotice('Vehicle status updated successfully.'); setStatusVehicle(null); await load(); }
    catch (err) { setError(err.message); } finally { setProcessing(false); }
  };
  const deactivate = async () => {
    setProcessing(true);
    try { await deactivateVehicle(deactivateTarget.id); setNotice('Vehicle deactivated successfully.'); setDeactivateTarget(null); await load(); }
    catch (err) { setError(err.message); } finally { setProcessing(false); }
  };

  return (
    <DashboardLayout>
      <section className="ctms-vehicles-page">
        <div className="ctms-page-heading"><div><h1>Vehicle Management</h1><p>Manage institutional vehicles, operational status, insurance and service schedules.</p></div><Button to="/admin/vehicles/add"><Plus size={17} />Add Vehicle</Button></div>
        {notice && <div className="ctms-success-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
        {error && <ErrorState message={error} onRetry={load} />}
        {loading ? <LoadingSpinner label="Loading vehicles..." /> : <>
          <VehicleStats stats={stats} />
          <VehicleAlertPanel alerts={alerts} />
          <div className="ctms-vehicle-panel">
            <VehicleFilters search={search} vehicleType={vehicleType} status={status} onSearch={(value) => { setSearch(value); setPage(1); }} onVehicleType={(value) => { setVehicleType(value); setPage(1); }} onStatus={(value) => { setStatus(value); setPage(1); }} />
            <VehicleTable vehicles={result?.items || []} onStatus={(vehicle) => { setStatusVehicle(vehicle); setStatusValue(vehicle.status); }} onDeactivate={setDeactivateTarget} />
            {result?.pagination && result.pagination.total_pages > 1 && <div className="ctms-pagination"><Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>Previous</Button><span>Page {page} of {result.pagination.total_pages}</span><Button variant="outline" size="sm" disabled={page >= result.pagination.total_pages} onClick={() => setPage((current) => current + 1)}>Next</Button></div>}
          </div>
        </>}
        <ConfirmationDialog open={Boolean(statusVehicle)} title="Change Vehicle Status" message="Select the vehicle's new operational status." confirmLabel="Update Status" isProcessing={processing} onCancel={() => setStatusVehicle(null)} onConfirm={updateStatus}>
          {statusVehicle && <div className="ctms-status-dialog-select"><select aria-label="New status" value={statusValue} onChange={(event) => setStatusValue(event.target.value)}><option>AVAILABLE</option><option>ON_TRIP</option><option>MAINTENANCE</option><option>INACTIVE</option></select></div>}
        </ConfirmationDialog>
        <ConfirmationDialog open={Boolean(deactivateTarget)} title="Deactivate Vehicle" message={`Deactivate ${deactivateTarget?.registration_number || 'this vehicle'}? It will remain in records but cannot be used operationally.`} confirmLabel="Deactivate" confirmVariant="danger" isProcessing={processing} onCancel={() => setDeactivateTarget(null)} onConfirm={deactivate} />
      </section>
    </DashboardLayout>
  );
}
