import StatusBadge from '../dashboard/StatusBadge';

export default function TrackingStatusBadge({ status, className = '' }) {
  return <StatusBadge status={status || 'NOT_STARTED'} className={className} />;
}
