import { Pencil } from 'lucide-react';
import DataTable from '../common/DataTable';

export default function MaintenanceHistory({ records = [], onEdit }) {
  const formatDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—';
  const columns = [
    { key: 'service_date', label: 'Service Date', render: (row) => formatDate(row.service_date) },
    { key: 'maintenance_type', label: 'Type' },
    { key: 'description', label: 'Description', render: (row) => row.description || '—' },
    { key: 'cost', label: 'Cost', render: (row) => `₹${Number(row.cost || 0).toFixed(2)}` },
    { key: 'service_provider', label: 'Service Provider', render: (row) => row.service_provider || '—' },
    { key: 'next_service_date', label: 'Next Service', render: (row) => formatDate(row.next_service_date) },
    { key: 'actions', label: 'Actions', render: (row) => onEdit ? <button className="ctms-icon-button" type="button" title="Edit record" onClick={() => onEdit(row)}><Pencil size={16} /></button> : null },
  ];
  return <DataTable columns={columns} rows={records} rowKey="id" caption="Vehicle maintenance history" emptyTitle="No maintenance records" emptyDescription="Add the first maintenance record for this vehicle." />;
}
