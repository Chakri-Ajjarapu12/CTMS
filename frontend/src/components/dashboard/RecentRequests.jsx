import { Eye } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import DataTable from '../common/DataTable';
import StatusBadge from './StatusBadge';

export function RecentRequests({
  title = 'Pending Requests',
  badge = null,
  rows = [],
  columns = null,
  onViewDetails,
  emptyTitle = 'No requests found',
  emptyDescription = 'Vehicle booking requests will appear here once submitted.',
  emptyAction = null,
}) {
  const defaultColumns = [
    { key: 'requester', label: 'Requester' },
    { key: 'destination', label: 'Destination' },
    { key: 'travelDate', label: 'Date' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onViewDetails && onViewDetails(row)}
        >
          <Eye size={14} aria-hidden="true" />
          Details
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1.125rem' }}>{title}</h2>
        {badge}
      </div>

      <DataTable
        caption={title}
        columns={columns || defaultColumns}
        rows={rows}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        emptyAction={emptyAction}
      />
    </Card>
  );
}

export default RecentRequests;
