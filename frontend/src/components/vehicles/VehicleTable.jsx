import { Link } from 'react-router-dom';
import { Eye, Pencil, Wrench, RefreshCw, Ban } from 'lucide-react';
import DataTable from '../common/DataTable';
import Button from '../ui/Button';
import VehicleStatusBadge from './VehicleStatusBadge';

function formatDate(value) { return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—'; }

export default function VehicleTable({ vehicles, onStatus, onDeactivate }) {
  const columns = [
    { key: 'registration_number', label: 'Registration Number', render: (row) => <strong>{row.registration_number}</strong> },
    { key: 'vehicle_name', label: 'Vehicle Name' },
    { key: 'vehicle_type', label: 'Type', render: (row) => String(row.vehicle_type).replace('_', ' ') },
    { key: 'seating_capacity', label: 'Capacity' },
    { key: 'driver', label: 'Current Driver', render: (row) => row.current_assignment?.full_name || 'Unassigned' },
    { key: 'status', label: 'Status', render: (row) => <VehicleStatusBadge status={row.status} /> },
    { key: 'insurance', label: 'Insurance', render: (row) => formatDate(row.insurance_expiry_date) },
    { key: 'actions', label: 'Actions', render: (row) => (
      <div className="ctms-table-actions">
        <Link to={`/admin/vehicles/${row.id}`} title="View"><Eye size={16} /></Link>
        <Link to={`/admin/vehicles/${row.id}/edit`} title="Edit"><Pencil size={16} /></Link>
        <Link to={`/admin/vehicles/${row.id}/maintenance`} title="Maintenance"><Wrench size={16} /></Link>
        <button type="button" title="Change status" onClick={() => onStatus(row)}><RefreshCw size={16} /></button>
        <button type="button" title="Deactivate" onClick={() => onDeactivate(row)} disabled={row.status === 'INACTIVE'}><Ban size={16} /></button>
      </div>
    ) },
  ];
  return <DataTable columns={columns} rows={vehicles} rowKey="id" caption="Institutional vehicles" emptyTitle="No vehicles found" emptyDescription="Adjust the filters or add a vehicle." emptyAction={<Button to="/admin/vehicles/add" size="sm">Add Vehicle</Button>} />;
}
